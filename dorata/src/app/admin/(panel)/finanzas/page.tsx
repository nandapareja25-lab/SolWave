import Link from "next/link";
import { AlertTriangle, ChevronRight, Package, Percent, Tag } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { isForSale, loadFinanceSettings, loadPricingRows } from "@/server/admin/finance";
import { Card, Disclosure, helpCls } from "@/components/admin/ui";
import { CountUp, Usd } from "@/components/admin/CountUp";
import { formatUSDTagged } from "@/lib/money";

export const metadata = { title: "Finanzas" };

type Overview = {
  initial_cents: number; additional_cents: number; accumulated_cents: number; initial_closed_at: string | null;
  materials_stock_cents: number; tools_cents: number; paid_orders: number; sales_cents: number; gross_cents: number; net_cents: number;
  recovered_cents: number; pending_recovery_cents: number; reserve_cents: number; reserve_used_cents: number; reserve_available_cents: number;
  available_cents: number; expenses_cents: number; fees_cents: number; sales_tax_absorbed_cents: number; sales_tax_pending_cents: number;
  income_tax_reserve_cents: number | null; available_after_reserves_cents: number;
};
type Breakdown = { phase: string; grp: string; supplier_name: string | null; amount_usd: number };
const GROUP: Record<string, string> = { packaging: "Empaques y presentación", bracelet_raw: "Hilos y materia prima de pulseras", tools: "Herramientas y organización", other: "Otros ajustes" };
const ORDER = ["merchandise", "packaging", "bracelet_raw", "tools", "other"];
const lbl = "text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2";

/** Una fila "concepto ··· cifra". `strong` = total del bloque. */
function Row({ label, cents, help, strong, tone = "" }: { label: string; cents: number; help?: React.ReactNode; strong?: boolean; tone?: string }) {
  return (
    <div className={`grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 py-2 ${strong ? "border-t border-line pt-3" : ""}`}>
      <dt className={`text-[14px] ${strong ? "font-semibold" : ""}`}>{label}</dt>
      <dd className={`tabular text-[14px] ${strong ? "font-semibold" : ""} ${tone}`}>{formatUSDTagged(cents)}</dd>
      {help && <dd className={`col-span-2 ${helpCls}`}>{help}</dd>}
    </div>
  );
}

/**
 * Resumen financiero. Cuatro preguntas, una tarjeta cada una:
 * ¿cuánto he recuperado? · ¿cuánto invertí y en qué? · ¿cuánto vale lo que tengo? · ¿cuánto vendo, gano y puedo reinvertir?
 */
