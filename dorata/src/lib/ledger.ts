/** Libro de caja mensual de MAFER STUDIO LLC (montos en centavos de dólar). Es un resumen para la contadora, no una declaración. */
export type LedgerKind = "venta" | "comision" | "reembolso" | "gasto" | "compra";
export type LedgerRow = {
  date: string; kind: LedgerKind; reference: string; description: string;
  /** Entra (+) o sale (−) de la caja. En ventas: total cobrado incluido envío e impuesto. */
  amountCents: number; taxCents?: number; shippingCents?: number; note?: string;
};
export type LedgerSummary = {
  salesGross: number; taxCollected: number; shippingCollected: number; refunds: number; fees: number;
  expenses: number; purchases: number; netCash: number; orders: number; pendingFx: number;
};

export const KIND_LABEL: Record<LedgerKind, string> = { venta: "Venta", comision: "Comisión de pago", reembolso: "Reembolso", gasto: "Gasto", compra: "Compra de inventario" };

export function summarize(rows: LedgerRow[]): LedgerSummary {
  const s: LedgerSummary = { salesGross: 0, taxCollected: 0, shippingCollected: 0, refunds: 0, fees: 0, expenses: 0, purchases: 0, netCash: 0, orders: 0, pendingFx: 0 };
  for (const r of rows) {
    if (r.kind === "compra" && r.note === "sin_tasa") { s.pendingFx++; continue; }
    s.netCash += r.amountCents;
    if (r.kind === "venta") { s.salesGross += r.amountCents; s.taxCollected += r.taxCents ?? 0; s.shippingCollected += r.shippingCents ?? 0; s.orders++; }
    else if (r.kind === "comision") s.fees += -r.amountCents;
    else if (r.kind === "reembolso") s.refunds += -r.amountCents;
    else if (r.kind === "gasto") s.expenses += -r.amountCents;
    else if (r.kind === "compra") s.purchases += -r.amountCents;
  }
  return s;
}

/** Mes válido "AAAA-MM" → [inicio, fin) en fechas ISO; si no es válido, el mes actual (hora de New York). */
export function monthRange(month: string | undefined, now = new Date()): { month: string; from: string; to: string } {
  const cur = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "America/New_York" }).format(now).slice(0, 7);
  const m = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : cur;
  const [y, mo] = m.split("-").map(Number) as [number, number];
  const next = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
  return { month: m, from: `${m}-01`, to: `${next}-01` };
}

const cell = (v: string | number) => { const s = String(v); return /[",\n;]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s; };
const usd = (c: number) => (c / 100).toFixed(2); // número: nunca se escapa como fórmula

export function toCsv(rows: LedgerRow[]): string {
  const head = ["Fecha", "Tipo", "Referencia", "Descripción", "Monto USD", "Impuesto USD", "Envío USD", "Nota"];
  const body = rows.map((r) => [cell(r.date), cell(KIND_LABEL[r.kind]), cell(r.reference), cell(r.description), usd(r.amountCents), r.taxCents ? usd(r.taxCents) : "", r.shippingCents ? usd(r.shippingCents) : "", cell(r.note ?? "")].join(","));
  return "﻿" + [head.join(","), ...body].join("\r\n") + "\r\n";
}

/** Tabla CSV genérica (montos en centavos → dólares; textos protegidos contra fórmulas de Excel). */
export function csvTable(head: string[], rows: (string | number | null | undefined | { cents: number | null | undefined })[][]): string {
  const fmt = (v: (typeof rows)[number][number]) =>
    v == null ? "" : typeof v === "object" ? (v.cents == null ? "" : usd(v.cents)) : typeof v === "number" ? String(v) : cell(v);
  return "﻿" + [head.map(cell).join(","), ...rows.map((r) => r.map(fmt).join(","))].join("\r\n") + "\r\n";
}
