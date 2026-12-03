import Link from "next/link";
import { AlertTriangle, ArrowRight, ChevronRight } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { loadFinanceSettings, loadPricingRows } from "@/server/admin/finance";
import { Card, helpCls } from "@/components/admin/ui";
import { CountUp } from "@/components/admin/CountUp";
import { formatUSD } from "@/lib/money";
import { profitAt } from "@/lib/pricing";

export const metadata = { title: "Finanzas" };

/** Resumen: cuánto vale tu inventario, cuánto ganarías vendiéndolo y qué piezas necesitan atención. */
export default async function FinanceSummaryPage() {
  const { sb } = await requireAdmin("admin");
  const [rows, s, { data: drafts }] = await Promise.all([
    loadPricingRows(sb), loadFinanceSettings(sb),
    sb.from("purchases").select("id,reference,currency,fx_cop_per_usd").eq("status", "draft"),
  ]);
  const sellable = rows.filter((r) => r.kitRole !== "set_component" && r.status !== "archived");
  // El costo del inventario cuenta cada pieza física una vez (los dijes de los sets se cuentan como pieza propia).
  const physical = rows.filter((r) => r.status !== "archived");
  let costValue = 0, costedUnits = 0, uncostedUnits = 0;
  for (const r of physical) {
    if (r.onHand <= 0) continue;
    if (r.ownCostCents != null) { costValue += r.ownCostCents * r.onHand; costedUnits += r.onHand; } else uncostedUnits += r.onHand;
  }
  let revenue = 0, profit = 0, pricedUnits = 0;
  const margins: number[] = [];
  const below: typeof sellable = [];
  for (const r of sellable) {
    if (r.costCents == null || r.priceCents <= 0) continue;
    const p = profitAt(r.priceCents, r.costCents, s);
    margins.push(p.marginPct);
    if (s.margins.minimum != null ? p.marginPct < s.margins.minimum : p.profitCents < 0) below.push(r);
    if (r.onHand > 0) { revenue += r.priceCents * r.onHand; profit += p.profitCents * r.onHand; pricedUnits += r.onHand; }
  }
  // Un "promedio" de 1 o 2 piezas engaña: se muestra desde 3 piezas con costo y precio.
  const avgMargin = revenue > 0 && margins.length >= 3 ? Math.round((profit / revenue) * 1000) / 10 : null;
  const totalUnits = costedUnits + uncostedUnits;
  const unpricedUnits = sellable.filter((r) => r.onHand > 0 && (r.costCents == null || r.priceCents <= 0)).reduce((n, r) => n + r.onHand, 0);
  const noCost = sellable.filter((r) => r.costCents == null);
  const noPrice = sellable.filter((r) => r.costCents != null && r.priceCents === 0);
  const noFx = ((drafts ?? []) as { id: string; reference: string; currency: string; fx_cop_per_usd: number | null }[]).filter((d) => d.currency === "COP" && d.fx_cop_per_usd == null);

  const todo = [
    ...noFx.map((d) => ({ href: `/admin/finanzas/compras/${d.id}`, title: `Escribe la tasa de la compra ${d.reference}`, help: "Sin ella, esas piezas no tienen costo en dólares." })),
    ...(!s.marginsDefined ? [{ href: "/admin/finanzas/ajustes", title: "Define tus márgenes", help: "Para ver los precios competitivo, recomendado y premium." }] : []),
    ...(below.length ? [{ href: "/admin/finanzas/precios?f=bajo", title: `${below.length} ${below.length === 1 ? "pieza vende" : "piezas venden"} bajo tu mínimo`, help: "Revisa su precio sugerido." }] : []),
    ...(noPrice.length ? [{ href: "/admin/finanzas/precios?f=sinprecio", title: `${noPrice.length} ${noPrice.length === 1 ? "pieza tiene" : "piezas tienen"} costo pero no precio`, help: "Elige uno de los 3 precios sugeridos." }] : []),
  ];

  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card step={1} className="filete-doble sm:col-span-2 md:p-8">
          <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Ganancia de las piezas que ya tienen precio</p>
          <p className="mt-2 font-display text-[48px] leading-none tabular">{pricedUnits ? <CountUp value={profit} format="usd" /> : "—"}</p>
          <p className="mt-2 text-[14px] text-ink-2">
            {pricedUnits ? <>Si vendes {pricedUnits} {pricedUnits === 1 ? "unidad" : "unidades"} por <span className="tabular">{formatUSD(revenue)}</span>, ya descontado empaque y comisión.</>
              : "Aparece cuando tus piezas en stock tengan costo y precio."}
            {unpricedUnits > 0 && <span className="text-gold-deep"> No incluye {unpricedUnits} {unpricedUnits === 1 ? "unidad" : "unidades"} sin costo o sin precio.</span>}
          </p>
        </Card>
        <Card step={2}>
          <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Inventario a costo</p>
          <p className="mt-2 font-display text-[28px] leading-none tabular">{costedUnits ? <CountUp value={costValue} format="usd" /> : "—"}</p>
          {totalUnits > 0 && (
            <div className="mt-3 h-2 overflow-hidden rounded-[2px] bg-cream" role="img" aria-label={`${costedUnits} de ${totalUnits} unidades tienen costo en dólares`}>
              <div className="grow-x h-full rounded-[2px] bg-gold-deep" style={{ width: `${Math.round((costedUnits / totalUnits) * 100)}%` }} />
            </div>
          )}
          <p className={`mt-2 ${helpCls}`}>{costedUnits} de {totalUnits} unidades con costo en dólares</p>
        </Card>
        <Card step={3}>
          <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Margen promedio</p>
          {avgMargin != null ? (
            <>
              <p className={`mt-2 font-display text-[28px] leading-none tabular ${s.margins.minimum != null && avgMargin < s.margins.minimum ? "text-danger" : ""}`}>{avgMargin}%</p>
              <p className={`mt-2 ${helpCls}`}>{margins.length} piezas con precio{s.margins.recommended != null ? ` · tu meta: ${s.margins.recommended}%` : ""}</p>
            </>
          ) : (
            <p className="mt-2 text-[14px] text-ink-2">Aparece cuando 3 o más piezas tengan costo y precio (hoy {margins.length}).</p>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <Card title="Qué hacer ahora" step={4} className="bg-cream!">
          {todo.length === 0 ? <p className="text-[15px]">Todo en orden: tus piezas tienen costo, precio y margen sano.</p> : (
            <ul className="divide-y divide-line">
              {todo.map((t, i) => (
                <li key={t.href + t.title}>
                  <Link href={t.href} className="press flex min-h-14 items-center gap-3 py-2">
                    <span className={`grid size-9 shrink-0 place-items-center rounded-full ${i === 0 ? "bg-ink text-on-dark" : "bg-gold/15 text-gold-deep"}`}><AlertTriangle aria-hidden="true" size={16} /></span>
                    <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">{t.title}</span><span className="block text-[13px] text-ink-2">{t.help}</span></span>
                    <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-ink-3" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={`Piezas a la venta (${sellable.length})`} step={5}>
          <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 text-[15px]">
            <dt>Con costo y precio</dt><dd className="text-right font-semibold tabular">{margins.length}</dd>
            <dt>Sin costo en dólares</dt><dd className="text-right font-semibold tabular text-gold-deep">{noCost.length}</dd>
            <dt>Con costo, sin precio</dt><dd className="text-right font-semibold tabular">{noPrice.length}</dd>
            <dt>Bajo tu mínimo</dt><dd className={`text-right font-semibold tabular ${below.length ? "text-danger" : ""}`}>{below.length}</dd>
          </dl>
          <Link href="/admin/finanzas/precios" className="press mt-4 inline-flex min-h-11 items-center gap-1.5 text-[14px] font-semibold underline underline-offset-4">Ver precios de todas las piezas<ArrowRight aria-hidden="true" size={15} /></Link>
        </Card>
      </div>
    </div>
  );
}
