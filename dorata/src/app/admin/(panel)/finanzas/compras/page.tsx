import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { btnPrimary } from "@/components/admin/ui";
import { formatCOP } from "@/lib/cop";

export const metadata = { title: "Compras" };

type Row = {
  id: string; reference: string; purchased_at: string; currency: string; fx_cop_per_usd: number | null; status: string;
  suppliers: { name: string } | null; purchase_lines: { quantity: number; unit_amount: number; unit_cost_usd: number | null }[];
};
const date = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("es-US", { day: "numeric", month: "short", year: "numeric" });

export default async function PurchasesPage() {
  const { sb } = await requireAdmin("admin");
  const { data } = await sb.from("purchases")
    .select("id,reference,purchased_at,currency,fx_cop_per_usd,status,suppliers(name),purchase_lines(quantity,unit_amount,unit_cost_usd)")
    .order("purchased_at", { ascending: false });
  const rows = (data ?? []) as unknown as Row[];
  const drafts = rows.filter((r) => r.status === "draft");

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[60ch] text-[14px] text-ink-2">Cada compra guarda su tasa real y reparte los gastos de traerla. Al confirmarla, el costo de cada pieza queda fijo.</p>
        <Link href="/admin/finanzas/compras/nueva" className={btnPrimary}><Plus aria-hidden="true" size={16} />Nueva compra</Link>
      </div>
      {drafts.some((r) => r.currency === "COP" && r.fx_cop_per_usd == null) && (
        <p role="status" className="rounded-[4px] border border-gold/40 bg-gold/10 p-3 text-[14px]">Tienes compras sin tasa de cambio: mientras no la escribas, esas piezas no tienen costo en dólares ni precio sugerido.</p>
      )}
      {rows.length === 0 ? (
        <div className="rounded-[4px] border border-dashed border-line bg-surface p-6 text-center">
          <p className="font-display text-[20px]">Registra tu primera compra</p>
          <p className="mt-1 text-[14px] text-ink-2">Con la factura a mano: piezas, cantidades, precios, gastos y la tasa que pagaste.</p>
        </div>
      ) : (
        <ul className="divide-y divide-line rounded-[4px] border border-line bg-surface">
          {rows.map((r) => {
            const units = r.purchase_lines.reduce((s, l) => s + Number(l.quantity), 0);
            const total = r.purchase_lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unit_amount), 0);
            const usdTotal = r.status === "confirmed" ? r.purchase_lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unit_cost_usd ?? 0), 0) : null;
            const noFx = r.status === "draft" && r.currency === "COP" && r.fx_cop_per_usd == null;
            return (
              <li key={r.id}>
                <Link href={`/admin/finanzas/compras/${r.id}`} className="press flex min-h-16 items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">{r.reference}
                      <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${r.status === "confirmed" ? "bg-success/10 text-success" : noFx ? "bg-gold/15 text-gold-deep" : "bg-line/60 text-ink-2"}`}>
                        {r.status === "confirmed" ? "Confirmada" : noFx ? "Falta la tasa" : "Borrador"}
                      </span>
                    </p>
                    <p className="truncate text-[13px] text-ink-2">{date(r.purchased_at)}{r.suppliers ? ` · ${r.suppliers.name}` : ""} · {units.toLocaleString("es-CO")} unidades</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[15px] font-semibold tabular">{usdTotal != null ? `$${usdTotal.toFixed(2)}` : r.currency === "COP" ? formatCOP(total) : `$${total.toFixed(2)}`}</p>
                    <p className="text-[12px] text-ink-3">{usdTotal != null ? "costo total USD" : r.currency === "COP" ? "en pesos, sin tasa" : "USD"}</p>
                  </div>
                  <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-ink-3" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
