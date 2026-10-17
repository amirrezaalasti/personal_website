import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

/**
 * Procedural night-time tower for the CV Tower page.
 * Floors start as a dashed blueprint and are "constructed" as the elevator (scroll progress) reaches them.
 */

export type SceneLevelSpec = {
  stopIndex: number;
  color: string;
  code: string;
  year: string;
  underConstruction?: boolean;
};

export type TowerSceneConfig = {
  levels: SceneLevelSpec[]; // bottom → top
  foundation: { stopIndex: number; color: string; pillars: string[] };
  lobbyStop: number;
  roofStop: number;
  reducedMotion: boolean;
};

export type TowerSceneHandle = {
  /** Continuous elevator position in stop units (0 = lobby). */
  setProgress(p: number): void;
  /** Pointer in canvas pixels; returns the stop under the pointer, if any. */
  hover(x: number, y: number): number | null;
  /** Begin the intro camera dolly (after the elevator doors open). */
  start(): void;
  dispose(): void;
};

const FLOOR_H = 2.4;
const FOG_COLOR = new THREE.Color("#050814");
const BLUEPRINT = new THREE.Color("#3b82f6");
const UNDER_CONSTRUCTION_MAX = 0.42;

const GLSL_HASH = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;

const GLSL_FOG = /* glsl */ `
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  float fogFactor(float depth) { return 1.0 - exp(-uFogDensity * uFogDensity * depth * depth); }
`;

function clamp01(v: number) {
  return Math.min(1, Math.max(0, v));
}

function smooth(t: number) {
  return t * t * (3 - 2 * t);
}

function damp(current: number, target: number, lambda: number, dt: number) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function makeLabel(code: string, sub: string, color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 192;
  const g = canvas.getContext("2d")!;
  g.font = "800 104px Inter, system-ui, sans-serif";
  g.fillStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 18;
  g.fillText(code, 12, 112);
  g.shadowBlur = 0;
  g.font = "600 44px Inter, system-ui, sans-serif";
  g.fillStyle = "rgba(226,232,240,0.85)";
  g.fillText(sub, 14, 172);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.5 });
  const sprite = new THREE.Sprite(mat);
  sprite.center.set(0, 0.5);
  sprite.scale.set(2.6, 0.975, 1);
  return sprite;
}

function makeTextSprite(text: string, color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const g = canvas.getContext("2d")!;
  g.font = "700 46px Inter, system-ui, sans-serif";
  g.textAlign = "center";
  g.fillStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 14;
  g.fillText(text, 256, 62);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.2, 0.6, 1);
  return sprite;
}

function makeGlowSprite(color: string, size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.25, color);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const s = new THREE.Sprite(mat);
  s.scale.setScalar(size);
  return s;
}

