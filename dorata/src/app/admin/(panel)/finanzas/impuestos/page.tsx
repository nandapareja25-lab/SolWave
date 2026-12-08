import Link from "next/link";
import { Calculator, Download, FileCheck2, Landmark, ReceiptText } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { Card, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { ActionForm } from "@/components/admin/forms";
import { formatUSDTagged } from "@/lib/money";
import { importStripeTaxFees, recordFiling, recordPayment, saveIncomeTaxSettings } from "./actions";

export const metadata = { title: "Impuestos" };

type St50 = {
  period_start: string; period_end: string; due_on: string; quarter: number; year: number;
  gross_receipts_cents: number; deductions_cents: number; taxable_receipts_cents: number; tax_due_cents: number;
  collected_cents: number; absorbed_cents: number; refund_credit_cents: number; net_tax_cents: number;
  filing: { id: string; filed_on: string | null; confirmation: string | null; paid_on: string | null; paid_cents: number | null; tax_due_cents: number } | null;
};
type Estimate = {
  revenue_cents: number; expenses_cents: number; net_profit_cents: number; se_tax_base_cents: number; se_tax_cents: number;
  federal_pct: number | null; federal_cents: number | null; state_pct: number | null; state_cents: number | null;
  reserve_pct: number | null; reserve_cents: number | null; quarterly_due: string[];
};
type Overview = {
  sales_tax_pending_cents: number; sales_tax_paid_cents: number; sales_tax_absorbed_cents: number; stripe_tax_fees_cents: number;
  available_cents: number; income_tax_reserve_cents: number | null; available_after_reserves_cents: number; reserve_available_cents: number;
};
type TaxReport = { pending_collected_cents: number; pending_absorbed_cents: number; jurisdictions: { state: string; rate: number; collect_from: string | null }[] };
type Filing = { id: string; form: string; period_start: string; period_end: string; tax_due_cents: number; filed_on: string | null; confirmation: string | null; paid_on: string | null; paid_cents: number | null };

const day = (iso: string | null) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("es-US", { day: "numeric", month: "short", year: "numeric" }) : "—");
const lbl = "text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2";
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });

function Row({ label, cents, help, strong, muted }: { label: string; cents: number | null; help?: React.ReactNode; strong?: boolean; muted?: boolean }) {
  return (
    <div className={`grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 py-2 ${strong ? "border-t border-line pt-3" : ""}`}>
      <dt className={`text-[14px] ${strong ? "font-semibold" : ""} ${muted ? "text-ink-2" : ""}`}>{label}</dt>
      <dd className={`tabular text-[14px] ${strong ? "font-semibold" : ""}`}>{cents == null ? "Sin definir" : formatUSDTagged(cents)}</dd>
      {help && <dd className={`col-span-2 ${helpCls}`}>{help}</dd>}
    </div>
  );
}

/**
 * Impuestos en dos mundos que nunca se mezclan:
 * OBLIGACIONES REALES (sales tax de NJ: lo que se debe y lo que se pagó) y ESTIMACIONES (impuestos sobre ingresos: orientativas).
 * La app prepara los datos; la dueña presenta y paga en el portal del estado.
 */
