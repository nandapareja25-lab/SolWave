"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import { refundPayment, StripeError } from "@/server/stripe";
import { sendOrderEmail } from "@/server/email";
import { sendPickupReminder, sendRefundEmail, sendReturnEmail } from "@/server/email-flows";
import { parseDollarsToCents } from "@/lib/pricing";
import type { ActionResult } from "@/components/admin/forms";

const fail = (message: string): ActionResult => ({ ok: false, message });
const done = (message: string): ActionResult => ({ ok: true, message });

const ERR: Record<string, string> = {
  INSUFFICIENT_STOCK: "No hay suficientes unidades de una de las piezas. Revisa el inventario.",
  INVALID_ITEMS: "Revisa las piezas: cantidad de 1 a 50 y precio mayor que 0.",
  DUPLICATE_ITEMS: "Una pieza aparece dos veces: súmala en una sola línea.",
  DISCOUNT_TOO_HIGH: "El descuento no puede ser mayor que el valor de las piezas.",
  NAME_REQUIRED: "Escribe el nombre de la clienta.",
  INVALID_EMAIL: "El correo no es válido.",
  INVALID_TRANSITION: "Ese paso ya no aplica al estado actual del pedido. Recarga la página.",
  ALREADY_PACKED: "Este pedido ya se empacó.",
  PACKAGING_MISSING: "Alguna joya del pedido no tiene empaque asignado. Elige uno para esas joyas o asígnalo en Finanzas › Empaques.",
  PACKAGING_NO_MATERIALS: "Ese empaque no tiene materiales ligados. Revísalo en Finanzas › Empaques.",
  MATERIAL_SHORT: "No hay suficientes insumos de empaque. Registra la compra en Finanzas › Compras.",
  INVALID_URL: "El enlace de seguimiento debe empezar por https://",
  INVALID_AMOUNT: "El monto debe ser mayor que 0 y no superar lo que queda por devolver.",
  REASON_REQUIRED: "Escribe el motivo.",
  NOT_PAID: "Este pedido no tiene un pago que devolver.",
  USE_REFUND: "Un pedido cobrado se cancela con un reembolso.",
  FORBIDDEN: "Tu rol no permite esta acción.",
};
const msg = (e: { message: string } | null, fallback = "No se pudo guardar. Inténtalo de nuevo.") => {
  if (!e) return fallback;
  const code = Object.keys(ERR).find((k) => e.message.includes(k));
  return code ? ERR[code]! : fallback;
};
const refresh = (id?: string) => { revalidatePath("/admin/pedidos"); if (id) revalidatePath(`/admin/pedidos/${id}`); revalidatePath("/admin/finanzas"); };
const cents = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); return s === "" ? 0 : parseDollarsToCents(s) ?? Number.NaN; };

// ---------- Venta manual ----------
const addressSchema = z.object({
  line1: z.string().trim().max(120), city: z.string().trim().max(60),
  state: z.string().trim().toUpperCase().regex(/^([A-Z]{2})?$/, "Escribe el estado con 2 letras (ej. NJ)."),
  postal_code: z.string().trim().regex(/^(\d{5})?$/, "El código postal debe tener 5 números."),
});
const manualSchema = z.object({
  channel: z.enum(["instagram", "tiktok", "whatsapp", "in_person", "other"]),
  customer_name: z.string().trim().min(1, "Escribe el nombre de la clienta.").max(120),
  email: z.string().trim().max(254).refine((v) => v === "" || z.string().email().safeParse(v).success, "El correo no es válido."),
  phone: z.string().trim().max(20),
  instagram: z.string().trim().max(60),
  note: z.string().trim().max(500),
  paid: z.enum(["yes", "no"]),
  method_label: z.string().trim().max(40),
  delivery_mode: z.enum(["pickup", "local", "ship"]),
  tax_payer: z.enum(["customer", "maxlo"]),
  discount_code: z.string().trim().max(40),
  issue_certificate: z.enum(["yes", "no"]),
  items: z.array(z.object({ variant_id: z.string().uuid(), quantity: z.number().int().min(1).max(50), unit_price_cents: z.number().int().min(1) })).min(1, "Agrega al menos una pieza.").max(30),
});

