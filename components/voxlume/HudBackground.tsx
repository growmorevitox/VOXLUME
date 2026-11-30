import { seeded } from "@/lib/seeded";

const rand = seeded(40);
const PARTICLES = Array.from({ length: 40 }, (_, i) => {
  const size = 1.5 + rand() * 2.5;
  return {
    left: `${(rand() * 100).toFixed(2)}%`,
    top: `${(rand() * 100).toFixed(2)}%`,
    size,
    color: i % 2 ? "#FF7A1A" : "#3CC8FF",
    dur: `${(10 + rand() * 14).toFixed(1)}s`,
    delay: `${(-rand() * 14).toFixed(1)}s`,
    dx: `${((rand() - 0.5) * 60).toFixed(0)}px`,
    dy: `${(-20 - rand() * 60).toFixed(0)}px`,
  };
});

/** Layered GPU-friendly HUD background (transform/opacity-only animations). */
export function HudBackground() {
  return (
    <div className="hud-bg" aria-hidden>
      <div className="hud-glow hud-glow--orange" />
      <div className="hud-glow hud-glow--blue" />
      <div className="hud-grid" />
      {PARTICLES.map((p, i) => (
        <span
          key={i}
          className="hud-particle"
          style={
            {
              left: p.left,
              top: p.top,
              width: p.size,
              height: p.size,
              background: p.color,
              boxShadow: `0 0 ${p.size * 4}px ${p.color}`,
              "--dur": p.dur,
              "--delay": p.delay,
              "--dx": p.dx,
              "--dy": p.dy,
            } as React.CSSProperties
          }
        />
      ))}
      <div className="hud-vignette" />
    </div>
  );
}
