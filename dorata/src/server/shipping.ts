import "server-only";
import { memo } from "@/server/memo";
import { cache } from "react";
import { callSecretRpc } from "@/server/supabase/rpc";
import { easypostConfigured, rateShipment, type Address, type Parcel } from "@/server/easypost";

type Lookup = {
  ship_active: boolean; flat_cents: number | null; ready: boolean; can_fetch: boolean;
  parcel: (Parcel & { package_id: string; package: string; jewels: number }) | null;
  quote: { id: string; rate_cents: number; delivery_days: number | null } | null;
  origin: Address;
  free_over_cents: number | null; eta_min_days: number | null; eta_max_days: number | null;
  pickup: { area: string | null; note_es: string | null; note_en: string | null; days?: number[] } | null;
  local: { center: string | null; area: string | null; radius: number | null; zips: string[]; eta_min_days: number | null; eta_max_days: number | null; days?: number[]; min_cents?: number | null } | null;
};

export type CartShipping = {
  ship: { status: "ok"; rateCents: number; freeOverCents: number | null; etaMin: number | null; etaMax: number | null }
      | { status: "inactive" | "unavailable" | "invalid_zip" };
  pickup: { area: string | null; note: string | null } | null;
};

/**
 * Tarifa de envío para el carrito. Primero la caché (gratis); solo si no hay una vigente para ese
 * destino, peso y caja se le pide a EasyPost, respetando el tope mensual de cotizaciones.
 */
export async function cartShipping(zip: string, items: { variant_id: string; quantity: number }[], locale: "es" | "en"): Promise<CartShipping> {
  const l = await callSecretRpc<Lookup>("shipping_quote_lookup", { p: { zip, items } });
  const pickup = l.pickup ? { area: l.pickup.area, note: (locale === "en" ? l.pickup.note_en : l.pickup.note_es) ?? l.pickup.note_es } : null;
  const ok = (rateCents: number) => ({ status: "ok" as const, rateCents, freeOverCents: l.free_over_cents, etaMin: l.eta_min_days, etaMax: l.eta_max_days });
  if (l.flat_cents != null) return { ship: ok(l.flat_cents), pickup }; // tarifa fija: no se cotiza
  if (!l.ship_active) return { ship: { status: "inactive" }, pickup };
  if (!/^\d{5}$/.test(zip)) return { ship: { status: "invalid_zip" }, pickup };
  if (l.quote) return { ship: ok(l.quote.rate_cents), pickup };
  if (!l.ready || !l.parcel || !l.can_fetch || !easypostConfigured()) {
    if (!l.can_fetch) console.error("shipping_quote_cap_reached");
    return { ship: { status: "unavailable" }, pickup };
  }
  try {
    const r = await rateShipment(l.origin, { zip }, l.parcel);
    await callSecretRpc("shipping_api_log", { p_kind: "quote", p_ok: true, p_detail: zip.slice(0, 3) });
    const q = await callSecretRpc<{ rate_cents: number } | null>("shipping_quote_store", { p: {
      zip, rate_cents: r.rateCents, delivery_days: r.deliveryDays, parcel: l.parcel } });
    return { ship: ok(q?.rate_cents ?? r.rateCents), pickup };
  } catch (e) {
    const msg = e instanceof Error ? e.message.slice(0, 200) : "unknown";
    await callSecretRpc("shipping_api_log", { p_kind: "quote", p_ok: false, p_detail: msg }).catch(() => {});
    // Código postal inexistente u otro rechazo de USPS: se le pide revisar el código.
    return { ship: { status: /zip|postal|address/i.test(msg) ? "invalid_zip" : "unavailable" }, pickup };
  }
}

export type DeliveryConfig = {
  ship: boolean; freeOverCents: number | null; etaMin: number | null; etaMax: number | null;
  /** Tarifa fija (sin cotizar por código postal) mientras EasyPost no está en uso. */
  flatCents: number | null;
  pickup: { area: string | null; note: string | null } | null;
  /** Entrega local gratis: códigos postales de la zona (son públicos: se valida otra vez en la base al pagar). */
  local: { area: string | null; radius: number | null; zips: string[]; etaMin: number | null; etaMax: number | null; minCents: number | null } | null;
  /** Días de entrega local y recogida (0 = domingo … 6 = sábado). */
  days: number[];
};

/** Opciones de entrega para el carrito (sin código postal todavía). Si algo falla, el carrito sigue como antes. */
export const deliveryConfig = cache(async (locale: "es" | "en"): Promise<DeliveryConfig | null> => {
  try {
    const l = await memo("shipping_lookup", 60_000, () => callSecretRpc<Lookup>("shipping_quote_lookup", { p: {} }));
    const flat = l.flat_cents ?? null;
    if (!l.ship_active && flat == null && !l.pickup && !l.local) return null;
    return { ship: l.ship_active || flat != null, flatCents: flat, freeOverCents: l.free_over_cents, etaMin: l.eta_min_days, etaMax: l.eta_max_days,
      pickup: l.pickup ? { area: l.pickup.area, note: (locale === "en" ? l.pickup.note_en : l.pickup.note_es) ?? l.pickup.note_es } : null,
      local: l.local ? { area: l.local.area, radius: l.local.radius, zips: l.local.zips ?? [], etaMin: l.local.eta_min_days, etaMax: l.local.eta_max_days, minCents: l.local.min_cents ?? null } : null,
      days: l.local?.days ?? l.pickup?.days ?? [1, 2, 3, 4, 5, 6] };
  } catch { return null; }
});
