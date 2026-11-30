"use client";

import { useEffect, useState } from "react";

export function useMounted() {
  const [m, setM] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- standard mounted flag
  useEffect(() => setM(true), []);
  return m;
}

/** Current time, refreshed every `ms`; null until mounted (avoids hydration mismatch). */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- client clock
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function relTime(target: Date | string, now: Date) {
  const diff = new Date(target).getTime() - now.getTime();
  const abs = Math.abs(diff);
  const m = Math.round(abs / 60_000);
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  const s = d >= 1 ? `${d}d ${h % 24}h` : h >= 1 ? `${h}h ${m % 60}m` : `${m}m`;
  return diff >= 0 ? `in ${s}` : `${s} ago`;
}