type ManualQuote = {
  subtotal_cents: number; discount_cents: number; shipping_cents: number; delivery_mode: string;
  tax: { state: string | null; taxable: boolean; rate: number; due_cents: number; collectible: boolean; collect_from: string | null };
  tax_payer: "customer" | "maxlo" | null; tax_cents: number; tax_absorbed_cents: number; total_cents: number;
  discount: { code: string; amount_cents: number; free_shipping: boolean } | null;
};
export type QuoteResult = { ok: true; quote: ManualQuote } | { ok: false; message: string };

const QUOTE_ERR: Record<string, string> = {
  DISCOUNT_INVALID: "Ese código no existe, venció o no está activo.",
  DISCOUNT_EXHAUSTED: "Ese código ya alcanzó su límite de usos.",
  DISCOUNT_MIN_SUBTOTAL: "La compra no alcanza el mínimo de ese código.",
  DISCOUNT_NEEDS_EMAIL: "Ese código pide el correo de la clienta.",
  DISCOUNT_FIRST_ORDER: "Ese código es solo para la primera compra de esa clienta.",
  DISCOUNT_NOT_APPLICABLE: "Ese código no aplica a estas piezas.",
  DISCOUNT_TOO_HIGH: "El descuento no puede ser mayor que el valor de las piezas.",
  ADDRESS_REQUIRED: "Para envío escribe al menos el estado de la dirección.",
};
const quoteMsg = (e: { message: string }) => { const k = Object.keys(QUOTE_ERR).find((c) => e.message.includes(c)); return k ? QUOTE_ERR[k]! : msg(e); };

function manualPayload(form: FormData): { ok: true; p: Record<string, unknown>; certificate: boolean } | { ok: false; message: string } {
  let items: unknown;
  try { items = JSON.parse(String(form.get("items") ?? "[]")); } catch { return { ok: false, message: "Agrega al menos una pieza." }; }
  const raw = Object.fromEntries(form) as Record<string, string>;
  const d = manualSchema.safeParse({ ...raw, items, email: raw.email ?? "", phone: raw.phone ?? "", instagram: raw.instagram ?? "", note: raw.note ?? "",
    method_label: raw.method_label ?? "", discount_code: raw.discount_code ?? "", tax_payer: raw.tax_payer || "customer",
    delivery_mode: raw.delivery_mode || "pickup", issue_certificate: raw.issue_certificate === "yes" ? "yes" : "no" });
  if (!d.success) return { ok: false, message: d.error.issues[0]?.message ?? "Revisa los datos." };
  const a = addressSchema.safeParse({ line1: raw.line1 ?? "", city: raw.city ?? "", state: raw.state ?? "", postal_code: raw.postal_code ?? "" });
  if (!a.success) return { ok: false, message: a.error.issues[0]?.message ?? "Revisa la dirección." };
  if (d.data.delivery_mode === "ship" && (!a.data.state || !a.data.postal_code)) return { ok: false, message: "Para envío escribe el estado y el código postal." };
  const discount = cents(form.get("discount")), shipping = cents(form.get("shipping")), fee = cents(form.get("fee"));
  if ([discount, shipping, fee].some((n) => Number.isNaN(n) || n < 0)) return { ok: false, message: "Revisa los montos: usa números como 12.50." };
  const { issue_certificate, ...rest } = d.data;
  return { ok: true, certificate: issue_certificate === "yes", p: {
    ...rest, paid: d.data.paid === "yes", discount_code: d.data.discount_code || null,
    discount_cents: d.data.discount_code ? 0 : discount, shipping_cents: d.data.delivery_mode === "pickup" ? 0 : shipping,
    fee_cents: d.data.paid === "yes" && fee > 0 ? fee : null,
    address: d.data.delivery_mode === "pickup" ? null : { ...a.data, country: "US" },
  } };
}

/** Vista previa: la misma cuenta que hará la base al guardar (impuesto, descuento, envío). */
export async function quoteManualOrder(form: FormData): Promise<QuoteResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return { ok: false, message: auth.error };
  const m = manualPayload(form); if (!m.ok) return m;
  const { data, error } = await auth.sb.rpc("admin_manual_order_quote", { p: m.p });
  if (error) return { ok: false, message: quoteMsg(error) };
  return { ok: true, quote: data as ManualQuote };
}

