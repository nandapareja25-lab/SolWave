import { adminAction } from "@/server/admin/auth";
import { csvTable } from "@/lib/ledger";

/**
 * Archivos para la contadora (CSV para Excel/Sheets). Solo administradoras con verificación en dos pasos.
 * ?tipo=ventas|impuestos|st50|declaraciones · ?anio=2026 · ?trimestre=4 (st50) · ?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
 */
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MODE: Record<string, string> = { pickup: "Recogida", local: "Entrega local", ship: "Envío" };
const PAYER: Record<string, string> = { customer: "Clienta", maxlo: "MAXLO" };
const STATUS: Record<string, string> = { pending: "Por declarar", filed: "Declarado", paid: "Pagado" };

type Fin = {
  order_number: number; paid_at: string; channel: string; delivery_mode: string; payment_method: string | null; tax_payer: string | null;
  subtotal_cents: number; discount_cents: number; addons_cents: number; shipping_cents: number; tax_collected_cents: number; total_cents: number;
  refunded_cents: number; refunded_tax_cents: number; net_revenue_cents: number; tax_state: string | null; taxable_cents: number | null;
  tax_due_cents: number | null; tax_absorbed_cents: number; tax_status: string | null; cogs_cents: number; packaging_cents: number;
  label_cents: number; payment_fee_cents: number; profit_cents: number; warranty_reserve_cents: number; profit_after_reserve_cents: number;
};

