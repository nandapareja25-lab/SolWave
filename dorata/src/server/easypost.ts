import "server-only";
import { hmacHex } from "@/lib/stripe-signature";

/**
 * Cliente mínimo de EasyPost con fetch (sin SDK): funciona en Cloudflare Workers.
 * La clave vive SOLO en el servidor (EASYPOST_API_KEY). Una clave de prueba (EZTK…) crea etiquetas
 * ficticias gratis; la de producción (EZAK…) compra etiquetas reales con el saldo de la billetera.
 * Servicio único: USPS Ground Advantage (PC Postage de EasyPost, sin cuenta propia de USPS).
 */
const API = "https://api.easypost.com/v2";
export const SERVICE = "GroundAdvantage";

export const easypostConfigured = () => !!process.env.EASYPOST_API_KEY;
export const easypostTestMode = () => (process.env.EASYPOST_API_KEY ?? "").startsWith("EZTK");

export class EasyPostError extends Error {
  constructor(message: string, public status: number, public code: string | null) { super(message); }
}

async function ep<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const key = process.env.EASYPOST_API_KEY;
  if (!key) throw new EasyPostError("EASYPOST_NOT_CONFIGURED", 503, null);
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Basic ${btoa(`${key}:`)}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: string } };
  if (!res.ok) throw new EasyPostError(data.error?.message ?? `EASYPOST_${res.status}`, res.status, data.error?.code ?? null);
  return data as T;
}

export type Address = { name?: string | null; company?: string | null; street1?: string | null; street2?: string | null;
  city?: string | null; state?: string | null; zip: string; phone?: string | null; country?: string };
export type Parcel = { weight_oz: number; length_in: number; width_in: number; height_in: number };

type Rate = { id: string; carrier: string; service: string; rate: string; delivery_days: number | null };
type Shipment = {
  id: string; rates: Rate[]; messages?: { message?: string }[];
  tracking_code?: string | null; refund_status?: "submitted" | "refunded" | "rejected" | null;
  selected_rate?: Rate | null;
  postage_label?: { label_url?: string | null; label_pdf_url?: string | null } | null;
  tracker?: { id: string; public_url?: string | null } | null;
};

const clean = (a: Address) => Object.fromEntries(Object.entries({ ...a, country: a.country ?? "US" })
  .filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => [k, String(v).slice(0, 100)]));
export const toCents = (rate: string) => Math.round(Number(rate) * 100);

/** Crea un envío (sin comprarlo) y devuelve la tarifa de Ground Advantage. No cuesta etiqueta. */
export async function rateShipment(from: Address, to: Address, parcel: Parcel): Promise<{ shipmentId: string; rateId: string; rateCents: number; deliveryDays: number | null }> {
  const s = await ep<Shipment>("POST", "/shipments", { shipment: {
    from_address: clean(from), to_address: clean(to),
    parcel: { weight: parcel.weight_oz, length: parcel.length_in, width: parcel.width_in, height: parcel.height_in },
    options: { label_format: "PDF", label_size: "4x6" },
  } });
  const r = s.rates.find((x) => x.carrier === "USPS" && x.service === SERVICE);
  if (!r) throw new EasyPostError(s.messages?.map((m) => m.message).filter(Boolean).join(" · ") || "NO_GROUND_ADVANTAGE_RATE", 422, "NO_RATE");
  return { shipmentId: s.id, rateId: r.id, rateCents: toCents(r.rate), deliveryDays: r.delivery_days ?? null };
}

export type Bought = { shipmentId: string; rateId: string; trackingCode: string; labelUrl: string | null; trackerId: string | null; costCents: number; service: string };

const bought = (s: Shipment): Bought | null => s.tracking_code && s.selected_rate ? {
  shipmentId: s.id, rateId: s.selected_rate.id, trackingCode: s.tracking_code,
  labelUrl: s.postage_label?.label_pdf_url ?? s.postage_label?.label_url ?? null,
  trackerId: s.tracker?.id ?? null, costCents: toCents(s.selected_rate.rate), service: s.selected_rate.service,
} : null;

/** Compra la etiqueta. Si ya estaba comprada (doble clic), devuelve la existente en vez de cobrar otra. */
export async function buyShipment(shipmentId: string, rateId: string): Promise<Bought> {
  try {
    const s = await ep<Shipment>("POST", `/shipments/${encodeURIComponent(shipmentId)}/buy`, { rate: { id: rateId } });
    const b = bought(s); if (b) return b;
  } catch (e) {
    const existing = bought(await ep<Shipment>("GET", `/shipments/${encodeURIComponent(shipmentId)}`).catch(() => ({ id: shipmentId, rates: [] })));
    if (existing) return existing;
    throw e;
  }
  const again = bought(await ep<Shipment>("GET", `/shipments/${encodeURIComponent(shipmentId)}`));
  if (!again) throw new EasyPostError("LABEL_NOT_RETURNED", 502, null);
  return again;
}

/** Pide a USPS el reembolso de una etiqueta no usada (hasta 30 días). El dinero vuelve al saldo de EasyPost. */
export async function refundShipment(shipmentId: string): Promise<"submitted" | "refunded" | "rejected"> {
  const s = await ep<Shipment>("POST", `/shipments/${encodeURIComponent(shipmentId)}/refund`);
  return s.refund_status ?? "submitted";
}

export async function shipmentRefundStatus(shipmentId: string): Promise<"submitted" | "refunded" | "rejected" | null> {
  const s = await ep<Shipment>("GET", `/shipments/${encodeURIComponent(shipmentId)}`);
  return s.refund_status ?? null;
}

export const uspsTrackingUrl = (code: string) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(code)}`;

/**
 * Firma de los avisos de EasyPost: `X-Hmac-Signature: hmac-sha256-hex=<hex>`,
 * HMAC-SHA256 del cuerpo crudo con el secreto del webhook (normalizado NFKD, como hace EasyPost).
 */
export async function verifyEasyPostSignature(rawBody: string, header: string | null, secret: string): Promise<boolean> {
  if (!header || !secret) return false;
  const m = /^hmac-sha256-hex=([0-9a-f]{64})$/i.exec(header.trim());
  if (!m) return false;
  const expected = await hmacHex(secret.normalize("NFKD"), rawBody);
  const got = m[1]!.toLowerCase();
  if (got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
