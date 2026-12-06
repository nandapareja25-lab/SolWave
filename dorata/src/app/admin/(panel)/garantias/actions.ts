"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import type { ActionResult } from "@/components/admin/forms";
import { sendClaimEmail } from "@/server/email-flows";

const fail = (message: string): ActionResult => ({ ok: false, message });
const ERR: Record<string, string> = {
  REASON_REQUIRED: "Escribe el motivo: la clienta lo recibirá como explicación.",
  RESOLUTION_REQUIRED: "Elige cómo se resolvió (cambio, reparación, reembolso o sin cambio).",
  DEFECT_NOTE_REQUIRED: "Explica en la nota el defecto verificable que causó la pérdida del componente; sin eso no se puede aprobar una pieza incompleta.",
  INVALID_TRANSITION: "Ese paso ya no aplica a este reclamo. Recarga la página.",
  INVALID_DATE: "La fecha no puede ser futura ni anterior al reclamo.",
  FORBIDDEN: "Tu rol no permite esta acción.",
};
const msg = (e: { message: string }) => { const k = Object.keys(ERR).find((c) => e.message.includes(c)); return k ? ERR[k]! : "No se pudo guardar. Inténtalo de nuevo."; };
const refresh = (id: string) => { revalidatePath("/admin/garantias"); revalidatePath(`/admin/garantias/${id}`); };

const decisionSchema = z.object({
  claim_id: z.string().uuid(),
  status: z.enum(["submitted", "in_review", "approved", "rejected", "resolved"]),
  resolution: z.enum(["", "replacement", "repair", "refund", "none"]),
  decision_notes: z.string().trim().max(1000),
  internal_notes: z.string().trim().max(2000),
});

export async function decideClaim(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("staff"); if (!auth.ok) return fail(auth.error);
  const d = decisionSchema.safeParse({ resolution: "", decision_notes: "", internal_notes: "", ...Object.fromEntries(form) });
  if (!d.success) return fail("Revisa los datos.");
  const { data: before } = await auth.sb.from("warranty_claims").select("status").eq("id", d.data.claim_id).maybeSingle();
  const { error } = await auth.sb.rpc("admin_update_claim", {
    p_claim_id: d.data.claim_id, p_status: d.data.status, p_resolution: d.data.resolution || null,
    p_decision_notes: d.data.decision_notes, p_internal_notes: d.data.internal_notes,
  });
  if (error) return fail(msg(error));
  const st = d.data.status;
  const notify = before?.status !== st && (st === "approved" || st === "rejected" || st === "resolved");
  if (notify) await sendClaimEmail(d.data.claim_id, st);
  refresh(d.data.claim_id);
  return { ok: true, message: notify ? "Decisión guardada. Le enviamos un correo a la clienta." : "Decisión guardada." };
}

export async function markPieceReceived(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("staff"); if (!auth.ok) return fail(auth.error);
  const d = z.object({ claim_id: z.string().uuid(), on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")) }).safeParse({ on: "", ...Object.fromEntries(form) });
  if (!d.success) return fail("Revisa la fecha.");
  const { error } = await auth.sb.rpc("admin_claim_piece_received", { p_claim_id: d.data.claim_id, p_on: d.data.on || null });
  if (error) return fail(msg(error));
  refresh(d.data.claim_id);
  return { ok: true, message: "Llegada registrada: desde hoy corren los 15 días hábiles." };
}
