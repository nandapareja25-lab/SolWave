/**
 * Posventa en el panel: plazos de garantía (2 días hábiles para responder, 15 días hábiles para resolver
 * desde que llega la pieza) y etiquetas de cambios/devoluciones. Política aprobada el 5-dic.
 */
import type { ClaimStatus } from "./customer-service";

/** Fecha (YYYY-MM-DD) en Nueva York, donde opera la tienda. */
export function nyDate(d: Date | string = new Date()): string {
  return new Date(d).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

/** Suma días hábiles (lunes a viernes). Igual que add_business_days en la base; los festivos se ajustan a mano. */
export function addBusinessDays(from: string, days: number): string {
  const d = new Date(`${from}T12:00:00Z`);
  let n = 0;
  while (n < days) {
    d.setUTCDate(d.getUTCDate() + 1);
    const w = d.getUTCDay();
    if (w !== 0 && w !== 6) n++;
  }
  return d.toISOString().slice(0, 10);
}

export const CLAIM_RESPONSE_DAYS = 2;
export const CLAIM_RESOLUTION_DAYS = 15;

/** Estados como los ve el equipo (la clienta ve CLAIM_STATUS_LABEL). */
export const ADMIN_CLAIM_STATUS: Record<ClaimStatus, string> = {
  submitted: "Nuevo", in_review: "En revisión", approved: "Aprobado", rejected: "Rechazado", resolved: "Resuelto",
};

export type DeadlineTone = "ok" | "soon" | "late" | "done";
export type Deadline = { label: string; due: string; tone: DeadlineTone };

const tone = (due: string, today: string): DeadlineTone => (today > due ? "late" : addBusinessDays(today, 1) >= due ? "soon" : "ok");

/** El plazo que importa AHORA para un reclamo (o null si ya está cerrado). */
export function claimDeadline(c: { status: ClaimStatus; created_at: string; piece_received_on: string | null }, today = nyDate()): Deadline | null {
  if (c.status === "resolved" || c.status === "rejected") return null;
  if (c.status === "submitted") {
    const due = addBusinessDays(nyDate(c.created_at), CLAIM_RESPONSE_DAYS);
    return { label: "Responder antes del", due, tone: tone(due, today) };
  }
  if (!c.piece_received_on) return { label: "Esperando la pieza", due: "", tone: "ok" };
  const due = addBusinessDays(c.piece_received_on, CLAIM_RESOLUTION_DAYS);
  return { label: "Resolver antes del", due, tone: tone(due, today) };
}

export type ReturnKind = "exchange" | "return";
export type ReturnCause = "change_of_mind" | "store_error" | "defective";
export type ReturnStatus = "requested" | "approved" | "rejected" | "received" | "refunded" | "exchanged" | "closed";

export const RETURN_KIND_LABEL: Record<ReturnKind, string> = { exchange: "Cambio", return: "Devolución" };
export const RETURN_CAUSE_LABEL: Record<ReturnCause, string> = {
  change_of_mind: "Cambio de opinión", store_error: "Error de MAXLO", defective: "Pieza defectuosa",
};
export const RETURN_STATUS_LABEL: Record<ReturnStatus, string> = {
  requested: "Solicitada", approved: "Aprobada", rejected: "Rechazada", received: "Pieza recibida",
  refunded: "Reembolsada", exchanged: "Cambio entregado", closed: "Cerrada",
};

/** Siguientes pasos posibles (iguales a las reglas de admin_update_return). */
export function returnNextSteps(r: { kind: ReturnKind; status: ReturnStatus }): ReturnStatus[] {
  if (["refunded", "exchanged", "closed", "rejected"].includes(r.status)) return [];
  const finish: ReturnStatus = r.kind === "return" ? "refunded" : "exchanged";
  if (r.status === "requested") return ["approved", "rejected"];
  if (r.status === "approved") return ["received", finish, "closed"];
  return [finish, "closed"];
}

export const fmtDay = (d: string | null | undefined) =>
  d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" }) : "";
