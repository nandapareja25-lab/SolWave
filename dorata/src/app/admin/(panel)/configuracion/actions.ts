"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import { wallTimeToUtc } from "@/lib/tz";
import type { ActionResult } from "@/components/admin/forms";
import { stripeConfigured, stripePing } from "@/server/stripe";
import { callSecretRpc } from "@/server/supabase/rpc";
import { emailConfigured, sendEmail } from "@/server/email";

const fail = (message: string): ActionResult => ({ ok: false, message });
const done = (message = "Guardado."): ActionResult => ({ ok: true, message });
function refreshStore() { revalidateTag("catalog"); revalidatePath("/", "layout"); }

const optionalUrl = z.string().trim().max(300).refine((v) => v === "" || /^https:\/\/[^\s]+$/.test(v), "Usa un enlace completo que empiece por https://");

// ---------- Estado de la tienda ----------
const modeSchema = z.object({
  store_mode: z.enum(["coming_soon", "catalog", "live", "maintenance"]),
  live_at: z.string().max(20).optional().default(""),
  maintenance_message: z.string().trim().max(240).optional().default(""),
});

export async function saveStoreMode(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const d = modeSchema.safeParse(Object.fromEntries(form)); if (!d.success) return fail("Revisa los datos del formulario.");
  // Decisión de la dueña (5-dic, docs/09): la tienda ya no vuelve a «Muy pronto».
  if (d.data.store_mode === "coming_soon") return fail("«Muy pronto» está retirado por decisión tuya. Elige Catálogo, Venta activa o Mantenimiento.");
  const { data: s } = await auth.sb.from("store_settings").select("timezone").eq("id", 1).single();
  const tz = s?.timezone ?? "America/New_York";
  const liveAt = d.data.live_at ? wallTimeToUtc(d.data.live_at, tz) : null;
  if (d.data.live_at && !liveAt) return fail("La fecha anunciada no es válida.");
  const { error } = await auth.sb.from("store_settings").update({
    // live_at = fecha anunciada (solo informativa). La tienda no se abre sola.
    store_mode: d.data.store_mode, live_at: d.data.store_mode === "catalog" ? liveAt : null,
    maintenance_message: d.data.maintenance_message ? { es: d.data.maintenance_message } : {},
  }).eq("id", 1);
  if (error) {
    if (error.message.includes("STORE_NOT_READY")) {
      const n = String(error.details ?? "").split(",").filter(Boolean).length;
      return fail(`Todavía no se puede abrir la venta: ${n === 1 ? "falta 1 requisito" : `faltan ${n} requisitos`}. Revisa la lista de requisitos.`);
    }
    return fail("No se pudo guardar. Inténtalo de nuevo.");
  }
  refreshStore();
  return done(d.data.store_mode === "live" ? "Listo: la venta está activa. La tienda aplica el cambio en menos de un minuto." : "Guardado. La tienda aplica el cambio en menos de un minuto.");
}

// ---------- Datos generales ----------
const generalSchema = z.object({
  contact_email: z.string().trim().max(254).refine((v) => v === "" || z.string().email().safeParse(v).success, "Correo no válido"),
  privacy_email: z.string().trim().max(254).refine((v) => v === "" || z.string().email().safeParse(v).success, "Correo de privacidad no válido"),
  legal_name: z.string().trim().max(160),
  whatsapp_e164: z.string().trim().max(20).refine((v) => v === "" || /^\+[1-9][0-9]{6,14}$/.test(v), "Escribe el número con + y código de país. Ej: +1 305 555 0100"),
  instagram: optionalUrl, tiktok: optionalUrl, facebook: optionalUrl,
  packaging_note: z.string().trim().max(160),
  packaging_note_en: z.string().trim().max(160).optional().default(""),
  timezone: z.string().trim().max(60),
  newsletter_enabled: z.string().optional(),
});

export async function saveGeneral(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const raw = Object.fromEntries(form) as Record<string, string>;
  raw.whatsapp_e164 = String(raw.whatsapp_e164 ?? "").replace(/[\s().-]/g, "");
  const d = generalSchema.safeParse(raw);
  if (!d.success) return fail(d.error.issues[0]?.message ?? "Revisa los datos.");
  const social = Object.fromEntries((["instagram", "tiktok", "facebook"] as const).filter((k) => d.data[k]).map((k) => [k, d.data[k]]));
  const { error } = await auth.sb.from("store_settings").update({
    contact_email: d.data.contact_email || null, privacy_email: d.data.privacy_email || null, legal_name: d.data.legal_name || null,
    whatsapp_e164: d.data.whatsapp_e164 || null, social_links: social,
    packaging_note: d.data.packaging_note ? { es: d.data.packaging_note, ...(d.data.packaging_note_en ? { en: d.data.packaging_note_en } : {}) } : {},
    timezone: d.data.timezone, newsletter_enabled: d.data.newsletter_enabled === "on",
  }).eq("id", 1);
  if (error) return fail(error.message.includes("timezone") ? "Zona horaria no válida." : "No se pudo guardar. Inténtalo de nuevo.");
  refreshStore();
  return done();
}

