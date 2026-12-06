"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import { callSecretRpc } from "@/server/supabase/rpc";
import { buyShipment, easypostConfigured, easypostTestMode, rateShipment, refundShipment, shipmentRefundStatus, uspsTrackingUrl, type Address, type Parcel } from "@/server/easypost";
import type { ActionResult } from "@/components/admin/forms";

/**
 * Etiquetas USPS desde el panel. Dos pasos a propósito: "Cotizar" pide la tarifa real con la dirección
 * definitiva (no compra nada) y "Comprar" solo procede con la confirmación explícita de la dueña.
 */
const fail = (message: string): ActionResult => ({ ok: false, message });
const done = (message: string): ActionResult => ({ ok: true, message });
const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
const DRAFT_MAX_HOURS = 12;
const refresh = (ids: string[]) => { revalidatePath("/admin/pedidos"); revalidatePath("/admin/pedidos/etiquetas"); ids.forEach((i) => revalidatePath(`/admin/pedidos/${i}`)); revalidatePath("/admin/finanzas"); };
const log = (kind: string, ok: boolean, detail?: string) => callSecretRpc("shipping_api_log", { p_kind: kind, p_ok: ok, p_detail: detail ?? null }).catch(() => {});
const errText = (e: unknown) => (e instanceof Error ? e.message : "error").slice(0, 160);

type Sb = Extract<Awaited<ReturnType<typeof adminAction>>, { ok: true }>["sb"];
type StripeAddress = { name?: string | null; line1?: string | null; line2?: string | null; city?: string | null; state?: string | null; postal_code?: string | null; country?: string | null };

async function origin(sb: Sb): Promise<Address | null> {
  const { data: s } = await sb.from("shipping_settings").select("*").eq("id", 1).single();
  if (!s?.origin_zip || !s.origin_street1 || !s.origin_city || !s.origin_state) return null;
  return { name: s.origin_name, company: s.origin_company, street1: s.origin_street1, street2: s.origin_street2,
    city: s.origin_city, state: s.origin_state, zip: s.origin_zip, phone: s.origin_phone };
}

/** Cotiza una orden: crea el envío en EasyPost con la dirección real y guarda el borrador. No compra. */
async function quoteOne(sb: Sb, orderId: string, from: Address): Promise<{ ok: true; rateCents: number } | { ok: false; reason: string }> {
  const { data: o } = await sb.from("orders")
    .select("id,order_number,status,delivery_mode,shipping_address,customer_name,phone_e164,order_items(variant_id,quantity)")
    .eq("id", orderId).single();
  if (!o) return { ok: false, reason: "Pedido no encontrado." };
  if (o.delivery_mode === "pickup" || o.delivery_mode === "local") return { ok: false, reason: `#${o.order_number}: es entrega local o recogida, no lleva etiqueta.` };
  if (!["paid", "preparing"].includes(o.status)) return { ok: false, reason: `#${o.order_number}: solo pedidos pagados y sin enviar.` };
  const { data: active } = await sb.from("shipments").select("id").eq("order_id", orderId).eq("provider", "easypost").or("refund_status.is.null,refund_status.neq.refunded").limit(1);
  if (active?.length) return { ok: false, reason: `#${o.order_number}: ya tiene etiqueta.` };
  const a = (o.shipping_address ?? {}) as StripeAddress;
  const zip = (a.postal_code ?? "").replace(/\D/g, "").slice(0, 5);
  if (!a.line1 || !a.city || !a.state || zip.length !== 5) return { ok: false, reason: `#${o.order_number}: la dirección está incompleta.` };
  const lines = (o.order_items as { variant_id: string | null; quantity: number }[]).filter((i) => i.variant_id).map((i) => ({ variant_id: i.variant_id, quantity: i.quantity }));
  const parcel = await callSecretRpc<(Parcel & { package: string }) | null>("_shipping_parcel", { p_lines: lines }).catch(() => null);
  if (!parcel) return { ok: false, reason: "Activa al menos una caja en Configuración › Envíos." };
  try {
    const r = await rateShipment(from, { name: a.name ?? o.customer_name, street1: a.line1, street2: a.line2, city: a.city, state: a.state, zip, phone: o.phone_e164 }, parcel);
    await log("label_rates", true, String(o.order_number));
    const { error } = await sb.rpc("admin_label_draft_set", { p_order: orderId, p: {
      shipment_id: r.shipmentId, rate_id: r.rateId, rate_cents: r.rateCents, service: "GroundAdvantage", to_zip: zip, parcel } });
    if (error) return { ok: false, reason: `#${o.order_number}: no se pudo guardar la cotización.` };
    return { ok: true, rateCents: r.rateCents };
  } catch (e) {
    await log("label_rates", false, errText(e));
    return { ok: false, reason: `#${o.order_number}: USPS no dio tarifa (${errText(e)}). Revisa la dirección.` };
  }
}

