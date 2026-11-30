export const IST = "Asia/Kolkata";

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(opts: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify(opts);
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-IN", { timeZone: IST, ...opts });
    fmtCache.set(key, f);
  }
  return f;
}

export const istTime = (d: Date | string | number, seconds = false) =>
  fmt({ hour: "2-digit", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}), hour12: false }).format(new Date(d));

export const istTime12 = (d: Date | string | number) =>
  fmt({ hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(d));

export const istDate = (d: Date | string | number) =>
  fmt({ day: "numeric", month: "short" }).format(new Date(d));

export const istDay = (d: Date | string | number) =>
  fmt({ weekday: "short", day: "numeric", month: "short" }).format(new Date(d));

export const istDayKey = (d: Date | string | number) =>
  fmt({ year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));

export const isSameIstDay = (a: Date | string | number, b: Date | string | number) =>
  istDayKey(a) === istDayKey(b);

/** Build a Date for "today at HH:MM IST" (+ dayOffset days). IST has no DST: UTC+05:30. */
export function istAt(hour: number, minute = 0, dayOffset = 0, base = new Date()): Date {
  const [y, m, d] = istDayKey(base).split("/").reverse().map(Number) as [number, number, number];
  // en-IN gives dd/mm/yyyy → reversed = [yyyy, mm, dd]
  return new Date(Date.UTC(y, m - 1, d + dayOffset, hour - 5, minute - 30));
}

export const formatDuration = (s: number) => {
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return `${m}:${String(r).padStart(2, "0")}`;
};

export const compact = (n: number) =>
  new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(n);

export const num = (n: number, digits = 0) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);
