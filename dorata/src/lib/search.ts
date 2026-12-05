/** Búsqueda de la tienda: sin acentos ni mayúsculas, todas las palabras deben aparecer (en cualquier campo). */
export const SEARCH_MAX = 60;

export function normalizeSearch(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** Limpia lo que escribió la clienta (longitud máxima, espacios). Vacío → null. */
export function cleanQuery(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const q = raw.slice(0, SEARCH_MAX).replace(/\s+/g, " ").trim();
  return q ? q : null;
}

/** Plural simple del español: "aretes" encuentra "arete" y al revés. */
function stem(w: string): string {
  if (w.length > 4 && w.endsWith("es")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s")) return w.slice(0, -1);
  return w;
}

export function matchesSearch(query: string, fields: (string | null | undefined)[]): boolean {
  const terms = normalizeSearch(query).split(" ").filter(Boolean).map(stem);
  if (!terms.length) return true;
  const haystack = normalizeSearch(fields.filter(Boolean).join(" "));
  return terms.every((t) => haystack.includes(t));
}