export default async function TaxesPage({ searchParams }: { searchParams: Promise<{ anio?: string; t?: string }> }) {
  const { sb } = await requireAdmin("admin");
  const sp = await searchParams;
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
  const year = Math.min(Math.max(Number(sp.anio) || now.getFullYear(), 2026), 2100);
  const quarter = [1, 2, 3, 4].includes(Number(sp.t)) ? Number(sp.t) : year === now.getFullYear() ? Math.floor(now.getMonth() / 3) + 1 : 4;

  const [{ data: st }, { data: est }, { data: ov }, { data: rep }, { data: fil }] = await Promise.all([
    sb.rpc("admin_st50_report", { p_year: year, p_quarter: quarter }),
    sb.rpc("admin_income_tax_estimate", { p_year: year }),
    sb.rpc("admin_finance_overview"),
    sb.rpc("admin_sales_tax_report", { p_from: `${year}-01-01`, p_to: `${year + 1}-01-01` }),
    sb.from("sales_tax_filings").select("id,form,period_start,period_end,tax_due_cents,filed_on,confirmation,paid_on,paid_cents").order("period_start", { ascending: false }),
  ]);
  const s = st as St50; const e = est as Estimate; const o = (ov ?? {}) as Overview; const r = rep as TaxReport;
  const filings = (fil ?? []) as Filing[];
  const nj = r?.jurisdictions.find((j) => j.state === "NJ");
  const exp = (q: string) => `/admin/finanzas/impuestos/exportar?${q}`;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start lg:gap-6">
      {/* Obligaciones reales */}
      <Card className="filete-doble p-6! md:p-8! lg:col-span-2">
        <p className={lbl}>Impuesto sobre las ventas por pagar a New Jersey · obligación real</p>
        <p className="mt-3 font-display text-[44px] leading-none tabular">{formatUSDTagged(o.sales_tax_pending_cents ?? 0)}</p>
        <p className="mt-2 text-[14px] text-ink-2">
          {formatUSDTagged(r?.pending_collected_cents ?? 0)} cobrado a clientas · {formatUSDTagged(r?.pending_absorbed_cents ?? 0)} asumido por MAXLO. No es dinero tuyo: se le debe al estado.
        </p>
        <p className={`mt-3 ${helpCls}`}>
          Tasa de NJ {nj ? `${(nj.rate * 100).toFixed(3)} %` : "—"}. {nj?.collect_from ? `El cobro a clientas empieza el ${day(nj.collect_from)} (tu registro en Stripe). Las ventas en NJ anteriores no son exentas: MAXLO asume ese impuesto y se declara igual.` : ""}
          {" "}Ya pagado al estado: <span className="tabular">{formatUSDTagged(o.sales_tax_paid_cents ?? 0)}</span>.
        </p>
      </Card>

      <Card title={`Declaración trimestral (formulario ST-50) · ${year} T${quarter}`} step={1} className="lg:col-span-2"
        aside={<span className={helpCls}>{day(s.period_start)} – {day(s.period_end)} · vence {day(s.due_on)}</span>}>
        <nav aria-label="Trimestre" className="mb-4 grid gap-2">
          <div className="grid grid-cols-4 gap-2 sm:flex">
            {[1, 2, 3, 4].map((q) => (
              <Link key={q} href={`?anio=${year}&t=${q}`} aria-current={q === quarter ? "page" : undefined}
                className={`press flex h-11 items-center justify-center rounded-full border px-4 text-[14px] ${q === quarter ? "border-ink bg-ink font-semibold text-on-ink" : "border-line bg-surface"}`}>T{q}</Link>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2">
            {year > 2026 ? <Link href={`?anio=${year - 1}&t=4`} className="press flex h-11 items-center whitespace-nowrap rounded-full border border-line px-4 text-[14px]">← {year - 1}</Link> : <span />}
            <Link href={`?anio=${year + 1}&t=1`} className="press flex h-11 items-center whitespace-nowrap rounded-full border border-line px-4 text-[14px]">{year + 1} →</Link>
          </div>
        </nav>
        <div className="grid gap-6 md:grid-cols-2">
          <dl>
            <Row label="Ingresos brutos" cents={s.gross_receipts_cents} help="Todas las ventas cobradas del trimestre, sin impuesto." />
            <Row label="Deducciones" cents={s.deductions_cents} help="Ventas no gravadas en NJ (envíos a otros estados)." />
            <Row label="Ventas gravables en NJ" cents={s.taxable_receipts_cents} />
            <Row label="Impuesto del trimestre" cents={s.tax_due_cents} help={`${formatUSDTagged(s.collected_cents)} cobrado · ${formatUSDTagged(s.absorbed_cents)} asumido por MAXLO`} />
            {s.refund_credit_cents > 0 && <Row label="Crédito por reembolsos" cents={-s.refund_credit_cents} />}
            <Row label="Impuesto neto a pagar" cents={s.net_tax_cents} strong />
          </dl>
          <div className="grid content-start gap-4">
            <a href={exp(`tipo=st50&anio=${year}&trimestre=${quarter}`)} className="press inline-flex h-11 w-fit items-center gap-2 rounded-[8px] border border-line bg-surface px-4 text-[14px]"><Download aria-hidden="true" size={16} /> Descargar datos del ST-50</a>
            {!s.filing ? (
              <ActionForm action={recordFiling} submitLabel="Anotar declaración presentada" primary icon={<FileCheck2 aria-hidden="true" size={16} />}>
                <input type="hidden" name="year" value={year} /><input type="hidden" name="quarter" value={quarter} />
                <p className="text-[14px]">Cuando presentes la declaración (ST-50) en el portal de NJ, anótalo aquí. La app no presenta nada por ti.</p>
                <div className="grid grid-cols-2 gap-3">
                  <label className={labelCls}>Presentada el<input type="date" name="filed_on" required max={today()} className={inputCls} /></label>
                  <label className={labelCls}>Confirmación<input name="confirmation" maxLength={80} className={inputCls} /></label>
                </div>
                <label className={labelCls}>Nota (opcional)<input name="notes" maxLength={500} className={inputCls} /></label>
              </ActionForm>
            ) : !s.filing.paid_on ? (
              <ActionForm action={recordPayment} submitLabel="Anotar pago al estado" icon={<Landmark aria-hidden="true" size={16} />}>
                <input type="hidden" name="filing_id" value={s.filing.id} />
                <p className="text-[14px]">Presentada el {day(s.filing.filed_on)}{s.filing.confirmation ? ` · ${s.filing.confirmation}` : ""}. Declarado: <b className="tabular">{formatUSDTagged(s.filing.tax_due_cents)}</b>.</p>
                <div className="grid grid-cols-2 gap-3">
                  <label className={labelCls}>Pagado el<input type="date" name="paid_on" required max={today()} className={inputCls} /></label>
                  <label className={labelCls}>Monto (US$)<input name="amount" inputMode="decimal" required defaultValue={(s.filing.tax_due_cents / 100).toFixed(2)} className={`${inputCls} tabular`} /></label>
                </div>
                <label className={labelCls}>Pagado desde
                  <select name="paid_from" defaultValue="bank" className={inputCls}><option value="bank">Banco del negocio</option><option value="owner">Dinero personal</option><option value="card">Tarjeta de crédito</option></select>
                </label>
                <p className={helpCls}>Si pagas distinto a lo declarado (multa, interés), la diferencia se anota como gasto de impuestos.</p>
              </ActionForm>
            ) : (
              <p className="flex items-start gap-2 text-[14px]"><FileCheck2 aria-hidden="true" size={18} className="mt-0.5 text-success" />Presentada el {day(s.filing.filed_on)} y pagada el {day(s.filing.paid_on)}: <span className="tabular">{formatUSDTagged(s.filing.paid_cents ?? 0)}</span>.</p>
            )}
          </div>
        </div>
      </Card>

      <Card title="Historial de declaraciones y pagos" step={2}>
        {filings.length === 0 ? <p className="text-[14px] text-ink-2">Todavía no anotas declaraciones. La primera declaración (ST-50) es la del trimestre en que empezaste a vender.</p> : (
          <ul className="divide-y divide-line">
            {filings.map((f) => (
              <li key={f.id} className="flex items-start justify-between gap-3 py-3 text-[14px]">
                <span className="min-w-0"><b>{f.form}</b> {day(f.period_start)} – {day(f.period_end)}
                  <span className={`block ${helpCls}`}>Presentada {day(f.filed_on)}{f.confirmation ? ` · ${f.confirmation}` : ""} · {f.paid_on ? `pagada ${day(f.paid_on)}` : "pago pendiente"}</span></span>
                <span className="tabular shrink-0 font-semibold">{formatUSDTagged(f.paid_cents ?? f.tax_due_cents)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Comisiones de Stripe por calcular impuestos" step={3}>
        <p className="text-[14px]">Stripe cobra 0,5 % sobre las ventas donde calcula impuesto, aparte de la comisión normal. Se traen las cifras reales de Stripe, una sola vez cada una.</p>
        <p className={`mt-2 ${helpCls}`}>Registradas hasta hoy: <span className="tabular">{formatUSDTagged(o.stripe_tax_fees_cents ?? 0)}</span>.</p>
        <ActionForm action={importStripeTaxFees} submitLabel="Traer comisiones de Stripe" icon={<ReceiptText aria-hidden="true" size={16} />} className="mt-3">{null}</ActionForm>
      </Card>

      {/* Estimaciones */}
      <Card title={`Impuestos sobre ingresos ${year} · estimación`} step={4} className="border-dashed! lg:col-span-2"
        aside={<span className="rounded-[4px] bg-cream px-2 py-0.5 text-[12px] font-semibold text-ink-2">No es una obligación calculada por el IRS</span>}>
        <div className="grid gap-6 md:grid-cols-2">
          <dl>
            <Row label="Ganancia contable del año" cents={e.net_profit_cents} help={`Ingresos ${formatUSDTagged(e.revenue_cents)} − costos y gastos ${formatUSDTagged(e.expenses_cents)}, según la contabilidad.`} />
            <Row label="Impuesto de trabajo independiente (estimado)" cents={e.se_tax_cents} help={e.se_tax_cents > 0 ? "15,3 % sobre el 92,35 % de la ganancia (regla federal)." : "Solo aplica si la base llega a US$400 en el año."} />
            <Row label={`Impuesto federal${e.federal_pct != null ? ` (${e.federal_pct} %)` : ""}`} cents={e.federal_cents} muted={e.federal_pct == null} />
            <Row label={`Impuesto estatal${e.state_pct != null ? ` (${e.state_pct} %)` : ""}`} cents={e.state_cents} muted={e.state_pct == null} />
            <Row label={`Reserva para impuestos${e.reserve_pct != null ? ` (${e.reserve_pct} % de la ganancia)` : ""}`} cents={e.reserve_cents} strong />
          </dl>
          <div className="grid content-start gap-4">
            <ActionForm action={saveIncomeTaxSettings} submitLabel="Guardar porcentajes" icon={<Calculator aria-hidden="true" size={16} />}>
              <p className="text-[14px]">Escribe solo los porcentajes que te indique tu contadora. Vacío = sin definir; la app no supone ninguno.</p>
              <div className="grid grid-cols-3 gap-3">
                <label className={labelCls}>Reserva %<input name="reserve" inputMode="decimal" defaultValue={e.reserve_pct ?? ""} className={`${inputCls} tabular`} /></label>
                <label className={labelCls}>Federal %<input name="federal" inputMode="decimal" defaultValue={e.federal_pct ?? ""} className={`${inputCls} tabular`} /></label>
                <label className={labelCls}>Estatal %<input name="state" inputMode="decimal" defaultValue={e.state_pct ?? ""} className={`${inputCls} tabular`} /></label>
              </div>
            </ActionForm>
            <p className={helpCls}>Pagos estimados al IRS (si tu contadora los indica): {e.quarterly_due.map(day).join(" · ")}.</p>
          </div>
        </div>
      </Card>

      <Card title="Dinero disponible después de reservas" step={5}>
        <dl>
          <Row label="Disponible para reinvertir" cents={o.available_cents ?? 0} help="Ya descuenta el impuesto sobre las ventas (cobrado y asumido) y la reserva de garantías." />
          <Row label="Reserva para impuestos sobre ingresos" cents={o.income_tax_reserve_cents} help={o.income_tax_reserve_cents == null ? "Sin definir: escribe el % de reserva arriba." : "Estimación: se aparta, no es un gasto."} />
          <Row label="Disponible después de reservas" cents={o.available_after_reserves_cents ?? 0} strong />
        </dl>
      </Card>

      <Card title="Para tu contadora" step={6}>
        <ul className="grid gap-2 text-[14px]">
          {[
            [exp(`tipo=ventas&anio=${year}`), `Desglose de cada venta ${year}`],
            [exp(`tipo=impuestos&anio=${year}`), `Impuesto sobre las ventas por venta ${year}`],
            [exp(`tipo=st50&anio=${year}&trimestre=${quarter}`), `Datos para la declaración ST-50 ${year} T${quarter}`],
            [exp("tipo=declaraciones"), "Declaraciones y pagos"],
            [`/admin/finanzas/contabilidad/exportar`, "Libro de caja del mes"],
          ].map(([href, label]) => (
            <li key={href}><a href={href} className="press inline-flex min-h-11 items-center gap-2 underline underline-offset-4"><Download aria-hidden="true" size={16} />{label} (CSV)</a></li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
