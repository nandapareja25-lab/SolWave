"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import { wallTimeToUtc } from "@/lib/tz";
import type { ActionResult } from "@/components/admin/forms";

/** Campaña de la tarjeta en la caja: 10 % en la próxima compra por publicar con MAXLO y etiquetar @maxlojewelry. */
const IG_CAMPAIGN = "instagram_ugc";
const IG_PERCENT = 10;
const fail = (message: string, field?: string): ActionResult => ({ ok: false, message, field });
const refresh = () => { revalidatePath("/admin/descuentos"); revalidatePath("/admin/descuentos/instagram"); };

const createSchema = z.object({
  instagram: z.string().trim().min(1, "Escribe el usuario de Instagram de la clienta.").max(31)
    .refine((v) => /^@?[A-Za-z0-9._]{1,30}$/.test(v), "Usuario de Instagram no válido (letras, números, punto y guion bajo)."),
  email: z.string().trim().toLowerCase().max(254).refine((v) => v === "" || z.string().email().safeParse(v).success, "El correo no es válido."),
  ends_on: z.string().trim().refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Fecha no válida."),
});

export async function createIgCoupon(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const d = createSchema.safeParse({ email: "", ends_on: "", ...Object.fromEntries(form) });
  if (!d.success) return fail(d.error.issues[0]?.message ?? "Revisa los datos.", String(d.error.issues[0]?.path[0] ?? ""));
  let customerId: string | null = null;
  if (d.data.email) {
    const { data: c } = await auth.sb.from("customers").select("id").eq("email", d.data.email).is("anonymized_at", null).maybeSingle();
    if (!c) return fail("No hay una clienta con ese correo. Déjalo vacío para crear el código solo con su Instagram.", "email");
    customerId = c.id;
  }
  const { data: s } = await auth.sb.from("store_settings").select("timezone").eq("id", 1).single();
  const endsAt = d.data.ends_on ? wallTimeToUtc(`${d.data.ends_on}T23:59`, s?.timezone ?? "America/New_York") : null;
  if (endsAt && Date.parse(endsAt) <= Date.now()) return fail("La fecha de vencimiento debe ser futura.", "ends_on");
  const { data, error } = await auth.sb.rpc("admin_create_campaign_coupon", {
    p_campaign: IG_CAMPAIGN, p_percent: IG_PERCENT, p_instagram: d.data.instagram, p_customer_id: customerId, p_ends_at: endsAt,
  });
  if (error) return fail(error.message.includes("INVALID_INSTAGRAM") ? "Usuario de Instagram no válido." : error.message.includes("FORBIDDEN") ? "Tu rol no permite crear cupones." : "No se pudo crear el código. Inténtalo de nuevo.");
  refresh();
  return { ok: true, message: `Código ${(data as { code: string }).code} creado. Cópialo abajo, envíaselo por mensaje directo y márcalo como entregado.` };
}

const rowSchema = z.object({ discount_id: z.string().uuid(), op: z.enum(["deliver", "undeliver", "activate", "deactivate"]) });

export async function igCouponAction(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const d = rowSchema.safeParse(Object.fromEntries(form));
  if (!d.success) return fail("Acción no válida.");
  const patch = d.data.op === "deliver" ? { delivered_at: new Date().toISOString() }
    : d.data.op === "undeliver" ? { delivered_at: null }
    : { is_active: d.data.op === "activate" };
  const { error } = await auth.sb.from("discounts").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", d.data.discount_id).eq("campaign", IG_CAMPAIGN);
  if (error) return fail("No se pudo guardar. Inténtalo de nuevo.");
  refresh();
  return { ok: true, message: d.data.op === "deliver" ? "Marcado como entregado." : d.data.op === "undeliver" ? "Entrega anulada." : d.data.op === "activate" ? "Código activado." : "Código desactivado." };
}
