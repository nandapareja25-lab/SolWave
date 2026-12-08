"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import type { ActionResult } from "@/components/admin/forms";

const fail = (message: string, field?: string): ActionResult => ({ ok: false, message, field });
const ERR: Record<string, [string, string?]> = {
  DELAY_RANGE: ["Ese tiempo está fuera del rango permitido para este correo.", "delay"],
  DELAY_ORDER: ["El primer recordatorio tiene que salir antes que el segundo.", "delay"],
  NEEDS_ADDRESS: ["Primero guarda la dirección postal comercial (va al pie de cada correo; la ley lo exige)."],
  NEEDS_REVIEW_URL: ["Primero guarda el enlace donde las clientas dejan su reseña."],
  INVALID_ADDRESS: ["Revisa la dirección: ciudad, estado (2 letras, p. ej. NJ) y código postal de 5 dígitos.", "line1"],
  INVALID_URL: ["El enlace de reseñas debe empezar por https:// y no tener espacios.", "review_url"],
  FORBIDDEN: ["Tu usuario no tiene permiso para cambiar esto."],
};
function rpcError(msg: string): ActionResult {
  const k = Object.keys(ERR).find((x) => msg.includes(x));
  const e = k ? ERR[k] : undefined;
  return e ? fail(e[0], e[1]) : fail("No se pudo guardar. Inténtalo de nuevo.");
}

const KEYS = ["cart_reminder_1", "cart_reminder_2", "review_request"] as const;
/** Unidad del campo "espera": horas para el carrito, días para la reseña. */
const UNIT: Record<(typeof KEYS)[number], number> = { cart_reminder_1: 60, cart_reminder_2: 60, review_request: 1440 };

export async function saveAutomation(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const s = z.object({ key: z.enum(KEYS), enabled: z.boolean(), delay: z.string().trim().regex(/^\d{1,3}([.,]\d{1,2})?$/, "Escribe un número, por ejemplo 1 o 24.") })
    .safeParse({ key: form.get("key"), enabled: form.get("enabled") === "on", delay: String(form.get("delay") ?? "") });
  if (!s.success) return fail(s.error.issues[0]?.message ?? "Revisa los datos.", "delay");
  const minutes = Math.round(Number(s.data.delay.replace(",", ".")) * UNIT[s.data.key]);
  const { error } = await auth.sb.rpc("admin_set_automation", { p_key: s.data.key, p_enabled: s.data.enabled, p_delay_minutes: minutes });
  if (error) return rpcError(error.message);
  revalidatePath("/admin/automatizaciones");
  return { ok: true, message: s.data.enabled ? "Guardado. Este correo está ENCENDIDO." : "Guardado. Este correo está apagado." };
}

export async function saveMarketingContact(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const g = (k: string) => String(form.get(k) ?? "").trim();
  const s = z.object({
    line1: z.string().max(120), line2: z.string().max(120), city: z.string().max(80), state: z.string().max(2), postal_code: z.string().max(10),
    review_url: z.string().max(300), confirm: z.boolean(),
  }).safeParse({ line1: g("line1"), line2: g("line2"), city: g("city"), state: g("state").toUpperCase(), postal_code: g("postal_code"), review_url: g("review_url"), confirm: form.get("confirm") === "on" });
  if (!s.success) return fail("Revisa los datos.");
  const d = s.data;
  if (d.line1 && !d.confirm) return fail("Marca la casilla para confirmar que es una dirección comercial y no tu casa.", "confirm");
  const address = d.line1 ? { line1: d.line1, line2: d.line2 || null, city: d.city, state: d.state, postal_code: d.postal_code } : null;
  const { error } = await auth.sb.rpc("admin_set_marketing_contact", { p_address: address, p_review_url: d.review_url || null });
  if (error) return rpcError(error.message);
  revalidatePath("/admin/automatizaciones");
  return { ok: true, message: address ? "Datos guardados." : "Datos guardados. Sin dirección, todos los correos automáticos quedan apagados." };
}
