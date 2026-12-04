import Link from "next/link";
import { AlertTriangle, ChevronRight } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { isForSale, loadFinanceSettings, loadPricingRows, rowProfitInput } from "@/server/admin/finance";
import { Card, helpCls } from "@/components/admin/ui";
import { CountUp } from "@/components/admin/CountUp";
import { formatUSDTagged } from "@/lib/money";
import { profitView } from "@/lib/profit";

export const metadata = { title: "Finanzas" };

/** Resumen: cuánto vale tu inventario, cuánto ganarías vendiéndolo y qué piezas necesitan atención. */
export default async function FinanceSummaryPage() {
  const { sb } = await requireAdmin("admin");
  const [rows, s, { data: drafts }, { data: totals }] = await Promise.all([
    loadPricingRows(sb), loadFinanceSettings(sb),
    sb.from("purchases").select("id,reference,currency,fx_cop_per_usd").eq("status", "draft"),
    sb.from("v_purchase_totals").select("reference,kind,total_usd,adjustments_cop,fx_cop_per_usd").eq("status", "confirmed"),
  ]);
  const confirmed = (totals ?? []) as { reference: string; kind: string; total_usd: number | null; adjustments_cop: number; fx_cop_per_usd: number | null }[];
  const investedCents = Math.round(confirmed.reduce((n, t) => n + Number(t.total_usd ?? 0), 0) * 100);
  const sellable = rows.filter(isForSale);
  // El costo del inventario cuenta cada pieza física una vez (los dijes de los sets se cuentan como pieza propia).
  const physical = rows.filter((r) => r.status !== "archived");
  let costValue = 0, costedUnits = 0, uncostedUnits = 0;
  for (const r of physical) {
    if (r.onHand <= 0) continue;
    if (r.ownCostCents != null) { costValue += r.ownCostCents * r.onHand; costedUnits += r.onHand; } else uncostedUnits += r.onHand;
  }
  // Con el precio de la tienda o, si aún no tiene, el propuesto. Lo pendiente (empaque, publicidad…) no se cuenta como 0:
  // por eso la cifra se presenta como tope ("hasta").
  let revenue = 0, profit = 0, pricedUnits = 0, proposedUnits = 0, ceiling = false;
  const margins: number[] = [];
  const below: typeof sellable = [];
  for (const r of sellable) {
    const v = profitView(rowProfitInput(r, s));
    if (v.estimatedCents == null || v.marginPct == null) continue;
    const price = r.priceCents > 0 ? r.priceCents : r.proposedCents ?? 0;
    margins.push(v.marginPct);
    if (s.margins.minimum != null ? v.marginPct < s.margins.minimum : v.estimatedCents < 0) below.push(r);
    if (r.onHand > 0) {
      revenue += price * r.onHand; profit += v.estimatedCents * r.onHand; pricedUnits += r.onHand;
      if (r.priceCents <= 0) proposedUnits += r.onHand;
      if (v.profitIsCeiling) ceiling = true;
    }
  }
  // Un "promedio" de 1 o 2 piezas engaña: se muestra desde 3 piezas con costo y precio.
  const avgMargin = revenue > 0 && margins.length >= 3 ? Math.round((profit / revenue) * 1000) / 10 : null;
  const totalUnits = costedUnits + uncostedUnits;
  const unpricedUnits = sellable.filter((r) => r.onHand > 0 && (r.costCents == null || (r.priceCents <= 0 && r.proposedCents == null))).reduce((n, r) => n + r.onHand, 0);
  const noCost = sellable.filter((r) => r.costCents == null);
  const noPrice = sellable.filter((r) => r.costCents != null && r.priceCents === 0 && r.proposedCents == null);
  const proposed = sellable.filter((r) => r.priceCents === 0 && r.proposedCents != null);
  const noPack = sellable.filter((r) => r.onHand > 0 && r.packagingCents == null);
  const noFx = ((drafts ?? []) as { id: string; reference: string; currency: string; fx_cop_per_usd: number | null }[]).filter((d) => d.currency === "COP" && d.fx_cop_per_usd == null);

  const todo = [
    ...noFx.map((d) => ({ href: `/admin/finanzas/compras/${d.id}#tasa`, title: `Escribe la tasa de la compra ${d.reference.replace(/-/g, "\u2011")}`, help: "Sin ella, esas piezas no tienen costo en dólares." })),
    ...(proposed.length ? [{ href: "/admin/finanzas/precios?f=propuesto", title: `Revisa ${proposed.length} precios propuestos`, help: "Siguen en borrador: ninguno se cobra ni se publica hasta que los apruebes." }] : []),
    ...(noPack.length ? [{ href: "/admin/finanzas/empaques", title: "Registra el costo de tus empaques", help: `${noPack.length} ${noPack.length === 1 ? "pieza no tiene" : "piezas no tienen"} empaque con costo: su ganancia es provisional.` }] : []),
    ...(s.adsPct == null ? [{ href: "/admin/finanzas/publicidad", title: "Define cuánto vas a invertir en publicidad", help: "Mientras no lo definas, la ganancia estimada es un tope." }] : []),
    ...(!s.marginsDefined ? [{ href: "/admin/finanzas/ajustes", title: "Define tus márgenes", help: "Para ver los precios competitivo, recomendado y premium." }] : []),
    ...(below.length ? [{ href: "/admin/finanzas/precios?f=bajo", title: `${below.length} ${below.length === 1 ? "pieza vende" : "piezas venden"} bajo tu mínimo`, help: "Revisa su precio sugerido." }] : []),
    ...(noPrice.length ? [{ href: "/admin/finanzas/precios?f=sinprecio", title: `${noPrice.length} ${noPrice.length === 1 ? "pieza tiene" : "piezas tienen"} costo pero no precio`, help: "Elige uno de los 3 precios sugeridos." }] : []),
  ];

  const rowsInfo = [
    { label: "Con costo y precio", n: margins.length - proposed.length, f: "listas", tone: "" },
    { label: "Con precio propuesto", n: proposed.length, f: "propuesto", tone: "" },
    { label: "Sin costo en dólares", n: noCost.length, f: "sincosto", tone: "text-gold-deep" },
    { label: "Con costo, sin precio", n: noPrice.length, f: "sinprecio", tone: "" },
    { label: "Bajo tu mínimo", n: below.length, f: "bajo", tone: below.length ? "text-danger" : "" },
  ];

  // Celular: la cifra héroe y luego "Qué hacer ahora"; inventario y margen después.
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
      <Card step={1} className="filete-doble p-6! sm:col-span-2 md:p-8!">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Ganancia estimada del inventario</p>
          {pricedUnits > 0 && (ceiling || proposedUnits > 0) && <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[12px] font-semibold text-gold-deep">Provisional</span>}
        </div>
        <p className="mt-2 font-display text-[48px] leading-none tabular">{pricedUnits ? <>{ceiling && <span className="text-[24px]">hasta </span>}<CountUp value={profit} format="usd-tag" /></> : "—"}</p>
        <p className="mt-2 text-[14px] text-ink-2">
          {pricedUnits ? <>Si vendes las {pricedUnits} unidades{proposedUnits ? " con los precios propuestos" : ""}, cobras <span className="tabular">{formatUSDTagged(revenue)}</span> y te queda esto después de comisión{s.adsPct != null ? ", publicidad" : ""}{s.warrantyPct != null ? " y reserva de garantía" : ""}.{ceiling ? " Falta costear empaques o publicidad: la cifra final será igual o menor." : ""}</>
            : "Aparece cuando tus piezas en stock tengan costo y precio."}
          {unpricedUnits > 0 && <span className="text-gold-deep"> Las otras {unpricedUnits} aún no tienen costo o precio.</span>}
        </p>
      </Card>
      <Card step={2} className="max-sm:order-2">
        <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Tu inversión</p>
        <p className="mt-2 font-display text-[28px] leading-none tabular">{confirmed.length ? <CountUp value={investedCents} format="usd-tag" /> : "—"}</p>
        <p className={`mt-2 ${helpCls}`}>{confirmed.length ? <>{confirmed.map((c) => c.reference.replace(/-/g, "\u2011")).join(" + ")} · joyas, materiales y ajustes. <Link href="/admin/finanzas/compras" className="underline underline-offset-4">Ver compras</Link></> : "Aparece al confirmar tu primera compra."}</p>
      </Card>
      <Card step={2} className="max-sm:order-2">
        <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Joyas en stock, a costo</p>
        <p className="mt-2 font-display text-[28px] leading-none tabular">{costedUnits ? <CountUp value={costValue} format="usd-tag" /> : "—"}</p>
        {totalUnits > 0 && (
          <div className="mt-3 h-2 overflow-hidden rounded-[2px] bg-cream" role="img" aria-label={`${costedUnits} de ${totalUnits} unidades tienen costo en dólares`}>
            <div className="grow-x h-full rounded-[2px] bg-gold-deep" style={{ width: `${Math.round((costedUnits / totalUnits) * 100)}%` }} />
          </div>
        )}
        <p className={`mt-2 ${helpCls}`}>{costedUnits} de {totalUnits} unidades tienen costo en dólares. Sin materiales: esos se ven en Materiales.</p>
      </Card>

      <Card title="Qué hacer ahora" step={2} className="bg-cream! sm:col-span-2 lg:self-start">
        {todo.length === 0 ? <p className="text-[14px]">Todo en orden: tus modelos tienen costo, precio y margen sano.</p> : (
          <ul className="divide-y divide-line">
            {todo.map((t, i) => (
              <li key={t.href + t.title}>
                <Link href={t.href} className="press flex min-h-14 items-center gap-3 py-2">
                  <span className={`grid size-9 shrink-0 place-items-center rounded-full ${i === 0 ? "bg-ink text-on-dark" : "bg-gold/15 text-gold-deep"}`}><AlertTriangle aria-hidden="true" size={16} /></span>
                  <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold">{t.title}</span><span className="block text-[14px] text-ink-2">{t.help}</span></span>
                  <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-ink-3" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title={`Modelos a la venta (${sellable.length})`} step={5} className="max-sm:order-3 sm:col-span-2 lg:self-start">
        <ul className="-mt-2 divide-y divide-line">
          {rowsInfo.map((r) => {
            const body = (<><span className="min-w-0 flex-1">{r.label}</span><span className={`font-semibold tabular ${r.tone}`}>{r.n}</span></>);
            return (
              <li key={r.label}>
                {r.n > 0 ? (
                  <Link href={`/admin/finanzas/precios${r.f ? `?f=${r.f}` : ""}`} className="press flex min-h-11 items-center gap-3 text-[14px]">
                    {body}<ChevronRight aria-hidden="true" size={16} className="shrink-0 text-ink-3" />
                  </Link>
                ) : <div className="flex min-h-11 items-center gap-3 pr-7 text-[14px] text-ink-2">{body}</div>}
              </li>
            );
          })}
        </ul>
        <p className={`mt-3 ${helpCls}`}>{avgMargin != null
          ? <>Margen promedio <strong className={`tabular ${s.margins.minimum != null && avgMargin < s.margins.minimum ? "text-danger" : "text-ink"}`}>{ceiling ? "≤ " : ""}{avgMargin}%</strong>{s.margins.recommended != null ? ` · tu meta: ${s.margins.recommended}%` : ""}</>
          : <>El margen promedio aparece cuando 3 o más modelos tengan costo y precio (hoy {margins.length}).</>}</p>
      </Card>
    </div>
  );
}
