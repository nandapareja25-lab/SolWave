import "server-only";
import { sendPush, type PushMessage, type PushSubscriptionKeys, type VapidKeys } from "@/lib/web-push";
import { callSecretRpc } from "@/server/supabase/rpc";
import type { OrderEmail } from "@/server/email";

/** Clave pública (variable normal) + privada (secreto VAPID_PRIVATE_KEY en Cloudflare, nunca en el código). */
export function vapidKeys(): VapidKeys | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  return publicKey && privateKey ? { publicKey, privateKey, subject: "mailto:pedidos@maxlojewelry.com" } : null;
}
export const pushConfigured = () => vapidKeys() !== null;

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** Texto del aviso de pedido nuevo (sin datos de la clienta: la pantalla bloqueada la puede ver cualquiera). */
export function orderPushMessage(orderId: string, o: Pick<OrderEmail, "order_number" | "total_cents" | "items">): PushMessage {
  const pieces = o.items.reduce((n, i) => n + i.quantity, 0);
  return {
    title: `🛍️ Nuevo pedido #${o.order_number}`,
    body: `${usd(o.total_cents)} · ${pieces} ${pieces === 1 ? "pieza" : "piezas"} · pago confirmado`,
    url: `/admin/pedidos/${orderId}`,
    tag: `order-${o.order_number}`,
  };
}

/** Envía a una lista de aparatos y registra el resultado (borra los que ya no existen). Devuelve cuántos recibieron. */
export async function pushTo(targets: PushSubscriptionKeys[], msg: PushMessage): Promise<number> {
  const keys = vapidKeys();
  if (!keys || !targets.length) return 0;
  const results = await Promise.all(targets.map(async (t) => {
    try {
      const r = await sendPush(t, msg, keys);
      if (!r.ok) console.error("push_failed", new URL(t.endpoint).host, r.status);
      await callSecretRpc("push_result", { p_endpoint: t.endpoint, p_ok: r.ok, p_gone: r.gone }).catch(() => {});
      return r.ok;
    } catch (e) {
      console.error("push_error", e instanceof Error ? e.message.slice(0, 120) : "unknown");
      return false;
    }
  }));
  return results.filter(Boolean).length;
}

/** Aviso de pedido PAGADO a todo el equipo. Solo se llama desde el webhook de Stripe. Nunca lanza error. */
export async function notifyNewOrder(orderId: string): Promise<void> {
  if (!pushConfigured()) return;
  try {
    const [o, targets] = await Promise.all([
      callSecretRpc<OrderEmail | null>("order_email_data", { p_order: orderId }),
      callSecretRpc<PushSubscriptionKeys[]>("push_targets", {}),
    ]);
    if (!o || !targets?.length) return;
    await pushTo(targets, orderPushMessage(orderId, o));
  } catch (e) {
    console.error("push_order_failed", e instanceof Error ? e.message.slice(0, 120) : "unknown");
  }
}
