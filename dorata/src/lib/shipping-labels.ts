/** Textos y cálculos de etiquetas USPS compartidos por el pedido y la vista masiva (sin dependencias de servidor). */
export const TRACKING_LABEL: Record<string, string> = {
  unknown: "Etiqueta lista · esperando el primer escaneo de USPS",
  pre_transit: "Etiqueta lista · esperando el primer escaneo de USPS",
  in_transit: "En camino",
  out_for_delivery: "Sale a reparto hoy",
  available_for_pickup: "Lista para retirar en la oficina de USPS",
  delivered: "Entregado",
  return_to_sender: "Devuelto al remitente",
  failure: "Problema en la entrega",
  cancelled: "Cancelado",
  error: "Error de seguimiento",
};

export const REFUND_LABEL: Record<string, string> = {
  submitted: "Reembolso solicitado · USPS lo revisa en unos días",
  refunded: "Reembolsada · el dinero volvió al saldo de EasyPost",
  rejected: "USPS rechazó el reembolso",
};

/** Diferencia entre lo que cuesta la etiqueta y lo que pagó la clienta por el envío. */
export function labelDiff(rateCents: number, chargedCents: number): { cents: number; text: string } {
  const cents = rateCents - chargedCents;
  if (cents > 0) return { cents, text: chargedCents === 0 ? "Envío gratis: lo asume la tienda" : "La tienda asume la diferencia" };
  if (cents < 0) return { cents, text: "Cuesta menos de lo cobrado" };
  return { cents, text: "Sin diferencia" };
}
