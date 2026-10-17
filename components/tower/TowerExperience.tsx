"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Github,
  GraduationCap,
  HardHat,
  Linkedin,
  Mail,
  Trophy,
} from "lucide-react";
import { towerProfile as profile, towerPublications as publications, towerStops, type TowerStop } from "@/lib/tower";
import { assetUrl } from "@/lib/assetUrl";
import type { TowerSceneHandle } from "./towerScene";

const LAST = towerStops.length - 1;

export default function TowerExperience() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<(HTMLElement | null)[]>([]);
  const sceneRef = useRef<TowerSceneHandle | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const lastProgress = useRef(0);
  const hoverStopRef = useRef<number | null>(null);

  const [active, setActive] = useState(0);
  const [direction, setDirection] = useState<"up" | "down">("up");
  const [doorsOpen, setDoorsOpen] = useState(false);
  const [showDoors, setShowDoors] = useState(true);
  const [webglFailed, setWebglFailed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  /* ---------- Scene ---------- */
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setReducedMotion(reduced);
    if (reduced) {
      setDoorsOpen(true);
      setShowDoors(false);
    }

    let disposed = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    import("./towerScene")
      .then(({ createTowerScene }) => {
        if (disposed) return;
        const levels = towerStops
          .map((s, i) => ({ s, i }))
          .filter(({ s }) => s.kind === "floor" || s.kind === "penthouse")
          .map(({ s, i }) => ({
            stopIndex: i,
            color: s.color,
            code: s.code,
            year: s.year,
            underConstruction: s.kind === "penthouse",
          }));
        const foundationIndex = towerStops.findIndex((s) => s.kind === "foundation");
        sceneRef.current = createTowerScene(canvas, {
          levels,
          foundation: {
            stopIndex: foundationIndex,
            color: towerStops[foundationIndex].color,
            pillars: profile.skillGroups.map((g) => g.group),
          },
          lobbyStop: 0,
          roofStop: LAST,
          reducedMotion: reduced,
        });
        sceneRef.current.setProgress(lastProgress.current);
        if (reduced) sceneRef.current.start();
      })
      .catch(() => setWebglFailed(true));

    return () => {
      disposed = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  /* ---------- Scroll → elevator position ---------- */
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
        if (Math.abs(p - lastProgress.current) > 0.002) {
          setDirection(p > lastProgress.current ? "up" : "down");
        }
        lastProgress.current = p;
        sceneRef.current?.setProgress(p);
        setActive(Math.round(p));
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
      const target = sectionRefs.current[Math.max(0, Math.min(LAST, i))];
      target?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
    },
    [reducedMotion]
  );

  /* ---------- Doors ---------- */
  const openDoors = useCallback(() => {
    if (doorsOpen) return;
    setDoorsOpen(true);
    sceneRef.current?.start();
    scrollerRef.current?.focus({ preventScroll: true });
  }, [doorsOpen]);

  useEffect(() => {
    if (!showDoors) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " " || e.key === "Escape") {
        e.preventDefault();
        openDoors();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showDoors, openDoors]);

  /* ---------- Pointer: hover / click floors in 3D ---------- */
  const isOverUi = (target: EventTarget | null) =>
    target instanceof Element && Boolean(target.closest("[data-ui]"));

  const onPointerMove = (e: React.PointerEvent) => {
    const scene = sceneRef.current;
    const tip = tipRef.current;
    if (!scene || !tip) return;
    const hit = scene.hover(e.clientX, e.clientY);
    const over = hit !== null && !isOverUi(e.target);
    hoverStopRef.current = over ? hit : null;
    const scroller = scrollerRef.current;
    if (scroller) scroller.style.cursor = over ? "pointer" : "";
    if (over && hit !== null) {
      const stop = towerStops[hit];
      tip.textContent = `${stop.code} · ${stop.kind === "foundation" ? "Skills" : stop.org ?? stop.title}`;
      tip.style.setProperty("--accent", stop.color);
      tip.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 16}px)`;
      tip.style.opacity = "1";
    } else {
      tip.style.opacity = "0";
    }
  };

  const onClick = (e: React.MouseEvent) => {
    if (isOverUi(e.target)) return;
    if (hoverStopRef.current !== null) goTo(hoverStopRef.current);
  };

  const current = towerStops[active];

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#050814] text-slate-100">
      <canvas
        ref={canvasRef}
        aria-hidden
        className={`absolute inset-0 h-full w-full ${webglFailed ? "hidden" : ""}`}
      />
      {webglFailed && (
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_70%_20%,#1e3a8a_0%,transparent_55%),radial-gradient(ellipse_at_20%_80%,#4c1d95_0%,transparent_50%)]" />
      )}
      {/* Vignette keeps cards legible over the bright tower */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(5,8,20,0.82)_0%,rgba(5,8,20,0.35)_38%,transparent_60%)] max-lg:bg-[linear-gradient(0deg,rgba(5,8,20,0.9)_0%,rgba(5,8,20,0.4)_45%,transparent_70%)]" />

      {/* Scrollable shaft: one section per stop */}
      <div
        ref={scrollerRef}
        tabIndex={-1}
        onPointerMove={onPointerMove}
        onClick={onClick}
        className="absolute inset-0 overflow-y-auto overscroll-none snap-y snap-proximity outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {towerStops.map((stop, i) => (
          <section
            key={stop.id}
            ref={(el) => {
              sectionRefs.current[i] = el;
            }}
            aria-label={`${stop.code}: ${stop.title}`}
            className="relative flex min-h-[100svh] snap-start items-end px-4 pb-24 pt-[44svh] md:pb-10 md:pt-[30svh] lg:items-center lg:py-24 lg:pl-[5vw] lg:pr-[40vw]"
            style={{ ["--accent" as string]: stop.color }}
          >
            <span
              aria-hidden
              className="pointer-events-none absolute left-2 top-16 select-none text-[28vw] font-black leading-none text-transparent opacity-60 [-webkit-text-stroke:1px_rgba(255,255,255,0.07)] lg:left-[3vw] lg:top-[8vh] lg:text-[16vw]"
            >
              {stop.code}
            </span>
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

      {/* Hover tooltip for floors in the 3D scene */}
      <div
        ref={tipRef}
        className="pointer-events-none fixed left-0 top-0 z-30 rounded-full border border-[color:var(--accent)]/40 bg-slate-950/85 px-3 py-1.5 text-xs font-bold text-[color:var(--accent)] opacity-0 shadow-lg backdrop-blur transition-opacity"
      />

      {/* Top bar */}
      <header data-ui className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between p-4 md:p-6">
        <Link
          href="/"
          className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/10 bg-slate-950/60 px-4 py-2 text-sm font-semibold text-slate-200 backdrop-blur-md transition hover:bg-slate-900/80 hover:text-white"
        >
          <ArrowLeft size={16} aria-hidden />
          <span className="hidden sm:inline">Classic site</span>
        </Link>
        <div className="pointer-events-auto flex items-center gap-2">
          <a
            href={assetUrl(profile.cv.en)}
            download
            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-slate-950/60 px-3.5 py-2 text-xs font-bold text-slate-200 backdrop-blur-md transition hover:text-white"
          >
            <Download size={14} aria-hidden /> CV EN
          </a>
          <a
            href={assetUrl(profile.cv.de)}
            download
            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-slate-950/60 px-3.5 py-2 text-xs font-bold text-slate-200 backdrop-blur-md transition hover:text-white"
          >
            DE
          </a>
          {/* Compact elevator display (mobile / tablet) */}
          <div className="flex items-center gap-1 rounded-full border border-white/10 bg-slate-950/70 py-1 pl-3 pr-1 backdrop-blur-md lg:hidden">
            <span className="font-mono text-sm font-bold tabular-nums" style={{ color: current.color }}>
              {current.code}
            </span>
            <button
              type="button"
              onClick={() => goTo(active + 1)}
              disabled={active === LAST}
              aria-label="Go up one floor"
              className="rounded-full p-1.5 text-slate-300 transition hover:bg-white/10 disabled:opacity-30"
            >
              <ChevronUp size={16} />
            </button>
            <button
              type="button"
              onClick={() => goTo(active - 1)}
              disabled={active === 0}
              aria-label="Go down one floor"
              className="rounded-full p-1.5 text-slate-300 transition hover:bg-white/10 disabled:opacity-30"
            >
              <ChevronDown size={16} />
            </button>
          </div>
        </div>
      </header>

      {/* Elevator panel (desktop) */}
      <nav
        data-ui
        aria-label="Elevator: jump to a floor"
        className="fixed right-6 top-1/2 z-20 hidden -translate-y-1/2 flex-col items-center gap-3 rounded-[1.75rem] border border-white/10 bg-slate-950/70 p-3 shadow-2xl backdrop-blur-xl lg:flex"
      >
        <div className="flex w-full flex-col items-center rounded-2xl border border-white/5 bg-black/70 px-3 py-2.5 shadow-inner">
          <div className="flex items-center gap-1.5 font-mono text-2xl font-bold tabular-nums" style={{ color: current.color, textShadow: `0 0 12px ${current.color}` }}>
            {direction === "up" ? <ArrowUp size={16} aria-hidden /> : <ArrowDown size={16} aria-hidden />}
            {current.code}
          </div>
          <div className="mt-0.5 font-mono text-[10px] uppercase tracking-widest text-slate-400">{current.year}</div>
        </div>
        <div className="flex flex-col gap-1.5">
          {[...towerStops].map((s, i) => ({ s, i })).reverse().map(({ s, i }) => {
            const isActive = i === active;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => goTo(i)}
                title={s.kind === "floor" || s.kind === "penthouse" ? `${s.org ?? s.title}` : s.title}
                aria-current={isActive ? "true" : undefined}
                className="group relative grid h-9 w-9 place-items-center rounded-full border font-mono text-[11px] font-bold transition"
                style={{
                  borderColor: isActive ? s.color : "rgba(255,255,255,0.12)",
                  color: isActive ? "#050814" : s.color,
                  background: isActive ? s.color : "rgba(255,255,255,0.03)",
                  boxShadow: isActive ? `0 0 18px ${s.color}` : undefined,
                }}
              >
                {s.code}
                <span className="pointer-events-none absolute right-full mr-3 whitespace-nowrap rounded-lg bg-slate-950/90 px-2.5 py-1 text-xs font-semibold text-slate-100 opacity-0 transition group-hover:opacity-100">
                  {s.kind === "foundation" ? "Skills" : s.kind === "lobby" ? "Lobby" : s.kind === "roof" ? "Contact" : s.org ?? s.title}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Scroll hint */}
      <div
        aria-hidden
        className={`pointer-events-none fixed bottom-6 left-1/2 z-10 hidden -translate-x-1/2 transition-opacity duration-500 md:block ${
          active === 0 && doorsOpen ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="flex flex-col items-center gap-1 text-xs font-semibold uppercase tracking-[0.2em] text-slate-300">
          Scroll to ride the elevator
          <ArrowDown size={18} className={reducedMotion ? "" : "animate-bounce"} />
        </div>
      </div>

      {showDoors && <ElevatorDoors open={doorsOpen} onOpen={openDoors} onDone={() => setShowDoors(false)} />}
    </div>
  );
}

