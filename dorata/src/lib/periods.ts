import { wallTimeToUtc } from "./tz";

/** Períodos de la sección Analítica, en la zona horaria de la tienda (días de pared, no UTC). */
export const PERIODS = { hoy: "Hoy", ayer: "Ayer", "7d": "7 días", "30d": "30 días", mes: "Mes", rango: "Fechas" } as const;
export type PeriodKey = keyof typeof PERIODS;

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export type Day = { y: number; m: number; d: number }; // m: 1–12

const toUtcMs = (x: Day) => Date.UTC(x.y, x.m - 1, x.d);
const fromUtcMs = (ms: number): Day => { const t = new Date(ms); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }; };
export const addDays = (x: Day, n: number) => fromUtcMs(toUtcMs(x) + n * 86_400_000);
const iso = (x: Day) => `${x.y}-${String(x.m).padStart(2, "0")}-${String(x.d).padStart(2, "0")}`;

export function todayIn(timeZone: string, now = new Date()): Day {
  const p = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const g = (t: string) => Number(p.find((v) => v.type === t)?.value);
  return { y: g("year"), m: g("month"), d: g("day") };
}

export const dayLabel = (x: Day, withYear = false) => `${x.d} ${MONTHS[x.m - 1]}${withYear ? ` ${x.y}` : ""}`;

export type Range = { key: PeriodKey; offset: number; first: Day; last: Day; fromIso: string; toIso: string; label: string; isCurrent: boolean };

/** offset 0 = período actual; 1 = el anterior, etc. */
export function resolveRange(key: PeriodKey, offset: number, timeZone: string, now = new Date()): Range {
  const today = todayIn(timeZone, now);
  let first: Day, last: Day;
  if (key === "mes") {
    const idx = today.y * 12 + (today.m - 1) - offset;
    first = { y: Math.floor(idx / 12), m: (idx % 12) + 1, d: 1 };
    const nextIdx = idx + 1;
    last = addDays({ y: Math.floor(nextIdx / 12), m: (nextIdx % 12) + 1, d: 1 }, -1);
  } else {
    const len = key === "hoy" || key === "ayer" ? 1 : key === "7d" ? 7 : 30;
    last = addDays(today, -offset * len - (key === "ayer" ? 1 : 0));
    first = addDays(last, -(len - 1));
  }
  return buildRange(key, offset, first, last, timeZone, today);
}

/** Rango de fechas elegido a mano (ambas incluidas). offset corre el rango hacia atrás en bloques de su mismo largo. */
export function resolveCustom(from: string, to: string, offset: number, timeZone: string, now = new Date()): Range | null {
  const parse = (s: string): Day | null => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return m ? { y: +m[1]!, m: +m[2]!, d: +m[3]! } : null; };
  const a = parse(from), b = parse(to);
  if (!a || !b || toUtcMs(b) < toUtcMs(a)) return null;
  const today = todayIn(timeZone, now);
  const len = Math.round((toUtcMs(b) - toUtcMs(a)) / 86_400_000) + 1;
  if (len > 366 || toUtcMs(a) > toUtcMs(today)) return null;
  const last = addDays(b, -offset * len);
  const first = addDays(a, -offset * len);
  return buildRange("rango", offset, first, last, timeZone, today);
}

function buildRange(key: PeriodKey, offset: number, first: Day, last: Day, timeZone: string, today: Day): Range {
  const fromIso = wallTimeToUtc(`${iso(first)}T00:00`, timeZone)!;
  const toIso = wallTimeToUtc(`${iso(addDays(last, 1))}T00:00`, timeZone)!;
  const sameYear = first.y === last.y;
  const isToday = (x: Day) => x.y === today.y && x.m === today.m && x.d === today.d;
  const isYesterday = (x: Day) => { const y = addDays(today, -1); return x.y === y.y && x.m === y.m && x.d === y.d; };
  const oneDay = first.y === last.y && first.m === last.m && first.d === last.d;
  const label = oneDay
    ? (isToday(first) ? `Hoy · ${dayLabel(first, true)}` : isYesterday(first) ? `Ayer · ${dayLabel(first, true)}` : dayLabel(first, true))
    : key === "mes"
      ? `${MONTHS[first.m - 1]!.replace(/^./, (c) => c.toUpperCase())} ${first.y}`
      : `${dayLabel(first, !sameYear)} – ${dayLabel(last, true)}`;
  // "Actual" = el rango incluye hoy (no se puede avanzar más).
  const isCurrent = toUtcMs(last) >= toUtcMs(today);
  return { key, offset, first, last, fromIso, toIso, label, isCurrent };
}

export function parsePeriod(p: string | undefined, o: string | undefined): { key: PeriodKey; offset: number } {
  const key = (p && p in PERIODS ? p : "7d") as PeriodKey;
  const n = Number(o);
  return { key, offset: Number.isInteger(n) && n >= 0 && n <= 24 ? n : 0 };
}
