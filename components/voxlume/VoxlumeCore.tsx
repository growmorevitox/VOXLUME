"use client";

import { useEffect, useId, useMemo, useRef } from "react";
import { cn } from "@/lib/utils";
import type { OrbState } from "@/lib/types";

export interface VoxlumeCoreProps {
  state?: OrbState;
  size?: number | string;
  className?: string;
  /**
   * Returns the current audio level 0..1 (TTS output while speaking, mic while
   * listening). Wired to a Web Audio AnalyserNode in Phase 3. When omitted a
   * gentle synthetic level is used so the orb still feels alive with the browser voice.
   */
  getLevel?: () => number;
}

const C = 200; // viewBox centre
const SVGNS = "http://www.w3.org/2000/svg";

export function VoxlumeCore({ state = "idle", size = 320, className, getLevel }: VoxlumeCoreProps) {
  const uid = useId().replace(/:/g, "");
  const coreRef = useRef<SVGGElement>(null);
  const shockRef = useRef<SVGGElement>(null);
  const haloRef = useRef<SVGCircleElement>(null);
  const getLevelRef = useRef(getLevel);
  useEffect(() => {
    getLevelRef.current = getLevel;
  }, [getLevel]);

  const ticks = useMemo(
    () =>
      Array.from({ length: 72 }, (_, i) => {
        const a = (i * 5 * Math.PI) / 180;
        const major = i % 6 === 0;
        const r1 = major ? 118 : 122;
        const r2 = 129;
        return {
          x1: C + r1 * Math.cos(a),
          y1: C + r1 * Math.sin(a),
          x2: C + r2 * Math.cos(a),
          y2: C + r2 * Math.sin(a),
          major,
        };
      }),
    [],
  );

  // Audio-reactive loop (speaking / listening). Mutates the DOM directly — no React re-renders.
  useEffect(() => {
    const core = coreRef.current;
    const halo = haloRef.current;
    const shocks = shockRef.current;
    if (!core || !halo || !shocks) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const reactive = state === "speaking" || state === "listening";
    if (!reactive || reduced) {
      core.style.transform = "";
      halo.style.opacity = "";
      return;
    }
    let raf = 0;
    let smooth = 0;
    let lastShock = 0;
    const t0 = performance.now();
    const synth = (t: number) => {
      // syllable-ish envelope for the browser voice
      const s = (t - t0) / 1000;
      const env = Math.max(0, Math.sin(s * 7.3) * 0.5 + Math.sin(s * 3.1 + 1) * 0.35 + Math.sin(s * 13.7) * 0.15);
      return state === "speaking" ? env : env * 0.4;
    };
    const loop = (t: number) => {
      const lvl = Math.min(1, Math.max(0, getLevelRef.current ? getLevelRef.current() : synth(t)));
      smooth = smooth * 0.7 + lvl * 0.3;
      core.style.transform = `scale(${1 + smooth * 0.14})`;
      halo.style.opacity = String(0.35 + smooth * 0.65);
      if (state === "speaking" && lvl > 0.62 && t - lastShock > 260) {
        lastShock = t;
        const ring = document.createElementNS(SVGNS, "circle");
        ring.setAttribute("cx", String(C));
        ring.setAttribute("cy", String(C));
        ring.setAttribute("r", "92");
        ring.setAttribute("fill", "none");
        ring.setAttribute("stroke", lvl > 0.8 ? "#FF8A6B" : "#7C5CE0");
        ring.setAttribute("stroke-width", "2");
        ring.setAttribute("class", "shock");
        ring.addEventListener("animationend", () => ring.remove());
        shocks.appendChild(ring);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      core.style.transform = "";
      halo.style.opacity = "";
    };
  }, [state]);

  const id = (n: string) => `${n}-${uid}`;

  return (
    <svg
      viewBox="0 0 400 400"
      width={size}
      height={size}
      data-state={state}
      role="img"
      aria-label={`VOXLUME core — ${state}`}
      className={cn("ucore select-none overflow-visible", className)}
    >
      <defs>
        <radialGradient id={id("outer")} cx="50%" cy="50%" r="50%">
          <stop offset="35%" stopColor="#704ED1" stopOpacity="0.38" />
          <stop offset="70%" stopColor="#704ED1" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#704ED1" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id("cyan")} cx="50%" cy="50%" r="50%">
          <stop offset="40%" stopColor="#7C5CE0" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#7C5CE0" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id("core")} cx="36%" cy="30%" r="78%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="16%" stopColor="#FFE1DA" />
          <stop offset="42%" stopColor="#FF8A6B" />
          <stop offset="78%" stopColor="#FF422A" />
          <stop offset="100%" stopColor="#D8391F" />
        </radialGradient>
        <radialGradient id={id("halo")} cx="50%" cy="50%" r="50%">
          <stop offset="55%" stopColor="#FF422A" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#FF422A" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id("ring3")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FF422A" />
          <stop offset="45%" stopColor="#FF8A6B" />
          <stop offset="100%" stopColor="#7C5CE0" />
        </linearGradient>
        <filter id={id("soft")} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>

      {/* outer glows */}
      <circle cx={C} cy={C} r={198} fill={`url(#${id("outer")})`} className="breathe" />
      <circle cx={C} cy={C} r={190} fill={`url(#${id("cyan")})`} className="glow-cyan" />
      <circle
        cx={C}
        cy={C}
        r={150}
        fill="none"
        stroke="#FF422A"
        strokeWidth={10}
        filter={`url(#${id("soft")})`}
        className="pulse-orange"
      />

      {/* Ring 1 — orange dashed */}
      <g className="r r1">
        <circle cx={C} cy={C} r={174} fill="none" stroke="#FF422A" strokeOpacity={0.85} strokeWidth={2} strokeDasharray="16 10" />
      </g>

      {/* Ring 2 — cyan segmented, counter-rotating */}
      <g className="r r2">
        <circle
          cx={C}
          cy={C}
          r={155}
          fill="none"
          stroke="#7C5CE0"
          strokeWidth={6}
          strokeDasharray="120 42.3"
          strokeLinecap="round"
          opacity={0.9}
        />
        <circle cx={C} cy={C} r={162} fill="none" stroke="#7C5CE0" strokeOpacity={0.25} strokeWidth={1} />
      </g>

      {/* Ring 3 — gradient ring with 72 ticks */}
      <g className="r r3">
        <circle cx={C} cy={C} r={135} fill="none" stroke={`url(#${id("ring3")})`} strokeWidth={3} />
        {ticks.map((t, i) => (
          <line
            key={i}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={`url(#${id("ring3")})`}
            strokeWidth={t.major ? 2.4 : 1.2}
            strokeOpacity={t.major ? 1 : 0.7}
          />
        ))}
      </g>

      {/* Ring 4 — fast dotted white */}
      <g className="r r4">
        <circle
          cx={C}
          cy={C}
          r={108}
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity={0.85}
          strokeWidth={2.4}
          strokeDasharray="0.1 9"
          strokeLinecap="round"
        />
      </g>

      {/* shockwaves (speaking) */}
      <g ref={shockRef} />

      {/* core */}
      <g className="breathe">
        <g ref={coreRef} style={{ transformBox: "fill-box", transformOrigin: "center", willChange: "transform" }}>
          <circle ref={haloRef} cx={C} cy={C} r={104} fill={`url(#${id("halo")})`} opacity={0.35} />
          <circle cx={C} cy={C} r={88} fill={`url(#${id("core")})`} />
          {/* eye */}
          <circle cx={C} cy={C} r={27} fill="none" stroke="#9B1C0C" strokeOpacity={0.45} strokeWidth={10} filter={`url(#${id("soft")})`} />
          <circle cx={C} cy={C} r={9} fill="#9B1C0C" fillOpacity={0.4} filter={`url(#${id("soft")})`} />
          <circle cx={C} cy={C} r={27} fill="none" stroke="#FFFFFF" strokeWidth={5} />
          <circle cx={C} cy={C} r={8.5} fill="#FFFFFF" />
        </g>
      </g>
    </svg>
  );
}
