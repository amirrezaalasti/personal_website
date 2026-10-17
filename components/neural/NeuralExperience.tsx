"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowDown, Download, ExternalLink, Github, GraduationCap, Linkedin, Mail, Menu, X } from "lucide-react";
import {
  latentClusters,
  latentProfile as profile,
  latentPublications as publications,
  latentStops as stops,
  networkInputs,
  trajectory,
  type LatentStop,
} from "@/lib/latent";
import { assetUrl } from "@/lib/assetUrl";
import type { NeuralSceneHandle } from "./neuralScene";

const LAST = stops.length - 1;

const railLabel = (s: LatentStop) =>
  s.kind === "face" ? "Face" : s.kind === "eye" ? "Eye" : s.kind === "network" ? "Network" : s.kind === "outro" ? "Contact" : s.title;

const navLinks = [
  { label: "About", href: "/about" },
  { label: "Projects", href: "/projects" },
  { label: "News", href: "/news" },
  { label: "Overview", href: "/overview" },
];

export default function NeuralExperience() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<(HTMLElement | null)[]>([]);
  const sceneRef = useRef<NeuralSceneHandle | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const lastProgress = useRef(0);
  const hoverStopRef = useRef<number | null>(null);

  const [active, setActive] = useState(0);
  const [visited, setVisited] = useState(0);
  const [webglFailed, setWebglFailed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  /* ---------- Scene ---------- */
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setReducedMotion(reduced);
    let disposed = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    import("./neuralScene")
      .then(({ createNeuralScene }) => {
        if (disposed) return;
        sceneRef.current = createNeuralScene(canvas, {
          photoUrl: assetUrl("/images/character_portrait.png"),
          stopCount: stops.length,
          clusters: latentClusters.map((c) => ({
            stopIndex: stops.indexOf(c),
            title: c.title,
            short: c.short ?? c.title,
            color: c.color,
            frontier: c.kind === "frontier",
            nodes: c.nodes ?? [],
          })),
          inputs: networkInputs,
          reducedMotion: reduced,
        });
        sceneRef.current.setProgress(lastProgress.current);
      })
      .catch(() => setWebglFailed(true));
    return () => {
      disposed = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  /* ---------- Scroll → journey progress ---------- */
  const computeProgress = useCallback(() => {
    const scroller = scrollerRef.current;
    const sections = sectionRefs.current;
    if (!scroller || sections.some((s) => !s)) return 0;
    const mid = scroller.scrollTop + scroller.clientHeight / 2;
    const centers = sections.map((el) => el!.offsetTop + el!.offsetHeight / 2);
    if (mid <= centers[0]) return 0;
    if (mid >= centers[LAST]) return LAST;
    let i = 0;
    while (i < LAST - 1 && mid >= centers[i + 1]) i++;
    return i + (mid - centers[i]) / (centers[i + 1] - centers[i]);
  }, []);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const p = computeProgress();
        lastProgress.current = p;
        sceneRef.current?.setProgress(p);
        const idx = Math.round(p);
        setActive(idx);
        setVisited((v) => Math.max(v, idx));
      });
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    onScroll();
    return () => {
      cancelAnimationFrame(raf);
      scroller.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [computeProgress]);

  const goTo = useCallback(
    (i: number) => {
      sectionRefs.current[Math.max(0, Math.min(LAST, i))]?.scrollIntoView({
        behavior: reducedMotion ? "auto" : "smooth",
        block: "start",
      });
    },
    [reducedMotion]
  );

  /* ---------- Hover / click concepts in 3D ---------- */
  const isOverUi = (t: EventTarget | null) => t instanceof Element && Boolean(t.closest("[data-ui]"));

  const onPointerMove = (e: React.PointerEvent) => {
    const scene = sceneRef.current;
    const tip = tipRef.current;
    if (!scene || !tip) return;
    const hit = scene.hover(e.clientX, e.clientY);
    const over = hit && !isOverUi(e.target);
    hoverStopRef.current = over ? hit.stop : null;
    if (scrollerRef.current) scrollerRef.current.style.cursor = over ? "pointer" : "";
    if (over) {
      tip.textContent = hit.label;
      tip.style.setProperty("--accent", hit.color);
      tip.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 16}px)`;
      tip.style.opacity = "1";
    } else {
      tip.style.opacity = "0";
    }
  };

  const onClick = (e: React.MouseEvent) => {
    if (!isOverUi(e.target) && hoverStopRef.current !== null) goTo(hoverStopRef.current);
  };

  const current = stops[active];

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#03050d] text-slate-100">
      <canvas ref={canvasRef} aria-hidden className={`absolute inset-0 h-full w-full ${webglFailed ? "hidden" : ""}`} />
      {webglFailed && (
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_70%_20%,#1e3a8a_0%,transparent_55%),radial-gradient(ellipse_at_20%_80%,#4c1d95_0%,transparent_50%)]" />
      )}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(3,5,13,0.9)_0%,rgba(3,5,13,0.55)_40%,transparent_62%)] max-lg:bg-[linear-gradient(0deg,rgba(3,5,13,0.92)_0%,rgba(3,5,13,0.45)_45%,transparent_70%)]" />

      {/* One section per stop; scrolling drives the camera */}
      <div
        ref={scrollerRef}
        tabIndex={-1}
        onPointerMove={onPointerMove}
        onClick={onClick}
        className="absolute inset-0 overflow-y-auto overscroll-none snap-y snap-proximity outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {stops.map((stop, i) => (
          <section
            key={stop.id}
            ref={(el) => {
              sectionRefs.current[i] = el;
            }}
            aria-label={stop.title}
            className="relative flex min-h-[100svh] snap-start items-end px-4 pb-24 pt-[46svh] md:pb-10 md:pt-[30svh] lg:items-center lg:py-24 lg:pl-[5vw] lg:pr-[42vw]"
            style={{ ["--accent" as string]: stop.color }}
          >
            <motion.div
              data-ui
              initial={reducedMotion ? false : { opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ amount: 0.2 }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              className="relative w-full max-w-xl"
            >
              <StopCard stop={stop} index={i} goTo={goTo} />
            </motion.div>
          </section>
        ))}
      </div>

      <div
        ref={tipRef}
        className="pointer-events-none fixed left-0 top-0 z-30 max-w-xs rounded-full border border-[color:var(--accent)]/40 bg-slate-950/85 px-3 py-1.5 text-xs font-bold text-[color:var(--accent)] opacity-0 shadow-lg backdrop-blur transition-opacity"
      />

      {/* Header */}
      <header data-ui className="fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-3 p-4 md:p-6">
        <button
          type="button"
          onClick={() => goTo(0)}
          className="rounded-full border border-white/10 bg-slate-950/60 px-4 py-2 text-sm font-bold tracking-tight text-white backdrop-blur-md transition hover:bg-slate-900/80"
        >
          Amirreza Alasti
        </button>
        <nav className="hidden items-center gap-1 rounded-full border border-white/10 bg-slate-950/60 p-1 backdrop-blur-md md:flex">
          {navLinks.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-full px-3.5 py-1.5 text-sm font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white">
              {l.label}
            </Link>
          ))}
          <span className="mx-1 h-4 w-px bg-white/15" aria-hidden />
          <a href={assetUrl(profile.cv.en)} download className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:bg-white/10">
            <Download size={14} aria-hidden /> CV EN
          </a>
          <a href={assetUrl(profile.cv.de)} download className="rounded-full px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:bg-white/10">
            DE
          </a>
        </nav>
        <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          aria-label="Menu"
          aria-expanded={menuOpen}
          className="rounded-full border border-white/10 bg-slate-950/60 p-2.5 text-slate-200 backdrop-blur-md md:hidden"
        >
          {menuOpen ? <X size={18} /> : <Menu size={18} />}
        </button>
        {menuOpen && (
          <div className="absolute right-4 top-16 flex w-48 flex-col rounded-2xl border border-white/10 bg-slate-950/95 p-2 backdrop-blur-xl md:hidden">
            {navLinks.map((l) => (
              <Link key={l.href} href={l.href} className="rounded-xl px-3 py-2 text-sm font-semibold text-slate-200 hover:bg-white/10">
                {l.label}
              </Link>
            ))}
            <a href={assetUrl(profile.cv.en)} download className="rounded-xl px-3 py-2 text-sm font-semibold text-slate-200 hover:bg-white/10">
              CV (English)
            </a>
            <a href={assetUrl(profile.cv.de)} download className="rounded-xl px-3 py-2 text-sm font-semibold text-slate-200 hover:bg-white/10">
              Lebenslauf (Deutsch)
            </a>
          </div>
        )}
      </header>

      {/* Journey rail */}
      <nav data-ui aria-label="Jump to a section" className="fixed right-6 top-1/2 z-20 hidden -translate-y-1/2 lg:block">
        <ol className="relative flex flex-col gap-2.5">
          <span aria-hidden className="absolute bottom-2 right-[5px] top-2 w-px bg-white/10" />
          {stops.map((s, i) => {
            const isActive = i === active;
            return (
              <li key={s.id} className="relative flex justify-end">
                <button type="button" onClick={() => goTo(i)} className="group flex items-center gap-3" aria-current={isActive ? "step" : undefined}>
                  <span
                    className={`whitespace-nowrap text-xs font-semibold transition ${
                      isActive ? "text-white opacity-100" : "text-slate-400 opacity-0 group-hover:opacity-100"
                    }`}
                  >
                    {railLabel(s)}
                  </span>
                  <span
                    className="relative h-[11px] w-[11px] rounded-full border transition"
                    style={{
                      borderColor: i <= visited ? s.color : "rgba(255,255,255,0.25)",
                      background: isActive ? s.color : i <= visited ? `${s.color}55` : "transparent",
                      boxShadow: isActive ? `0 0 14px ${s.color}` : undefined,
                    }}
                  />
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Mobile progress */}
      <div aria-hidden className="fixed inset-x-4 top-[4.5rem] z-10 h-0.5 overflow-hidden rounded-full bg-white/10 md:hidden">
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${(active / LAST) * 100}%`, background: current.color }} />
      </div>

      <div
        aria-hidden
        className={`pointer-events-none fixed bottom-6 left-1/2 z-10 hidden -translate-x-1/2 transition-opacity duration-500 md:block ${
          active === 0 ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="flex flex-col items-center gap-1 text-xs font-semibold uppercase tracking-[0.25em] text-slate-300">
          Scroll to look closer
          <ArrowDown size={18} className={reducedMotion ? "" : "animate-bounce"} />
        </div>
      </div>
    </div>
  );
}

/* ====================================================================== */

const cardShell = "rounded-3xl border border-white/10 bg-slate-950/88 p-6 shadow-2xl shadow-black/40 backdrop-blur-xl md:p-8";

function Trace({ trace }: { trace: LatentStop["trace"] }) {
  const rows: [string, string][] = [
    ["thought", trace.thought],
    ["action", trace.action],
    ["observe", trace.observation],
  ];
  return (
    <div className="mb-5 rounded-2xl border border-white/5 bg-black/40 px-4 py-3 font-mono text-[11px] leading-relaxed md:text-xs">
      {rows.map(([k, v], i) => (
        <motion.div
          key={k}
          initial={{ opacity: 0, x: -6 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: false, amount: 0.8 }}
          transition={{ delay: 0.15 + i * 0.25, duration: 0.35 }}
          className="flex gap-3"
        >
          <span className="w-[4.75rem] shrink-0 whitespace-nowrap text-slate-500">› {k}</span>
          <span className={i === 1 ? "text-[color:var(--accent)]" : "text-slate-300"}>{v}</span>
        </motion.div>
      ))}
    </div>
  );
}

function Stat({ stat }: { stat?: LatentStop["stat"] }) {
  if (!stat) return null;
  return (
    <div className="mt-5 flex items-baseline gap-3 rounded-2xl border border-white/5 bg-white/[0.03] px-4 py-3">
      <span className="text-3xl font-black tabular-nums text-[color:var(--accent)] [text-shadow:0_0_24px_var(--accent)]">{stat.value}</span>
      <span className="text-sm font-medium text-slate-300">{stat.label}</span>
    </div>
  );
}

function StopCard({ stop, index, goTo }: { stop: LatentStop; index: number; goTo: (i: number) => void }) {
  if (stop.kind === "face") {
    return (
      <div className={cardShell}>
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-sky-300/80">Hello, I&apos;m</p>
        <h1 className="mt-2 text-4xl font-black tracking-tight text-white md:text-6xl">{profile.name}</h1>
        <p className="mt-3 text-lg font-semibold text-sky-200">{stop.tagline}</p>
        <p className="mt-3 text-sm leading-relaxed text-slate-300">
          Incoming Ph.D. researcher at the L3S Research Center. Scroll to look closer: into the eye, through a neural network,
          and into the space of what I know and what I enjoy working on.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-sky-500 to-violet-500 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-sky-500/25 transition hover:scale-[1.03]"
          >
            Look closer <ArrowDown size={16} aria-hidden />
          </button>
          <a
            href={assetUrl(profile.cv.en)}
            download
            className="inline-flex items-center gap-2 rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/5"
          >
            <Download size={16} aria-hidden /> CV
          </a>
          <div className="flex items-center gap-1">
            {[
              { href: profile.socials.github, icon: Github, label: "GitHub" },
              { href: profile.socials.linkedin, icon: Linkedin, label: "LinkedIn" },
              { href: profile.socials.scholar, icon: GraduationCap, label: "Google Scholar" },
            ].map(({ href, icon: Icon, label }) => (
              <a key={href} href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className="rounded-full p-2.5 text-slate-300 transition hover:bg-white/10 hover:text-white">
                <Icon size={18} />
              </a>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (stop.kind === "eye") {
    const stats = [
      { v: "1.0", l: "M.Sc. grade" },
      { v: "95.9%", l: "web-agent success" },
      { v: String(publications.length), l: "publications" },
      { v: "1st", l: "BBDC 2026" },
    ];
    return (
      <div className={cardShell}>
        <Trace trace={stop.trace} />
        <h2 className="text-2xl font-black tracking-tight text-white md:text-3xl">{stop.title}</h2>
        <p className="mt-3 text-sm leading-relaxed text-slate-300">{stop.tagline}</p>
        <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stats.map((s) => (
            <div key={s.l} className="rounded-2xl border border-white/5 bg-white/[0.03] px-3 py-3 text-center">
              <div className="text-xl font-black tabular-nums text-white">{s.v}</div>
              <div className="mt-0.5 text-[11px] font-medium leading-tight text-slate-400">{s.l}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (stop.kind === "network") {
    return (
      <div className={cardShell}>
        <Trace trace={stop.trace} />
        <h2 className="text-2xl font-black tracking-tight text-white md:text-3xl">{stop.title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">{stop.tagline}</p>
        <ol className="mt-5 space-y-2.5 border-l border-white/10 pl-4">
          {trajectory.map((t) => (
            <li key={t.label} className="relative text-sm">
              <span
                aria-hidden
                className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ${t.input ? "bg-sky-300 shadow-[0_0_8px_#7dd3fc]" : "border border-violet-300 bg-transparent"}`}
              />
              <span className="mr-2 font-mono text-xs font-bold text-sky-300">{t.year}</span>
              <span className="text-slate-200">{t.label}</span>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  if (stop.kind === "outro") {
    const contacts = [
      { label: profile.email, href: `mailto:${profile.email}`, icon: Mail },
      { label: "LinkedIn", href: profile.socials.linkedin, icon: Linkedin },
      { label: "GitHub", href: profile.socials.github, icon: Github },
      { label: "Google Scholar", href: profile.socials.scholar, icon: GraduationCap },
    ];
    return (
      <div className={cardShell}>
        <Trace trace={stop.trace} />
        <h2 className="text-2xl font-black tracking-tight text-white md:text-3xl">{stop.title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">{stop.tagline}</p>
        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          {contacts.map(({ label, href, icon: Icon }) => (
            <a
              key={href}
              href={href}
              target={href.startsWith("mailto") ? undefined : "_blank"}
              rel="noopener noreferrer"
              className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm font-semibold text-slate-100 transition hover:border-white/30 hover:bg-white/[0.08]"
            >
              <Icon size={18} className="shrink-0 text-sky-300" aria-hidden />
              <span className="truncate">{label}</span>
            </a>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <a href={assetUrl(profile.cv.en)} download className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:scale-[1.03]">
            <Download size={16} aria-hidden /> CV (English)
          </a>
          <a href={assetUrl(profile.cv.de)} download className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-white/10">
            <Download size={16} aria-hidden /> Lebenslauf (Deutsch)
          </a>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-white/10 pt-4 text-sm">
          <button type="button" onClick={() => goTo(0)} className="font-semibold text-slate-300 hover:text-white">
            ↺ Back to the face
          </button>
          {navLinks.map((l) => (
            <Link key={l.href} href={l.href} className="font-semibold text-slate-300 hover:text-white">
              {l.label}
            </Link>
          ))}
        </div>
      </div>
    );
  }

  // Concept clusters (incl. the frontier)
  const skills = (stop.nodes ?? []).filter((n) => n.kind === "skill" || n.kind === "interest");
  return (
    <div className={cardShell}>
      <Trace trace={stop.trace} />
      <div className="mb-2 flex items-center gap-2 text-xs font-bold">
        <span className="rounded-full bg-[color:var(--accent)]/15 px-2.5 py-1 font-mono text-[color:var(--accent)] ring-1 ring-[color:var(--accent)]/30">{stop.code}</span>
        {stop.kind === "frontier" && <span className="font-mono uppercase tracking-widest text-violet-300/80">still training…</span>}
      </div>
      <h2 className="text-2xl font-black leading-tight tracking-tight text-white md:text-3xl">{stop.title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-slate-300">{stop.tagline}</p>
      <Stat stat={stop.stat} />
      <ul className="mt-5 space-y-3">
        {stop.items?.map((it) => (
          <li key={it.title} className="flex gap-3">
            <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[color:var(--accent)] shadow-[0_0_8px_var(--accent)]" />
            <div className="min-w-0 text-sm">
              <div className="font-semibold leading-snug text-slate-100">{it.title}</div>
              {it.meta && <div className="mt-0.5 text-xs font-medium text-[color:var(--accent)]/90">{it.meta}</div>}
              {it.text && <p className="mt-1 line-clamp-2 leading-relaxed text-slate-400">{it.text}</p>}
              {it.links && (
                <div className="mt-1.5 flex flex-wrap gap-3">
                  {it.links.map((l) => (
                    <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-slate-300 hover:text-[color:var(--accent)]">
                      {l.label} <ExternalLink size={11} aria-hidden />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
      {skills.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-1.5 border-t border-white/10 pt-4">
          {skills.map((n) => (
            <span key={n.label} className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-slate-300">
              {n.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
