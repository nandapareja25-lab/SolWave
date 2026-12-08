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