/** Lattice line geometry for a crane segment along +Y (vertical) or +X (horizontal). */
function latticeGeometry(length: number, size: number, axis: "x" | "y", step = 0.6) {
  const pts: number[] = [];
  const h = size / 2;
  const corners: [number, number][] = [
    [-h, -h],
    [h, -h],
    [h, h],
    [-h, h],
  ];
  const v = (along: number, a: number, b: number) =>
    axis === "y" ? [a, along, b] : [along, a, b];
  for (const [a, b] of corners) pts.push(...v(0, a, b), ...v(length, a, b));
  for (let t = 0; t < length; t += step) {
    const t2 = Math.min(length, t + step);
    for (let c = 0; c < 4; c++) {
      const [a1, b1] = corners[c];
      const [a2, b2] = corners[(c + 1) % 4];
      pts.push(...v(t, a1, b1), ...v(t, a2, b2));
      pts.push(...v(t, a1, b1), ...v(t2, a2, b2));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

type Level = {
  spec: SceneLevelSpec;
  group: THREE.Group;
  glass: THREE.ShaderMaterial;
  glassMesh: THREE.Mesh;
  core: THREE.Mesh;
  dashed: THREE.LineDashedMaterial;
  solid: THREE.LineBasicMaterial;
  slab: THREE.Mesh;
  label: THREE.Sprite;
  active: number;
  hover: number;
};

export function createTowerScene(canvas: HTMLCanvasElement, config: TowerSceneConfig): TowerSceneHandle {
  const isSmall = window.innerWidth < 768;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isSmall ? 1.5 : 1.75));
  renderer.setClearColor(FOG_COLOR, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(FOG_COLOR, 0.013);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);

  const fogUniforms = {
    uFogColor: { value: FOG_COLOR },
    uFogDensity: { value: 0.013 },
  };
  const timeUniform = { value: 0 };

  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(d: T) => {
    disposables.push(d);
    return d;
  };

  const levelCount = config.levels.length;
  const topY = levelCount * FLOOR_H;

  /* ---------------- Ground grid ---------------- */
  const groundMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { ...fogUniforms, uTime: timeUniform },
      vertexShader: /* glsl */ `
        varying vec3 vW; varying float vDepth;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vec4 mv = viewMatrix * w;
          vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL_FOG}
        uniform float uTime;
        varying vec3 vW; varying float vDepth;
        float grid(vec2 p, float s) {
          vec2 q = p / s;
          vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q);
          return 1.0 - min(min(g.x, g.y), 1.0);
        }
        void main() {
          float d = length(vW.xz);
          float fade = exp(-d * 0.02);
          float g1 = grid(vW.xz, 1.0) * 0.18;
          float g2 = grid(vW.xz, 6.0) * 0.55;
          float pulse = smoothstep(1.2, 0.0, abs(d - mod(uTime * 6.0, 90.0))) * 0.5 * exp(-d * 0.03);
          vec3 line = vec3(0.18, 0.4, 1.0);
          vec3 col = vec3(0.01, 0.016, 0.04) + line * (g1 + g2 + pulse) * fade;
          col += vec3(0.2, 0.4, 1.0) * exp(-d * 0.32) * 0.25;
          float a = clamp(0.62 * fade + (g1 + g2) * fade, 0.0, 0.92);
          col = mix(col, uFogColor, fogFactor(vDepth));
          gl_FragColor = vec4(col, a);
        }`,
    })
  );
  const ground = new THREE.Mesh(track(new THREE.PlaneGeometry(600, 600)), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.renderOrder = -1;
  scene.add(ground);

  /* ---------------- City around the tower ---------------- */
  const cityCount = isSmall ? 160 : 280;
  const cityGeo = track(new THREE.BoxGeometry(1, 1, 1));
  cityGeo.translate(0, 0.5, 0);
  const cityMat = track(
    new THREE.ShaderMaterial({
      uniforms: { ...fogUniforms },
      vertexShader: /* glsl */ `
        varying vec3 vW; varying vec3 vN; varying float vDepth;
        void main() {
          vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vW = w.xyz; vN = normal;
          vec4 mv = viewMatrix * w;
          vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL_HASH}
        ${GLSL_FOG}
        varying vec3 vW; varying vec3 vN; varying float vDepth;
        void main() {
          float side = step(abs(vN.y), 0.5);
          float u = abs(vN.x) > 0.5 ? vW.z : vW.x;
          vec2 g = vec2(u / 0.7, vW.y / 0.9);
          vec2 id = floor(g); vec2 f = fract(g);
          float win = step(0.2, f.x) * step(f.x, 0.8) * step(0.25, f.y) * step(f.y, 0.75) * side;
          float r = hash(id + vN.xz * 13.0 + floor(vW.xz / 7.0));
          float lit = step(0.8, r);
          vec3 wc = mix(vec3(1.0, 0.72, 0.4), vec3(0.5, 0.68, 1.0), step(0.55, hash(id * 1.7)));
          vec3 col = vec3(0.018, 0.026, 0.055) + wc * win * lit * 0.6;
          col += vec3(0.08, 0.16, 0.4) * (1.0 - side) * 0.35;
          col = mix(col, uFogColor, fogFactor(vDepth));
          gl_FragColor = vec4(col, 1.0);
        }`,
    })
  );
  const city = new THREE.InstancedMesh(cityGeo, cityMat, cityCount);
  {
    const m = new THREE.Matrix4();
    let rng = 7;
    const rand = () => {
      rng = (rng * 16807) % 2147483647;
      return (rng - 1) / 2147483646;
    };
    let placed = 0;
    while (placed < cityCount) {
      const ang = rand() * Math.PI * 2;
      const r = 15 + Math.pow(rand(), 0.8) * 85;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      const w = 2 + rand() * 3.5;
      const d = 2 + rand() * 3.5;
      const h = 1.2 + rand() * 5 + (r > 32 ? rand() * rand() * 16 : 0);
      m.makeScale(w, h, d);
      m.setPosition(x, 0, z);
      city.setMatrixAt(placed++, m);
    }
  }
  scene.add(city);

  /* ---------------- Tower levels ---------------- */
  const glassVertex = /* glsl */ `
    varying vec3 vLocal; varying vec3 vObjN; varying vec3 vN; varying vec3 vView; varying float vDepth;
    void main() {
      vLocal = position;
      vObjN = normal;
      vN = normalize(normalMatrix * normal);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vView = normalize(-mv.xyz);
      vDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`;
  const glassFragment = /* glsl */ `
    ${GLSL_HASH}
    ${GLSL_FOG}
    uniform vec3 uColor;
    uniform float uBuilt, uActive, uHover, uTime, uSeed, uH, uBandOn;
    varying vec3 vLocal; varying vec3 vObjN; varying vec3 vN; varying vec3 vView; varying float vDepth;
    void main() {
      float yN = (vLocal.y + uH * 0.5) / uH;
      if (yN > uBuilt + 0.002) discard;
      vec3 an = abs(vObjN);
      float side = step(an.y, 0.5);
      float u = an.x > 0.5 ? vLocal.z : vLocal.x;
      float faceId = an.x > 0.5 ? (vObjN.x > 0.0 ? 1.0 : 2.0) : (vObjN.z > 0.0 ? 3.0 : 4.0);
      vec2 g = vec2(u / 0.55, yN * 2.0);
      vec2 id = floor(g); vec2 f = fract(g);
      float win = step(0.12, f.x) * step(f.x, 0.88) * step(0.18, f.y) * step(f.y, 0.82) * side;
      float r = hash(id + vec2(faceId * 17.0, uSeed));
      float flick = step(0.5, hash(id + floor(uTime * 0.3 + r * 10.0)));
      float lit = step(mix(0.6, 0.08, uActive), r);
      lit = max(lit, step(0.9, r) * flick);
      float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vView))), 2.5);
      float band = uBandOn * step(0.001, uBuilt) * (1.0 - step(0.995, uBuilt)) * smoothstep(0.05, 0.0, abs(yN - uBuilt));
      float scan = smoothstep(0.03, 0.0, abs(yN - fract(uTime * 0.35))) * uActive * 0.6;
      vec3 col = uColor * (0.035 + 0.07 * uActive)
               + uColor * win * lit * (0.28 + 0.5 * uActive + 0.35 * uHover)
               + uColor * fres * (0.18 + 0.22 * uActive + 0.25 * uHover)
               + uColor * scan * side * 0.5
               + mix(uColor, vec3(1.0), 0.5) * band * 0.9;
      col *= 1.0 - fogFactor(vDepth);
      gl_FragColor = vec4(col, 1.0);
    }`;

  const levels: Level[] = config.levels.map((spec, i) => {
    const group = new THREE.Group();
    const isPH = Boolean(spec.underConstruction);
    const w = isPH ? 3.7 : 5.4 - i * 0.17;
    const d = w * 0.78;
    group.position.y = i * FLOOR_H;
    group.rotation.y = i * 0.11;

    const boxGeo = track(new THREE.BoxGeometry(w, FLOOR_H - 0.14, d));
    const glass = track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          ...fogUniforms,
          uTime: timeUniform,
          uColor: { value: new THREE.Color(spec.color) },
          uBuilt: { value: 0 },
          uActive: { value: 0 },
          uHover: { value: 0 },
          uSeed: { value: i * 3.17 },
          uBandOn: { value: isPH ? 0 : 1 },
          uH: { value: FLOOR_H - 0.14 },
        },
        vertexShader: glassVertex,
        fragmentShader: glassFragment,
      })
    );
    const glassMesh = new THREE.Mesh(boxGeo, glass);
    glassMesh.position.y = FLOOR_H / 2 + 0.07;
    glassMesh.userData.stopIndex = spec.stopIndex;
    group.add(glassMesh);

    // Dark opaque core so lit windows read as a real building, not a hologram.
    const coreGeo = track(new THREE.BoxGeometry(w - 0.12, FLOOR_H - 0.16, d - 0.12));
    coreGeo.translate(0, (FLOOR_H - 0.16) / 2, 0);
    const core = new THREE.Mesh(coreGeo, track(new THREE.MeshBasicMaterial({ color: "#04070f" })));
    core.position.y = 0.08;
    core.scale.y = 0.0001;
    group.add(core);

    const edges = track(new THREE.EdgesGeometry(boxGeo));
    const dashed = track(
      new THREE.LineDashedMaterial({
        color: BLUEPRINT,
        dashSize: 0.22,
        gapSize: 0.14,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      })
    );
    const dashedLines = new THREE.LineSegments(edges, dashed);
    dashedLines.computeLineDistances();
    dashedLines.position.copy(glassMesh.position);
    group.add(dashedLines);

    const solid = track(
      new THREE.LineBasicMaterial({ color: spec.color, transparent: true, opacity: 0, depthWrite: false })
    );
    const solidLines = new THREE.LineSegments(edges, solid);
    solidLines.position.copy(glassMesh.position);
    group.add(solidLines);

    const slabGeo = track(new THREE.BoxGeometry(w + 0.3, 0.12, d + 0.3));
    const slab = new THREE.Mesh(slabGeo, track(new THREE.MeshBasicMaterial({ color: "#0b1226" })));
    slab.position.y = 0.06;
    slab.visible = false;
    group.add(slab);
    const slabEdges = new THREE.LineSegments(track(new THREE.EdgesGeometry(slabGeo)), solid);
    slabEdges.position.copy(slab.position);
    group.add(slabEdges);

    const label = makeLabel(spec.code, spec.year, spec.color);
    track(label.material);
    track(label.material.map!);
    label.position.set(w / 2 + 0.55, FLOOR_H * 0.55, d / 2 + 0.3);
    group.add(label);

    scene.add(group);
    return {
      spec,
      group,
      glass,
      glassMesh,
      core,
      dashed,
      solid,
      slab,
      label,
      active: 0,
      hover: 0,
    };
  });

  /* ---------------- Foundation: one pillar per skill group ---------------- */
  const foundation = new THREE.Group();
  const fDepth = 2.6;
  foundation.position.y = -fDepth - 0.05;
  const fBoxGeo = track(new THREE.BoxGeometry(6.4, fDepth, 5.1));
  const fEdges = track(new THREE.EdgesGeometry(fBoxGeo));
  const fDashed = track(
    new THREE.LineDashedMaterial({ color: BLUEPRINT, dashSize: 0.22, gapSize: 0.14, transparent: true, opacity: 0.8 })
  );
  const fDashedLines = new THREE.LineSegments(fEdges, fDashed);
  fDashedLines.computeLineDistances();
  fDashedLines.position.y = fDepth / 2;
  foundation.add(fDashedLines);
  const fSolid = track(
    new THREE.LineBasicMaterial({ color: config.foundation.color, transparent: true, opacity: 0 })
  );
  const fSolidLines = new THREE.LineSegments(fEdges, fSolid);
  fSolidLines.position.y = fDepth / 2;
  foundation.add(fSolidLines);
  const fPick = new THREE.Mesh(fBoxGeo, track(new THREE.MeshBasicMaterial({ visible: false })));
  fPick.position.y = fDepth / 2;
  fPick.userData.stopIndex = config.foundation.stopIndex;
  foundation.add(fPick);

  const pillarMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        ...fogUniforms,
        uTime: timeUniform,
        uColor: { value: new THREE.Color(config.foundation.color) },
        uOn: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying float vDepth; varying vec3 vN; varying vec3 vView;
        void main() {
          vUv = uv;
          vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vView = normalize(-mv.xyz);
          vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL_FOG}
        uniform vec3 uColor; uniform float uTime; uniform float uOn;
        varying vec2 vUv; varying float vDepth; varying vec3 vN; varying vec3 vView;
        void main() {
          float s = fract(vUv.y * 3.0 - uTime * 0.7);
          float flow = smoothstep(0.0, 0.12, s) * smoothstep(0.55, 0.12, s);
          float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vView))), 1.5);
          vec3 col = uColor * (0.06 + uOn * (0.14 + flow * 0.5) + fres * 0.3 * (0.3 + uOn));
          col *= 1.0 - fogFactor(vDepth);
          gl_FragColor = vec4(col, 1.0);
        }`,
    })
  );
  const pillarGeo = track(new THREE.CylinderGeometry(0.3, 0.3, fDepth - 0.2, 24, 1, true));
  const pillarLabels: THREE.Sprite[] = [];
  config.foundation.pillars.forEach((name, i) => {
    const a = (i / config.foundation.pillars.length) * Math.PI * 2 + 0.3;
    const x = Math.cos(a) * 1.9;
    const z = Math.sin(a) * 1.5;
    const p = new THREE.Mesh(pillarGeo, pillarMat);
    p.position.set(x, fDepth / 2, z);
    foundation.add(p);
    const lbl = makeTextSprite(name, "#fed7aa");
    track(lbl.material);
    track(lbl.material.map!);
    lbl.position.set(x * 2.1, fDepth * 0.12 + (i % 2) * 0.9, z * 2.1);
    foundation.add(lbl);
    pillarLabels.push(lbl);
  });
  scene.add(foundation);

  /* ---------------- Tower crane (the penthouse is still being built) ---------------- */
  const crane = new THREE.Group();
  const craneMat = track(new THREE.LineBasicMaterial({ color: "#d97706", transparent: true, opacity: 0.6, depthWrite: false }));
  const mastH = topY + 4.5;
  const mast = new THREE.LineSegments(track(latticeGeometry(mastH, 0.55, "y", 0.7)), craneMat);
  crane.add(mast);
  const slew = new THREE.Group();
  slew.position.y = mastH;
  crane.add(slew);
  const jib = new THREE.LineSegments(track(latticeGeometry(11, 0.45, "x", 0.7)), craneMat);
  slew.add(jib);
  const counterJib = new THREE.LineSegments(track(latticeGeometry(3.6, 0.45, "x", 0.7)), craneMat);
  counterJib.rotation.y = Math.PI;
  slew.add(counterJib);
  const cable = new THREE.LineSegments(
    track(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -4.2, 0)])),
    craneMat
  );
  cable.position.x = 6.2;
  slew.add(cable);
  const loadGeo = track(new THREE.BoxGeometry(2.2, 0.14, 1.6));
  const load = new THREE.LineSegments(track(new THREE.EdgesGeometry(loadGeo)), craneMat);
  load.position.set(6.2, -4.3, 0);
  slew.add(load);
  const tipLight = makeGlowSprite("rgba(255,60,60,0.9)", 1.1);
  track(tipLight.material);
  track(tipLight.material.map!);
  tipLight.position.set(11, 0.3, 0);
  slew.add(tipLight);
  const mastLight = makeGlowSprite("rgba(255,60,60,0.9)", 1.3);
  track(mastLight.material);
  track(mastLight.material.map!);
  mastLight.position.y = 0.6;
  slew.add(mastLight);
  crane.position.set(-4.2, 0, -2.6);
  scene.add(crane);

  /* ---------------- Rooftop beacon ---------------- */
  const beaconMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uOn: { value: 0 }, uTime: timeUniform },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uOn; uniform float uTime; varying vec2 vUv;
        void main() {
          float a = pow(1.0 - vUv.y, 2.2) * uOn * (0.75 + 0.25 * sin(uTime * 2.0));
          gl_FragColor = vec4(vec3(0.75, 0.6, 1.0) * a * 0.22, 1.0);
        }`,
    })
  );
  const beacon = new THREE.Mesh(track(new THREE.CylinderGeometry(1.4, 0.35, 46, 32, 1, true)), beaconMat);
  beacon.position.y = topY + 23;
  scene.add(beacon);

  /* ---------------- Rising data motes ---------------- */
  const moteCount = isSmall ? 260 : 520;
  const motePos = new Float32Array(moteCount * 3);
  const moteSpeed = new Float32Array(moteCount);
  const moteSize = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 3.5 + Math.random() * 11;
    motePos[i * 3] = Math.cos(a) * r;
    motePos[i * 3 + 1] = Math.random() * 34;
    motePos[i * 3 + 2] = Math.sin(a) * r;
    moteSpeed[i] = 0.25 + Math.random() * 0.8;
    moteSize[i] = 0.6 + Math.random() * 1.6;
  }
  const moteGeo = track(new THREE.BufferGeometry());
  moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute("aSpeed", new THREE.BufferAttribute(moteSpeed, 1));
  moteGeo.setAttribute("aSize", new THREE.BufferAttribute(moteSize, 1));
  const moteMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: timeUniform, uPx: { value: renderer.getPixelRatio() } },
      vertexShader: /* glsl */ `
        uniform float uTime; uniform float uPx;
        attribute float aSpeed; attribute float aSize;
        varying float vA;
        void main() {
          vec3 p = position;
          p.y = mod(p.y + uTime * aSpeed, 34.0) - 4.0;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = aSize * uPx * (24.0 / -mv.z);
          vA = smoothstep(-4.0, 0.5, p.y) * (1.0 - smoothstep(22.0, 30.0, p.y));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d) * vA;
          gl_FragColor = vec4(vec3(0.55, 0.75, 1.0) * a * 0.8, 1.0);
        }`,
    })
  );
  scene.add(new THREE.Points(moteGeo, moteMat));

  /* ---------------- Post-processing ---------------- */
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: isSmall ? 0 : 4,
  });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.75, 0.5, 0.3);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* ---------------- Camera choreography ---------------- */
  const stopCount = config.roofStop + 1;
  const levelByStop = new Map<number, number>();
  config.levels.forEach((l, i) => levelByStop.set(l.stopIndex, i));

  const viewForStop = (i: number) => {
    if (i === config.lobbyStop) return { ty: topY * 0.46, dist: 36, off: 7, theta: 0.5 };
    if (i === config.foundation.stopIndex) return { ty: -1.4, dist: 15, off: 0.9, theta: 0.9 };
    if (i === config.roofStop) return { ty: topY + 1.5, dist: 23, off: 10, theta: 0.9 + i * 0.5 };
    const li = levelByStop.get(i) ?? 0;
    return { ty: li * FLOOR_H + FLOOR_H * 0.5, dist: 17, off: 2.6, theta: 0.9 + i * 0.5 };
  };
  const views = Array.from({ length: stopCount }, (_, i) => viewForStop(i));

  let progressTarget = 0;
  let progress = 0;
  let introT = config.reducedMotion ? 1 : 0;
  let introRunning = false;
  const pointer = new THREE.Vector2(0, 0);
  const pointerDamped = new THREE.Vector2(0, 0);
  let hoveredStop: number | null = null;
  let aspectScale = 1;

  const resize = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    if (w >= 1024) camera.setViewOffset(w, h, -w * 0.17, 0, w, h);
    else if (w < 768) camera.setViewOffset(w, h, 0, h * 0.2, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    aspectScale = camera.aspect < 1 ? 1.55 : camera.aspect < 1.3 ? 1.2 : 1;
  };
  resize();
  window.addEventListener("resize", resize);

  const raycaster = new THREE.Raycaster();
  const pickables: THREE.Object3D[] = [...levels.map((l) => l.glassMesh), fPick];
  const ndc = new THREE.Vector2();

  const tmpTarget = new THREE.Vector3();
  const timer = new THREE.Timer();
  let raf = 0;

  const frame = () => {
    raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.05);
    if (!config.reducedMotion) timeUniform.value += dt;

    progress = config.reducedMotion ? progressTarget : damp(progress, progressTarget, 5, dt);
    if (introRunning && introT < 1) introT = Math.min(1, introT + dt / 2.6);
    pointerDamped.x = damp(pointerDamped.x, pointer.x, 3, dt);
    pointerDamped.y = damp(pointerDamped.y, pointer.y, 3, dt);

    // Elevator easing: hold near each stop, move between them.
    const p = THREE.MathUtils.clamp(progress, 0, stopCount - 1);
    const i0 = Math.floor(p);
    const i1 = Math.min(stopCount - 1, i0 + 1);
    const t = smooth(p - i0);
    const v0 = views[i0];
    const v1 = views[i1];
    const ty = THREE.MathUtils.lerp(v0.ty, v1.ty, t);
    const introEase = 1 - Math.pow(1 - introT, 3);
    const dist = THREE.MathUtils.lerp(v0.dist, v1.dist, t) * aspectScale * (1 + (1 - introEase) * 0.9);
    const off = THREE.MathUtils.lerp(v0.off, v1.off, t) + (1 - introEase) * 6;
    const drift = config.reducedMotion ? 0 : timeUniform.value * 0.025;
    const theta = THREE.MathUtils.lerp(v0.theta, v1.theta, t) + drift + pointerDamped.x * 0.18 - (1 - introEase) * 0.8;

    tmpTarget.set(0, ty, 0);
    camera.position.set(
      Math.sin(theta) * dist,
      ty + off + pointerDamped.y * 0.8,
      Math.cos(theta) * dist
    );
    camera.lookAt(tmpTarget);

    // Floors: blueprint → built, active floor lights up.
    const roofProx = clamp01(1 - Math.abs(progress - config.roofStop));
    levels.forEach((lvl) => {
      const s = lvl.spec.stopIndex;
      let built = clamp01(progress - s + 1);
      if (lvl.spec.underConstruction) built = Math.min(built, UNDER_CONSTRUCTION_MAX);
      const near = clamp01(1 - Math.abs(progress - s));
      lvl.active = Math.max(near, roofProx * 0.55);
      lvl.hover = damp(lvl.hover, hoveredStop === s ? 1 : 0, 8, dt);
      lvl.glass.uniforms.uBuilt.value = built;
      lvl.glass.uniforms.uActive.value = lvl.active;
      lvl.glass.uniforms.uHover.value = lvl.hover;
      lvl.core.scale.y = Math.max(0.0001, built);
      lvl.slab.visible = built > 0.01;
      lvl.dashed.opacity = lvl.spec.underConstruction ? 0.95 : 0.85 * (1 - built) + 0.06;
      lvl.solid.opacity = built * (0.3 + 0.7 * Math.max(lvl.active, lvl.hover));
      lvl.label.material.opacity = 0.25 + 0.75 * Math.max(lvl.active, lvl.hover * 0.8);
    });

    const fBuilt = clamp01(progress - config.foundation.stopIndex + 1);
    const fNear = clamp01(1 - Math.abs(progress - config.foundation.stopIndex));
    pillarMat.uniforms.uOn.value = Math.max(fBuilt * 0.45, fNear);
    fDashed.opacity = 0.8 * (1 - fBuilt) + 0.08;
    fSolid.opacity = fBuilt * (0.3 + 0.7 * fNear);
    pillarLabels.forEach((l) => (l.material.opacity = fNear * 0.85));

    beaconMat.uniforms.uOn.value = roofProx;
    // Fade the crane when the orbiting camera swings close to it, so it never blocks the view.
    const craneDist = Math.hypot(camera.position.x - crane.position.x, camera.position.z - crane.position.z);
    craneMat.opacity = THREE.MathUtils.clamp((craneDist - 4) / 9, 0.06, 0.6);
    if (!config.reducedMotion) {
      slew.rotation.y = Math.sin(timeUniform.value * 0.12) * 0.9 + 0.6;
      const blink = Math.sin(timeUniform.value * 3.2) > 0.2 ? 1 : 0.15;
      tipLight.material.opacity = blink;
      mastLight.material.opacity = 1.15 - blink;
    }

    composer.render();
  };
  raf = requestAnimationFrame(frame);

  return {
    setProgress(p: number) {
      progressTarget = p;
    },
    hover(x: number, y: number) {
      const w = canvas.clientWidth || 1;
      const h = canvas.clientHeight || 1;
      pointer.set((x / w) * 2 - 1, -((y / h) * 2 - 1));
      ndc.set((x / w) * 2 - 1, -(y / h) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObjects(pickables, false)[0];
      hoveredStop = hit ? (hit.object.userData.stopIndex as number) : null;
      return hoveredStop;
    },
    start() {
      introRunning = true;
    },
    dispose() {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      disposables.forEach((d) => d.dispose());
      target.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
}
