import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

/**
 * One continuous journey, driven by scroll progress (in stop units):
 *   0  particle portrait (sampled from the photo, assembles on load, face detection overlay)
 *   1  zoom into the eye (procedural iris + machine-vision rings)
 *   2  dive through the pupil → a neural network whose inputs are career steps and outputs are fields
 *   3… fly through a latent space of concept clusters (skills, projects, papers), linked by shared nodes
 *   N  pull back over everything
 */

export type NeuralCluster = {
  stopIndex: number;
  title: string;
  short: string;
  color: string;
  frontier: boolean;
  nodes: { label: string; kind: string }[];
};

export type NeuralSceneConfig = {
  photoUrl: string;
  stopCount: number;
  clusters: NeuralCluster[];
  inputs: string[];
  reducedMotion: boolean;
  onReady?: () => void;
};

export type HoverInfo = { label: string; color: string; stop: number } | null;

export type NeuralSceneHandle = {
  setProgress(p: number): void;
  hover(x: number, y: number): HoverInfo;
  dispose(): void;
};

/* -------- Portrait geometry, in pixels of the original character_welcome.png (1507×2054) -------- */
const SRC_W = 1507;
const CROP = { x: 0, y: 0, w: 1507, h: 1780 };
const PX_CENTER = { x: 754, y: 890 };
const PX_SCALE = 0.0079;
const EYE_PX = { x: 764, y: 440 };
const IRIS_R = 24 * PX_SCALE;
const LANDMARKS_PX = [
  [585, 466],
  [764, 440],
  [672, 530],
  [616, 616],
  [727, 614],
];
const FACE_BOX_PX = { x0: 470, y0: 330, x1: 925, y1: 680 };
const EYE_BOX_PX = { x0: 718, y0: 402, x1: 812, y1: 480 };

const BG = new THREE.Color("#03050d");
const FOG_DENSITY = 0.0085;

const toWorld = (px: number, py: number) => new THREE.Vector2((px - PX_CENTER.x) * PX_SCALE, -(py - PX_CENTER.y) * PX_SCALE);

/** Soft ellipsoid relief (head + torso) so the flat drawing gains depth under parallax. World coords in. */
function relief(x: number, y: number) {
  const px = x / PX_SCALE + PX_CENTER.x;
  const py = -y / PX_SCALE + PX_CENTER.y;
  const e = (cx: number, cy: number, rx: number, ry: number) => {
    const dx = (px - cx) / rx;
    const dy = (py - cy) / ry;
    return Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy));
  };
  return Math.max(e(680, 470, 340, 400) * 1.3, e(740, 1350, 760, 720) * 0.9);
}

const GLSL_FOG = /* glsl */ `
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  float fogFactor(float depth) { return 1.0 - exp(-uFogDensity * uFogDensity * depth * depth); }
`;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const bump = (p: number, at: number, width: number) => clamp01(1 - Math.abs(p - at) / width);
const damp = (a: number, b: number, lambda: number, dt: number) => THREE.MathUtils.lerp(a, b, 1 - Math.exp(-lambda * dt));

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeText(
  text: string,
  opts: { color: string; worldHeight: number; align?: "left" | "center" | "right"; weight?: number; glow?: boolean }
) {
  const fontPx = 64;
  const font = `${opts.weight ?? 700} ${fontPx}px Inter, system-ui, sans-serif`;
  const measure = document.createElement("canvas").getContext("2d")!;
  measure.font = font;
  const w = Math.ceil(measure.measureText(text).width) + 40;
  const h = fontPx + 36;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d")!;
  g.font = font;
  g.textBaseline = "middle";
  g.fillStyle = opts.color;
  if (opts.glow) {
    g.shadowColor = opts.color;
    g.shadowBlur = 16;
  }
  g.fillText(text, 20, h / 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set((opts.worldHeight * w) / h, opts.worldHeight, 1);
  sprite.center.set(opts.align === "right" ? 1 : opts.align === "center" ? 0.5 : 0, 0.5);
  return sprite;
}

function makeGlow(color: string, size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.2, color);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const mat = new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(canvas),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const s = new THREE.Sprite(mat);
  s.scale.setScalar(size);
  return s;
}

