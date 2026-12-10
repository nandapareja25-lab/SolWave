import { isOutsideContiguous } from "@/lib/zip-region";
import { verifyStripeSignature } from "@/lib/stripe-signature";
import { callSecretRpc } from "@/server/supabase/rpc";
import { sessionForOrder } from "@/server/stripe";
import { sendOrderEmail } from "@/server/email";
import { notifyNewOrder } from "@/server/push";

/**
 * Avisos de Stripe. Solo se aceptan con firma válida (secreto STRIPE_WEBHOOK_SECRET) y cada evento
 * se procesa una sola vez. El pedido se crea SOLO aquí, cuando Stripe confirma que el dinero entró.
 */
type Event = { id: string; type: string; data: { object: { id: string; payment_status?: string } } };

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return new Response("not configured", { status: 503 });
  const raw = await req.text();
  if (!(await verifyStripeSignature(raw, req.headers.get("stripe-signature"), secret))) {
    return new Response("invalid signature", { status: 400 });
  }
  let event: Event;
  try { event = JSON.parse(raw) as Event; } catch { return new Response("invalid", { status: 400 }); }

  const handled = ["checkout.session.completed", "checkout.session.async_payment_succeeded",
    "checkout.session.expired", "checkout.session.async_payment_failed"];
  if (!handled.includes(event.type)) return Response.json({ received: true });

  if (!(await callSecretRpc<boolean>("stripe_event_claim", { p_id: event.id, p_type: event.type }))) {
    return Response.json({ received: true, duplicate: true });
  }
  try {
    const sessionId = event.data.object.id;
    let outcome = "ignored";
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      const s = await sessionForOrder(sessionId);
      if (s.paid) {
        const r = await callSecretRpc<{ order_id: string; created: boolean }>("checkout_complete", { p: s.rpc });
        outcome = "processed";
        // Panel «En vivo»: la compra solo aparece con este evento firmado y el pedido ya pagado (nunca lanza error).
        await callSecretRpc("live_purchase", { p_order: r.order_id }).catch(() => {});
        if (r.created) await Promise.all([
          sendOrderEmail(r.order_id, "confirmation"), // nunca lanza error
          notifyNewOrder(r.order_id), // aviso al celular del equipo; nunca lanza error
        ]);
        // USPS solo a los 48 estados continentales: si Stripe recibió otra dirección, se marca para revisar (no se despacha solo).
        const a = s.rpc.shipping_address as { state?: string | null; country?: string | null } | null;
        if (r.created && a && isOutsideContiguous(a.country, a.state)) {
          await callSecretRpc("order_flag_attention", { p_order: r.order_id,
            p_reason: `Dirección fuera de los 48 estados continentales (${a.state ?? a.country ?? "?"}): contactar a la clienta antes de despachar` }).catch(() => {});
        }
      } // sin pagar todavía (pago diferido): llegará async_payment_succeeded
    } else {
      const checkout = await callSecretRpc<string | null>("checkout_by_session", { p_session: sessionId });
      if (checkout) {
        await callSecretRpc("checkout_abandon", { p_checkout: checkout,
          p_status: event.type === "checkout.session.expired" ? "expired" : "failed" });
        outcome = "processed";
      }
    }
    await callSecretRpc("stripe_event_done", { p_id: event.id, p_status: outcome, p_error: null });
    return Response.json({ received: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message.slice(0, 300) : "unknown";
    console.error("stripe_webhook_failed", event.type, msg);
    await callSecretRpc("stripe_event_done", { p_id: event.id, p_status: "failed", p_error: msg }).catch(() => {});
    return new Response("retry", { status: 500 }); // Stripe reintenta
  }
}