/** Compra la etiqueta del borrador vigente y la registra (costo a Contabilidad, seguimiento automático). */
async function buyOne(sb: Sb, orderId: string): Promise<{ ok: true; costCents: number } | { ok: false; reason: string }> {
  const { data: d } = await sb.from("label_drafts").select("*").eq("order_id", orderId).maybeSingle();
  const { data: o } = await sb.from("orders").select("order_number,status").eq("id", orderId).single();
  if (!o) return { ok: false, reason: "Pedido no encontrado." };
  if (!d) return { ok: false, reason: `#${o.order_number}: primero cotiza la etiqueta.` };
  if (Date.now() - new Date(d.created_at).getTime() > DRAFT_MAX_HOURS * 3600_000) return { ok: false, reason: `#${o.order_number}: la cotización tiene más de ${DRAFT_MAX_HOURS} h. Vuelve a cotizar.` };
  if (!["paid", "preparing"].includes(o.status)) return { ok: false, reason: `#${o.order_number}: el pedido ya no está por enviar.` };
  try {
    const b = await buyShipment(d.easypost_shipment_id, d.rate_id);
    await log("label_buy", true, String(o.order_number));
    const { error } = await sb.rpc("admin_label_record_purchase", { p_order: orderId, p: {
      shipment_id: b.shipmentId, rate_id: b.rateId, service: b.service, tracking_number: b.trackingCode,
      tracking_url: uspsTrackingUrl(b.trackingCode), label_url: b.labelUrl, tracker_id: b.trackerId, label_cost_cents: b.costCents } });
    if (error) {
      console.error("label_bought_not_recorded", orderId, b.shipmentId);
      return { ok: false, reason: `#${o.order_number}: la etiqueta se compró (${b.trackingCode}) pero no se pudo registrar. Recarga la página; si no aparece, escríbenos.` };
    }
    return { ok: true, costCents: b.costCents };
  } catch (e) {
    await log("label_buy", false, errText(e));
    return { ok: false, reason: `#${o.order_number}: no se compró (${errText(e)}). No se cobró nada.` };
  }
}

const ids = (form: FormData) => [...new Set(form.getAll("order_id").map(String))].filter((x) => z.string().uuid().safeParse(x).success).slice(0, 50);

export async function quoteLabels(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!easypostConfigured()) return fail("EasyPost todavía no está conectado (falta la clave en Cloudflare).");
  const list = ids(form); if (!list.length) return fail("Elige al menos un pedido.");
  const from = await origin(auth.sb); if (!from) return fail("Completa la dirección de origen en Configuración › Envíos.");
  const out: string[] = []; let okN = 0;
  for (const id of list) { const r = await quoteOne(auth.sb, id, from); if (r.ok) okN++; else out.push(r.reason); }
  refresh(list);
  const head = okN ? `${okN === 1 ? "1 pedido cotizado" : `${okN} pedidos cotizados`}. Revisa la tarifa y la diferencia antes de comprar.` : "No se pudo cotizar.";
  return out.length ? (okN ? done(`${head} ${out.join(" ")}`) : fail(`${head} ${out.join(" ")}`)) : done(head);
}

