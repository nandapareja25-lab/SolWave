/**
 * Ubicación aproximada de la visita según la red (Cloudflare). Nunca se lee ni se guarda la IP:
 * solo país, estado y ciudad que Cloudflare ya calcula para cada solicitud.
 */
export type ApproxLocation = { country: string | null; region: string | null; city: string | null };

export async function cfLocation(req: Request): Promise<ApproxLocation> {
  const c = req.headers.get("cf-ipcountry");
  const country = c && /^[A-Z]{2}$/.test(c) && c !== "XX" && c !== "T1" ? c : null;
  let region = req.headers.get("cf-region");
  let city = req.headers.get("cf-ipcity");
  if (!region || !city) {
    try {
      const { getCloudflareContext } = await import("@opennextjs/cloudflare");
      const cf = getCloudflareContext().cf as { region?: string; city?: string } | undefined;
      region = region || (cf?.region ?? null);
      city = city || (cf?.city ?? null);
    } catch { /* fuera de Cloudflare (desarrollo): sin ubicación */ }
  }
  const clean = (s: string | null) => (s ? s.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60) || null : null);
  return { country, region: country ? clean(region) : null, city: country ? clean(city) : null };
}

/**
 * Punto aproximado para el mapa en vivo: las coordenadas de la ciudad que Cloudflare estima para la red, redondeadas a
 * 0,1° (~11 km). Nunca la IP ni una ubicación precisa del dispositivo.
 */
export async function cfApproxPoint(): Promise<{ lat: number | null; lon: number | null }> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const cf = getCloudflareContext().cf as { latitude?: string | number; longitude?: string | number } | undefined;
    const lat = Number(cf?.latitude), lon = Number(cf?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return { lat: null, lon: null };
    return { lat: Math.round(lat * 10) / 10, lon: Math.round(lon * 10) / 10 };
  } catch { return { lat: null, lon: null }; }
}