export async function GET(req: Request) {
  const auth = await adminAction("admin");
  if (!auth.ok) return new Response("No autorizado", { status: 403 });
  const q = new URL(req.url).searchParams;
  const tipo = q.get("tipo") ?? "ventas";
  const year = Number(q.get("anio") ?? new Date().getFullYear());
  if (!Number.isInteger(year) || year < 2026 || year > 2100) return new Response("Año no válido", { status: 400 });
  const desde = DATE.test(q.get("desde") ?? "") ? q.get("desde")! : `${year}-01-01`;
  const hasta = DATE.test(q.get("hasta") ?? "") ? q.get("hasta")! : `${year + 1}-01-01`;
  const fail = () => new Response("No se pudo generar el archivo. Inténtalo de nuevo.", { status: 502 });
  const c = (cents: number | null | undefined) => ({ cents });
  let csv: string, name: string;

  if (tipo === "ventas") {
    const { data, error } = await auth.sb.rpc("admin_sales_breakdown", { p_from: desde, p_to: hasta });
    if (error) return fail();
    csv = csvTable(
      ["Pedido", "Fecha de pago", "Canal", "Entrega", "Método de pago", "Piezas", "Descuento", "Bolsas", "Envío cobrado", "Impuesto cobrado",
        "Total cobrado", "Reembolsado", "Impuesto devuelto", "Ingreso neto", "Estado fiscal", "Base gravable", "Impuesto total", "Impuesto asumido por MAXLO",
        "Pagó el impuesto", "Costo de joyas", "Empaque", "Etiqueta", "Comisión real", "Ganancia", "Reserva de garantía", "Ganancia después de reserva"],
      ((data ?? []) as Fin[]).map((f) => [f.order_number, f.paid_at.slice(0, 10), f.channel, MODE[f.delivery_mode] ?? f.delivery_mode, f.payment_method,
        c(f.subtotal_cents), c(f.discount_cents), c(f.addons_cents), c(f.shipping_cents), c(f.tax_collected_cents), c(f.total_cents),
        c(f.refunded_cents), c(f.refunded_tax_cents), c(f.net_revenue_cents), f.tax_state, c(f.taxable_cents), c(f.tax_due_cents), c(f.tax_absorbed_cents),
        f.tax_payer ? PAYER[f.tax_payer] : "", c(f.cogs_cents), c(f.packaging_cents), c(f.label_cents), c(f.payment_fee_cents), c(f.profit_cents),
        c(f.warranty_reserve_cents), c(f.profit_after_reserve_cents)]));
    name = `maxlo-ventas-${desde}-a-${hasta}`;
  } else if (tipo === "impuestos") {
    const { data, error } = await auth.sb.rpc("admin_sales_tax_report", { p_from: desde, p_to: hasta });
    if (error) return fail();
    type R = { order_number: number; sale_date: string; state: string; delivery_mode: string; taxable_cents: number; rate: number; due_cents: number;
      collected_cents: number; absorbed_cents: number; reversed_cents: number; refunded_collected_cents: number; status: string; filed_period: string | null };
    csv = csvTable(["Pedido", "Fecha", "Estado", "Entrega", "Base gravable", "Tasa", "Impuesto total", "Cobrado a la clienta", "Asumido por MAXLO",
      "Devuelto (cobrado)", "Revertido (asumido)", "Neto por remitir", "Situación", "Periodo declarado"],
      ((data as { rows: R[] } | null)?.rows ?? []).map((r) => [r.order_number, r.sale_date, r.state, MODE[r.delivery_mode] ?? r.delivery_mode, c(r.taxable_cents),
        `${(r.rate * 100).toFixed(3)}%`, c(r.due_cents), c(r.collected_cents), c(r.absorbed_cents), c(r.refunded_collected_cents), c(r.reversed_cents),
        c(r.collected_cents - r.refunded_collected_cents + r.absorbed_cents - r.reversed_cents), STATUS[r.status] ?? r.status, r.filed_period]));
    name = `maxlo-sales-tax-${desde}-a-${hasta}`;
  } else if (tipo === "st50") {
    const quarter = Number(q.get("trimestre"));
    if (![1, 2, 3, 4].includes(quarter)) return new Response("Trimestre no válido", { status: 400 });
    const { data, error } = await auth.sb.rpc("admin_st50_report", { p_year: year, p_quarter: quarter });
    if (error) return fail();
    const d = data as { period_start: string; period_end: string; due_on: string; gross_receipts_cents: number; deductions_cents: number; taxable_receipts_cents: number;
      tax_due_cents: number; collected_cents: number; absorbed_cents: number; refund_credit_cents: number; net_tax_cents: number; use_tax_cents: number;
      months: { month: string; taxable_cents: number; tax_due_cents: number }[] };
    csv = csvTable(["Concepto", "Valor"], [
      ["Formulario", "NJ ST-50 (datos para preparar la declaración; no es la declaración)"],
      ["Periodo", `${d.period_start} a ${d.period_end}`], ["Vence", d.due_on],
      ["Ingresos brutos (todas las ventas, sin impuesto)", c(d.gross_receipts_cents)],
      ["Deducciones (ventas no gravadas en NJ, p. ej. envíos a otros estados)", c(d.deductions_cents)],
      ["Ventas gravables en NJ", c(d.taxable_receipts_cents)],
      ["Impuesto sobre ventas del periodo", c(d.tax_due_cents)],
      ["  · cobrado a clientas", c(d.collected_cents)], ["  · asumido por MAXLO", c(d.absorbed_cents)],
      ["Crédito por reembolsos del periodo", c(d.refund_credit_cents)],
      ["Impuesto de uso (use tax)", c(d.use_tax_cents)],
      ["Impuesto neto a pagar", c(d.net_tax_cents)],
      ...d.months.map((m) => [`Mes ${m.month}: base / impuesto`, `${(m.taxable_cents / 100).toFixed(2)} / ${(m.tax_due_cents / 100).toFixed(2)}`]),
    ]);
    name = `maxlo-st50-${year}-T${quarter}`;
  } else if (tipo === "declaraciones") {
    const { data, error } = await auth.sb.from("sales_tax_filings").select("state,form,period_start,period_end,gross_receipts_cents,taxable_receipts_cents,tax_due_cents,filed_on,confirmation,paid_on,paid_cents,paid_from").order("period_start");
    if (error) return fail();
    csv = csvTable(["Estado", "Formulario", "Desde", "Hasta", "Ingresos brutos", "Ventas gravables", "Impuesto declarado", "Presentada el", "Confirmación", "Pagada el", "Monto pagado", "Pagado desde"],
      (data ?? []).map((f) => [f.state, f.form, f.period_start, f.period_end, c(f.gross_receipts_cents), c(f.taxable_receipts_cents), c(f.tax_due_cents),
        f.filed_on, f.confirmation, f.paid_on, c(f.paid_cents), f.paid_from]));
    name = "maxlo-declaraciones-sales-tax";
  } else {
    return new Response("Tipo no válido", { status: 400 });
  }
  return new Response(csv, { headers: {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${name}.csv"`,
    "Cache-Control": "no-store",
  } });
}