function fibonacciSphere(n: number, rng: () => number) {
  const pts: THREE.Vector3[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / Math.max(1, n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = golden * i + rng() * 0.4;
    const rad = 4.4 + rng() * 2.4;
    pts.push(new THREE.Vector3(Math.cos(th) * r * rad, y * rad * 0.75, Math.sin(th) * r * rad));
  }
  return pts;
}

/** Bracket-corner rectangle (object-detection style) as line segments in the XY plane, unit square. */
function bracketGeometry() {
  const L = 0.22;
  const pts = [
    [0, 0, L, 0], [0, 0, 0, L],
    [1, 0, 1 - L, 0], [1, 0, 1, L],
    [0, 1, L, 1], [0, 1, 0, 1 - L],
    [1, 1, 1 - L, 1], [1, 1, 1, 1 - L],
  ];
  const arr: number[] = [];
  for (const [a, b, c, d] of pts) arr.push(a - 0.5, b - 0.5, 0, c - 0.5, d - 0.5, 0);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
  return geo;
}

export function createNeuralScene(canvas: HTMLCanvasElement, config: NeuralSceneConfig): NeuralSceneHandle {
  const isSmall = window.innerWidth < 768;
  const reduced = config.reducedMotion;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isSmall ? 1.5 : 1.75));
  renderer.setClearColor(BG, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(BG, FOG_DENSITY);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.02, 600);

  const time = { value: 0 };
  const fog = { uFogColor: { value: BG }, uFogDensity: { value: FOG_DENSITY } };
  const proj = { value: 1 };
  const pxRatio = renderer.getPixelRatio();

  const E2 = toWorld(EYE_PX.x, EYE_PX.y);
  const EYE = new THREE.Vector3(E2.x, E2.y, relief(E2.x, E2.y) + 0.06);

  /* =========================== 1. Particle portrait =========================== */
  const portraitMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: time,
      uAssemble: { value: reduced ? 1 : 0 },
      uAlpha: { value: 1 },
      uProj: proj,
      uMaxSize: { value: 56 * pxRatio },
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uAssemble, uProj, uMaxSize;
      attribute vec3 aScatter; attribute float aSize; attribute float aSeed;
      varying vec3 vColor;
      void main() {
        float t = clamp(uAssemble * 1.35 - aSeed * 0.35, 0.0, 1.0);
        t = t * t * (3.0 - 2.0 * t);
        vec3 p = mix(aScatter, position, t);
        p.z += sin(uTime * 0.9 + aSeed * 40.0) * 0.025;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = min(aSize * uProj / max(-mv.z, 0.001), uMaxSize);
        vColor = color * (0.35 + 0.65 * t);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.3, d) * uAlpha;
        gl_FragColor = vec4(vColor * a, 1.0);
      }`,
    vertexColors: true,
  });
  const portrait = new THREE.Points(new THREE.BufferGeometry(), portraitMat);
  portrait.frustumCulled = false;
  scene.add(portrait);

  const buildPortrait = (img: HTMLImageElement) => {
    const k = img.naturalWidth / SRC_W;
    const SW = isSmall ? 165 : 240;
    const SH = Math.round((SW * CROP.h) / CROP.w);
    const read = (sx: number, sy: number, sw: number, sh: number, w: number, h: number) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(img, sx * k, sy * k, sw * k, sh * k, 0, 0, w, h);
      return g.getImageData(0, 0, w, h).data;
    };
    const pos: number[] = [];
    const scatter: number[] = [];
    const col: number[] = [];
    const size: number[] = [];
    const seed: number[] = [];
    const rng = seeded(11);
    const floor = new THREE.Color("#1e3a8a");
    const tmp = new THREE.Color();

    const push = (px: number, py: number, r: number, g: number, b: number, a: number, worldSize: number, gain = 1) => {
      if (a < 110) return;
      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const w = toWorld(px, py);
      pos.push(w.x, w.y, relief(w.x, w.y) + lum * 0.12);
      const ang = rng() * Math.PI * 2;
      const rad = 14 + rng() * 26;
      scatter.push(Math.cos(ang) * rad, (rng() - 0.5) * 30, Math.sin(ang) * rad - 10);
      // Flat anime colours, slightly dimmed; dark areas (hoodie, outlines) get a faint blue floor so they stay visible.
      tmp.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace).multiplyScalar(0.55 * gain);
      tmp.r += floor.r * 0.09;
      tmp.g += floor.g * 0.09;
      tmp.b += floor.b * 0.09;
      col.push(tmp.r, tmp.g, tmp.b);
      size.push(worldSize);
      seed.push(rng());
    };

    const main = read(CROP.x, CROP.y, CROP.w, CROP.h, SW, SH);
    const step = CROP.w / SW;
    const patch = { x0: 712, y0: 398, x1: 818, y1: 484 };
    for (let j = 0; j < SH; j++) {
      for (let i = 0; i < SW; i++) {
        const px = CROP.x + (i + 0.5) * step;
        const py = CROP.y + (j + 0.5) * step;
        if (px > patch.x0 && px < patch.x1 && py > patch.y0 && py < patch.y1) continue;
        const q = (j * SW + i) * 4;
        push(px + (rng() - 0.5) * step * 0.5, py + (rng() - 0.5) * step * 0.5, main[q], main[q + 1], main[q + 2], main[q + 3], step * PX_SCALE * 1.35);
      }
    }
    // Dense patch around the eye so the zoom resolves finer detail.
    const PS = 1.6;
    const pw = Math.round((patch.x1 - patch.x0) / PS);
    const ph = Math.round((patch.y1 - patch.y0) / PS);
    const eyeData = read(patch.x0, patch.y0, patch.x1 - patch.x0, patch.y1 - patch.y0, pw, ph);
    for (let j = 0; j < ph; j++) {
      for (let i = 0; i < pw; i++) {
        const q = (j * pw + i) * 4;
        push(patch.x0 + (i + 0.5) * PS, patch.y0 + (j + 0.5) * PS, eyeData[q], eyeData[q + 1], eyeData[q + 2], eyeData[q + 3], PS * PX_SCALE * 1.6, 0.7);
      }
    }

    const geo = portrait.geometry;
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("aScatter", new THREE.Float32BufferAttribute(scatter, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute("aSize", new THREE.Float32BufferAttribute(size, 1));
    geo.setAttribute("aSeed", new THREE.Float32BufferAttribute(seed, 1));
    assembling = true;
    config.onReady?.();
  };

  let assembling = false;
  let assemble = reduced ? 1 : 0;
  const img = new Image();
  img.decoding = "async";
  img.onload = () => buildPortrait(img);
  img.src = config.photoUrl;

  /* ---- Face detection overlay: bracket box + landmarks ---- */
  const cyan = "#67e8f9";
  const boxMat = new THREE.LineBasicMaterial({ color: cyan, transparent: true, opacity: 0, depthTest: false });
  const box = new THREE.LineSegments(bracketGeometry(), boxMat);
  box.renderOrder = 5;
  scene.add(box);
  const faceTag = makeText("person · 0.998", { color: cyan, worldHeight: 0.42, weight: 600 });
  const eyeTag = makeText("iris · tracking", { color: cyan, worldHeight: 0.035, weight: 600 });
  faceTag.material.depthTest = false;
  eyeTag.material.depthTest = false;
  faceTag.renderOrder = eyeTag.renderOrder = 6;
  scene.add(faceTag, eyeTag);

  const lmPts = LANDMARKS_PX.map(([x, y]) => {
    const w = toWorld(x, y);
    return new THREE.Vector3(w.x, w.y, relief(w.x, w.y) + 0.12);
  });
  const lmGeo = new THREE.BufferGeometry().setFromPoints(lmPts);
  const lmMat = new THREE.PointsMaterial({ color: cyan, size: 6 * pxRatio, sizeAttenuation: false, transparent: true, opacity: 0, depthTest: false });
  const landmarks = new THREE.Points(lmGeo, lmMat);
  const meshIdx = [0, 1, 1, 2, 2, 0, 2, 3, 2, 4, 3, 4];
  const meshLines = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(meshIdx.map((i) => lmPts[i])),
    new THREE.LineBasicMaterial({ color: cyan, transparent: true, opacity: 0, depthTest: false })
  );
  landmarks.renderOrder = meshLines.renderOrder = 5;
  scene.add(landmarks, meshLines);

  const boxWorld = (b: typeof FACE_BOX_PX, z: number) => {
    const a = toWorld(b.x0, b.y0);
    const c = toWorld(b.x1, b.y1);
    return { cx: (a.x + c.x) / 2, cy: (a.y + c.y) / 2, w: Math.abs(c.x - a.x), h: Math.abs(c.y - a.y), z };
  };
  const faceBox = boxWorld(FACE_BOX_PX, 1.7);
  const eyeBox = boxWorld(EYE_BOX_PX, EYE.z + 0.02);

  /* =========================== 2. Iris + machine-vision rings =========================== */
  const irisMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: { uTime: time, uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uOpacity;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float a = atan(p.y, p.x);
        float pupil = 0.36;
        float fib = 0.5 + 0.5 * sin(a * 72.0 + sin(a * 9.0 + r * 14.0) * 1.6);
        fib *= 0.55 + 0.45 * sin(a * 23.0 - r * 18.0);
        float ring = smoothstep(pupil, pupil + 0.03, r) * (1.0 - smoothstep(0.9, 1.0, r));
        vec3 iris = mix(vec3(0.10, 0.05, 0.02), vec3(0.52, 0.31, 0.12), fib * 0.85 + (1.0 - r) * 0.25);
        float neural = pow(fib, 5.0) * (0.5 + 0.5 * sin(r * 34.0 - uTime * 3.0));
        vec3 col = iris * ring + vec3(0.25, 0.85, 1.0) * neural * ring * 0.9;
        col += vec3(0.4, 0.95, 1.0) * smoothstep(0.025, 0.0, abs(r - pupil - 0.012)) * 0.9;
        float alpha = r < pupil ? 1.0 : max(ring, 1.0 - smoothstep(0.88, 1.0, r));
        gl_FragColor = vec4(col, alpha * uOpacity);
      }`,
  });
  const iris = new THREE.Mesh(new THREE.CircleGeometry(IRIS_R * 1.05, 96), irisMat);
  iris.position.copy(EYE);
  iris.renderOrder = 4;
  scene.add(iris);

  const hud = new THREE.Group();
  hud.position.copy(EYE).add(new THREE.Vector3(0, 0, 0.01));
  const hudMats: THREE.LineDashedMaterial[] = [];
  [1.45, 1.9, 2.6, 3.4].forEach((k, i) => {
    const pts = new THREE.EllipseCurve(0, 0, IRIS_R * k, IRIS_R * k).getPoints(128).map((v) => new THREE.Vector3(v.x, v.y, 0));
    const m = new THREE.LineDashedMaterial({
      color: i % 2 ? "#a78bfa" : cyan,
      dashSize: IRIS_R * (i % 2 ? 0.15 : 0.5),
      gapSize: IRIS_R * (i % 2 ? 0.1 : 0.25),
      transparent: true,
      opacity: 0,
      depthTest: false,
    });
    const loop = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), m);
    loop.computeLineDistances();
    loop.userData.spin = (i % 2 ? -1 : 1) * (0.15 + i * 0.08);
    loop.renderOrder = 5;
    hudMats.push(m);
    hud.add(loop);
  });
  scene.add(hud);

  /* =========================== 3. Dive tunnel =========================== */
  const tunnelCount = isSmall ? 500 : 900;
  const tArr: number[] = [];
  const tCol: number[] = [];
  {
    const rng = seeded(5);
    const c1 = new THREE.Color("#38bdf8");
    const c2 = new THREE.Color("#a78bfa");
    for (let i = 0; i < tunnelCount; i++) {
      const a = rng() * Math.PI * 2;
      const r = 0.25 + Math.pow(rng(), 0.6) * 4.5;
      const z = EYE.z - 0.4 - rng() * 30;
      const len = 0.4 + rng() * 1.6;
      const x = EYE.x + Math.cos(a) * r;
      const y = EYE.y + Math.sin(a) * r;
      tArr.push(x, y, z, x, y, z - len);
      const c = c1.clone().lerp(c2, rng());
      tCol.push(c.r, c.g, c.b, 0, 0, 0);
    }
  }
  const tunnelGeo = new THREE.BufferGeometry();
  tunnelGeo.setAttribute("position", new THREE.Float32BufferAttribute(tArr, 3));
  tunnelGeo.setAttribute("color", new THREE.Float32BufferAttribute(tCol, 3));
  const tunnelMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  scene.add(new THREE.LineSegments(tunnelGeo, tunnelMat));

  /* =========================== 4. Neural network =========================== */
  const N0 = new THREE.Vector3(EYE.x, EYE.y, -78);
  const K = config.clusters.length;
  const layerSizes = [config.inputs.length, 9, 12, 9, K];
  const layerX = (l: number) => (l - 2) * 5.2;
  const neurons: { pos: THREE.Vector3; layer: number; color: THREE.Color }[][] = layerSizes.map((n, l) =>
    Array.from({ length: n }, (_, i) => {
      const y = (i - (n - 1) / 2) * (l === 0 || l === 4 ? 2.3 : 1.9);
      const pos = new THREE.Vector3(N0.x + layerX(l), N0.y + y, N0.z - y * y * 0.035);
      const color =
        l === 4
          ? new THREE.Color(config.clusters[i].color)
          : l === 0
            ? new THREE.Color("#e0f2fe")
            : new THREE.Color("#60a5fa").lerp(new THREE.Color("#a78bfa"), l / 4);
      return { pos, layer: l, color };
    })
  );
  const flatNeurons = neurons.flat();

  const netAlpha = { value: 0 };
  const wave = { value: -1 };
  const neuronMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    uniforms: { ...fog, uAlpha: netAlpha, uWave: wave, uProj: proj },
    vertexShader: /* glsl */ `
      uniform float uWave, uProj;
      attribute float aLayer; attribute float aSize;
      varying vec3 vColor; varying float vGlow; varying float vDepth;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vGlow = 0.3 + 0.8 * exp(-pow(aLayer - uWave, 2.0) * 3.0);
        gl_PointSize = aSize * uProj / max(-mv.z, 0.001) * (0.85 + 0.3 * vGlow);
        vColor = color; vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_FOG}
      uniform float uAlpha;
      varying vec3 vColor; varying float vGlow; varying float vDepth;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float core = smoothstep(0.5, 0.0, d);
        float a = (core * core * 0.9 + smoothstep(0.5, 0.35, d) * 0.25) * uAlpha * vGlow;
        gl_FragColor = vec4(vColor * a * (1.0 - fogFactor(vDepth)), 1.0);
      }`,
  });
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(flatNeurons.flatMap((n) => n.pos.toArray()), 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(flatNeurons.flatMap((n) => n.color.toArray()), 3));
    g.setAttribute("aLayer", new THREE.Float32BufferAttribute(flatNeurons.map((n) => n.layer), 1));
    g.setAttribute("aSize", new THREE.Float32BufferAttribute(flatNeurons.map((n) => (n.layer === 4 ? 1.1 : n.layer === 0 ? 0.9 : 0.7)), 1));
    const pts = new THREE.Points(g, neuronMat);
    pts.frustumCulled = false;
    scene.add(pts);
  }

  const synapseMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    uniforms: { ...fog, uAlpha: netAlpha, uWave: wave },
    vertexShader: /* glsl */ `
      attribute float aT; attribute float aLayer; attribute float aW;
      varying vec3 vColor; varying float vSig; varying float vW; varying float vDepth;
      void main() {
        vColor = color; vSig = aLayer + aT; vW = aW;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_FOG}
      uniform float uAlpha, uWave;
      varying vec3 vColor; varying float vSig; varying float vW; varying float vDepth;
      void main() {
        float pulse = exp(-pow(vSig - uWave, 2.0) * 14.0);
        float a = (0.03 + vW * 0.07 + pulse * vW * 0.6) * uAlpha;
        gl_FragColor = vec4(vColor * a * (1.0 - fogFactor(vDepth)), 1.0);
      }`,
  });
  {
    const pos: number[] = [];
    const col: number[] = [];
    const at: number[] = [];
    const lay: number[] = [];
    const wt: number[] = [];
    const rng = seeded(3);
    for (let l = 0; l < neurons.length - 1; l++) {
      for (const a of neurons[l]) {
        for (const b of neurons[l + 1]) {
          const w = Math.pow(rng(), 1.6);
          pos.push(...a.pos.toArray(), ...b.pos.toArray());
          col.push(...a.color.toArray(), ...b.color.toArray());
          at.push(0, 1);
          lay.push(l, l);
          wt.push(w, w);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("aT", new THREE.Float32BufferAttribute(at, 1));
    g.setAttribute("aLayer", new THREE.Float32BufferAttribute(lay, 1));
    g.setAttribute("aW", new THREE.Float32BufferAttribute(wt, 1));
    scene.add(new THREE.LineSegments(g, synapseMat));
  }

  const netLabels: THREE.Sprite[] = [];
  neurons[0].forEach((n, i) => {
    const s = makeText(config.inputs[i], { color: "#e0f2fe", worldHeight: 0.9, align: "right", weight: 600 });
    s.position.copy(n.pos).add(new THREE.Vector3(-0.9, 0, 0));
    netLabels.push(s);
    scene.add(s);
  });
  neurons[4].forEach((n, i) => {
    const s = makeText(config.clusters[i].short, { color: config.clusters[i].color, worldHeight: 0.9, align: "left", weight: 700 });
    s.position.copy(n.pos).add(new THREE.Vector3(1.0, 0, 0));
    netLabels.push(s);
    scene.add(s);
  });
  const layerCaps = ["experience", "hidden", "hidden", "hidden", "fields"].map((t, l) => {
    const s = makeText(t.toUpperCase(), { color: "#64748b", worldHeight: 0.42, align: "center", weight: 700 });
    const top = neurons[l][neurons[l].length - 1].pos;
    s.position.set(N0.x + layerX(l), top.y + 1.8, top.z);
    scene.add(s);
    return s;
  });

  /* =========================== 5. Latent space of concepts =========================== */
  const C0 = new THREE.Vector3(EYE.x, EYE.y, -150);
  const RING = 30;
  const MAXC = 8;
  const activeArr = new Array(MAXC).fill(0);
  const revealArr = new Array(MAXC).fill(0);
  const spaceAlpha = { value: 0 };

  const clusterData = config.clusters.map((c, i) => {
    const th = -Math.PI * 0.85 + (i / K) * Math.PI * 2;
    const center = new THREE.Vector3(C0.x + Math.cos(th) * RING, C0.y + Math.sin(i * 1.9) * 7, C0.z + Math.sin(th) * RING);
    const rng = seeded(100 + i * 17);
    const nodePos = fibonacciSphere(c.nodes.length, rng).map((v) => v.add(center));
    return { ...c, index: i, center, nodePos, color3: new THREE.Color(c.color) };
  });

  // Dust: embedding cloud around clusters.
  {
    const count = isSmall ? 2600 : 5200;
    const rng = seeded(21);
    const gauss = () => (rng() + rng() + rng() - 1.5) / 1.5;
    const pos: number[] = [];
    const col: number[] = [];
    const cl: number[] = [];
    for (let i = 0; i < count; i++) {
      const pick = Math.floor(rng() * (K + 1));
      if (pick === K) {
        pos.push(C0.x + (rng() - 0.5) * 120, C0.y + (rng() - 0.5) * 50, C0.z + (rng() - 0.5) * 120);
        col.push(0.35, 0.45, 0.7);
        cl.push(-1);
      } else {
        const c = clusterData[pick];
        pos.push(c.center.x + gauss() * 10, c.center.y + gauss() * 7, c.center.z + gauss() * 10);
        col.push(c.color3.r, c.color3.g, c.color3.b);
        cl.push(pick);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("aCluster", new THREE.Float32BufferAttribute(cl, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      uniforms: { ...fog, uAlpha: spaceAlpha, uActive: { value: activeArr }, uTime: time, uPx: { value: pxRatio } },
      vertexShader: /* glsl */ `
        uniform float uActive[${MAXC}]; uniform float uTime; uniform float uPx;
        attribute float aCluster;
        varying vec3 vColor; varying float vA; varying float vDepth;
        void main() {
          float act = aCluster < 0.0 ? 0.0 : uActive[int(aCluster + 0.5)];
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float tw = 0.6 + 0.4 * sin(uTime * 1.5 + position.x * 3.1 + position.z * 1.7);
          vA = (0.18 + act * 0.3) * tw;
          gl_PointSize = (1.2 + act * 1.2) * uPx * (40.0 / max(-mv.z, 0.1));
          vColor = color; vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL_FOG}
        uniform float uAlpha;
        varying vec3 vColor; varying float vA; varying float vDepth;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d) * vA * uAlpha;
          gl_FragColor = vec4(vColor * a * 0.6 * (1.0 - fogFactor(vDepth)), 1.0);
        }`,
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    scene.add(pts);
  }

  // Concept nodes ("somas").
  const visit = { value: new THREE.Vector3(0, -999, 0) };
  const nodeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    uniforms: { ...fog, uAlpha: spaceAlpha, uActive: { value: activeArr }, uTime: time, uProj: proj, uVisit: visit },
    vertexShader: /* glsl */ `
      uniform float uActive[${MAXC}]; uniform float uTime; uniform float uProj; uniform vec3 uVisit;
      attribute float aCluster; attribute float aSize; attribute float aFrontier;
      varying vec3 vColor; varying float vA; varying float vDepth;
      void main() {
        float act = uActive[int(aCluster + 0.5)];
        float near = exp(-pow(distance(position, uVisit), 2.0) * 1.5);
        float flicker = aFrontier > 0.5 ? 0.45 + 0.55 * step(0.35, fract(sin(dot(position.xy, vec2(12.9, 78.2)) + floor(uTime * 3.0)) * 437.5)) : 1.0;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vA = (0.3 + act * 0.4 + near * 0.7) * flicker;
        gl_PointSize = aSize * (1.0 + near * 0.8 + act * 0.25) * uProj / max(-mv.z, 0.001);
        vColor = color; vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_FOG}
      uniform float uAlpha;
      varying vec3 vColor; varying float vA; varying float vDepth;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float core = smoothstep(0.5, 0.0, d);
        float a = (core * core + smoothstep(0.5, 0.3, d) * 0.2) * vA * uAlpha;
        gl_FragColor = vec4(mix(vColor, vec3(1.0), core * core * 0.35) * a * (1.0 - fogFactor(vDepth)), 1.0);
      }`,
  });
  const nodePoints: { cluster: number; label: string; pos: THREE.Vector3 }[] = [];
  {
    const pos: number[] = [];
    const col: number[] = [];
    const cl: number[] = [];
    const sz: number[] = [];
    const fr: number[] = [];
    const bigKinds = new Set(["project", "paper", "award", "role"]);
    clusterData.forEach((c) => {
      c.nodes.forEach((n, j) => {
        const p = c.nodePos[j];
        pos.push(p.x, p.y, p.z);
        col.push(c.color3.r, c.color3.g, c.color3.b);
        cl.push(c.index);
        sz.push(bigKinds.has(n.kind) ? 0.75 : 0.5);
        fr.push(c.frontier ? 1 : 0);
        nodePoints.push({ cluster: c.index, label: n.label, pos: p });
      });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("aCluster", new THREE.Float32BufferAttribute(cl, 1));
    g.setAttribute("aSize", new THREE.Float32BufferAttribute(sz, 1));
    g.setAttribute("aFrontier", new THREE.Float32BufferAttribute(fr, 1));
    const pts = new THREE.Points(g, nodeMat);
    pts.frustumCulled = false;
    pts.userData.kind = "nodes";
    scene.add(pts);
  }

  // Synapses: core→node and node→nearest node (curved), cross-cluster links, axons from the network.
  const edgeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    uniforms: {
      ...fog,
      uAlpha: spaceAlpha,
      uActive: { value: activeArr },
      uReveal: { value: revealArr },
      uTime: time,
    },
    vertexShader: /* glsl */ `
      uniform float uActive[${MAXC}]; uniform float uReveal[${MAXC}];
      attribute float aCluster; attribute float aCluster2; attribute float aT; attribute float aOrder; attribute float aSeed; attribute float aDash;
      varying vec3 vColor; varying float vAct; varying float vRev; varying float vT; varying float vSeed; varying float vDash; varying float vDepth;
      void main() {
        int c1 = int(aCluster + 0.5); int c2 = int(aCluster2 + 0.5);
        vAct = max(uActive[c1], uActive[c2]);
        float rev = max(uReveal[c1], uReveal[c2]);
        vRev = step(aOrder, rev);
        vT = aT; vSeed = aSeed; vDash = aDash; vColor = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_FOG}
      uniform float uAlpha, uTime;
      varying vec3 vColor; varying float vAct; varying float vRev; varying float vT; varying float vSeed; varying float vDash; varying float vDepth;
      void main() {
        if (vDash > 0.5 && fract(vT * 14.0) > 0.55) discard;
        float pulse = exp(-pow(fract(uTime * 0.35 + vSeed) - vT, 2.0) * 220.0);
        float a = vRev * (0.07 + vAct * 0.22 + pulse * (0.2 + vAct * 0.5)) * uAlpha;
        gl_FragColor = vec4(vColor * a * (1.0 - fogFactor(vDepth)), 1.0);
      }`,
  });
  const axonAlpha = { value: 0 };
  const axonMat = edgeMat.clone();
  axonMat.uniforms = { ...edgeMat.uniforms, uAlpha: axonAlpha, uActive: { value: activeArr }, uReveal: { value: [1, 1, 1, 1, 1, 1, 1, 1] } };

  const buildCurves = (
    curves: { a: THREE.Vector3; b: THREE.Vector3; ctrl: THREE.Vector3; c1: number; c2: number; col1: THREE.Color; col2: THREE.Color; order: number; dash: number }[],
    segs: number
  ) => {
    const pos: number[] = [];
    const col: number[] = [];
    const ac: number[] = [];
    const ac2: number[] = [];
    const at: number[] = [];
    const ao: number[] = [];
    const as: number[] = [];
    const ad: number[] = [];
    const rng = seeded(77);
    const tmpC = new THREE.Color();
    for (const cv of curves) {
      const q = new THREE.QuadraticBezierCurve3(cv.a, cv.ctrl, cv.b);
      const pts = q.getPoints(segs);
      const sd = rng();
      for (let s = 0; s < segs; s++) {
        for (const k of [s, s + 1]) {
          const t = k / segs;
          pos.push(pts[k].x, pts[k].y, pts[k].z);
          tmpC.copy(cv.col1).lerp(cv.col2, t);
          col.push(tmpC.r, tmpC.g, tmpC.b);
          ac.push(cv.c1);
          ac2.push(cv.c2);
          at.push(t);
          ao.push(cv.order);
          as.push(sd);
          ad.push(cv.dash);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("aCluster", new THREE.Float32BufferAttribute(ac, 1));
    g.setAttribute("aCluster2", new THREE.Float32BufferAttribute(ac2, 1));
    g.setAttribute("aT", new THREE.Float32BufferAttribute(at, 1));
    g.setAttribute("aOrder", new THREE.Float32BufferAttribute(ao, 1));
    g.setAttribute("aSeed", new THREE.Float32BufferAttribute(as, 1));
    g.setAttribute("aDash", new THREE.Float32BufferAttribute(ad, 1));
    return g;
  };

  {
    const curves: Parameters<typeof buildCurves>[0] = [];
    const rng = seeded(9);
    clusterData.forEach((c) => {
      const n = c.nodePos.length;
      c.nodePos.forEach((p, j) => {
        const mid = c.center.clone().lerp(p, 0.5).add(new THREE.Vector3((rng() - 0.5) * 1.6, (rng() - 0.5) * 1.6, (rng() - 0.5) * 1.6));
        curves.push({ a: c.center, b: p, ctrl: mid, c1: c.index, c2: c.index, col1: c.color3, col2: c.color3, order: (j / n) * 0.5 + 0.001, dash: c.frontier ? 1 : 0 });
        // Nearest neighbour synapse.
        let best = -1;
        let bd = Infinity;
        c.nodePos.forEach((q, k) => {
          if (k === j) return;
          const d = p.distanceToSquared(q);
          if (d < bd) {
            bd = d;
            best = k;
          }
        });
        if (best > j) {
          const q = c.nodePos[best];
          const m2 = p.clone().lerp(q, 0.5).add(new THREE.Vector3(0, 0.6, 0));
          curves.push({ a: p, b: q, ctrl: m2, c1: c.index, c2: c.index, col1: c.color3, col2: c.color3, order: 0.5 + (j / n) * 0.5, dash: c.frontier ? 1 : 0 });
        }
      });
    });
    // Cross-cluster links: identical node labels in two clusters.
    const byLabel = new Map<string, { c: number; p: THREE.Vector3 }[]>();
    nodePoints.forEach((np) => {
      const list = byLabel.get(np.label) ?? [];
      list.push({ c: np.cluster, p: np.pos });
      byLabel.set(np.label, list);
    });
    byLabel.forEach((list) => {
      for (let i = 0; i < list.length; i++)
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i];
          const b = list[j];
          const ctrl = a.p.clone().lerp(b.p, 0.5).lerp(C0, 0.35).add(new THREE.Vector3(0, 6, 0));
          curves.push({
            a: a.p,
            b: b.p,
            ctrl,
            c1: a.c,
            c2: b.c,
            col1: clusterData[a.c].color3,
            col2: clusterData[b.c].color3,
            order: 0.999,
            dash: 0,
          });
        }
    });
    scene.add(new THREE.LineSegments(buildCurves(curves, 14), edgeMat));

    // Axons: network output neuron → its concept cluster.
    const axons: Parameters<typeof buildCurves>[0] = neurons[4].map((n, i) => {
      const c = clusterData[i];
      const ctrl = n.pos.clone().lerp(c.center, 0.5).add(new THREE.Vector3(0, 8, 0));
      return { a: n.pos, b: c.center, ctrl, c1: i, c2: i, col1: n.color, col2: c.color3, order: 0, dash: 0 };
    });
    scene.add(new THREE.LineSegments(buildCurves(axons, 48), axonMat));
  }

  // Cluster cores + labels.
  const coreMat = (color: THREE.Color) =>
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { ...fog, uColor: { value: color }, uOn: { value: 0 }, uAlpha: spaceAlpha },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying float vDepth;
        void main() {
          vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vV = normalize(-mv.xyz); vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL_FOG}
        uniform vec3 uColor; uniform float uOn, uAlpha;
        varying vec3 vN; varying vec3 vV; varying float vDepth;
        void main() {
          float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
          vec3 col = uColor * (0.15 + f * 0.7) * (0.45 + uOn * 0.55);
          gl_FragColor = vec4(col * uAlpha * (1.0 - fogFactor(vDepth)), 1.0);
        }`,
    });
  const cores = clusterData.map((c) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.0, 32, 24), coreMat(c.color3));
    mesh.position.copy(c.center);
    mesh.userData.stop = c.stopIndex;
    mesh.userData.label = c.title;
    mesh.userData.color = c.color;
    scene.add(mesh);
    const glow = makeGlow(c.color, 5);
    glow.position.copy(c.center);
    scene.add(glow);
    const title = makeText(c.title, { color: c.color, worldHeight: 1.1, align: "center", weight: 800, glow: true });
    title.position.copy(c.center).add(new THREE.Vector3(0, 7.2, 0));
    scene.add(title);
    const labels = c.nodes.map((n, j) => {
      const s = makeText(n.label, { color: "#cbd5e1", worldHeight: 0.5, align: "left", weight: 600 });
      s.position.copy(c.nodePos[j]).add(new THREE.Vector3(0.45, 0.25, 0));
      s.visible = false;
      scene.add(s);
      return s;
    });
    return { mesh, glow, title, labels, mat: mesh.material as THREE.ShaderMaterial };
  });

  // The signal: an agent probe that hops between nodes, with a fading trail.
  const probe = makeGlow("rgba(186,230,253,1)", 1.0);
  scene.add(probe);
  const TRAIL = 70;
  const trailPos = new Float32Array(TRAIL * 3);
  const trailCol = new Float32Array(TRAIL * 3);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setAttribute("color", new THREE.BufferAttribute(trailCol, 3));
  const trailMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
  const trail = new THREE.Line(trailGeo, trailMat);
  trail.frustumCulled = false;
  scene.add(trail);
  const probePos = N0.clone();
  for (let i = 0; i < TRAIL; i++) trailPos.set(probePos.toArray(), i * 3);

  /* =========================== Camera choreography =========================== */
  const stopCount = config.stopCount;
  type View = { pos: THREE.Vector3; target: THREE.Vector3 };
  const views: View[] = [];
  views[0] = { pos: new THREE.Vector3(0, 0.3, 23), target: new THREE.Vector3(0, 0.2, 0) };
  views[1] = { pos: EYE.clone().add(new THREE.Vector3(0, 0, 1.5)), target: EYE.clone() };
  views[2] = { pos: new THREE.Vector3(EYE.x, EYE.y, N0.z + 54), target: N0.clone().add(new THREE.Vector3(-2.5, 0, 0)) };
  clusterData.forEach((c) => {
    const out = c.center.clone().sub(C0).setY(0).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.55);
    views[c.stopIndex] = { pos: c.center.clone().add(out.multiplyScalar(23)).add(new THREE.Vector3(0, 4, 0)), target: c.center.clone().add(new THREE.Vector3(0, 0.8, 0)) };
  });
  views[stopCount - 1] = { pos: C0.clone().add(new THREE.Vector3(0, 46, 82)), target: C0.clone().add(new THREE.Vector3(0, -4, 14)) };
  const splineStart = 2;
  const posSpline = new THREE.CatmullRomCurve3(views.slice(splineStart).map((v) => v.pos), false, "centripetal");
  const tgtSpline = new THREE.CatmullRomCurve3(views.slice(splineStart).map((v) => v.target), false, "centripetal");

  const camPos = new THREE.Vector3();
  const camTgt = new THREE.Vector3();
  const sampleView = (p: number) => {
    const pc = THREE.MathUtils.clamp(p, 0, stopCount - 1);
    if (pc < splineStart) {
      const i = Math.floor(pc);
      const f = pc - i;
      const t = i === 0 ? smooth(f) : easeInOutCubic(f);
      camPos.lerpVectors(views[i].pos, views[i + 1].pos, t);
      camTgt.lerpVectors(views[i].target, views[i + 1].target, t);
      // Keep the dive straight through the pupil.
      if (i === 1) {
        camPos.x = EYE.x;
        camPos.y = EYE.y;
      }
      return;
    }
    const local = pc - splineStart;
    const segs = stopCount - 1 - splineStart;
    const i = Math.min(Math.floor(local), segs - 1);
    const t = (i + smooth(local - i)) / segs;
    posSpline.getPoint(t, camPos);
    tgtSpline.getPoint(t, camTgt);
  };

  /* =========================== Post-processing =========================== */
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: isSmall ? 0 : 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.4, 0.62));
  composer.addPass(new OutputPass());

  let viewW = 1;
  let viewH = 1;
  const resize = () => {
    viewW = canvas.clientWidth || window.innerWidth;
    viewH = canvas.clientHeight || window.innerHeight;
    renderer.setSize(viewW, viewH, false);
    composer.setSize(viewW, viewH);
    camera.aspect = viewW / viewH;
    if (viewW >= 1024) camera.setViewOffset(viewW, viewH, -viewW * 0.17, 0, viewW, viewH);
    else if (viewW < 768) camera.setViewOffset(viewW, viewH, 0, viewH * 0.2, viewW, viewH);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    proj.value = (viewH * pxRatio) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  };
  resize();
  window.addEventListener("resize", resize);

  /* =========================== Loop =========================== */
  let progressTarget = 0;
  let progress = 0;
  const pointer = new THREE.Vector2();
  const pointerD = new THREE.Vector2();
  let hopIndex = 0;
  let hopTimer = 0;
  const timer = new THREE.Timer();
  let raf = 0;
  const tmp = new THREE.Vector3();
  const probeTarget = new THREE.Vector3();

  const frame = () => {
    raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.05);
    if (!reduced) time.value += dt;
    if (assembling && assemble < 1) assemble = Math.min(1, assemble + dt / 2.8);
    portraitMat.uniforms.uAssemble.value = assemble;

    progress = reduced ? progressTarget : damp(progress, progressTarget, 4.5, dt);
    pointerD.x = damp(pointerD.x, pointer.x, 3, dt);
    pointerD.y = damp(pointerD.y, pointer.y, 3, dt);
    const p = progress;

    sampleView(p);
    // Portrait screens: pull back once we are inside the network / latent space.
    if (camera.aspect < 1) {
      const f = 1 + 0.55 * (1 - THREE.MathUtils.smoothstep(p, 0, 0.85)) + 0.75 * THREE.MathUtils.smoothstep(p, 1.6, 2.2);
      camPos.sub(camTgt).multiplyScalar(f).add(camTgt);
    }
    // Parallax scaled by distance so close-ups stay steady.
    const dist = camPos.distanceTo(camTgt);
    const par = Math.min(1, dist / 23) * 0.9;
    camera.position.set(camPos.x + pointerD.x * par * 1.4, camPos.y + pointerD.y * par, camPos.z);
    if (p > 2.2 && !reduced) {
      // Gentle orbit while exploring the latent space.
      tmp.copy(camera.position).sub(camTgt).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(time.value * 0.08) * 0.08);
      camera.position.copy(camTgt).add(tmp);
    }
    camera.lookAt(camTgt);

    // --- Portrait & overlays
    const throughEye = clamp01((camera.position.z - EYE.z - 0.04) / 0.45);
    portraitMat.uniforms.uAlpha.value = throughEye * (p < 2 ? 1 : 0);
    const camToEye = camera.position.distanceTo(EYE);
    irisMat.uniforms.uOpacity.value = (1 - THREE.MathUtils.smoothstep(camToEye, 1.6, 5.5)) * (camera.position.z > EYE.z ? 1 : 0);

    const detect = assemble >= 1 ? 1 : 0;
    const b = smooth(clamp01(p));
    const bx = THREE.MathUtils.lerp(faceBox.cx, eyeBox.cx, b);
    const by = THREE.MathUtils.lerp(faceBox.cy, eyeBox.cy, b);
    box.position.set(bx, by, THREE.MathUtils.lerp(faceBox.z, eyeBox.z, b));
    box.scale.set(THREE.MathUtils.lerp(faceBox.w, eyeBox.w, b), THREE.MathUtils.lerp(faceBox.h, eyeBox.h, b), 1);
    const boxA = detect * (1 - THREE.MathUtils.smoothstep(p, 1.05, 1.25)) * (0.75 + 0.25 * Math.sin(time.value * 4));
    boxMat.opacity = boxA;
    faceTag.position.set(faceBox.cx - faceBox.w / 2, faceBox.cy + faceBox.h / 2 + 0.35, faceBox.z);
    faceTag.material.opacity = detect * (1 - THREE.MathUtils.smoothstep(p, 0.05, 0.35));
    eyeTag.position.set(eyeBox.cx - eyeBox.w / 2, eyeBox.cy + eyeBox.h / 2 + 0.03, eyeBox.z);
    eyeTag.material.opacity = detect * bump(p, 1, 0.3);
    const lmA = detect * (1 - THREE.MathUtils.smoothstep(p, 0.05, 0.4)) * 0.9;
    lmMat.opacity = lmA;
    (meshLines.material as THREE.LineBasicMaterial).opacity = lmA * 0.35;

    const hudA = bump(p, 1, 0.45) * (camera.position.z > EYE.z ? 1 : 0);
    hudMats.forEach((m) => (m.opacity = hudA * 0.8));
    hud.children.forEach((c) => (c.rotation.z += (reduced ? 0 : 1) * c.userData.spin * dt));

    tunnelMat.opacity = bump(p, 1.55, 0.45) * 0.9;

    // --- Network
    const net = THREE.MathUtils.smoothstep(p, 1.35, 1.9) * (1 - 0.65 * THREE.MathUtils.smoothstep(p, 2.6, 3.4)) + (p > stopCount - 1.6 ? 0.65 * THREE.MathUtils.smoothstep(p, stopCount - 1.6, stopCount - 1) : 0);
    netAlpha.value = net;
    wave.value = reduced ? 2 : ((time.value * 1.1) % 6) - 0.6;
    const netLabelA = THREE.MathUtils.smoothstep(p, 1.6, 2) * (1 - THREE.MathUtils.smoothstep(p, 2.4, 2.9));
    netLabels.forEach((s) => (s.material.opacity = netLabelA));
    layerCaps.forEach((s) => (s.material.opacity = netLabelA * 0.8));

    // --- Latent space
    spaceAlpha.value = THREE.MathUtils.smoothstep(p, 1.7, 2.7);
    axonAlpha.value = THREE.MathUtils.smoothstep(p, 1.9, 2.6) * (p < 3 ? 1 : 0.55);
    const outro = THREE.MathUtils.smoothstep(p, stopCount - 1.8, stopCount - 1);
    let activeCluster = -1;
    clusterData.forEach((c, i) => {
      const a = bump(p, c.stopIndex, 1);
      activeArr[i] = Math.max(a, outro * 0.35);
      revealArr[i] = Math.max(revealArr[i], clamp01(p - c.stopIndex + 1), outro);
      if (a > 0.5) activeCluster = i;
      const core = cores[i];
      core.mat.uniforms.uOn.value = activeArr[i];
      core.glow.material.opacity = spaceAlpha.value * (0.12 + activeArr[i] * 0.3);
      core.title.material.opacity = spaceAlpha.value * (0.35 + 0.65 * Math.max(activeArr[i], outro));
      core.labels.forEach((l) => {
        l.material.opacity = a * spaceAlpha.value;
        l.visible = l.material.opacity > 0.01;
      });
    });

    // --- Signal probe: hop between nodes of the active cluster, otherwise travel with the camera.
    hopTimer += dt;
    if (activeCluster >= 0) {
      const c = clusterData[activeCluster];
      if (hopTimer > 1.1) {
        hopTimer = 0;
        hopIndex = (hopIndex + 1 + Math.floor(Math.random() * 3)) % c.nodePos.length;
      }
      probeTarget.copy(c.nodePos[hopIndex % c.nodePos.length]);
      visit.value.copy(probe.position);
    } else if (p >= stopCount - 1.5) {
      probeTarget.copy(C0);
      visit.value.set(0, -999, 0);
    } else {
      tmp.copy(camTgt);
      probeTarget.copy(tmp);
      visit.value.set(0, -999, 0);
    }
    probePos.lerp(probeTarget, 1 - Math.exp(-4 * dt));
    probe.position.copy(probePos);
    const probeA = THREE.MathUtils.smoothstep(p, 2.1, 2.7);
    probe.material.opacity = probeA;
    trailPos.copyWithin(3, 0, (TRAIL - 1) * 3);
    trailPos.set(probePos.toArray(), 0);
    for (let i = 0; i < TRAIL; i++) {
      const f = 1 - i / TRAIL;
      trailCol.set([0.55 * f, 0.85 * f, 1.0 * f], i * 3);
    }
    trailGeo.attributes.position.needsUpdate = true;
    trailGeo.attributes.color.needsUpdate = true;
    trailMat.opacity = probeA;

    composer.render();
  };
  raf = requestAnimationFrame(frame);

  /* =========================== Picking =========================== */
  const raycaster = new THREE.Raycaster();
  raycaster.params.Points = { threshold: 0.45 };
  const ndc = new THREE.Vector2();
  const nodesObj = scene.children.find((o) => o.userData.kind === "nodes")!;

  return {
    setProgress(v) {
      progressTarget = v;
    },
    hover(x, y) {
      pointer.set((x / viewW) * 2 - 1, -((y / viewH) * 2 - 1));
      if (spaceAlpha.value < 0.5) return null;
      ndc.set((x / viewW) * 2 - 1, -(y / viewH) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const coreHit = raycaster.intersectObjects(cores.map((c) => c.mesh), false)[0];
      if (coreHit) {
        const u = coreHit.object.userData;
        return { label: u.label, color: u.color, stop: u.stop };
      }
      const nodeHit = raycaster.intersectObject(nodesObj, false).find((h) => h.distance < 60);
      if (nodeHit && nodeHit.index !== undefined) {
        const np = nodePoints[nodeHit.index];
        const c = clusterData[np.cluster];
        return { label: `${np.label} · ${c.title}`, color: c.color, stop: c.stopIndex };
      }
      return null;
    },
    dispose() {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      img.onload = null;
      scene.traverse((o) => {
        const obj = o as THREE.Mesh;
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        mats.forEach((m) => {
          (m as THREE.SpriteMaterial).map?.dispose();
          m.dispose();
        });
      });
      rt.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
}