/* ====================================================================== */

function ElevatorDoors({ open, onOpen, onDone }: { open: boolean; onOpen: () => void; onDone: () => void }) {
  const doorBase =
    "absolute inset-y-0 w-1/2 bg-[linear-gradient(90deg,#0b1222,#172036_45%,#0d1426),repeating-linear-gradient(90deg,rgba(255,255,255,0.025)_0_2px,transparent_2px_7px)] bg-blend-overlay";
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="doors-title">
      <motion.div
        className={`${doorBase} left-0 border-r border-sky-300/20`}
        animate={{ x: open ? "-101%" : "0%" }}
        transition={{ duration: 1.4, delay: open ? 0.35 : 0, ease: [0.65, 0, 0.35, 1] }}
        onAnimationComplete={() => open && onDone()}
      />
      <motion.div
        className={`${doorBase} right-0 border-l border-sky-300/20`}
        animate={{ x: open ? "101%" : "0%" }}
        transition={{ duration: 1.4, delay: open ? 0.35 : 0, ease: [0.65, 0, 0.35, 1] }}
      />
      {/* Light leaking through the seam */}
      <motion.div
        aria-hidden
        className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-sky-300 shadow-[0_0_40px_8px_rgba(56,189,248,0.6)]"
        animate={{ opacity: open ? 0 : [0.5, 1, 0.5] }}
        transition={open ? { duration: 0.4 } : { duration: 2.4, repeat: Infinity }}
      />

      <motion.div
        className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center"
        animate={{ opacity: open ? 0 : 1, scale: open ? 0.96 : 1 }}
        transition={{ duration: 0.35 }}
      >
        <div className="mb-10 rounded-xl border border-white/10 bg-black/70 px-5 py-2 font-mono text-amber-400 shadow-inner [text-shadow:0_0_12px_rgba(251,191,36,0.8)]">
          <span className="mr-2 text-xs text-amber-500/70">▲</span>
          <span className="text-2xl font-bold">G</span>
          <span className="ml-3 text-[10px] uppercase tracking-widest text-amber-500/70">Lobby</span>
        </div>
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.35em] text-sky-300/80">The CV Tower</p>
        <h1 id="doors-title" className="text-4xl font-black tracking-tight text-white sm:text-6xl">
          {profile.name}
        </h1>
        <p className="mt-4 max-w-md text-sm font-medium text-slate-300 sm:text-base">
          Every career is a building. This one rises from a foundation of skills through seven floors of study,
          research and industry, up to a penthouse that is still under construction.
        </p>
        <button
          type="button"
          autoFocus
          onClick={onOpen}
          className="group mt-10 flex flex-col items-center gap-3 focus:outline-none"
        >
          <span className="grid h-20 w-20 place-items-center rounded-full border-2 border-sky-300/50 bg-slate-900/80 shadow-[0_0_30px_rgba(56,189,248,0.35)] transition group-hover:scale-105 group-hover:border-sky-300 group-hover:shadow-[0_0_50px_rgba(56,189,248,0.6)] group-focus-visible:ring-4 group-focus-visible:ring-sky-400/50">
            <ArrowUp size={28} className="text-sky-300" />
          </span>
          <span className="text-sm font-bold uppercase tracking-[0.25em] text-slate-200">Call the elevator</span>
        </button>
        <Link href="/" className="mt-8 text-xs font-semibold text-slate-400 underline-offset-4 hover:text-slate-200 hover:underline">
          Take the stairs (classic site)
        </Link>
      </motion.div>
    </div>
  );
}

