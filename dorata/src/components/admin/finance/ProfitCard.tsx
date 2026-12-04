import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Card, helpCls } from "@/components/admin/ui";
import { formatUSDTagged } from "@/lib/money";
import { PENDING_LABEL, type ProfitView } from "@/lib/profit";

type Real = { units: number; revenueCents: number; costCents: number | null; profitCents: number | null };

/**
 * Las seis cifras de una pieza, cada una en su renglón. Si falta un dato, la cifra afectada dice "hasta" (o "desde"
 * para el costo) y la tarjeta explica qué falta y dónde completarlo: lo pendiente nunca se presenta como $0.
 */
export function ProfitCard({ v, priceKind, real, discount, step }: {
  v: ProfitView; priceKind: "live" | "proposed" | "none"; real: Real; discount: { pct: number; estimatedCents: number | null } | null; step: number;
}) {
  const money = (c: number | null, prefix = "") => (c == null ? <span className="text-ink-3">—</span> : <>{prefix}{formatUSDTagged(c)}</>);
  const hasta = v.profitIsCeiling ? "hasta " : "";
  const rows: { label: string; help: string; value: React.ReactNode; strong?: boolean; tone?: string }[] = [
    { label: "Costo original de adquisición", help: "Lo que pagaste al proveedor", value: money(v.acquisitionCents) },
    { label: "Costo total", help: v.costIsFloor ? "Con gastos de traerla · falta el empaque" : "Con gastos de traerla y empaque", value: money(v.totalCostCents, v.costIsFloor ? "desde " : "") },
    { label: "Ganancia bruta", help: "Precio − costo total", value: money(v.grossCents, v.costIsFloor ? "hasta " : "") },
    { label: "Ganancia estimada", help: "Después de comisión, publicidad y reserva de garantía", value: money(v.estimatedCents, hasta), strong: true,
      tone: v.estimatedCents != null && v.estimatedCents < 0 ? "text-danger" : "" },
    { label: "Margen", help: "Ganancia estimada ÷ precio", value: v.marginPct == null ? <span className="text-ink-3">—</span> : <>{v.profitIsCeiling ? "≤ " : ""}{v.marginPct}%</> },
    { label: "Ganancia real después de la venta", help: real.units ? `${real.units} ${real.units === 1 ? "vendida" : "vendidas"} · cobrado ${formatUSDTagged(real.revenueCents)} − costo de la pieza` : "Aparece con la primera venta cobrada",
      value: real.profitCents == null ? <span className="text-ink-3">Sin ventas</span> : formatUSDTagged(real.profitCents) },
  ];
  return (
    <Card title="Ganancia por pieza" step={step}
      aside={v.provisional ? <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[12px] font-semibold text-gold-deep">Provisional</span> : undefined}>
      <p className="-mt-1 mb-3 text-[14px] text-ink-2">
        {priceKind === "live" ? "Con el precio actual de la tienda." : priceKind === "proposed" ? "Con el precio propuesto (aún no aprobado)." : "Falta el precio: solo se muestran los costos."}
      </p>
      <dl className="divide-y divide-line">
        {rows.map((r) => (
          r.strong ? (
            <div key={r.label} className="py-3">
              <dt><span className="block text-[15px] font-semibold">{r.label}</span><span className={helpCls}>{r.help}</span></dt>
              <dd className={`mt-2 font-display text-[40px] leading-none tabular ${r.tone ?? ""}`}>{r.value}</dd>
            </div>
          ) : (
            <div key={r.label} className="flex items-baseline justify-between gap-3 py-2.5">
              <dt className="min-w-0"><span className="block text-[15px]">{r.label}</span><span className={helpCls}>{r.help}</span></dt>
              <dd className={`shrink-0 text-right text-[16px] font-semibold tabular ${r.tone ?? ""}`}>{r.value}</dd>
            </div>
          )
        ))}
      </dl>
      {v.deductions && (
        <p className={`mt-2 ${helpCls}`}>
          Se descuenta: comisión del pago {formatUSDTagged(v.deductions.feeCents)}
          {" · "}publicidad {v.deductions.adsCents == null ? "pendiente" : formatUSDTagged(v.deductions.adsCents)}
          {" · "}garantía {v.deductions.warrantyCents == null ? "pendiente" : formatUSDTagged(v.deductions.warrantyCents)}
          {v.deductions.otherCents > 0 ? ` · otros ${formatUSDTagged(v.deductions.otherCents)}` : ""}
        </p>
      )}
      {discount && discount.estimatedCents != null && (
        <p className="mt-2 text-[14px]">Con el descuento de lanzamiento ({discount.pct} %): <strong className="tabular">{hasta}{formatUSDTagged(discount.estimatedCents)}</strong></p>
      )}
      {v.pending.length > 0 && (
        <div className="mt-4 flex gap-2 rounded-[4px] bg-gold/10 p-3 text-[14px]">
          <AlertTriangle aria-hidden="true" size={18} className="mt-0.5 shrink-0 text-gold-deep" />
          <p>
            Falta: {v.pending.map((p) => PENDING_LABEL[p]).join(", ")}. No se cuenta como $0: la ganancia final será igual o menor.{" "}
            {v.pending.includes("packaging") && <Link href="/admin/finanzas/empaques" className="font-semibold underline underline-offset-4">Empaques</Link>}
            {v.pending.includes("packaging") && (v.pending.includes("ads") || v.pending.includes("warranty")) && " · "}
            {v.pending.includes("ads") && <Link href="/admin/finanzas/publicidad" className="font-semibold underline underline-offset-4">Publicidad</Link>}
            {v.pending.includes("ads") && v.pending.includes("warranty") && " · "}
            {v.pending.includes("warranty") && <Link href="/admin/finanzas/ajustes" className="font-semibold underline underline-offset-4">Ajustes</Link>}
          </p>
        </div>
      )}
    </Card>
  );
}
