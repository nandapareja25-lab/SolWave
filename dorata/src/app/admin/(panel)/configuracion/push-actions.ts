"use server";

import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import { pushConfigured, pushTo } from "@/server/push";

type R = { ok: boolean; message: string };

const subSchema = z.object({
  endpoint: z.string().url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(40).max(200), auth: z.string().min(10).max(60) }),
});

/** Registra el aparato actual para recibir avisos de pedidos nuevos. */
export async function savePushSubscription(raw: unknown, label: string): Promise<R> {
  const auth = await adminAction("staff"); if (!auth.ok) return { ok: false, message: auth.error };
  if (!pushConfigured()) return { ok: false, message: "Los avisos aún no están conectados en el servidor." };
  const d = subSchema.safeParse(raw); if (!d.success) return { ok: false, message: "Este aparato no entregó una suscripción válida. Intenta de nuevo." };
  const { error } = await auth.sb.rpc("admin_push_subscribe", {
    p_endpoint: d.data.endpoint, p_p256dh: d.data.keys.p256dh, p_auth: d.data.keys.auth, p_label: label.slice(0, 120),
  });
  return error ? { ok: false, message: "No se pudo guardar este aparato. Intenta de nuevo." } : { ok: true, message: "Avisos activados en este aparato." };
}

/** Quita el aparato actual (solo los propios: lo garantiza la regla de la base). */
export async function removePushSubscription(endpoint: string): Promise<R> {
  const auth = await adminAction("staff"); if (!auth.ok) return { ok: false, message: auth.error };
  const { error } = await auth.sb.from("admin_push_subscriptions").delete().eq("endpoint", endpoint);
  return error ? { ok: false, message: "No se pudo desactivar. Intenta de nuevo." } : { ok: true, message: "Avisos desactivados en este aparato." };
}

/** Aviso de prueba a TUS aparatos (sin crear pedidos ni cobros). */
export async function sendTestPush(): Promise<R> {
  const auth = await adminAction("staff"); if (!auth.ok) return { ok: false, message: auth.error };
  if (!pushConfigured()) return { ok: false, message: "Los avisos aún no están conectados en el servidor." };
  const { data } = await auth.sb.from("admin_push_subscriptions").select("endpoint,p256dh,auth");
  if (!data?.length) return { ok: false, message: "Primero activa los avisos en este aparato." };
  const sent = await pushTo(data, { title: "🔔 Prueba de avisos MAXLO", body: "Así te llegará cada pedido nuevo cuando el pago se confirme.", url: "/admin/pedidos", tag: "test" });
  return sent
    ? { ok: true, message: `Aviso enviado a ${sent} ${sent === 1 ? "aparato" : "aparatos"}. Debe llegarte en unos segundos.` }
    : { ok: false, message: "El servicio de avisos del aparato no lo aceptó. Desactiva y vuelve a activar los avisos." };
}
