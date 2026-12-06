/** Textos y reglas de los pedidos (las reglas de verdad viven en la base; esto solo decide qué botones mostrar). */
export type OrderStatus = "pending" | "paid" | "preparing" | "shipped" | "delivered" | "cancelled" | "refunded";
export type PaymentStatus = "unpaid" | "processing" | "paid" | "failed" | "partially_refunded" | "refunded";
export type Channel = "web" | "instagram" | "tiktok" | "whatsapp" | "in_person" | "other";

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Sin pagar", paid: "Pagado · por preparar", preparing: "Preparando", shipped: "Enviado",
  delivered: "Entregado", cancelled: "Cancelado", refunded: "Reembolsado",
};
export const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  unpaid: "Sin pagar", processing: "Procesando", paid: "Pagado", failed: "Falló",
  partially_refunded: "Reembolso parcial", refunded: "Reembolsado",
};
export const CHANNEL_LABEL: Record<Channel, string> = {
  web: "Tienda web", instagram: "Instagram", tiktok: "TikTok", whatsapp: "WhatsApp", in_person: "En persona", other: "Otro",
};
export const MANUAL_CHANNELS: Channel[] = ["instagram", "whatsapp", "tiktok", "in_person", "other"];

/** Tono del estado: urgente = hay que hacer algo; listo = terminado; apagado = cerrado sin venta. */
export function statusTone(s: OrderStatus): "urgent" | "progress" | "done" | "off" {
  if (s === "pending" || s === "paid") return "urgent";
  if (s === "preparing" || s === "shipped") return "progress";
  if (s === "delivered") return "done";
  return "off";
}

export type OrderActions = {
  markPaid: boolean; prepare: boolean; pack: boolean; ship: boolean; deliver: boolean;
  cancel: boolean; refund: boolean; refundableCents: number;
};

/** Qué se puede hacer con un pedido en su estado actual (mismas reglas que la base). */
export function orderActions(o: { status: OrderStatus; payment_status: PaymentStatus; channel: Channel;
  total_cents: number; refunded_cents: number; packaged_at: string | null; delivery_mode?: "ship" | "pickup" | "local" }): OrderActions {
  const handed = o.channel === "in_person" || o.delivery_mode === "pickup" || o.delivery_mode === "local"; // se entrega en mano, sin envío
  const refundable = o.payment_status === "paid" || o.payment_status === "partially_refunded" ? o.total_cents - o.refunded_cents : 0;
  return {
    markPaid: o.status === "pending" && o.payment_status === "unpaid",
    prepare: o.status === "paid",
    pack: (o.status === "paid" || o.status === "preparing") && !o.packaged_at,
    ship: (o.status === "paid" || o.status === "preparing") && !handed,
    deliver: o.status === "shipped" || ((o.status === "paid" || o.status === "preparing") && handed),
    cancel: o.status === "pending" && o.payment_status === "unpaid",
    refund: refundable > 0,
    refundableCents: refundable,
  };
}
