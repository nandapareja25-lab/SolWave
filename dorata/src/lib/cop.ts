/** Pesos colombianos como los escribe la dueña: "40.000 COP" o "39.999,99 COP" (decimales solo si los hay). */
export function formatCOP(n: number | null | undefined): string {
  if (n == null) return "sin costo";
  const int = Math.trunc(n), cents = Math.round((n - int) * 100);
  const thousands = String(Math.abs(int)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${n < 0 ? "-" : ""}${thousands}${cents ? `,${String(Math.abs(cents)).padStart(2, "0")}` : ""} COP`;
}

/** Rango en el que se acepta una tasa COP/USD (fuera de él casi siempre es un error de tipeo: 3,95 o 39500). */
export const FX_MIN = 1000;
export const FX_MAX = 10000;

/**
 * Tasa de cambio escrita como la escribe una persona en Colombia: "3.950", "3950", "3.950,25" o "3950.25".
 * Un punto seguido de exactamente 3 cifras es separador de miles; la coma (o un punto con otra cantidad de cifras) es decimal.
 * Devuelve null si está vacío y NaN si no es un número.
 */
export function parseFxRate(s: string): number | null {
  let t = s.trim().replace(/[$\s]/g, "");
  if (!t) return null;
  t = t.replace(/\.(?=\d{3}(?:\D|$))/g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}
