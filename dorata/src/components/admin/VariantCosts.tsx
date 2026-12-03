import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { formatUSD } from "@/lib/money";
import { formatCOP } from "@/lib/cop";
import { profitAt, type PricingParams } from "@/lib/pricing";
import { Card, helpCls } from "./ui";

export type CostInfo = { currency: string; amount: number; fx: number | null; totalCents: number | null; source: string };

/**
 * Costo y ganancia de cada variante (solo dueña y administración). Es de solo lectura: los costos se registran en
 * Finanzas (por compra con su tasa real, por receta o con una corrección), así el historial nunca se pisa.
 */
export function VariantCosts({ variants, costs, params }: {
  variants: { id: string; title: string; priceCents: number }[]; costs: Record<string, CostInfo>; params: PricingParams;
}) {
  const min = params.margins.minimum;
  return (
    <Card title="Costo y ganancia" step={3} aside={<span className={helpCls}>Solo lo ves tú</span>}>
      <ul className="grid gap-3">
        {variants.map((v) => {
          const c = costs[v.id];
          const p = c?.totalCents != null && v.priceCents > 0 ? profitAt(v.priceCents, c.totalCents, params) : null;
          const low = p && min != null && p.marginPct < min;
          return (
            <li key={v.id} className="rounded-[4px] border border-line p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold">{v.title}</p>
                  <p className="text-[13px] text-ink-2">
                    {!c ? <span className="text-gold-deep">Sin costo registrado</span>
                      : c.totalCents != null ? <>Costo <strong className="tabular text-ink">{formatUSD(c.totalCents)}</strong>{c.currency === "COP" && c.fx ? ` · ${formatCOP(c.amount)} a ${c.fx.toLocaleString("es-CO")}` : ""}</>
                      : <>Costo <strong className="tabular text-ink">{formatCOP(c.amount)}</strong> · <span className="text-gold-deep">falta la tasa de la compra</span></>}
                  </p>
                </div>
                {p && (
                  <div className="shrink-0 text-right">
                    <p className={`text-[20px] font-semibold leading-none tabular ${low ? "text-danger" : "text-ink"}`}>{p.marginPct}%</p>
                    <p className={helpCls}>{low ? `bajo tu mínimo (${min}%)` : `te quedan ${formatUSD(p.profitCents)}`}</p>
                  </div>
                )}
              </div>
              <Link href={`/admin/finanzas/precios/${v.id}`} className="press mt-2 inline-flex min-h-11 items-center gap-1.5 text-[14px] font-semibold underline underline-offset-4">
                {c?.totalCents != null ? "Ver los 3 precios sugeridos" : "Ver qué falta para el costo"}<ArrowRight aria-hidden="true" size={15} />
              </Link>
            </li>
          );
        })}
      </ul>
      <p className={`mt-3 ${helpCls}`}>La ganancia ya descuenta el empaque y la comisión del pago con tarjeta (Finanzas › Ajustes).</p>
    </Card>
  );
}