export async function buyLabels(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!easypostConfigured()) return fail("EasyPost todavía no está conectado.");
  if (form.get("confirm") !== "on") return fail("Marca la casilla para confirmar la compra.");
  const list = ids(form); if (!list.length) return fail("Elige al menos un pedido.");
  const out: string[] = []; let okN = 0; let total = 0;
  for (const id of list) { const r = await buyOne(auth.sb, id); if (r.ok) { okN++; total += r.costCents; } else out.push(r.reason); }
  refresh(list);
  const mode = easypostTestMode() ? " (MODO PRUEBA: etiquetas ficticias, sin cobro)" : "";
  const head = okN ? `${okN === 1 ? "1 etiqueta comprada" : `${okN} etiquetas compradas`} por ${usd(total)}${mode}. Ya puedes imprimirlas; el seguimiento y el correo a la clienta son automáticos.` : "No se compró ninguna etiqueta.";
  return out.length ? (okN ? done(`${head} ${out.join(" ")}`) : fail(`${head} ${out.join(" ")}`)) : done(head);
}

const shipmentId = (form: FormData) => z.string().uuid().safeParse(form.get("shipment_id"));

export async function refundLabel(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const s = shipmentId(form); if (!s.success) return fail("Etiqueta no válida.");
  const { data: sh } = await auth.sb.from("shipments").select("id,order_id,easypost_shipment_id,refund_status,tracking_status,shipped_at,created_at").eq("id", s.data).single();
  if (!sh?.easypost_shipment_id) return fail("Esta etiqueta no se compró por EasyPost.");
  if (sh.refund_status) return fail("El reembolso de esta etiqueta ya se pidió.");
  if (sh.shipped_at || (sh.tracking_status && sh.tracking_status !== "pre_transit" && sh.tracking_status !== "unknown")) return fail("USPS ya escaneó el paquete: esta etiqueta ya no se puede reembolsar.");
  if (Date.now() - new Date(sh.created_at).getTime() > 30 * 86400_000) return fail("Pasaron más de 30 días: USPS ya no reembolsa esta etiqueta.");
  try {
    const status = await refundShipment(sh.easypost_shipment_id);
    await log("refund", true, status);
    await auth.sb.rpc("admin_label_refund_set", { p_shipment: sh.id, p_status: status });
    refresh([sh.order_id]);
    return done(status === "refunded" ? "Etiqueta reembolsada: el dinero volvió al saldo de EasyPost." : "Reembolso solicitado. USPS lo aprueba en unos días y el dinero vuelve al saldo de EasyPost; lo verás aquí y en Contabilidad automáticamente.");
  } catch (e) {
    await log("refund", false, errText(e));
    return fail(`EasyPost no aceptó el reembolso (${errText(e)}).`);
  }
}

export async function refreshLabelRefund(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const s = shipmentId(form); if (!s.success) return fail("Etiqueta no válida.");
  const { data: sh } = await auth.sb.from("shipments").select("id,order_id,easypost_shipment_id").eq("id", s.data).single();
  if (!sh?.easypost_shipment_id) return fail("Esta etiqueta no se compró por EasyPost.");
  try {
    const status = await shipmentRefundStatus(sh.easypost_shipment_id);
    if (status) await auth.sb.rpc("admin_label_refund_set", { p_shipment: sh.id, p_status: status });
    refresh([sh.order_id]);
    return done(status === "refunded" ? "Reembolsada: registrada en Contabilidad." : status === "rejected" ? "USPS rechazó el reembolso." : "Sigue en revisión por USPS.");
  } catch (e) {
    return fail(`No se pudo consultar (${errText(e)}).`);
  }
}
