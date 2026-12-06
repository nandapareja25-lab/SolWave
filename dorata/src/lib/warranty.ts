/** Duración legible de una garantía. null = la dueña aún no la define → "por definir". */
export function formatWarranty(months: number | null | undefined, lang: "es" | "en" = "es"): string {
  const en = lang === "en";
  if (months === null || months === undefined) return en ? "to be defined" : "por definir";
  if (months % 12 === 0) { const y = months / 12; return en ? `${y} ${y === 1 ? "year" : "years"}` : `${y} ${y === 1 ? "año" : "años"}`; }
  return en ? `${months} ${months === 1 ? "month" : "months"}` : `${months} ${months === 1 ? "mes" : "meses"}`;
}

/** Duración de una política que puede medirse en meses o en días (hilo/neopreno: 30 días). */
export function formatPolicy(p: { months: number | null; days?: number | null } | null | undefined, lang: "es" | "en" = "es"): string {
  if (p?.months == null && p?.days != null) return lang === "en" ? `${p.days} ${p.days === 1 ? "day" : "days"}` : `${p.days} ${p.days === 1 ? "día" : "días"}`;
  return formatWarranty(p?.months, lang);
}

/** ¿La política tiene una duración definida (en meses o días)? */
export const hasDuration = (p: { months: number | null; days?: number | null } | null | undefined) => p?.months != null || p?.days != null;

/** Solo políticas con duración definida, de menor a mayor (para "1 año / 4 años"). */
export function definedByDuration<T extends { months: number | null }>(list: T[]): (T & { months: number })[] {
  return list.filter((p): p is T & { months: number } => p.months !== null).sort((a, b) => a.months - b.months);
}