export async function createManualOrder(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const m = manualPayload(form); if (!m.ok) return fail(m.message);
  const { data, error } = await auth.sb.rpc("admin_create_manual_order", { p: m.p });
  if (error) return fail(quoteMsg(error));
  const orderId = (data as { order_id: string }).order_id;
  // La tarjeta de autenticidad se emite con la misma función del pedido; si falla, el pedido queda registrado igual.
  let certNote = "";
  if (m.certificate && m.p.paid) {
    const { error: ce } = await auth.sb.rpc("issue_certificates", { p_order_id: orderId });
    if (ce) certNote = "&certificado=pendiente";
  }
  refresh();
  redirect(`/admin/pedidos/${orderId}?nuevo=1${certNote}`);
}

// ---------- Acciones de un pedido ----------
const id = (form: FormData) => z.string().uuid().safeParse(form.get("order_id"));

export async function markPaid(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const o = id(form); if (!o.success) return fail("Pedido no válido.");
  const fee = cents(form.get("fee"));
  if (Number.isNaN(fee) || fee < 0) return fail("Revisa la comisión: usa números como 1.20.");
  const { error } = await auth.sb.rpc("admin_order_mark_paid", { p_order: o.data, p_method: String(form.get("method_label") ?? ""), p_fee: fee > 0 ? fee : null });
  if (error) return fail(msg(error));
  refresh(o.data); return done("Pago registrado.");
}

export async function setStatus(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("staff"); if (!auth.ok) return fail(auth.error);
  const o = id(form); if (!o.success) return fail("Pedido no válido.");
  const to = z.enum(["preparing", "delivered"]).safeParse(form.get("to")); if (!to.success) return fail("Estado no válido.");
  const { error } = await auth.sb.rpc("admin_order_set_status", { p_order: o.data, p_status: to.data, p_note: null });
  if (error) return fail(msg(error));
  refresh(o.data); return done(to.data === "delivered" ? "Marcado como entregado." : "Marcado como preparando.");
}

export async function packOrder(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const o = id(form); if (!o.success) return fail("Pedido no válido.");
  // el empaque sale de cada joya; el elegido aquí solo cubre joyas que aún no tienen empaque asignado
  const raw = String(form.get("packaging_type_id") ?? "");
  const t = z.string().uuid().safeParse(raw); if (raw && !t.success) return fail("Elige el empaque.");
  const { error } = await auth.sb.rpc("admin_order_pack", { p_order: o.data, p_type: t.success ? t.data : null });
  if (error) return fail(msg(error));
  refresh(o.data); return done("Empacado: los insumos se descontaron de Materiales.");
}

export async function shipOrder(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("staff"); if (!auth.ok) return fail(auth.error);
  const o = id(form); if (!o.success) return fail("Pedido no válido.");
  const label = cents(form.get("label_cost"));
  if (Number.isNaN(label) || label < 0) return fail("Revisa el costo de la guía: usa números como 5.40.");
  const s = (k: string) => String(form.get(k) ?? "").trim().slice(0, 200);
  const { error } = await auth.sb.rpc("admin_order_ship", { p_order: o.data, p: {
    carrier: s("carrier"), tracking_number: s("tracking_number"), tracking_url: s("tracking_url"), label_cost_cents: label > 0 ? label : null } });
  if (error) return fail(msg(error));
  await sendOrderEmail(o.data, "shipped");
  refresh(o.data); return done("Marcado como enviado. Si la clienta dejó correo, le avisamos.");
}

export async function cancelOrder(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const o = id(form); if (!o.success) return fail("Pedido no válido.");
  const { error } = await auth.sb.rpc("admin_order_cancel", { p_order: o.data, p_reason: String(form.get("reason") ?? "").slice(0, 300) });
  if (error) return fail(msg(error));
  refresh(o.data); return done("Pedido cancelado. Las piezas volvieron al inventario.");
}

