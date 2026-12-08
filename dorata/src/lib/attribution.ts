/**
 * Origen del tráfico y tipo de dispositivo, sin datos personales.
 * Solo se guarda el resultado (p. ej. "instagram" + "celular"), nunca el texto completo del navegador ni la IP.
 */
export type Source = "tiktok" | "instagram" | "facebook" | "google" | "pinterest" | "youtube" | "whatsapp" | "email" | "bing" | "directo" | "otro";
export type Medium = "organico" | "pago" | "social" | "referido" | "email" | "directo" | "shopping";

const RULES: [Source, RegExp][] = [
  ["tiktok", /(^|\.)tiktok\.com$|^vm\.tiktok\.com$/],
  ["instagram", /(^|\.)instagram\.com$|^l\.instagram\.com$/],
  ["facebook", /(^|\.)facebook\.com$|(^|\.)fb\.com$|^l\.facebook\.com$|^m\.facebook\.com$/],
  ["google", /(^|\.)google\.[a-z.]+$/],
  ["bing", /(^|\.)bing\.com$/],
  ["pinterest", /(^|\.)pinterest\.[a-z.]+$|^pin\.it$/],
  ["youtube", /(^|\.)youtube\.com$|^youtu\.be$/],
  ["whatsapp", /(^|\.)whatsapp\.com$|^wa\.me$/],
];
const UTM_ALIASES: Record<string, Source> = {
  tiktok: "tiktok", tt: "tiktok", instagram: "instagram", ig: "instagram", facebook: "facebook", fb: "facebook", meta: "facebook",
  google: "google", bing: "bing", pinterest: "pinterest", youtube: "youtube", whatsapp: "whatsapp", wa: "whatsapp",
  email: "email", newsletter: "email", mail: "email",
};

export function refererHost(ref: string | null | undefined): string | null {
  if (!ref) return null;
  try {
    const u = new URL(ref);
    return u.protocol === "http:" || u.protocol === "https:" ? u.hostname.toLowerCase().replace(/^www\./, "") : null;
  } catch { return null; }
}

/**
 * Prioridad: etiquetas utm de la campaña → sitio de donde vino → directo.
 * Visitas desde la propia tienda (ownHost) cuentan como directo.
 */
export function classifySource(input: {
  referrer?: string | null; utmSource?: string | null; utmMedium?: string | null; ownHost?: string | null;
  /** El enlace traía gclid/gbraid/wbraid (clic en un anuncio de Google). Solo se recibe "sí/no", nunca el valor. */
  googleAdClick?: boolean;
  /** El enlace traía srsltid (enlace de producto de Google Merchant Center: fichas gratuitas). Solo "sí/no". */
  merchantListing?: boolean;
}): { source: Source; medium: Medium; referrerDomain: string | null } {
  const host = refererHost(input.referrer);
  const referrerDomain = host && host !== input.ownHost?.replace(/^www\./, "") ? host : null;
  const utm = (input.utmSource ?? "").trim().toLowerCase();
  const um = (input.utmMedium ?? "").trim().toLowerCase();
  const paid = /cpc|ppc|paid|ads?$|pago/.test(um) || (!!input.googleAdClick && (!utm || UTM_ALIASES[utm] === "google"));
  // Clic en anuncio de Google sin etiquetas utm: Google Ads (no orgánico).
  if (input.googleAdClick && !utm) return { source: "google", medium: "pago", referrerDomain };
  // Ficha de producto de Merchant Center sin etiquetas: Google Shopping gratis (distinto de la búsqueda orgánica y de Ads).
  if (input.merchantListing && !utm && !paid) return { source: "google", medium: "shopping", referrerDomain };

  let source: Source | null = utm ? UTM_ALIASES[utm] ?? (utm ? "otro" : null) : null;
  if (!source && referrerDomain) source = RULES.find(([, re]) => re.test(referrerDomain))?.[0] ?? "otro";
  if (!source) return { source: "directo", medium: "directo", referrerDomain: null };

  const medium: Medium = source === "email" || um === "email" ? "email"
    : paid ? "pago"
    : source === "google" || source === "bing" ? "organico"
    : source === "otro" ? "referido"
    : "social";
  return { source, medium, referrerDomain };
}

/** "mobile" | "tablet" | "desktop" | "other" y familia del navegador. No se guarda el texto original. */
export function parseDevice(ua: string | null | undefined): { device: "mobile" | "tablet" | "desktop" | "other"; browser: string | null } {
  const s = ua ?? "";
  if (!s) return { device: "other", browser: null };
  if (/bot|crawler|spider|preview|headless/i.test(s)) return { device: "other", browser: null };
  const device = /iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(s) ? "tablet"
    : /Mobi|iPhone|iPod|Android.*Mobile|Windows Phone/i.test(s) ? "mobile"
    : /Windows|Macintosh|X11|Linux|CrOS/i.test(s) ? "desktop" : "other";
  const browser = /Instagram/i.test(s) ? "Instagram" : /FBAN|FBAV/i.test(s) ? "Facebook" : /TikTok|musical_ly|BytedanceWebview/i.test(s) ? "TikTok"
    : /Edg\//.test(s) ? "Edge" : /OPR\/|Opera/.test(s) ? "Opera" : /SamsungBrowser/.test(s) ? "Samsung"
    : /CriOS|Chrome\//.test(s) ? "Chrome" : /FxiOS|Firefox\//.test(s) ? "Firefox" : /Safari\//.test(s) ? "Safari" : null;
  return { device, browser };
}

/** Bots y vistas previas de enlaces no cuentan como visitas. */
export const isBot = (ua: string | null | undefined) => !ua || /bot|crawler|spider|preview|headless|facebookexternalhit|slurp|bingpreview/i.test(ua);
