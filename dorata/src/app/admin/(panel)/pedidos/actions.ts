"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import { refundPayment, StripeError } from "@/server/stripe";
import { sendOrderEmail } from "@/server/email";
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
const manualSchema = z.object({
  channel: z.enum(["instagram", "tiktok", "whatsapp", "in_person", "other"]),
  customer_name: z.string().trim().min(1, "Escribe el nombre de la clienta.").max(120),
  email: z.string().trim().max(254).refine((v) => v === "" || z.string().email().safeParse(v).success, "El correo no es válido."),
  phone: z.string().trim().max(20),
  instagram: z.string().trim().max(60),
  note: z.string().trim().max(500),
  paid: z.enum(["yes", "no"]),
  method_label: z.string().trim().max(40),
  items: z.array(z.object({ variant_id: z.string().uuid(), quantity: z.number().int().min(1).max(50), unit_price_cents: z.number().int().min(1) })).min(1, "Agrega al menos una pieza.").max(30),
});

export async function createManualOrder(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  let items: unknown;
  try { items = JSON.parse(String(form.get("items") ?? "[]")); } catch { return fail("Agrega al menos una pieza."); }
  const raw = Object.fromEntries(form) as Record<string, string>;
  const d = manualSchema.safeParse({ ...raw, items, email: raw.email ?? "", phone: raw.phone ?? "", instagram: raw.instagram ?? "", note: raw.note ?? "", method_label: raw.method_label ?? "" });
  if (!d.success) return fail(d.error.issues[0]?.message ?? "Revisa los datos.");
  const discount = cents(form.get("discount")), shipping = cents(form.get("shipping")), fee = cents(form.get("fee"));
  if ([discount, shipping, fee].some((n) => Number.isNaN(n) || n < 0)) return fail("Revisa los montos: usa números como 12.50.");
  const { data, error } = await auth.sb.rpc("admin_create_manual_order", { p: {
    ...d.data, paid: d.data.paid === "yes", discount_cents: discount, shipping_cents: shipping,
    fee_cents: d.data.paid === "yes" && fee > 0 ? fee : null,
  } });
  if (error) return fail(msg(error));
  refresh();
  redirect(`/admin/pedidos/${(data as { order_id: string }).order_id}?nuevo=1`);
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
  const t = z.string().uuid().safeParse(form.get("packaging_type_id")); if (!t.success) return fail("Elige el empaque.");
  const { error } = await auth.sb.rpc("admin_order_pack", { p_order: o.data, p_type: t.data });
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