/** Reembolso: en pedidos de la web primero se devuelve el dinero en Stripe y luego se registra. */
export async function refundOrder(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const o = id(form); if (!o.success) return fail("Pedido no válido.");
  const amount = cents(form.get("amount"));
  if (Number.isNaN(amount) || amount < 1) return fail(ERR.INVALID_AMOUNT!);
  const reason = String(form.get("reason") ?? "").trim().slice(0, 300);
  if (!reason) return fail(ERR.REASON_REQUIRED!);
  const restock = form.get("restock") === "on";
  const { data: order } = await auth.sb.from("orders").select("payment_provider,stripe_payment_intent_id,total_cents,refunded_cents").eq("id", o.data).single();
  if (!order) return fail("Pedido no encontrado.");
  if (amount > order.total_cents - order.refunded_cents) return fail(ERR.INVALID_AMOUNT!);

  let providerRef: string | null = null;
  if (order.payment_provider === "stripe") {
    if (!order.stripe_payment_intent_id) return fail("Este pedido no tiene el pago de Stripe registrado. Revísalo en Stripe.");
    try {
      // misma clave = mismo reembolso, aunque se presione dos veces
      const r = await refundPayment(order.stripe_payment_intent_id, amount, `refund-${o.data}-${order.refunded_cents}-${amount}`);
      providerRef = r.id;
    } catch (e) {
      return fail(e instanceof StripeError && e.status === 503 ? "Stripe no está conectado en el servidor." : "Stripe no aceptó el reembolso. No se registró nada; revisa el pago en Stripe.");
    }
  }
  const { error } = await auth.sb.rpc("admin_order_refund", { p_order: o.data, p_amount: amount, p_reason: reason, p_restock: restock, p_provider_ref: providerRef });
  if (error) {
    if (providerRef) console.error("refund_registered_in_stripe_only", o.data, providerRef);
    return fail(providerRef ? `Stripe devolvió el dinero (${providerRef}) pero no se pudo registrar aquí. Escríbenos para corregirlo.` : msg(error));
  }
  await sendRefundEmail(o.data, amount, `${order.refunded_cents}-${amount}`);
  refresh(o.data);
  return done(`Reembolso registrado${providerRef ? " y enviado a la tarjeta de la clienta" : ""}${restock ? ". Las piezas volvieron al inventario" : ""}.`);
}

export async function addNote(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("staff"); if (!auth.ok) return fail(auth.error);
  const o = id(form); if (!o.success) return fail("Pedido no válido.");
  const { error } = await auth.sb.rpc("admin_order_note", { p_order: o.data, p_note: String(form.get("note") ?? "").slice(0, 1000) });
  if (error) return fail("Escribe la nota (máximo 1000 caracteres).");
  refresh(o.data); return done("Nota guardada.");
}

// ---------- Certificados físicos (registro de entrega) ----------
export async function issueCertificates(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("staff"); if (!auth.ok) return fail(auth.error);
  const id = z.string().uuid().safeParse(form.get("order_id"));
  if (!id.success) return fail("Pedido no válido.");
  const { data, error } = await auth.sb.rpc("issue_certificates", { p_order_id: id.data });
  if (error) return fail(error.message.includes("ALREADY_ISSUED") ? "Los certificados de este pedido ya están registrados." : error.message.includes("NOT_PAID") ? "Solo se registran certificados de pedidos pagados." : msg(error));
  refresh(id.data);
  return done(`${data === 1 ? "1 tarjeta registrada" : `${data} tarjetas registradas`}. Escribe el código de cada una en la tarjeta física.`);
}

// ---------- Cambios y devoluciones ----------
const RETURN_ERR: Record<string, string> = {
  NOT_PAID: "Solo pedidos pagados pueden tener cambios o devoluciones.",
  NOT_FOUND: "No encontramos esa pieza en el pedido.",
  INVALID_TRANSITION: "Ese paso ya no aplica a la solicitud. Recarga la página.",
  REASON_REQUIRED: "Escribe el motivo del rechazo.",
  INSPECTION_REQUIRED: "Primero registra la inspección: la pieza debe estar aprobada antes de reembolsar o entregar el cambio.",
  INVALID: "Elige el resultado de la inspección.",
  REFUND_REQUIRED: "Elige el reembolso que hiciste. Si aún no lo haces, usa primero «Reembolsar».",
};
const returnMsg = (e: { message: string }) => { const k = Object.keys(RETURN_ERR).find((c) => e.message.includes(c)); return k ? RETURN_ERR[k]! : msg(e); };

export async function createReturn(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("staff"); if (!auth.ok) return fail(auth.error);
  const d = z.object({
    order_id: z.string().uuid(),
    order_item_id: z.string().uuid().or(z.literal("")),
    kind: z.enum(["exchange", "return"]),
    cause: z.enum(["change_of_mind", "store_error", "defective"]),
    reason: z.string().trim().min(3, "Escribe qué pidió la clienta.").max(1000),
  }).safeParse({ order_item_id: "", ...Object.fromEntries(form) });
  if (!d.success) return fail(d.error.issues[0]?.message ?? "Revisa los datos.");
  const { error } = await auth.sb.rpc("admin_create_return", {
    p_order_id: d.data.order_id, p_order_item_id: d.data.order_item_id || null, p_kind: d.data.kind, p_cause: d.data.cause, p_reason: d.data.reason,
  });
  if (error) return fail(returnMsg(error));
  refresh(d.data.order_id);
  return done("Solicitud registrada. Revisa abajo si está dentro de los 14 días y si la pieza aplica.");
}

