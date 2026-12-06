import { callSecretRpc } from "@/server/supabase/rpc";
import { verifyEasyPostSignature } from "@/server/easypost";
import { sendOrderEmail } from "@/server/email";

/**
 * Avisos de EasyPost: seguimiento (primer escaneo → "enviado" + correo; entregado → "entregado") y
 * reembolsos de etiquetas. Solo se aceptan con firma válida (EASYPOST_WEBHOOK_SECRET) y una vez por evento.
 */
type Event = { id?: string; description?: string;
  result?: { object?: string; id?: string; status?: string; tracking_code?: string; shipment_id?: string; refund_status?: string } };

export async function POST(req: Request) {
  const secret = process.env.EASYPOST_WEBHOOK_SECRET;
  if (!secret) return new Response("not configured", { status: 503 });
  const raw = await req.text();
  if (!(await verifyEasyPostSignature(raw, req.headers.get("x-hmac-signature"), secret))) {
    return new Response("invalid signature", { status: 400 });
  }
  let event: Event;
  try { event = JSON.parse(raw) as Event; } catch { return new Response("invalid", { status: 400 }); }
  const r = event.result;
  if (!event.id || !r?.object) return Response.json({ received: true });
  const relevant = r.object === "Tracker" || r.object === "Refund" || (r.object === "Shipment" && !!r.refund_status);
  if (!relevant) return Response.json({ received: true });
  if (!(await callSecretRpc<boolean>("easypost_event_claim", { p_id: event.id, p_type: event.description ?? r.object }))) {
    return Response.json({ received: true, duplicate: true });
  }
  try {
    let outcome = "ignored";
    if (r.object === "Tracker") {
      const u = await callSecretRpc<{ found: boolean; order_id?: string; notify_shipped?: boolean }>("easypost_tracker_update", { p: {
        tracker_id: r.id, tracking_code: r.tracking_code, status: r.status } });
      if (u.found) outcome = "processed";
      if (u.notify_shipped && u.order_id) await sendOrderEmail(u.order_id, "shipped"); // nunca lanza error
    } else {
      const status = r.object === "Refund" ? r.status : r.refund_status;
      const id = await callSecretRpc<string | null>("easypost_refund_update", { p: {
        shipment_id: r.object === "Shipment" ? r.id : r.shipment_id, tracking_code: r.tracking_code, status } });
      if (id) outcome = "processed";
    }
    await callSecretRpc("easypost_event_done", { p_id: event.id, p_status: outcome, p_error: null });
    return Response.json({ received: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message.slice(0, 300) : "unknown";
    console.error("easypost_webhook_failed", msg);
    await callSecretRpc("easypost_event_done", { p_id: event.id, p_status: "failed", p_error: msg }).catch(() => {});
    return new Response("retry", { status: 500 }); // EasyPost reintenta
  }
}