// ---------- Analítica y carritos ----------
const analyticsSchema = z.object({
  cart_abandon_minutes: z.coerce.number().int().min(15, "El carrito abandonado debe ser de al menos 15 minutos.").max(10080, "Máximo 7 días (10.080 minutos)."),
  session_timeout_minutes: z.coerce.number().int().min(5, "La visita debe durar al menos 5 minutos sin actividad.").max(240, "Máximo 4 horas (240 minutos)."),
});

export async function saveAnalyticsSettings(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const d = analyticsSchema.safeParse(Object.fromEntries(form)); if (!d.success) return fail(d.error.issues[0]?.message ?? "Revisa los minutos.");
  const { error } = await auth.sb.from("business_settings").update(d.data).eq("id", 1);
  if (error) return fail("No se pudo guardar.");
  revalidatePath("/admin/configuracion"); revalidatePath("/admin/analitica");
  return done(`Guardado: carrito abandonado a los ${d.data.cart_abandon_minutes} min y visita cerrada a los ${d.data.session_timeout_minutes} min sin actividad.`);
}


// ---------- Cobros e impuestos ----------
const taxSchema = z.object({ tax_mode: z.enum(["stripe_tax", "not_collected"]) });

/** Cómo se cobra el sales tax. Stripe Tax lo calcula por dirección; "no se cobra" solo si un asesor lo confirmó. */
export async function saveTaxMode(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const d = taxSchema.safeParse(Object.fromEntries(form)); if (!d.success) return fail("Elige cómo se cobran los impuestos.");
  const { error } = await auth.sb.from("business_settings").update({ tax_mode: d.data.tax_mode }).eq("id", 1);
  if (error) return fail("No se pudo guardar.");
  revalidatePath("/admin/configuracion");
  return done(d.data.tax_mode === "stripe_tax"
    ? "Guardado: Stripe calculará el impuesto sobre las ventas según la dirección de cada clienta. Recuerda activar Stripe Tax y tus registros estatales en Stripe."
    : "Guardado: la tienda no suma impuesto sobre las ventas. Confírmalo con tu contador.");
}

/** Comprueba la conexión con Stripe (sin mover dinero) y habilita el pago si funciona. */
export async function verifyStripe(_p: ActionResult, _f: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!stripeConfigured()) return fail("Falta conectar Stripe en el servidor (clave secreta y secreto del aviso de pagos).");
  try {
    const { livemode } = await stripePing();
    await callSecretRpc("system_set_payments_ready", { p_ready: true });
    revalidatePath("/admin/configuracion"); refreshStore();
    return done(livemode ? "Stripe conectado en MODO REAL: los pagos serán de verdad." : "Stripe conectado en MODO PRUEBA: puedes hacer compras de prueba desde la vista previa. No se cobra dinero real.");
  } catch {
    await callSecretRpc("system_set_payments_ready", { p_ready: false }).catch(() => {});
    return fail("Stripe no aceptó la clave. Revisa que la clave secreta esté bien copiada en el servidor.");
  }
}

/** Envía un correo de prueba a tu propio correo; si llega, la tienda marca los correos como listos. */
export async function testEmail(_p: ActionResult, _f: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!emailConfigured()) return fail("Falta conectar Resend en el servidor (clave y remitente con tu dominio).");
  const to = auth.user.email;
  if (!to) return fail("Tu usuario no tiene correo.");
  const ok = await sendEmail(to, "Prueba de correos de Maxlo", "<p>Si lees esto, los correos de pedidos de Maxlo funcionan.</p>").catch(() => false);
  await callSecretRpc("system_set_email_ready", { p_ready: ok }).catch(() => {});
  revalidatePath("/admin/configuracion");
  return ok ? done(`Enviado a ${to}. Revisa tu bandeja (y la carpeta de spam).`) : fail("Resend no aceptó el envío. Revisa que el dominio esté verificado en Resend.");
}

/** Prueba los buzones de la tienda: envía un correo a hola@, pedidos@ y garantias@ (Cloudflare los reenvía a tu correo). */
export async function testInbound(_p: ActionResult, _f: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!emailConfigured()) return fail("Falta conectar Resend en el servidor (clave y remitente con tu dominio).");
  const boxes = ["hola", "pedidos", "garantias"].map((b) => `${b}@maxlojewelry.com`);
  const stamp = new Date().toLocaleString("es-US", { timeZone: "America/New_York", dateStyle: "short", timeStyle: "short" });
  const sent = await Promise.all(boxes.map((to) => sendEmail(to, `Prueba de buzón: ${to}`,
    `<p>Si lees esto, los correos que te escriben a <b>${to}</b> te llegan bien.</p><p>Enviado desde el panel: ${stamp}.</p>`).catch(() => false)));
  const failed = boxes.filter((_, i) => !sent[i]);
  if (failed.length === boxes.length) return fail("Resend no aceptó los envíos. Revisa que el dominio esté verificado en Resend.");
  return done(`Enviados ${boxes.length - failed.length} de ${boxes.length}. En unos minutos deben llegarte 3 correos «Prueba de buzón» (revisa también spam).${failed.length ? ` No salió: ${failed.join(", ")}.` : ""}`);
}
