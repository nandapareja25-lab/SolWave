import Link from "next/link";
import { formatUSDTagged } from "@/lib/money";
import { Card, helpCls } from "@/components/admin/ui";

export type Margin = {
  orders: number; gross_cents: number; discount_cents: number; shipping_charged_cents: number; refunded_cents: number; net_revenue_cents: number;
  cogs_cents: number; packaging_cents: number; label_cents: number; fee_cents: number; tax_absorbed_cents: number; warranty_cents: number;
  profit_after_reserve_cents: number; ads_cents: number; campaigns_active: number;
};
export const MARGIN_RANGES = { "30": "Últimos 30 días", mes: "Este mes", todo: "Desde el inicio" } as const;
export type MarginRange = keyof typeof MARGIN_RANGES;

const usd = (c: number) => formatUSDTagged(Math.round(Number(c)));

/**
 * Cuánto queda de verdad: ventas cobradas − descuentos − reembolsos − costo de las piezas − empaques − etiquetas
 * − comisiones − impuesto absorbido − reserva de garantía − publicidad REGISTRADA como gasto (nunca el presupuesto).
 */
export function MarginAfterAds({ m, range, step = 0 }: { m: Margin; range: MarginRange; step?: number }) {
  const n = (k: keyof Margin) => Number(m[k] ?? 0);
  const before = n("profit_after_reserve_cents");
  const final = before - n("ads_cents");
  const pct = n("net_revenue_cents") > 0 ? Math.round((final / n("net_revenue_cents")) * 1000) / 10 : null;
  type Row = [string, number, "add" | "sub" | "total", string?];
  const rows: Row[] = [
    ["Ventas de joyas y bolsas", n("gross_cents"), "add"],
    ["Descuentos", n("discount_cents"), "sub"],
    ["Envío cobrado", n("shipping_charged_cents"), "add"],
    ["Reembolsos", n("refunded_cents"), "sub"],
    ["Ingreso neto (sin impuestos)", n("net_revenue_cents"), "total"],
    ["Costo de las piezas", n("cogs_cents"), "sub"],
    ["Empaques", n("packaging_cents"), "sub"],
    ["Etiquetas de envío", n("label_cents"), "sub"],
    ["Comisiones de pago (Stripe)", n("fee_cents"), "sub"],
    ...(n("tax_absorbed_cents") > 0 ? [["Impuesto que absorbiste", n("tax_absorbed_cents"), "sub"] as Row] : []),
    ["Reserva de garantía", n("warranty_cents"), "sub"],
    ["Ganancia antes de publicidad", before, "total"],
    ["Publicidad registrada como gasto", n("ads_cents"), "sub", "Solo lo que anotaste como pagado en Gastos. El presupuesto de una campaña no cuenta."],
  ];
  return (
    <Card title="¿Cuánto queda después de todo?" step={step}
      aside={<nav aria-label="Período" className="flex flex-wrap gap-1.5">{(Object.keys(MARGIN_RANGES) as MarginRange[]).map((k) => (
        <Link key={k} href={`?margen=${k}`} scroll={false} aria-current={k === range ? "true" : undefined}
          className={`press inline-flex h-9 items-center rounded-full border px-3 text-[13px] ${k === range ? "border-ink bg-ink text-on-ink" : "border-line text-ink-2"}`}>{MARGIN_RANGES[k]}</Link>
      ))}</nav>}>
      <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Margen final · {m.orders} {m.orders === 1 ? "pedido" : "pedidos"}</p>
      <p className={`mt-1 font-display text-[40px] leading-none tabular ${final < 0 ? "text-danger" : ""}`}>{usd(final)}</p>
      <p className="mt-2 text-[14px] text-ink-2">{pct === null ? "Aún no hay ventas cobradas en este período." : `${pct.toLocaleString("es-US")}% de lo que entró (sin impuestos).`}</p>
      <dl className="mt-4 grid text-[14px]">
        {rows.map(([label, v, kind, help]) => (
          <div key={label} className={`flex items-baseline justify-between gap-3 py-2 ${kind === "total" ? "border-t border-line font-semibold" : ""}`}>
            <dt className="min-w-0">{label}{help && <span className={`block ${helpCls}`}>{help}</span>}</dt>
            <dd className="shrink-0 tabular">{kind === "sub" && v > 0 ? "−" : ""}{usd(v)}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-3 border-t-2 border-ink py-2 font-semibold">
          <dt>Margen final</dt><dd className={`shrink-0 tabular ${final < 0 ? "text-danger" : ""}`}>{usd(final)}</dd>
        </div>
      </dl>
      <p className={`mt-1 ${helpCls}`}>Cada pedido usa su costo real guardado (piezas, empaque, etiqueta y comisión). Las fechas son las del pago.</p>
    </Card>
  );
}