export async function updateReturn(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("staff"); if (!auth.ok) return fail(auth.error);
  const d = z.object({
    order_id: z.string().uuid(), return_id: z.string().uuid(),
    status: z.enum(["approved", "rejected", "received", "refunded", "exchanged", "closed"]),
    notes: z.string().trim().max(1000), refund_id: z.string().uuid().or(z.literal("")),
  }).safeParse({ notes: "", refund_id: "", ...Object.fromEntries(form) });
  if (!d.success) return fail("Elige el siguiente paso.");
  if (d.data.status === "refunded" && !d.data.refund_id) return fail(RETURN_ERR.REFUND_REQUIRED!);
  const { error } = await auth.sb.rpc("admin_update_return", { p_id: d.data.return_id, p_status: d.data.status, p_notes: d.data.notes, p_refund_id: d.data.refund_id || null });
  if (error) return fail(returnMsg(error));
  if (d.data.status === "approved" || d.data.status === "rejected") await sendReturnEmail(d.data.return_id, d.data.status);
  refresh(d.data.order_id);
  return done(d.data.status === "approved" || d.data.status === "rejected" ? "Solicitud actualizada. Le enviamos un correo a la clienta." : "Solicitud actualizada.");
}

/** Resultado de la inspección (3 días hábiles desde que llega la pieza). */
export async function inspectReturn(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("staff"); if (!auth.ok) return fail(auth.error);
  const d = z.object({
    order_id: z.string().uuid(), return_id: z.string().uuid(),
    result: z.enum(["accepted", "rejected"], { message: RETURN_ERR.INVALID }),
    notes: z.string().trim().max(1000),
  }).safeParse({ notes: "", ...Object.fromEntries(form) });
  if (!d.success) return fail(d.error.issues[0]?.message ?? "Revisa los datos.");
  const ship = cents(form.get("return_shipping"));
  if (Number.isNaN(ship) || ship < 0) return fail("Revisa el costo del envío de vuelta: usa números como 8.50.");
  const { error } = await auth.sb.rpc("admin_inspect_return", { p_id: d.data.return_id, p_result: d.data.result, p_notes: d.data.notes, p_return_shipping_cents: ship > 0 ? ship : null });
  if (error) return fail(returnMsg(error));
  await sendReturnEmail(d.data.return_id, "inspection");
  refresh(d.data.order_id);
  return done("Inspección guardada. Le enviamos el resultado a la clienta.");
}

/** Recordatorio de recogida: la reserva dura 14 días desde el pago; luego se cancela y se reembolsa. */
export async function remindPickup(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("staff"); if (!auth.ok) return fail(auth.error);
  const o = id(form); if (!o.success) return fail("Pedido no válido.");
  const { data: order } = await auth.sb.from("orders").select("paid_at,delivered_at,status,delivery_mode").eq("id", o.data).single();
  if (!order?.paid_at || order.delivered_at || order.delivery_mode !== "pickup" || ["cancelled", "refunded"].includes(order.status)) {
    return fail("Este pedido no está esperando recogida.");
  }
  const hold = new Date(new Date(order.paid_at).getTime() + 14 * 86_400_000).toISOString().slice(0, 10);
  await sendPickupReminder(o.data, hold);
  return done(`Recordatorio enviado. La reserva vence el ${hold}.`);
}

/** Dirección privada a la que la clienta envía la devolución (solo se muestra en el correo de aprobación). */
export async function saveReturnAddress(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const v = String(form.get("return_address") ?? "").trim();
  if (v && (v.length < 10 || v.length > 400)) return fail("Escribe la dirección completa (10 a 400 caracteres).");
  const { error } = await auth.sb.rpc("admin_set_return_address", { p_address: v });
  if (error) return fail(msg(error));
  revalidatePath("/admin/configuracion");
  return done(v ? "Dirección guardada. Solo aparece en el correo de una devolución aprobada." : "Dirección borrada.");
}