/* ====================================================================== */

const cardShell =
  "rounded-3xl border border-white/10 bg-slate-950/75 p-6 shadow-2xl shadow-black/40 backdrop-blur-xl md:p-8";

function CardHeader({ stop }: { stop: TowerStop }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 text-xs font-bold">
      <span className="rounded-full bg-[color:var(--accent)]/15 px-2.5 py-1 font-mono text-[color:var(--accent)] ring-1 ring-[color:var(--accent)]/30">
        {stop.code}
      </span>
      {stop.period && <span className="text-slate-300">{stop.period}</span>}
      {stop.place && <span className="text-slate-500">· {stop.place}</span>}
    </div>
  );
}

function LinkChips({ links }: { links?: { label: string; url: string }[] }) {
  if (!links?.length) return null;
  return (
    <div className="mt-5 flex flex-wrap gap-2">
      {links.map((l) => (
        <a
          key={l.url}
          href={l.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-[color:var(--accent)]/50 hover:text-[color:var(--accent)]"
        >
          {l.label} <ExternalLink size={12} aria-hidden />
        </a>
      ))}
    </div>
  );
}

function Stat({ stat }: { stat?: TowerStop["stat"] }) {
  if (!stat) return null;
  return (
    <div className="mt-5 flex items-baseline gap-3 rounded-2xl border border-white/5 bg-white/[0.03] px-4 py-3">
      <span className="text-3xl font-black tabular-nums text-[color:var(--accent)] [text-shadow:0_0_24px_var(--accent)]">
        {stat.value}
      </span>
      <span className="text-sm font-medium text-slate-300">{stat.label}</span>
    </div>
  );
}

function Bullets({ items }: { items?: string[] }) {
  if (!items?.length) return null;
  return (
    <ul className="mt-4 space-y-2">
      {items.map((b) => {
        const [lead, ...rest] = b.split(": ");
        const hasLead = rest.length > 0 && lead.length < 40;
        return (
          <li key={b} className="flex gap-2.5 text-sm leading-relaxed text-slate-300">
            <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[color:var(--accent)] shadow-[0_0_8px_var(--accent)]" />
            <span>
              {hasLead ? (
                <>
                  <strong className="font-semibold text-slate-100">{lead}:</strong> {rest.join(": ")}
                </>
              ) : (
                b
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function StopCard({ stop, index, goTo }: { stop: TowerStop; index: number; goTo: (i: number) => void }) {
  if (stop.kind === "lobby") {
    const stats = [
      { v: "1.0", l: "M.Sc. grade" },
      { v: "95.9%", l: "web-agent success" },
      { v: String(publications.length), l: "publications" },
      { v: "1st", l: "BBDC 2026" },
    ];
    return (
      <div className={cardShell}>
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={assetUrl("/images/amirreza.jpeg")}
            alt={profile.name}
            className="h-16 w-16 rounded-2xl object-cover ring-2 ring-sky-300/40"
          />
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-sky-300/80">G · Lobby</p>
            <h1 className="text-3xl font-black tracking-tight text-white md:text-4xl">{profile.name}</h1>
          </div>
        </div>
        <p className="mt-4 text-base font-semibold text-sky-200">AI Engineer · Agentic Systems · LLM Agents</p>
        <p className="mt-3 text-sm leading-relaxed text-slate-300 max-md:line-clamp-4">{stop.summary}</p>
        <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stats.map((s) => (
            <div key={s.l} className="rounded-2xl border border-white/5 bg-white/[0.03] px-3 py-3 text-center">
              <div className="text-xl font-black tabular-nums text-white">{s.v}</div>
              <div className="mt-0.5 text-[11px] font-medium leading-tight text-slate-400">{s.l}</div>
            </div>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-sky-500 to-violet-500 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-sky-500/25 transition hover:scale-[1.03]"
          >
            Start the ride <ArrowDown size={16} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => goTo(LAST)}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/5"
          >
            Express to the roof <ArrowUp size={16} aria-hidden />
          </button>
        </div>
      </div>
    );
  }

  if (stop.kind === "foundation") {
    return (
      <div className={cardShell}>
        <CardHeader stop={stop} />
        <h2 className="text-2xl font-black tracking-tight text-white md:text-3xl">{stop.title}</h2>
        <p className="mt-2 text-sm text-slate-400">{stop.summary}</p>
        <div className="mt-5 space-y-4">
          {profile.skillGroups.map((g) => (
            <div key={g.group}>
              <h3 className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[color:var(--accent)]">{g.group}</h3>
              <div className="flex flex-wrap gap-1.5">
                {g.items.map((it) => (
                  <span key={it} className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-xs font-medium text-slate-200">
                    {it}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap gap-x-5 gap-y-1 border-t border-white/10 pt-4 text-sm">
          {profile.languages.map((l) => (
            <span key={l.language} className="text-slate-300">
              <strong className="font-semibold text-white">{l.language}</strong> {l.proficiency}
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (stop.id === "research") {
    return (
      <div className={cardShell}>
        <CardHeader stop={stop} />
        <h2 className="text-2xl font-black tracking-tight text-white md:text-3xl">{stop.title}</h2>
        <p className="mt-1 text-sm font-semibold text-[color:var(--accent)]">{stop.org}</p>
        <Stat stat={stop.stat} />
        <ol className="mt-5 space-y-2.5">
          {publications.map((pub) => (
            <li key={pub.title} className="flex gap-3 text-sm">
              <span className="w-[4.5rem] shrink-0 pt-0.5 font-mono text-[11px] font-bold text-[color:var(--accent)]">{pub.short}</span>
              {pub.link ? (
                <a href={pub.link} target="_blank" rel="noopener noreferrer" className="leading-snug text-slate-200 hover:text-white hover:underline">
                  {pub.title}
                </a>
              ) : (
                <span className="leading-snug text-slate-200">{pub.title}</span>
              )}
            </li>
          ))}
        </ol>
        <ul className="mt-5 grid gap-2 border-t border-white/10 pt-4 sm:grid-cols-2">
          {stop.bullets?.map((b) => (
            <li key={b} className="flex items-start gap-2 text-xs font-medium leading-snug text-slate-300">
              <Trophy size={14} className="mt-px shrink-0 text-[color:var(--accent)]" aria-hidden />
              {b}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (stop.kind === "roof") {
    const contacts = [
      { label: profile.email, href: `mailto:${profile.email}`, icon: Mail },
      { label: "LinkedIn", href: profile.socials.linkedin, icon: Linkedin },
      { label: "GitHub", href: profile.socials.github, icon: Github },
      { label: "Google Scholar", href: profile.socials.scholar, icon: GraduationCap },
    ];
    return (
      <div className={cardShell}>
        <CardHeader stop={stop} />
        <h2 className="text-2xl font-black tracking-tight text-white md:text-3xl">{stop.title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">{stop.summary}</p>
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
          <a
            href={assetUrl(profile.cv.en)}
            download
            className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:scale-[1.03]"
          >
            <Download size={16} aria-hidden /> CV (English)
          </a>
          <a
            href={assetUrl(profile.cv.de)}
            download
            className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-white/10"
          >
            <Download size={16} aria-hidden /> Lebenslauf (Deutsch)
          </a>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-white/10 pt-4 text-sm">
          <button type="button" onClick={() => goTo(0)} className="inline-flex items-center gap-1.5 font-semibold text-slate-300 hover:text-white">
            <ArrowDown size={16} aria-hidden /> Ride back down
          </button>
          <Link href="/" className="font-semibold text-slate-300 hover:text-white">
            Classic site
          </Link>
          <Link href="/projects" className="font-semibold text-slate-300 hover:text-white">
            All projects
          </Link>
        </div>
      </div>
    );
  }

  const isPH = stop.kind === "penthouse";
  return (
    <div className={`${cardShell} overflow-hidden`}>
      {isPH && (
        <div className="-mx-6 -mt-6 mb-5 md:-mx-8 md:-mt-8">
          <div className="hazard-tape h-3" />
          <div className="flex items-center gap-2 bg-amber-400/10 px-6 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300 md:px-8">
            <HardHat size={14} aria-hidden /> Under construction · opens Dec 2026
          </div>
        </div>
      )}
      {stop.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={assetUrl(stop.image.src)}
          alt={stop.image.alt}
          loading="lazy"
          className="-mx-6 -mt-6 mb-5 h-36 w-[calc(100%+3rem)] max-w-none object-cover opacity-80 md:-mx-8 md:-mt-8 md:w-[calc(100%+4rem)]"
        />
      )}
      <CardHeader stop={stop} />
      <h2 className="text-2xl font-black leading-tight tracking-tight text-white md:text-3xl">{stop.title}</h2>
      {stop.org && <p className="mt-1.5 text-sm font-semibold text-[color:var(--accent)]">{stop.org}</p>}
      {stop.summary && <p className="mt-3 text-sm leading-relaxed text-slate-300">{stop.summary}</p>}
      <Stat stat={stop.stat} />
      <Bullets items={stop.bullets} />
      <LinkChips links={stop.links} />
    </div>
  );
}
