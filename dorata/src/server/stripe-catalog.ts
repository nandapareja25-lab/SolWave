import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { stripe, StripeError, stripeConfigured } from "@/server/stripe";
import { publicStorageUrl } from "@/server/supabase/store-repo";
import {
  type CatalogItem, friendlyStripeError, isUpToDate, priceLookupKey, productPayload, shouldSell,
  stripeProductId, syncHash, variantsNeedingPrice,
} from "@/lib/stripe-catalog-plan";

/**
 * Sincroniza el catálogo publicado con Stripe. Supabase es la fuente de verdad.
 *  - Producto con id fijo (maxlo_<pieza>): reintentar nunca duplica.
 *  - Precio: Stripe no deja editar montos → se crea uno nuevo (con la clave de búsqueda trasladada),
 *    pasa a ser el predeterminado y el anterior se desactiva. Las ventas pasadas no cambian.
 *  - Una pieza que deja de venderse se archiva en Stripe (no se borra).
 * Solo corre contra la base de PRODUCCIÓN: así una copia de pruebas nunca toca el Stripe real.
 */
const PRODUCTION_REF = "rsjbhvlfqlpqethplawp";
export const catalogSyncEnabled = () =>
  stripeConfigured() && (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").includes(PRODUCTION_REF);

type StripeProduct = { id: string; livemode: boolean; active: boolean; default_price: string | null };
type StripePrice = { id: string; unit_amount: number | null; currency: string; product: string; active: boolean; livemode: boolean };

export function imageUrlFor(item: CatalogItem): string | null {
  const p = item.image_path;
  if (!p) return null;
  if (p.startsWith("/")) return `${process.env.NEXT_PUBLIC_SITE_URL ?? "https://maxlojewelry.com"}${p}`;
  return publicStorageUrl("product-media", p);
}

async function getProduct(id: string): Promise<StripeProduct | null> {
  try { return await stripe<StripeProduct>("GET", `/products/${id}`); }
  catch (e) { if (e instanceof StripeError && e.status === 404) return null; throw e; }
}

export type SyncOutcome = { id: string; name: string; result: "synced" | "archived" | "skipped" | "error"; message?: string };

export async function syncItem(sb: SupabaseClient, item: CatalogItem, force = false): Promise<SyncOutcome> {
  const name = item.name ?? item.id;
  const imageUrl = imageUrlFor(item);
  if (!force && isUpToDate(item, imageUrl)) return { id: item.id, name, result: "skipped" };
  const pid = item.sync?.stripe_product_id ?? stripeProductId(item);
  const record = (p: Record<string, unknown>) =>
    sb.rpc("admin_stripe_record", { p: { entity: item.kind, entity_id: item.id, stripe_product_id: pid, ...p } });

  try {
    if (!shouldSell(item)) {
      const existing = await getProduct(pid);
      if (existing?.active) await stripe("POST", `/products/${pid}`, { active: false });
      await record({ status: "archived", hash: syncHash(item, imageUrl), livemode: existing?.livemode ?? null });
      return { id: item.id, name, result: "archived" };
    }

    const body = productPayload(item, imageUrl);
    let product = await getProduct(pid);
    if (!product) {
      product = await stripe<StripeProduct>("POST", "/products", { id: pid, ...body, active: true }, `maxlo-product-${pid}`);
    } else {
      product = await stripe<StripeProduct>("POST", `/products/${pid}`, { ...body, active: true });
    }

    const newPrices: { entity: string; entity_id: string; stripe_price_id: string; amount_cents: number }[] = [];
    const retire: string[] = [];
    let defaultPrice: string | null = null;
    for (const v of item.variants) {
      const key = priceLookupKey(item.kind, v.id);
      const needs = variantsNeedingPrice(item).some((x) => x.id === v.id);
      if (!needs && v.stripe_price_id) { if (!defaultPrice) defaultPrice = v.stripe_price_id; continue; }
      // ¿Ya existe en Stripe un precio vigente con ese monto (p. ej. un intento anterior que no alcanzó a guardarse)?
      const found = await stripe<{ data: StripePrice[] }>("GET", "/prices", { lookup_keys: [key], active: true, limit: 1 });
      let price = found.data.find((p) => p.unit_amount === v.price_cents && p.currency === "usd" && p.product === pid) ?? null;
      if (!price) {
        price = await stripe<StripePrice>("POST", "/prices", {
          product: pid, currency: "usd", unit_amount: v.price_cents, lookup_key: key, transfer_lookup_key: true,
          metadata: { sku: v.sku, variant_id: v.id, maxlo_id: item.id },
        }, `maxlo-price-${v.id}-${v.price_cents}-${v.stripe_price_id ?? "first"}`);
      }
      newPrices.push({ entity: item.kind === "addon" ? "addon" : "variant", entity_id: v.id, stripe_price_id: price.id, amount_cents: v.price_cents });
      for (const old of [v.stripe_price_id, ...found.data.map((p) => p.id)]) if (old && old !== price.id) retire.push(old);
      if (!defaultPrice) defaultPrice = price.id;
    }
    // Primero el precio nuevo como predeterminado; luego se desactivan los anteriores (Stripe no deja archivar el predeterminado).
    if (defaultPrice && product.default_price !== defaultPrice) await stripe("POST", `/products/${pid}`, { default_price: defaultPrice });
    for (const old of [...new Set(retire)]) {
      try { await stripe("POST", `/prices/${old}`, { active: false }); }
      catch (e) { if (!(e instanceof StripeError && e.status === 404)) throw e; }
    }

    const { error } = await record({ status: "synced", hash: syncHash(item, imageUrl), livemode: product.livemode, prices: newPrices });
    if (error) throw new Error("Stripe quedó al día pero no se pudo guardar el enlace en la base. Reintenta.");
    return { id: item.id, name, result: "synced" };
  } catch (e) {
    const message = e instanceof StripeError ? friendlyStripeError(e.message, e.status) : e instanceof Error ? e.message.slice(0, 300) : "Error desconocido.";
    console.error("stripe_catalog_sync_failed", item.kind, item.id, message);
    await record({ status: "error", error: message });
    return { id: item.id, name, result: "error", message };
  }
}

export async function loadCatalog(sb: SupabaseClient): Promise<CatalogItem[]> {
  const { data, error } = await sb.rpc("admin_stripe_catalog");
  if (error) throw new Error("No se pudo leer el catálogo.");
  return (data ?? []) as CatalogItem[];
}

/** Sincroniza todo lo que esté desactualizado (o todo, con force). Uno por uno para no saturar Stripe. */
export async function syncAll(sb: SupabaseClient, force = false): Promise<SyncOutcome[]> {
  const out: SyncOutcome[] = [];
  for (const item of await loadCatalog(sb)) out.push(await syncItem(sb, item, force));
  return out;
}

/**
 * Tras guardar una pieza en el panel: refleja el cambio en Stripe sin bloquear el guardado.
 * Si falla, queda como "error" en Configuración › Stripe para reintentar.
 */
export async function syncProductAfterSave(sb: SupabaseClient, productId: string): Promise<void> {
  if (!catalogSyncEnabled()) return;
  try {
    const item = (await loadCatalog(sb)).find((i) => i.kind === "product" && i.id === productId);
    if (item) await syncItem(sb, item);
  } catch (e) {
    console.error("stripe_catalog_autosync_failed", productId, e instanceof Error ? e.message : "unknown");
  }
}

export async function syncAddonAfterSave(sb: SupabaseClient, addonId: string): Promise<void> {
  if (!catalogSyncEnabled()) return;
  try {
    const item = (await loadCatalog(sb)).find((i) => i.kind === "addon" && i.id === addonId);
    if (item) await syncItem(sb, item);
  } catch (e) {
    console.error("stripe_catalog_autosync_failed", addonId, e instanceof Error ? e.message : "unknown");
  }
}
