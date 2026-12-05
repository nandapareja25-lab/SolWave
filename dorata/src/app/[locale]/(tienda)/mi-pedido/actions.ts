"use server";

import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { checkRate, clientIp } from "@/server/security/rate-limit";
import { callPublicRpcCoded, RpcError } from "@/server/supabase/rpc";
import type { OrderLookup } from "@/lib/customer-service";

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
