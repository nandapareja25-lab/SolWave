/** Nombre legible de un canal de tráfico (fuente + tipo). Separa Google Ads, Google orgánico y Google Shopping gratis. */
export const SOURCE_NAME: Record<string, string> = {
  directo: "Directo", google: "Google", instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook", pinterest: "Pinterest",
  youtube: "YouTube", whatsapp: "WhatsApp", email: "Email", bing: "Bing", otro: "Otros sitios",
};

export type ChannelGroup = "pagado" | "organico" | "shopping" | "directo";

export function channelGroup(source: string, medium: string): ChannelGroup {
  if (medium === "pago") return "pagado";
  if (medium === "shopping") return "shopping";
  if (source === "directo" || medium === "directo") return "directo";
  return "organico";
}

export function channelLabel(source: string, medium: string): string {
  const name = SOURCE_NAME[source] ?? source;
  if (medium === "pago") return source === "google" ? "Google Ads" : `${name} (anuncios)`;
  if (medium === "shopping") return "Google Shopping (fichas gratis)";
  if (source === "google" || source === "bing") return `${name} (búsqueda orgánica)`;
  return name;
}

/** Suma filas que terminan con el mismo nombre (p. ej. "Instagram" social sin medio). */
export function channelRows(rows: { source: string; medium: string; count: number }[]) {
  const m = new Map<string, { name: string; group: ChannelGroup; value: number }>();
  for (const r of rows) {
    const name = channelLabel(r.source, r.medium);
    const cur = m.get(name) ?? { name, group: channelGroup(r.source, r.medium), value: 0 };
    cur.value += Number(r.count);
    m.set(name, cur);
  }
  return [...m.values()].sort((a, b) => b.value - a.value);
}
