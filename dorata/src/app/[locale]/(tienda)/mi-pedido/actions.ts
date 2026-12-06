"use server";

import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { checkRate, clientIp } from "@/server/security/rate-limit";
import { callPublicRpcCoded, RpcError } from "@/server/supabase/rpc";
import type { OrderLookup } from "@/lib/customer-service";
import { sendClaimEmail, sendReturnEmail, sendStaffNotice, storeContact } from "@/server/email-flows";

const M = {
  es: {
    number: "Escribe el número de pedido (solo números).", email: "Escribe el correo con el que compraste.",
    tooMany: "Hiciste muchos intentos seguidos. Espera unos minutos y vuelve a intentarlo.",
    notFound: "No encontramos un pedido con ese número y ese correo. Revisa el correo de confirmación o escríbenos.",
    down: "No pudimos consultar en este momento. Inténtalo de nuevo en unos minutos.",
    reason: "Elige qué le pasó a la pieza.", short: "Cuéntanos un poco más (mínimo 10 letras).", long: "Máximo 1000 caracteres.",
    complete: "Cuéntanos si tienes la pieza completa.", check: "Revisa los datos.",
    open: "Ya tienes un reclamo abierto para esta pieza. Te escribiremos con la respuesta.",
    closed: "Este pedido fue cancelado o reembolsado, así que no aplica garantía.",
    kind: "Elige si quieres un cambio o una devolución.", cause: "Cuéntanos el motivo.",
    notDelivered: "Podrás pedir un cambio o devolución cuando el pedido figure como entregado.",
    window: "Pasaron más de 14 días desde la entrega, así que ya no aplica cambio ni devolución. Si es un defecto, usa la garantía.",
    excluded: "Por higiene, los aretes y topitos no tienen cambio por cambio de opinión. Si llegaron con un defecto o un error nuestro, elige ese motivo.",
    returnOpen: "Ya tienes una solicitud abierta para esta pieza. Te escribiremos con la respuesta.",
    returnClosed: "Este pedido fue cancelado o reembolsado, así que no aplica cambio ni devolución.",
    setComplete: "Para sets, confirma que lo devolverás completo.",
    tracking: "Escribe el número de seguimiento tal como aparece en tu recibo (6 a 40 letras o números).",
    trackingStep: "Esta solicitud ya no espera número de seguimiento.",
  },
  en: {
    number: "Enter your order number (numbers only).", email: "Enter the email you used to order.",
    tooMany: "Too many attempts in a row. Please wait a few minutes and try again.",
    notFound: "We couldn't find an order with that number and email. Check your confirmation email or message us.",
    down: "We couldn't look it up right now. Please try again in a few minutes.",
    reason: "Choose what happened to the piece.", short: "Tell us a little more (at least 10 characters).", long: "1,000 characters maximum.",
    complete: "Let us know whether you have the complete piece.", check: "Please check your details.",
    open: "You already have an open claim for this piece. We'll email you with the answer.",
    closed: "This order was canceled or refunded, so the warranty doesn't apply.",
    kind: "Choose an exchange or a return.", cause: "Tell us the reason.",
    notDelivered: "You can request an exchange or return once the order shows as delivered.",
    window: "It's been more than 14 days since delivery, so exchanges and returns no longer apply. If it's a defect, use the warranty.",
    excluded: "For hygiene reasons, earrings and studs can't be exchanged for a change of mind. If they arrived defective or we made a mistake, choose that reason.",
    returnOpen: "You already have an open request for this piece. We'll email you with the answer.",
    returnClosed: "This order was canceled or refunded, so exchanges and returns don't apply.",
    setComplete: "For sets, please confirm you'll return it complete.",
    tracking: "Enter the tracking number exactly as on your receipt (6 to 40 letters or numbers).",
    trackingStep: "This request is no longer waiting for a tracking number.",
  },
};
const msgs = async () => M[(await getLocale()) === "en" ? "en" : "es"];
const keyShape = (m: (typeof M)["es"]) => ({
  number: z.preprocess((v) => String(v ?? "").trim().replace(/^#/, ""), z.string().regex(/^\d{1,10}$/, m.number)),
  email: z.string().trim().toLowerCase().email(m.email).max(254),
});

export type LookupState =
  | { ok: true; order: OrderLookup; number: string; email: string }
  | { ok: false; message: string; number?: string; email?: string }
  | null;


async function allowed(): Promise<boolean> {
  return (await checkRate("lookup", clientIp(await headers()))).allowed;
}

export async function lookupOrder(_prev: LookupState, form: FormData): Promise<LookupState> {
  const raw = { number: String(form.get("number") ?? ""), email: String(form.get("email") ?? "") };
  const m = await msgs();
  const d = z.object(keyShape(m)).safeParse(raw);
  if (!d.success) return { ok: false, message: d.error.issues[0]?.message ?? m.notFound, ...raw };
  if (!(await allowed())) return { ok: false, message: m.tooMany, ...raw };
  try {
    const order = await callPublicRpcCoded<OrderLookup | null>("public_order_lookup", { p_order_number: Number(d.data.number), p_email: d.data.email });
    if (!order) return { ok: false, message: m.notFound, ...raw };
    return { ok: true, order, number: d.data.number, email: d.data.email };
  } catch (e) {
    if (e instanceof RpcError && e.code === "TOO_MANY") return { ok: false, message: m.tooMany, ...raw };
    console.error("order_lookup_failed", e instanceof RpcError ? e.code : "unknown"); // sin correo ni número en el log
    return { ok: false, message: m.down, ...raw };
  }
}

const claimSchema = (m: (typeof M)["es"]) => z.object({
  ...keyShape(m),
  itemId: z.string().uuid(),
  reason: z.enum(["color", "ensamble", "laminado", "porosidad", "broche", "otro"], { message: m.reason }),
  description: z.string().trim().min(10, m.short).max(1000, m.long),
  complete: z.enum(["yes", "no"], { message: m.complete }),
});

export type ClaimResult = { ok: true; number: number; claimId: string; uploadToken: string } | { ok: false; message: string };

const claimErr = (m: (typeof M)["es"]): Record<string, string> => ({
  ALREADY_OPEN: m.open, ORDER_CLOSED: m.closed, TOO_MANY: m.tooMany, NOT_FOUND: m.notFound, INVALID_DESCRIPTION: m.short,
});

export async function submitClaim(input: { number: string; email: string; itemId: string; reason: string; description: string; complete: string }): Promise<ClaimResult> {
  const m = await msgs();
  const d = claimSchema(m).safeParse(input);
  if (!d.success) return { ok: false, message: d.error.issues[0]?.message ?? m.check };
  if (!(await allowed())) return { ok: false, message: m.tooMany };
  try {
    const r = await callPublicRpcCoded<{ claim_id: string; number: number; upload_token: string }>("public_submit_warranty_claim", {
      p_order_number: Number(d.data.number), p_email: d.data.email, p_order_item_id: d.data.itemId,
      p_reason: d.data.reason, p_description: d.data.description, p_piece_is_complete: d.data.complete === "yes",
    });
    await sendClaimEmail(r.claim_id, "received");
    const store = await storeContact();
    if (store) await sendStaffNotice({ kind: "claim", number: r.number, order_number: Number(d.data.number), detail: `${d.data.reason} · ${d.data.description}` }, store);
    return { ok: true, number: r.number, claimId: r.claim_id, uploadToken: r.upload_token };
  } catch (e) {
    const code = e instanceof RpcError ? e.code : "unknown";
    const errs = claimErr(m);
    if (!errs[code]) console.error("claim_failed", code);
    return { ok: false, message: errs[code] ?? m.down };
  }
}

/** Registra las fotos que el navegador ya subió al bucket privado (la base solo acepta las que existen). */
export async function attachClaimPhotos(claimId: string, uploadToken: string): Promise<number> {
  if (!z.string().uuid().safeParse(claimId).success || !z.string().uuid().safeParse(uploadToken).success) return 0;
  try { return await callPublicRpcCoded<number>("public_attach_claim_photos", { p_claim_id: claimId, p_upload_token: uploadToken }); }
  catch (e) { console.error("claim_photos_failed", e instanceof RpcError ? e.code : "unknown"); return 0; }
}

// ---------- Cambios y devoluciones desde Mi pedido ----------
const returnSchema = (m: (typeof M)["es"]) => z.object({
  ...keyShape(m),
  itemId: z.string().uuid(),
  kind: z.enum(["exchange", "return"], { message: m.kind }),
  cause: z.enum(["change_of_mind", "store_error", "defective"], { message: m.cause }),
  description: z.string().trim().min(10, m.short).max(1000, m.long),
  isSet: z.boolean(),
  setComplete: z.boolean(),
}).refine((v) => !v.isSet || v.setComplete, { message: m.setComplete, path: ["setComplete"] });

export type ReturnResult = { ok: true; number: number } | { ok: false; message: string };

export async function submitReturn(input: { number: string; email: string; itemId: string; kind: string; cause: string; description: string; isSet: boolean; setComplete: boolean }): Promise<ReturnResult> {
  const m = await msgs();
  const d = returnSchema(m).safeParse(input);
  if (!d.success) return { ok: false, message: d.error.issues[0]?.message ?? m.check };
  if (!(await allowed())) return { ok: false, message: m.tooMany };
  const errs: Record<string, string> = {
    ALREADY_OPEN: m.returnOpen, ORDER_CLOSED: m.returnClosed, TOO_MANY: m.tooMany, NOT_FOUND: m.notFound, INVALID_DESCRIPTION: m.short,
    NOT_DELIVERED: m.notDelivered, OUT_OF_WINDOW: m.window, EXCLUDED_ITEM: m.excluded, INVALID: m.check,
  };
  try {
    const r = await callPublicRpcCoded<{ id: string; number: number }>("public_submit_return", {
      p_order_number: Number(d.data.number), p_email: d.data.email, p_order_item_id: d.data.itemId, p_kind: d.data.kind,
      p_cause: d.data.cause, p_reason: d.data.description, p_set_complete: d.data.isSet ? d.data.setComplete : null,
    });
    await sendReturnEmail(r.id, "received");
    const store = await storeContact();
    if (store) await sendStaffNotice({ kind: "return", number: r.number, order_number: Number(d.data.number), detail: `${d.data.kind} · ${d.data.cause} · ${d.data.description}` }, store);
    return { ok: true, number: r.number };
  } catch (e) {
    const code = e instanceof RpcError ? e.code : "unknown";
    if (!errs[code]) console.error("return_failed", code);
    return { ok: false, message: errs[code] ?? m.down };
  }
}

export async function submitReturnTracking(input: { number: string; email: string; request: number; tracking: string }): Promise<{ ok: boolean; message?: string }> {
  const m = await msgs();
  const d = z.object({ ...keyShape(m), request: z.number().int().positive(), tracking: z.string().trim().regex(/^[A-Za-z0-9 -]{6,40}$/, m.tracking) }).safeParse(input);
  if (!d.success) return { ok: false, message: d.error.issues[0]?.message ?? m.check };
  if (!(await allowed())) return { ok: false, message: m.tooMany };
  try {
    await callPublicRpcCoded<boolean>("public_return_tracking", { p_order_number: Number(d.data.number), p_email: d.data.email, p_request_number: d.data.request, p_tracking: d.data.tracking });
    return { ok: true };
  } catch (e) {
    const code = e instanceof RpcError ? e.code : "unknown";
    const map: Record<string, string> = { INVALID_TRACKING: m.tracking, INVALID_TRANSITION: m.trackingStep, TOO_MANY: m.tooMany, NOT_FOUND: m.notFound };
    if (!map[code]) console.error("return_tracking_failed", code);
    return { ok: false, message: map[code] ?? m.down };
  }
}
