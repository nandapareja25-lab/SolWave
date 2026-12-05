/**
 * Reglas puras de la sincronización del catálogo con Stripe (sin red, con pruebas).
 * Supabase manda: aquí solo se decide QUÉ hay que hacer en Stripe para que refleje la base.
 */
export type CatalogVariant = {
  id: string; sku: string; code: string | null; title: string | null; price_cents: number;
  stripe_price_id: string | null; stripe_amount: number | null;
};
export type CatalogItem = {
  kind: "product" | "addon"; id: string; status: string; name: string | null; name_en: string | null;
  description: string | null; category: string | null; image_path: string | null; variants: CatalogVariant[];
  sync: { stripe_product_id: string | null; status: string; synced_hash: string | null; last_error: string | null;
          last_synced_at: string | null; livemode: boolean | null } | null;
};

/** Identificador fijo del producto en Stripe: crear dos veces la misma pieza es imposible. */
export function stripeProductId(item: Pick<CatalogItem, "kind" | "id">): string {
  return `maxlo_${item.kind === "addon" ? "addon_" : ""}${item.id.replace(/-/g, "")}`;
}
/** Clave de búsqueda del precio vigente de una variante (se traslada al precio nuevo al cambiarlo). */
export function priceLookupKey(kind: CatalogItem["kind"], variantId: string): string {
  return `maxlo_${kind === "addon" ? "a" : "v"}_${variantId.replace(/-/g, "")}`;
}

/** ¿Se vende hoy? Solo piezas publicadas con al menos un precio, o la bolsa activa. */
export const shouldSell = (item: CatalogItem) => item.status === "active" && item.variants.length > 0 && !!item.name;

/** Lo que Stripe debe mostrar. Nunca costos ni márgenes. */
export function productPayload(item: CatalogItem, imageUrl: string | null) {
  const single = item.variants.length === 1 ? item.variants[0] : null;
  const desc = (item.description ?? "").replace(/\s+/g, " ").trim().slice(0, 500);
  const metadata: Record<string, string> = {
    maxlo_id: item.id, kind: item.kind,
    skus: item.variants.map((v) => v.sku).join(",").slice(0, 500),
  };
  if (single?.sku) metadata.sku = single.sku;
  if (single?.code) metadata.internal_code = single.code;
  if (item.name_en) metadata.name_en = item.name_en.slice(0, 500);
  if (item.category) metadata.category = item.category.slice(0, 500);
  return {
    name: (item.name ?? "").slice(0, 250),
    description: desc || undefined,
    images: imageUrl ? [imageUrl] : undefined,
    metadata,
  };
}

/** Huella de lo sincronizado: si no cambia nada, no se llama a Stripe. */
export function syncHash(item: CatalogItem, imageUrl: string | null): string {
  const s = JSON.stringify([item.status, item.name, item.name_en, item.description, item.category, imageUrl,
    item.variants.map((v) => [v.id, v.sku, v.code, v.price_cents])]);
  let h = 2166136261; // FNV-1a 32 bits: basta para detectar cambios (no es seguridad)
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, "0") + s.length.toString(16);
}

/** Variantes cuyo precio en Stripe no coincide con el de la base. */
export const variantsNeedingPrice = (item: CatalogItem) =>
  item.variants.filter((v) => !v.stripe_price_id || v.stripe_amount !== v.price_cents);

/** ¿Está al día? (mismo contenido, mismos precios y sin error pendiente) */
export function isUpToDate(item: CatalogItem, imageUrl: string | null): boolean {
  if (!item.sync) return false;
  if (!shouldSell(item)) return item.sync.status === "archived";
  return item.sync.status === "synced" && item.sync.synced_hash === syncHash(item, imageUrl) && variantsNeedingPrice(item).length === 0;
}

/** Mensaje corto y claro para el panel a partir de un error de Stripe. */
export function friendlyStripeError(message: string, status?: number): string {
  if (status === 401) return "Stripe rechazó la clave del servidor. Revisa la clave secreta en Cloudflare.";
  if (status === 429) return "Stripe pidió esperar (demasiadas solicitudes). Reintenta en un minuto.";
  if (/Not a valid URL|image/i.test(message)) return `La foto no se pudo enviar a Stripe: ${message}`.slice(0, 300);
  return message.slice(0, 300) || "Error desconocido de Stripe.";
}