export default async function FinanceSummaryPage() {
  const { sb } = await requireAdmin("admin");
  const [rows, s, { data: ov }, { data: bd }, { data: drafts }] = await Promise.all([
    loadPricingRows(sb), loadFinanceSettings(sb),
    sb.rpc("admin_finance_overview"),
    sb.from("v_investment_breakdown").select("phase,grp,supplier_name,amount_usd"),
    sb.from("purchases").select("id,reference,currency,fx_cop_per_usd").eq("status", "draft"),
  ]);
  const o = (ov ?? {}) as Overview;
  const breakdown = ((bd ?? []) as Breakdown[]).filter((b) => b.phase === "initial" && Number(b.amount_usd) !== 0)
    .sort((a, b) => ORDER.indexOf(a.grp) - ORDER.indexOf(b.grp));

  // Inventario: cada pieza física una vez, a su costo; a precio de venta (o propuesto, en borrador).
  let jewelCost = 0, costedUnits = 0, totalUnits = 0, potential = 0, proposedUnits = 0, unpriced = 0;
  for (const r of rows) {
    if (r.status === "archived" || r.onHand <= 0) continue;
    totalUnits += r.onHand;
    if (r.ownCostCents != null) { jewelCost += r.ownCostCents * r.onHand; costedUnits += r.onHand; }
  }
  for (const r of rows.filter(isForSale)) {
    if (r.onHand <= 0) continue;
    const price = r.priceCents > 0 ? r.priceCents : r.proposedCents ?? 0;
    if (price > 0) { potential += price * r.onHand; if (r.priceCents <= 0) proposedUnits += r.onHand; } else unpriced += r.onHand;
  }
  const stockCost = jewelCost + (o.materials_stock_cents ?? 0);
  const recoveredPct = o.initial_cents > 0 ? Math.max(0, Math.min(100, Math.round((o.recovered_cents / o.initial_cents) * 100))) : 0;
  const noSales = !o.paid_orders;
  const closed = o.initial_closed_at ? new Date(o.initial_closed_at).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Bogota" }) : null;

  const proposed = rows.filter(isForSale).filter((r) => r.priceCents === 0 && r.proposedCents != null);
  const noPack = rows.filter(isForSale).filter((r) => r.onHand > 0 && r.packagingCents == null);
  const noFx = ((drafts ?? []) as { id: string; reference: string; currency: string; fx_cop_per_usd: number | null }[]).filter((d) => d.currency === "COP" && d.fx_cop_per_usd == null);
  const todo = [
    ...noFx.map((d) => ({ href: `/admin/finanzas/compras/${d.id}#tasa`, Icon: AlertTriangle, title: `Escribe la tasa de la compra ${d.reference.replace(/-/g, "‑")}`, help: "Sin ella, esas piezas no tienen costo en dólares." })),
    ...(proposed.length ? [{ href: "/admin/finanzas/precios?f=propuesto", Icon: Tag, title: `Revisa ${proposed.length} precios propuestos`, help: "Siguen en borrador: no se cobran ni se publican hasta que los apruebes." }] : []),
    ...(noPack.length ? [{ href: "/admin/finanzas/empaques", Icon: Package, title: "Registra el costo de tus empaques", help: `${noPack.length} ${noPack.length === 1 ? "pieza no tiene" : "piezas no tienen"} empaque con costo: su ganancia es provisional.` }] : []),
    ...(!s.marginsDefined ? [{ href: "/admin/finanzas/ajustes", Icon: Percent, title: "Define tus márgenes", help: "Para ver los precios competitivo, recomendado y premium." }] : []),
  ];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start lg:gap-6">
      {/* 1. Recuperación de la inversión inicial */}
      <Card step={1} className={`filete-doble p-6! md:p-8! lg:col-span-2 ${recoveredPct > 0 ? "shine" : ""}`}>
        <p className={lbl}>Recuperado de tu inversión inicial</p>
        <p className="mt-3 font-display text-[48px] leading-none tabular"><CountUp value={Math.max(o.recovered_cents ?? 0, 0)} format="usd-tag" /></p>
        <p className="mt-2 text-[14px] text-ink-2">{(o.initial_cents ?? 0) <= 0
          ? <>Aún no hay inversión inicial registrada: registra tus compras para ver cuánto has recuperado.</>
          : (o.pending_recovery_cents ?? 0) > 0
          ? <>Te falta <strong className="tabular text-ink">{formatUSDTagged(o.pending_recovery_cents ?? 0)}</strong> para recuperar lo que invertiste.</>
          : <>Recuperaste toda tu inversión inicial.</>}</p>
        <div className="mt-4 h-2 overflow-hidden rounded-[2px] bg-cream" role="img" aria-label={`${recoveredPct} % recuperado`}>
          {recoveredPct > 0 && <div className="grow-x h-full rounded-[2px] bg-gold" style={{ width: `${recoveredPct}%` }} />}
        </div>
        {recoveredPct > 0 && <p className="mt-1 flex justify-between text-[12px] text-ink-2 tabular"><span>{recoveredPct} % de {formatUSDTagged(o.initial_cents ?? 0)}</span></p>}
        <p className={`mt-3 ${helpCls}`}>{noSales
          ? "Empieza a subir con tu primera venta cobrada."
          : "Ventas cobradas menos comisiones, envíos y gastos. El costo de las joyas no se resta otra vez: ya está en tu inversión."}
          {(o.recovered_cents ?? 0) < 0 && <span className="text-danger"> Tus gastos superan lo cobrado por {formatUSDTagged(-o.recovered_cents)}.</span>}</p>
      </Card>

      {todo.length > 0 && (
        <Card title="Qué hacer ahora" step={2} className="bg-cream! lg:col-span-2">
          <ul className="divide-y divide-line">
            {todo.map((t, i) => (
              <li key={t.href + t.title}>
                <Link href={t.href} className="press flex min-h-14 items-center gap-3 py-2">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gold/15 text-gold-deep"><t.Icon aria-hidden="true" size={16} /></span>
                  <span className="min-w-0 flex-1">{i === 0 && todo.length > 1 && <span className="mb-1 inline-block rounded-[4px] bg-ink px-2 py-0.5 text-[12px] font-semibold text-on-ink">Primero</span>}<span className="block text-[14px] font-semibold">{t.title}</span><span className="block text-[14px] text-ink-2">{t.help}</span></span>
                  <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-ink-3" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* 2. Inversión */}
      <Card title="Tu inversión" step={2}>
        <dl>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 pb-1">
            <dt className="text-[14px] font-semibold">Inversión inicial</dt>
            <dd className="text-[24px] font-semibold leading-none tabular"><Usd cents={o.initial_cents ?? 0} /></dd>
            <dd className={`col-span-2 ${helpCls}`}>Dato histórico{closed ? `, cerrado el ${closed}` : ""}: no cambia con compras nuevas.</dd>
          </div>
          <div className="mt-2 grid gap-2">
            {breakdown.map((b, i) => {
              const cents = Math.round(Number(b.amount_usd) * 100);
              return (
                <div key={b.grp + (b.supplier_name ?? "")} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
                  <dt className="truncate text-[14px]">{b.grp === "merchandise" ? `Compra ${b.supplier_name ?? "de joyas"}` : GROUP[b.grp] ?? b.grp}</dt>
                  <dd className="text-[14px] tabular">{formatUSDTagged(cents)}</dd>
                  <dd aria-hidden="true" className="col-span-2 h-2 overflow-hidden rounded-[2px] bg-cream">
                    <span className="grow-x block h-full rounded-[2px] bg-gold" style={{ width: `${Math.max(2, Math.round((cents / (o.initial_cents || 1)) * 100))}%`, ["--i" as string]: i }} />
                  </dd>
                </div>
              );
            })}
          </div>
          {(o.additional_cents ?? 0) > 0 ? (
            <div className="mt-3">
              <Row label="Inversiones adicionales" cents={o.additional_cents} help="Compras confirmadas después de cerrar la inversión inicial." />
              <Row label="Inversión acumulada" cents={o.accumulated_cents ?? 0} strong />
            </div>
          ) : <p className={`mt-3 border-t border-line pt-3 ${helpCls}`}>Las compras que confirmes desde ahora se suman aparte, como inversión adicional.</p>}
        </dl>
        <Link href="/admin/finanzas/compras" className={`mt-2 inline-flex min-h-11 items-center gap-1 text-[14px] font-semibold underline underline-offset-4`}>Ver compras<ChevronRight aria-hidden="true" size={16} /></Link>
      </Card>

      {/* 3. Inventario */}
      <Card title="Lo que tienes" step={3}>
        <dl>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 pb-1">
            <dt className="text-[14px] font-semibold">Inventario a costo</dt>
            <dd className="text-[24px] font-semibold leading-none tabular"><Usd cents={stockCost} /></dd>
          </div>
          <Row label="Joyas" cents={jewelCost} help={costedUnits < totalUnits ? `${costedUnits} de ${totalUnits} unidades tienen costo en dólares.` : `${totalUnits} unidades.`} />
          <Row label="Materiales y empaques" cents={o.materials_stock_cents ?? 0} help="Lo que queda sin usar, al costo de compra." />
          <Row label="A precio de venta" cents={potential}
            help={<>Lo que cobrarías vendiéndolo todo (no es ganancia).{proposedUnits ? ` ${proposedUnits === totalUnits - unpriced ? "Todo" : `${proposedUnits} unidades`} con precio propuesto, en borrador.` : ""}{unpriced ? ` ${unpriced} sin precio.` : ""}</>} />
        </dl>
        <p className={`mt-2 ${helpCls}`}>Herramientas aparte (no se venden): <span className="tabular">{formatUSDTagged(o.tools_cents ?? 0)}</span>.</p>
      </Card>

      {/* 4. Ventas, ganancias y caja */}
      {noSales ? (
        <Card title="Ventas, ganancias y caja" step={4} className="lg:col-span-2">
          <p className="text-[15px]">Aún no hay ventas. Desde la primera venta cobrada verás aquí lo que vendiste, lo que ganaste, lo que puedes reinvertir y la reserva para garantías ({s.warrantyPct ?? "—"} % de cada venta).</p>
          {(o.expenses_cents ?? 0) > 0 && <p className={`mt-2 ${helpCls}`}>Gastos registrados hasta hoy: <span className="tabular">{formatUSDTagged(o.expenses_cents)}</span>. Se restarán de tu ganancia.</p>}
          <Disclosure label="Cómo se calcula cada cifra" className="mt-3 border-t border-line pt-1">
            <ul className="grid gap-2 pb-2 text-[14px] text-ink-2">
              <li><strong className="text-ink">Ventas:</strong> lo cobrado, sin impuestos y descontando devoluciones.</li>
              <li><strong className="text-ink">Ganancia bruta:</strong> ventas menos el costo de las joyas vendidas.</li>
              <li><strong className="text-ink">Ganancia neta:</strong> la bruta menos comisiones reales, envíos, empaque usado, impuesto sobre las ventas que asuma MAXLO y <Link href="/admin/finanzas/gastos" className="underline underline-offset-4">gastos</Link>.</li>
              <li><strong className="text-ink">Disponible para reinvertir:</strong> lo recuperado, menos lo que ya reinvertiste y menos la reserva.</li>
              <li><strong className="text-ink">Reserva de garantías:</strong> no es un gasto; solo cuenta como gasto lo que uses al atender una garantía.</li>
            </ul>
          </Disclosure>
        </Card>
      ) : (
        <>
          <Card title="Ventas y ganancias" step={4}>
            <dl>
              <Row label="Ventas totales" cents={o.sales_cents ?? 0} help="Cobrado, sin impuestos y descontando devoluciones." />
              <Row label="Ganancia bruta" cents={o.gross_cents ?? 0} help="Ventas menos el costo de las joyas vendidas." />
              <Row label="Comisiones reales de pago" cents={o.fees_cents ?? 0} help="Las que cobró cada pago (Stripe, incluido el cálculo de impuestos)." />
              {(o.sales_tax_absorbed_cents ?? 0) > 0 && <Row label="Impuesto sobre las ventas que asumió MAXLO" cents={o.sales_tax_absorbed_cents} help="Impuesto de ventas que no se cobró a la clienta: sale de tu ganancia." />}
              <Row label="Ganancia neta" cents={o.net_cents ?? 0} strong tone={(o.net_cents ?? 0) < 0 ? "text-danger" : ""}
                help={<>Bruta menos comisiones, envíos, empaque usado, impuesto asumido y <Link href="/admin/finanzas/gastos" className="underline underline-offset-4">gastos</Link> ({formatUSDTagged(o.expenses_cents ?? 0)} registrados).</>} />
            </dl>
          </Card>

          <Card title="Caja y reserva" step={5}>
            <dl>
              <Row label="Disponible para reinvertir" cents={o.available_cents ?? 0} strong tone={(o.available_cents ?? 0) < 0 ? "text-danger" : ""}
                help="Lo recuperado, menos lo que ya reinvertiste y menos la reserva de garantías." />
              <Row label="Impuesto sobre las ventas por pagar al estado" cents={o.sales_tax_pending_cents ?? 0} help={<>No es tuyo: ya está fuera de tus ventas. <Link href="/admin/finanzas/impuestos" className="underline underline-offset-4">Ver impuestos</Link></>} />
              <Row label="Disponible después de reservas" cents={o.available_after_reserves_cents ?? 0}
                help={o.income_tax_reserve_cents == null ? <>Reserva para impuestos sobre ingresos sin definir. <Link href="/admin/finanzas/impuestos" className="underline underline-offset-4">Definir %</Link></> : `Descuenta ${formatUSDTagged(o.income_tax_reserve_cents)} de reserva para impuestos sobre ingresos (estimación).`} />
              <div className="mt-3 border-t border-line pt-3">
                <p className="text-[14px] font-semibold">Reserva para garantías <span className="font-normal text-ink-2">({s.warrantyPct ?? "—"} % de cada venta)</span></p>
                <Row label="Reservado" cents={o.reserve_cents ?? 0} />
                <Row label="Usado en garantías" cents={o.reserve_used_cents ?? 0} />
                <Row label="Queda en la reserva" cents={o.reserve_available_cents ?? 0} tone={(o.reserve_available_cents ?? 0) < 0 ? "text-danger" : ""}
                  help="Reservar no es un gasto: solo cuenta como gasto lo que uses al atender una garantía." />
              </div>
            </dl>
          </Card>
        </>
      )}

    </div>
  );
}
