import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ExternalLink, Info, Plus } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { COST_COLUMNS, COST_SOURCE, MATERIAL_CLASS, loadFinanceSettings, loadMarketRefs, loadPricingRows, rowPricingParams, rowProfitInput, type CostRow } from "@/server/admin/finance";
import { ProfitCard } from "@/components/admin/finance/ProfitCard";
import { profitView, realProfit, withDiscount } from "@/lib/profit";
import { Card, Disclosure, btnPrimary, btnQuiet, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { ActionForm } from "@/components/admin/forms";
import { fabricate } from "../../materials-actions";
import { PriceTierActions } from "@/components/admin/finance/PriceTierActions";
import { ApproveProposed } from "@/components/admin/finance/ApproveProposed";
import { CostCorrection } from "@/components/admin/finance/CostCorrection";
import { RecipeEditor, type MaterialOption } from "@/components/admin/finance/RecipeEditor";
import { formatUSDTagged } from "@/lib/money";
import { CountUp, Usd } from "@/components/admin/CountUp";
import { formatCOP } from "@/lib/cop";
import { priceTiers, summarizeMarket, type Position } from "@/lib/pricing";

export const metadata = { title: "Precio de la pieza" };

const POS: Record<NonNullable<Position>, string> = { below: "debajo del mercado", within: "dentro del mercado", above: "encima del mercado" };
const date = (s: string) => new Date(s.length === 10 ? `${s}T12:00:00` : s).toLocaleDateString("es-US", { day: "numeric", month: "short", year: "numeric" });

export default async function PriceDetailPage({ params }: { params: Promise<{ variantId: string }> }) {
  const { variantId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(variantId)) notFound();
  const { sb } = await requireAdmin("admin");
  const [rows, s] = await Promise.all([loadPricingRows(sb), loadFinanceSettings(sb)]);
  const row = rows.find((r) => r.variantId === variantId);
  if (!row) notFound();

  const [{ data: history }, market, { data: mats }, { data: matCosts }, { data: recipe }, { data: recs }, { data: draftLine }, { data: sold }] = await Promise.all([
    sb.from("variant_costs").select(COST_COLUMNS).eq("variant_id", variantId).order("created_at", { ascending: false }),
    loadMarketRefs(sb, row.productId, row.categoryId),
    sb.from("materials").select("id,name,unit,category").eq("is_active", true).neq("category", "tools").order("name"),
    sb.from("v_material_costs").select("material_id,usage_unit_cost_usd"),
    sb.from("fabrication_recipes").select("labor_minutes,labor_rate_cents_per_hour,waste_pct,adjustment_cents,adjustment_note,recipe_items(material_id,quantity)").eq("variant_id", variantId).maybeSingle(),
    sb.from("price_recommendations").select("id,created_at,total_cost_cents,recommended_price_cents,applied_price_cents,market_backed,market_refs").eq("variant_id", variantId).order("created_at", { ascending: false }).limit(8),
    sb.from("purchase_lines").select("purchase_id,purchases!inner(reference,status)").eq("variant_id", variantId).eq("purchases.status", "draft").limit(1).maybeSingle(),
    sb.from("order_items").select("quantity,line_total_cents,order_item_costs(unit_cost_cents),orders!inner(payment_status)").eq("variant_id", variantId).in("orders.payment_status", ["paid", "partially_refunded"]),
  ]);
  const costs = (history ?? []) as CostRow[];
  const current = costs.find((c) => c.is_current);
  const summary = summarizeMarket(market.refs, new Date(), s.freshnessDays, s.minRefs);
  const rowParams = rowPricingParams(row, s);
  const tiers = row.costCents != null ? priceTiers(row.costCents, rowParams, summary) : [];
  const input = rowProfitInput(row, s);
  const view = profitView(input);
  const now = row.priceCents > 0 && view.estimatedCents != null ? { profitCents: view.estimatedCents, marginPct: view.marginPct ?? 0 } : null;
  const disc = withDiscount(input, s.launchMaxPct);
  const real = realProfit(((sold ?? []) as unknown as { quantity: number; line_total_cents: number; order_item_costs: { unit_cost_cents: number } | null }[])
    .map((o) => ({ quantity: o.quantity, lineTotalCents: o.line_total_cents, unitCostCents: o.order_item_costs?.unit_cost_cents ?? null })));
  const minimum = tiers.find((t) => t.key === "minimum");
  // Costo por unidad de USO (cm, unidad…); null si falta el rendimiento o el costo.
  const mcost = new Map(((matCosts ?? []) as { material_id: string; usage_unit_cost_usd: number | null }[]).map((m) => [m.material_id, m.usage_unit_cost_usd == null ? null : Number(m.usage_unit_cost_usd)]));
  const materials: MaterialOption[] = ((mats ?? []) as { id: string; name: string; unit: string }[]).map((m) => ({ ...m, unitCostUsd: mcost.get(m.id) ?? null }));
  const rec = recipe as { labor_minutes: number; labor_rate_cents_per_hour: number | null; waste_pct: number; adjustment_cents: number; adjustment_note: string | null; recipe_items: { material_id: string; quantity: number }[] } | null;
  const draft = draftLine as unknown as { purchase_id: string; purchases: { reference: string } } | null;
  const isBracelet = /pulsera/i.test(row.name);
  const comparable = market.rows.filter((m) => m.is_comparable);
  const other = market.rows.filter((m) => !m.is_comparable);

  return (
    <div className="grid grid-cols-1 gap-6">
      <div>
        <Link href="/admin/finanzas/precios" className="mb-2 inline-flex h-11 items-center gap-2 text-[14px] text-ink-2"><ArrowLeft aria-hidden="true" size={16} />Todas las piezas</Link>
        <h2 className="font-display text-[32px] leading-[1.1]">{row.name}{row.variantsInProduct > 1 ? ` · ${row.variantTitle}` : ""}</h2>
        <p className="mt-1 text-[14px] text-ink-2">
          <span className="tabular">SKU <strong className="text-ink">{row.sku}</strong> · código interno {row.internalCode}</span>{row.status === "draft" ? " · borrador, no publicada" : ""}
        </p>
        <p className="mt-1"><Link href={`/admin/productos/${row.productId}`} className="inline-flex min-h-11 items-center text-[14px] underline underline-offset-4">Ver ficha del producto</Link></p>
      </div>

      <Card step={1} className="filete-doble p-6!"
        aside={row.priceCents <= 0 && row.proposedCents != null ? <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[12px] font-semibold text-gold-deep">Sin aprobar</span> : undefined}
        title={row.priceCents > 0 ? "Precio en la tienda" : row.proposedCents != null ? "Precio propuesto" : "Precio"}>
        <p className="font-display text-[48px] leading-none tabular">{row.priceCents > 0 ? <Usd cents={row.priceCents} /> : row.proposedCents != null ? <Usd cents={row.proposedCents} /> : "—"}</p>
        <p className="mt-3 text-[14px] text-ink-2">
          {row.priceCents > 0
            ? now ? <>Te quedan <strong className={`tabular ${s.margins.minimum != null && now.marginPct < s.margins.minimum ? "text-danger" : "text-ink"}`}>{view.profitIsCeiling ? "hasta " : ""}{formatUSDTagged(now.profitCents)} ({view.profitIsCeiling ? "≤ " : ""}{now.marginPct}%)</strong> por venta.</> : "Precio aplicado."
            : row.proposedCents != null ? "Al aprobarlo queda como precio de la pieza. Sigue en borrador: no se publica ni se cobra hasta que abras la tienda."
            : "Elige uno de los precios sugeridos de abajo."}
        </p>
        {row.priceCents <= 0 && row.proposedCents != null && row.costCents != null && <ApproveProposed variantId={variantId} label={formatUSDTagged(row.proposedCents)} />}
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="grid grid-cols-1 gap-6">
          <ProfitCard v={view} step={2} real={real} priceKind={row.priceCents > 0 ? "live" : row.proposedCents != null ? "proposed" : "none"}
            discount={disc && s.launchMaxPct != null ? { pct: s.launchMaxPct, estimatedCents: disc.estimatedCents } : null} />
          <Card title="Precios sugeridos" step={3} className={row.costCents == null ? "bg-cream!" : ""} aside={row.costCents != null ? <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${summary.backed ? "bg-success/10 text-success" : "bg-line/60 text-ink-2"}`}>{summary.backed ? `Respaldado por el mercado (${summary.count})` : "Solo por fórmula"}</span> : undefined}>
            {row.costCents == null ? (
              <div className="grid gap-2 text-[15px]">
                <p className="font-semibold">Para sugerir precios falta el costo en dólares.</p>
                {row.missing === "fx" && (draft
                  ? <>
                      <p className="text-ink-2">Esta pieza te costó <strong className="tabular text-ink">{row.ownPendingCop != null ? formatCOP(row.ownPendingCop) : "en pesos"}</strong> en la compra <strong className="text-ink">{draft.purchases.reference}</strong>. Con la tasa que pagaste por el dólar se calcula su costo y sus 3 precios.</p>
                      <Link href={`/admin/finanzas/compras/${draft.purchase_id}#tasa`} className={`${btnPrimary} mt-2 w-full`}>Escribir la tasa de {draft.purchases.reference}<ArrowRight aria-hidden="true" size={16} /></Link>
                    </>
                  : <p className="text-ink-2">Su costo está en pesos y no tiene tasa. Regístralo con una corrección en dólares.</p>)}
                {row.missing === "cost" && <p className="text-ink-2">Regístralo en una <Link href="/admin/finanzas/compras/nueva" className="font-semibold text-ink underline underline-offset-4">compra</Link>{isBracelet ? ", con la receta de abajo" : ""} o con una corrección.</p>}
                {row.missing === "pendant" && <p className="text-ink-2">Es un set y aún no tiene dije. <Link href={`/admin/productos/${row.productId}`} className="font-semibold text-ink underline underline-offset-4">Asignar dije</Link></p>}
                {row.missing === "pendant_cost" && <p className="text-ink-2">El dije ({row.pendantName}) todavía no tiene costo en dólares: se completa al confirmar su compra.</p>}
              </div>
            ) : (
              <>
                {!s.marginsDefined && <p className="mb-3 rounded-[4px] bg-gold/10 p-3 text-[14px]">Solo se muestra el precio para no perder. <Link href="/admin/finanzas/ajustes" className="font-semibold underline underline-offset-4">Define tus márgenes</Link> para ver competitivo, recomendado y premium.</p>}
                <PriceTierActions variantId={variantId} minimumCents={minimum?.priceCents ?? 0}
                  tiers={tiers.map((t) => ({ key: t.key, label: t.label, price: formatUSDTagged(t.priceCents), profit: formatUSDTagged(t.profitCents), margin: t.marginPct, position: t.position ? POS[t.position] : null, current: t.priceCents === row.priceCents }))} />
                {minimum && (
                  <p className="mt-4 flex gap-2 rounded-[4px] bg-ivory p-3 text-[14px]">
                    <Info aria-hidden="true" size={18} className="mt-0.5 shrink-0 text-gold-deep" />
                    <span>Si una clienta te pide descuento por Instagram o WhatsApp, puedes bajar hasta <strong className="tabular">{formatUSDTagged(minimum.priceCents)}</strong>. Más abajo pierdes tu margen mínimo.</span>
                  </p>
                )}
              </>
            )}
          </Card>

          <Card title="Mercado en EE. UU." step={4} collapsible defaultOpen={summary.count > 0}
            summary={summary.count > 0 ? `${summary.count} ${summary.count === 1 ? "referencia comparable" : "referencias comparables"}` : "Aún sin referencias comparables"}
            aside={<Link href={`/admin/finanzas/mercado?producto=${row.productId}`} className={`${btnQuiet} whitespace-nowrap`}><Plus aria-hidden="true" size={15} />Agregar referencia</Link>}>
            {summary.count > 0 ? (
              <p className="mb-3 text-[15px]">Piezas comparables: <strong className="tabular">{formatUSDTagged(summary.lowCents!)} – {formatUSDTagged(summary.highCents!)}</strong> · la del medio {formatUSDTagged(summary.medianCents!)} <span className={helpCls}>({summary.count} {summary.count === 1 ? "referencia" : "referencias"} de los últimos {s.freshnessDays} días)</span></p>
            ) : (
              <p className="mb-3 text-[14px] text-ink-2">Aún no hay referencias comparables (oro laminado o gold filled) para esta pieza o su categoría. Los precios salen solo de tu fórmula.</p>
            )}
            {comparable.length > 0 && <RefList items={comparable} />}
            {other.length > 0 && (
              <Disclosure className="mt-3" label={<>No comparables ({other.length}) — oro sólido, chapado u otro</>}>
                <p className={`mt-1 ${helpCls}`}>Se muestran solo como contexto: no cuentan para el rango.</p>
                <RefList items={other} />
              </Disclosure>
            )}
          </Card>

          <Card title={isBracelet ? "Receta de fabricación" : "Receta (si la fabricas tú)"} step={5} collapsible={!isBracelet && !rec} defaultOpen={isBracelet || !!rec}
            summary="Costo con materiales y tu tiempo">
            {rec && (
              <div className="mb-4 rounded-[4px] bg-ivory p-3">
                <ActionForm action={fabricate} submitLabel="Registrar fabricación">
                  <input type="hidden" name="variant_id" value={variantId} />
                  <label className={labelCls}>¿Cuántas fabricaste?<input name="qty" type="number" min={1} max={500} defaultValue={1} required className={`${inputCls} tabular`} /></label>
                  <p className={helpCls}>Descuenta los materiales de la receta y suma las piezas al inventario.</p>
                </ActionForm>
              </div>
            )}
            <RecipeEditor variantId={variantId} materials={materials} defaultRateCents={s.laborRateCents}
              initial={{ items: (rec?.recipe_items ?? []).map((i) => ({ material_id: i.material_id, quantity: String(Number(i.quantity)) })),
                labor_minutes: rec ? String(Number(rec.labor_minutes)) : "", labor_rate: rec?.labor_rate_cents_per_hour != null ? (rec.labor_rate_cents_per_hour / 100).toFixed(2) : "",
                waste_pct: rec ? String(Number(rec.waste_pct)) : "", adjustment: rec?.adjustment_cents ? (rec.adjustment_cents / 100).toFixed(2) : "", adjustment_note: rec?.adjustment_note ?? "" }} />
          </Card>
        </div>

        <div className="grid grid-cols-1 gap-6">
          <Card title="Costo" step={6}>
            {current ? (
              <>
                {row.costCents != null ? (
                  <p className="font-display text-[24px] leading-none tabular"><CountUp value={row.costCents} format="usd-tag" /></p>
                ) : (
                  <>
                    <p className="font-display text-[28px] leading-none tabular">{formatCOP(Number(current.original_amount))}</p>
                    <p className="mt-1 text-[14px] text-gold-deep">En dólares: falta la tasa</p>
                  </>
                )}
                {row.kitComponents.length > 0 && (
                  <ul className="mt-3 grid gap-1 text-[14px]" aria-label="Piezas del conjunto">
                    {((current.breakdown as { components?: { sku: string; unit_cost_cents: number | null; quantity: number }[] } | null)?.components ?? row.kitComponents.map((k) => ({ sku: k.sku, unit_cost_cents: null, quantity: k.quantity }))).map((k) => (
                      <li key={k.sku} className="flex justify-between gap-3">
                        <span className="min-w-0 text-ink-2">{row.kitComponents.find((x) => x.sku === k.sku)?.name ?? "Pieza"} <span className="tabular">· ref. {k.sku}</span>{k.quantity > 1 ? ` × ${k.quantity}` : ""}</span>
                        <span className="shrink-0 tabular">{k.unit_cost_cents != null ? formatUSDTagged(k.unit_cost_cents * k.quantity) : "—"}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {row.costCents != null && row.kitComponents.length === 0 && (
                  <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-[14px]">
                    <dt className="text-ink-2">{row.kitRole === "set_base" ? "Cadena" : "Pieza"}{current.original_currency === "COP" ? ` (${formatCOP(Number(current.original_amount))}${current.fx_cop_per_usd ? ` a ${Number(current.fx_cop_per_usd).toLocaleString("es-CO")}` : ""})` : ""}</dt>
                    <dd className="text-right tabular">{current.total_unit_cost_cents != null ? formatUSDTagged(current.total_unit_cost_cents - current.intl_shipping_cents) : "—"}</dd>
                    {current.intl_shipping_cents > 0 && <><dt className="text-ink-2">Gastos de traerla</dt><dd className="text-right tabular">{formatUSDTagged(current.intl_shipping_cents)}</dd></>}
                    {row.kitRole === "set_base" && <><dt className="text-ink-2">Dije{row.pendantName ? ` · ${row.pendantName}` : ""}</dt><dd className="text-right tabular">{row.pendantCostCents != null ? formatUSDTagged(row.pendantCostCents) : "—"}</dd></>}
                  </dl>
                )}
                <p className="mt-2 text-[14px] text-ink-2">{COST_SOURCE[current.source] ?? current.source} · registrado el {date(current.created_at)}</p>
                {current.notes && (
                  <Disclosure small label="Ver origen">
                    <p className={`mt-1 ${helpCls}`}>{current.notes}</p>
                  </Disclosure>
                )}
              </>
            ) : <p className="text-[15px] text-gold-deep">Sin costo registrado.</p>}
            {row.missing === "fx" && draft
              ? <p className={`mt-4 ${helpCls}`}>El costo en dólares se calcula solo al escribir la tasa de {draft.purchases.reference}: no hace falta corregirlo a mano.</p>
              : <div className="mt-4"><CostCorrection kind="variant" id={variantId} label={current ? "Corregir costo" : "Registrar costo en dólares"} /></div>}
            {costs.length > 1 && (
              <Disclosure className="mt-2" label={`Historial (${costs.length})`}>
                <ul className="mt-2 divide-y divide-line text-[13px]">
                  {costs.map((c) => (
                    <li key={c.id} className="flex justify-between gap-3 py-2">
                      <span className="min-w-0 text-ink-2">{date(c.created_at)} · {COST_SOURCE[c.source] ?? c.source}{c.notes ? <span className="block truncate">{c.notes}</span> : null}</span>
                      <span className={`shrink-0 tabular ${c.is_current ? "font-semibold text-ink" : "text-ink-3 line-through"}`}>{c.total_unit_cost_cents != null ? formatUSDTagged(c.total_unit_cost_cents) : formatCOP(Number(c.original_amount))}</span>
                    </li>
                  ))}
                </ul>
              </Disclosure>
            )}
          </Card>

          {(recs ?? []).length > 0 && (
            <Card title="Cambios de precio" step={6}>
              <ul className="divide-y divide-line text-[13px]">
                {((recs ?? []) as { id: string; created_at: string; total_cost_cents: number; recommended_price_cents: number; applied_price_cents: number | null; market_backed: boolean }[]).map((r) => (
                  <li key={r.id} className="flex justify-between gap-3 py-2">
                    <span className="text-ink-2">{date(r.created_at)} · costo {formatUSDTagged(r.total_cost_cents)}{r.market_backed ? " · con mercado" : ""}</span>
                    <span className="shrink-0 tabular">{r.applied_price_cents != null ? <strong>{formatUSDTagged(r.applied_price_cents)}</strong> : <span className="text-ink-3">solo cálculo</span>}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function RefList({ items }: { items: { id: string; competitor_name: string; url: string; description: string | null; observed_price_cents: number; observed_at: string; material_class: string }[] }) {
  return (
    <ul className="mt-2 divide-y divide-line">
      {items.map((m) => (
        <li key={m.id} className="flex items-start justify-between gap-3 py-2">
          <div className="min-w-0">
            <a href={m.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-6 items-center gap-1 text-[14px] font-semibold underline underline-offset-4">{m.competitor_name}<ExternalLink aria-hidden="true" size={13} /></a>
            <p className="text-[13px] text-ink-2">{MATERIAL_CLASS[m.material_class]?.label} · visto el {date(m.observed_at)}{m.description ? ` · ${m.description}` : ""}</p>
          </div>
          <span className="shrink-0 text-[15px] font-semibold tabular">{formatUSDTagged(m.observed_price_cents)}</span>
        </li>
      ))}
    </ul>
  );
}
