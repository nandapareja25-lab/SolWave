/** Atención a clientas: tipos y textos de la consulta de pedido, reclamos y certificados (las reglas viven en la base). */
import type { OrderStatus } from "@/lib/orders";

export type ClaimStatus = "submitted" | "in_review" | "approved" | "rejected" | "resolved";
export type ClaimResolution = "replacement" | "repair" | "refund" | "none";
export type ClaimReason = "color" | "ensamble" | "laminado" | "porosidad" | "broche" | "otro";

export type LookupItem = { id: string; name: string; variant: string | null; quantity: number; warranty_months: number | null; warranty_ends_on: string | null; no_change_of_mind?: boolean; is_set?: boolean };
export type LookupReturn = { number: number; kind: "exchange" | "return"; status: string; created_at: string; order_item_id: string | null; ship_by: string | null; has_tracking: boolean; customer_pays_return: boolean };
export type LookupShipment = { carrier: string | null; tracking_number: string | null; tracking_url: string | null; shipped_at: string | null; delivered_at: string | null };
export type LookupClaim = { number: number; status: ClaimStatus; created_at: string; order_item_id: string | null; resolution: ClaimResolution | null };
export type OrderLookup = {
  order_number: number; status: OrderStatus; placed_at: string; paid_at: string | null; shipped_at: string | null; delivered_at: string | null;
  total_cents: number; items: LookupItem[]; shipments: LookupShipment[]; certificates: { code: string; card: number }[]; claims: LookupClaim[];
  returns?: LookupReturn[]; return_window_ends_on?: string | null;
};
export type CertificateCheck = {
  code: string; issued_on: string; card: number; holder: string | null; valid: boolean;
  items: { piece: string; warranty_months: number; warranty_ends_on: string | null }[];
};

export const CLAIM_REASONS: { value: ClaimReason; label: string }[] = [
  { value: "color", label: "Cambió de color" },
  { value: "laminado", label: "Se peló el laminado" },
  { value: "porosidad", label: "Manchas o poros" },
  { value: "ensamble", label: "Se soltó una parte" },
  { value: "broche", label: "Falla el broche" },
  { value: "otro", label: "Otro" },
];
export const CLAIM_REASON_LABEL = Object.fromEntries(CLAIM_REASONS.map((r) => [r.value, r.label])) as Record<ClaimReason, string>;

export type Lang = "es" | "en";
/** Etiquetas en inglés para la tienda en inglés (la base y el panel siguen en español). */
export const CLAIM_REASON_LABEL_EN: Record<ClaimReason, string> = {
  color: "Changed color", laminado: "Plating peeled", porosidad: "Spots or pitting", ensamble: "A part came loose", broche: "Clasp fails", otro: "Other",
};
export const CLAIM_STATUS_LABEL_EN: Record<ClaimStatus, string> = {
  submitted: "Received", in_review: "Under review", approved: "Approved", rejected: "Not covered", resolved: "Resolved",
};
export const CLAIM_RESOLUTION_LABEL_EN: Record<ClaimResolution, string> = {
  replacement: "Replaced with another piece", repair: "Repair", refund: "Refund", none: "No change",
};
const STEP_EN: Record<Step["key"], string> = { paid: "Payment confirmed", preparing: "Preparing your order", shipped: "Shipped", delivered: "Delivered" };

/** Lo que ve la clienta (la tienda ve los mismos estados con más detalle en el panel). */
export const CLAIM_STATUS_LABEL: Record<ClaimStatus, string> = {
  submitted: "Recibido", in_review: "En revisión", approved: "Aprobado", rejected: "No aplica", resolved: "Resuelto",
};
export const CLAIM_RESOLUTION_LABEL: Record<ClaimResolution, string> = {
  replacement: "Cambio por otra pieza", repair: "Reparación", refund: "Reembolso", none: "Sin cambio",
};

export type Step = { key: "paid" | "preparing" | "shipped" | "delivered"; label: string; at: string | null; done: boolean; current: boolean };

/** Línea de tiempo del pedido. Cancelado/reembolsado no tiene pasos: se muestra aparte. */
export function orderSteps(o: Pick<OrderLookup, "status" | "paid_at" | "placed_at" | "shipped_at" | "delivered_at">, lang: Lang = "es"): Step[] | null {
  if (o.status === "cancelled" || o.status === "refunded" || o.status === "pending") return null;
  const rank: Record<string, number> = { paid: 0, preparing: 1, shipped: 2, delivered: 3 };
  const r = rank[o.status] ?? 0;
  const steps: Omit<Step, "done" | "current">[] = [
    { key: "paid", label: "Pago confirmado", at: o.paid_at ?? o.placed_at },
    { key: "preparing", label: "Preparando tu pedido", at: null },
    { key: "shipped", label: "Enviado", at: o.shipped_at },
    { key: "delivered", label: "Entregado", at: o.delivered_at },
  ];
  return steps.map((s, i) => ({ ...s, label: lang === "en" ? STEP_EN[s.key] : s.label, done: i <= r, current: i === r }));
}

/** ¿Se puede abrir un reclamo de esta pieza? (sin otro abierto y con el pedido vigente). */
export function canClaim(o: Pick<OrderLookup, "status" | "claims">, itemId: string): boolean {
  if (o.status === "cancelled" || o.status === "refunded") return false;
  return !o.claims.some((c) => c.order_item_id === itemId && (c.status === "submitted" || c.status === "in_review" || c.status === "approved"));
}

/** Cambio o devolución desde Mi pedido: entregado, dentro de los 14 días y sin otra solicitud abierta para la pieza. */
export function canReturn(o: Pick<OrderLookup, "status" | "returns" | "return_window_ends_on">, itemId: string, today: string): boolean {
  // igual que la base: cuenta la fecha de entrega (return_window_ends_on solo existe si hay entrega)
  if (["cancelled", "refunded"].includes(o.status) || !o.return_window_ends_on || today > o.return_window_ends_on) return false;
  return !(o.returns ?? []).some((r) => r.order_item_id === itemId && ["requested", "approved", "received"].includes(r.status));
}

export const CERT_CODE_RE = /^MX-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
export function normalizeCertCode(raw: string | undefined | null): string | null {
  if (!raw) return null;
  let s = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (s.startsWith("MX")) s = s.slice(2);
  if (s.length !== 8) return null;
  const code = `MX-${s.slice(0, 4)}-${s.slice(4)}`;
  return CERT_CODE_RE.test(code) ? code : null;
}

/** Fecha corta en español, sin correr el día (las fechas "YYYY-MM-DD" son de calendario). */
export function formatDay(value: string | null | undefined, lang: Lang = "es"): string | null {
  if (!value) return null;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-US", { day: "numeric", month: "short", year: "numeric", timeZone: /^\d{4}-\d{2}-\d{2}$/.test(value) ? "UTC" : "America/New_York" }).format(d);
}
