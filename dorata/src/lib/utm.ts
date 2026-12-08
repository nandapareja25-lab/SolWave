/** Nombre de campaña para enlaces de anuncios (utm_campaign): minúsculas, sin tildes, guiones. Ej: "Sets Navidad 2026" → "sets-navidad-2026". */
export function campaignSlug(name: string): string {
  const s = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50).replace(/-+$/g, "");
  return s.length >= 2 ? s : `campana-${s || "1"}`.slice(0, 50);
}

export const UTM_SOURCE: Record<string, string> = { meta: "instagram", google: "google", tiktok: "tiktok", pinterest: "pinterest", influencer: "influencer", other: "otro" };

/**
 * Enlace listo para pegar en el anuncio. La web clasifica la visita como "pagada" por utm_medium (paid/cpc).
 * Google Ads usa la convención utm_medium=cpc; además Google agrega solo su gclid (lo reconocemos sin guardarlo).
 */
export function adLink(site: string, platform: string, slug: string): string {
  const u = new URL(site.replace(/\/+$/, "") + "/");
  u.searchParams.set("utm_source", UTM_SOURCE[platform] ?? "otro");
  u.searchParams.set("utm_medium", platform === "google" ? "cpc" : "paid");
  u.searchParams.set("utm_campaign", slug);
  return u.toString();
}

/** Canales para enlaces etiquetados. source/medium siguen la clasificación de la analítica (paid/cpc = pagado; social = orgánico). */
export const LINK_CHANNELS = {
  instagram_ads: { label: "Instagram · anuncio", source: "instagram", medium: "paid", campaign: "instagram-ads" },
  instagram_stories: { label: "Instagram · historia", source: "instagram", medium: "social", campaign: "historias" },
  instagram_post: { label: "Instagram · publicación o bio", source: "instagram", medium: "social", campaign: "publicacion" },
  facebook_ads: { label: "Facebook · anuncio", source: "facebook", medium: "paid", campaign: "facebook-ads" },
  facebook_marketplace: { label: "Facebook Marketplace", source: "facebook", medium: "social", campaign: "marketplace" },
  tiktok: { label: "TikTok · publicación o bio", source: "tiktok", medium: "social", campaign: "tiktok" },
  tiktok_ads: { label: "TikTok · anuncio", source: "tiktok", medium: "paid", campaign: "tiktok-ads" },
  whatsapp: { label: "WhatsApp (chat, estado o grupo)", source: "whatsapp", medium: "social", campaign: "whatsapp" },
  google_ads: { label: "Google Ads", source: "google", medium: "cpc", campaign: "google-ads" },
} as const;
export type LinkChannel = keyof typeof LINK_CHANNELS;

/**
 * Enlace directo a una página de la tienda con etiquetas de origen y, si se pide, idioma.
 * `path` es la ruta en español ("/", "/aretes", "/aretes/topitos-…"); el idioma va como ?lang= para que la tienda respete
 * la elección manual de la clienta. La campaña se normaliza igual que en la base de datos (sin datos personales).
 */
export function trackedLink(site: string, o: { path: string; channel: LinkChannel; campaign?: string | null; lang?: "es" | "en" | null }): string {
  const ch = LINK_CHANNELS[o.channel];
  const path = o.path.startsWith("/") && !o.path.startsWith("//") ? o.path.split(/[?#]/)[0]! : "/";
  const u = new URL(path, site.replace(/\/+$/, "") + "/");
  const slug = o.campaign ? campaignSlug(o.campaign) : ch.campaign;
  if (o.lang) u.searchParams.set("lang", o.lang);
  u.searchParams.set("utm_source", ch.source);
  u.searchParams.set("utm_medium", ch.medium);
  u.searchParams.set("utm_campaign", slug);
  return u.toString();
}
