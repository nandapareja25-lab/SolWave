/**
 * Dirección pública de la tienda. Sale de NEXT_PUBLIC_SITE_URL (el dominio definitivo, cuando exista).
 * Mientras no haya dominio no se inventa uno: en el servidor se usa la dirección desde la que se visita.
 */
export function configuredSiteUrl(): string | null {
  const raw = process.env.NEXT_PUBLIC_SITE_URL;
  if (!raw) return null;
  try { return new URL(raw).origin; } catch { return null; }
}

/** Para textos del panel ("así se verá la dirección"): dominio configurado o un marcador neutro. */
export function displayHost(): string {
  const url = configuredSiteUrl();
  return url ? new URL(url).host : "tu-dominio.com";
}
