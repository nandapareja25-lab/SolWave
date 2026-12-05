"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import type { ActionResult } from "@/components/admin/forms";

const fail = (message: string, field?: string): ActionResult => ({ ok: false, message, field });
const id = z.string().uuid();
const refresh = (cid: string) => { revalidatePath("/admin/clientes"); revalidatePath(`/admin/clientes/${cid}`); };

const editSchema = z.object({
  customer_id: id,
  full_name: z.string().trim().max(120),
  phone: z.string().trim().max(20).refine((v) => v === "" || /^\+[1-9]\d{7,14}$/.test(v.replace(/[\s()-]/g, "")), "Escribe el teléfono con indicativo, ej: +1 201 555 0123."),
  instagram: z.string().trim().max(31).refine((v) => v === "" || /^@?[A-Za-z0-9._]{1,30}$/.test(v), "Usuario de Instagram no válido (letras, números, punto y guion bajo)."),
});

export async function updateCustomer(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("staff"); if (!auth.ok) return fail(auth.error);
  const d = editSchema.safeParse(Object.fromEntries(form));
  if (!d.success) return fail(d.error.issues[0]?.message ?? "Revisa los datos.", String(d.error.issues[0]?.path[0] ?? ""));
  const { error } = await auth.sb.from("customers").update({
    full_name: d.data.full_name || null,
    phone_e164: d.data.phone ? d.data.phone.replace(/[\s()-]/g, "") : null,
    instagram_handle: d.data.instagram ? d.data.instagram.replace(/^@/, "") : null,
    updated_at: new Date().toISOString(),
  }).eq("id", d.data.customer_id).is("anonymized_at", null);
  if (error) return fail("No se pudo guardar. Inténtalo de nuevo.");
  refresh(d.data.customer_id);
  return { ok: true, message: "Datos guardados." };
}

export async function addCustomerNote(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("staff"); if (!auth.ok) return fail(auth.error);
  const d = z.object({ customer_id: id, body: z.string().trim().min(2, "Escribe la nota.").max(1000) }).safeParse(Object.fromEntries(form));
  if (!d.success) return fail(d.error.issues[0]?.message ?? "Escribe la nota.");
  const { error } = await auth.sb.from("customer_notes").insert({ customer_id: d.data.customer_id, body: d.data.body, created_by: auth.user.id });
  if (error) return fail("No se pudo guardar la nota.");
  refresh(d.data.customer_id);
  return { ok: true, message: "Nota guardada." };
}

/** Borra los datos personales y conserva montos/fechas que exige la ley fiscal. Irreversible: pide escribir BORRAR. */
export async function anonymizeCustomer(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const d = z.object({ customer_id: id, confirm: z.string().trim() }).safeParse(Object.fromEntries(form));
  if (!d.success) return fail("Revisa los datos.");
  if (d.data.confirm.toUpperCase() !== "BORRAR") return fail("Escribe BORRAR para confirmar.", "confirm");
  const { error } = await auth.sb.rpc("anonymize_customer", { p_customer_id: d.data.customer_id });
  if (error) return fail(error.message.includes("FORBIDDEN") ? "Tu rol no permite esta acción." : "No se pudo completar. Inténtalo de nuevo.");
  refresh(d.data.customer_id);
  redirect(`/admin/clientes/${d.data.customer_id}?anonimizada=1`);
}
