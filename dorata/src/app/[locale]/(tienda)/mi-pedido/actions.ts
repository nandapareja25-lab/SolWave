"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { checkRate, clientIp } from "@/server/security/rate-limit";
import { callPublicRpcCoded, RpcError } from "@/server/supabase/rpc";
import type { OrderLookup } from "@/lib/customer-service";

const keySchema = z.object({
  number: z.preprocess((v) => String(v ?? "").trim().replace(/^#/, ""), z.string().regex(/^\d{1,10}$/, "Escribe el número de pedido (solo números).")),
  email: z.string().trim().toLowerCase().email("Escribe el correo con el que compraste.").max(254),
});

export type LookupState =
  | { ok: true; order: OrderLookup; number: string; email: string }
  | { ok: false; message: string; number?: string; email?: string }
  | null;

const TOO_MANY = "Hiciste muchos intentos seguidos. Espera unos minutos y vuelve a intentarlo.";
const NOT_FOUND = "No encontramos un pedido con ese número y ese correo. Revisa el correo de confirmación o escríbenos.";
const DOWN = "No pudimos consultar en este momento. Inténtalo de nuevo en unos minutos.";

async function allowed(): Promise<boolean> {
  return (await checkRate("lookup", clientIp(await headers()))).allowed;
}

export async function lookupOrder(_prev: LookupState, form: FormData): Promise<LookupState> {
  const raw = { number: String(form.get("number") ?? ""), email: String(form.get("email") ?? "") };
  const d = keySchema.safeParse(raw);
  if (!d.success) return { ok: false, message: d.error.issues[0]?.message ?? NOT_FOUND, ...raw };
  if (!(await allowed())) return { ok: false, message: TOO_MANY, ...raw };
  try {
    const order = await callPublicRpcCoded<OrderLookup | null>("public_order_lookup", { p_order_number: Number(d.data.number), p_email: d.data.email });
    if (!order) return { ok: false, message: NOT_FOUND, ...raw };
    return { ok: true, order, number: d.data.number, email: d.data.email };
  } catch (e) {
    if (e instanceof RpcError && e.code === "TOO_MANY") return { ok: false, message: TOO_MANY, ...raw };
    console.error("order_lookup_failed", e instanceof RpcError ? e.code : "unknown"); // sin correo ni número en el log
    return { ok: false, message: DOWN, ...raw };
  }
}

const claimSchema = keySchema.extend({
  itemId: z.string().uuid(),
  reason: z.enum(["color", "ensamble", "laminado", "porosidad", "broche", "otro"], { message: "Elige qué le pasó a la pieza." }),
  description: z.string().trim().min(10, "Cuéntanos un poco más (mínimo 10 letras).").max(1000, "Máximo 1000 caracteres."),
  complete: z.enum(["yes", "no"], { message: "Cuéntanos si tienes la pieza completa." }),
});

export type ClaimResult = { ok: true; number: number; claimId: string; uploadToken: string } | { ok: false; message: string };

const CLAIM_ERR: Record<string, string> = {
  ALREADY_OPEN: "Ya tienes un reclamo abierto para esta pieza. Te escribiremos con la respuesta.",
  ORDER_CLOSED: "Este pedido fue cancelado o reembolsado, así que no aplica garantía.",
  TOO_MANY: TOO_MANY,
  NOT_FOUND: NOT_FOUND,
  INVALID_DESCRIPTION: "Cuéntanos un poco más (mínimo 10 letras).",
};

export async function submitClaim(input: { number: string; email: string; itemId: string; reason: string; description: string; complete: string }): Promise<ClaimResult> {
  const d = claimSchema.safeParse(input);
  if (!d.success) return { ok: false, message: d.error.issues[0]?.message ?? "Revisa los datos." };
  if (!(await allowed())) return { ok: false, message: TOO_MANY };
  try {
    const r = await callPublicRpcCoded<{ claim_id: string; number: number; upload_token: string }>("public_submit_warranty_claim", {
      p_order_number: Number(d.data.number), p_email: d.data.email, p_order_item_id: d.data.itemId,
      p_reason: d.data.reason, p_description: d.data.description, p_piece_is_complete: d.data.complete === "yes",
    });
    return { ok: true, number: r.number, claimId: r.claim_id, uploadToken: r.upload_token };
  } catch (e) {
    const code = e instanceof RpcError ? e.code : "unknown";
    if (!CLAIM_ERR[code]) console.error("claim_failed", code);
    return { ok: false, message: CLAIM_ERR[code] ?? DOWN };
  }
}

/** Registra las fotos que el navegador ya subió al bucket privado (la base solo acepta las que existen). */
export async function attachClaimPhotos(claimId: string, uploadToken: string): Promise<number> {
  if (!z.string().uuid().safeParse(claimId).success || !z.string().uuid().safeParse(uploadToken).success) return 0;
  try { return await callPublicRpcCoded<number>("public_attach_claim_photos", { p_claim_id: claimId, p_upload_token: uploadToken }); }
  catch (e) { console.error("claim_photos_failed", e instanceof RpcError ? e.code : "unknown"); return 0; }
}
