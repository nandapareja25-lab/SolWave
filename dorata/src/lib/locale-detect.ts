/**
 * Idioma de la primera visita a la portada.
 * - Si la clienta ya eligió idioma (cookie maxlo_lang), manda su elección.
 * - Si no, el idioma preferido del navegador: español → español; cualquier otro → inglés.
 * - Sin cabecera de idioma (buscadores y robots de vista previa) no se cambia nada: español.
 */
export const LANG_COOKIE = "maxlo_lang";
export const LANG_MAX_AGE = 60 * 60 * 24 * 365;

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|facebookcatalog|whatsapp|telegram|discord|preview|lighthouse|headless|google-inspectiontool|storebot|mediapartners|adsbot|pinterest|embedly/i;

export function preferredLanguage(acceptLanguage: string | null): string | null {
  if (!acceptLanguage) return null;
  let best: { tag: string; q: number } | null = null;
  for (const part of acceptLanguage.split(",")) {
    const [rawTag, ...params] = part.trim().split(";");
    const tag = rawTag?.trim().toLowerCase();
    if (!tag || tag === "*") continue;
    const qp = params.find((x) => x.trim().startsWith("q="));
    const q = qp ? Number(qp.trim().slice(2)) : 1;
    if (!Number.isFinite(q) || q <= 0) continue;
    if (!best || q > best.q) best = { tag, q };
  }
  return best ? best.tag.split("-")[0] ?? null : null;
}

export function detectHomeLocale(input: { cookie: string | undefined; acceptLanguage: string | null; userAgent: string | null }): "es" | "en" | null {
  if (input.cookie === "es" || input.cookie === "en") return input.cookie;
  if (input.userAgent && BOT.test(input.userAgent)) return null;
  const lang = preferredLanguage(input.acceptLanguage);
  if (!lang) return null;
  return lang === "es" ? "es" : "en";
}
