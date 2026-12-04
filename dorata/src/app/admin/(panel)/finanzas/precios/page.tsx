import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { isForSale, loadFinanceSettings, loadPricingRows, rowProfitInput, type PricingRow } from "@/server/admin/finance";
import { inputCls } from "@/components/admin/ui";
import { formatUSDTagged } from "@/lib/money";
import { formatCOP } from "@/lib/cop";
import { profitView } from "@/lib/profit";

export const metadata = { title: "Precios" };

type Sp = { f?: string; q?: string };
const MISSING: Record<NonNullable<PricingRow["missing"]>, string> = {
  cost: "Sin costo", fx: "Falta la tasa de la compra", pendant: "Set sin dije", pendant_cost: "Dije sin costo",
};

export default async function PricesPage({ searchParams }: { searchParams: Promise<Sp> }) {
  const sp = await searchParams;
  const { sb } = await requireAdmin("admin");
  const [rows, s] = await Promise.all([loadPricingRows(sb), loadFinanceSettings(sb)]);
  const sellable = rows.filter(isForSale);
  const enriched = sellable.map((r) => {
    const v = profitView(rowProfitInput(r, s));
    const p = v.estimatedCents != null && v.marginPct != null ? { profitCents: v.estimatedCents, marginPct: v.marginPct } : null;
    const low = !!p && (s.margins.minimum != null ? p.marginPct < s.margins.minimum : p.profitCents < 0);
    return { ...r, p, low, ceiling: v.profitIsCeiling, proposed: r.priceCents <= 0 && r.proposedCents != null };
  });
  const groups = {
    sincosto: enriched.filter((r) => r.costCents == null),
    sinprecio: enriched.filter((r) => r.costCents != null && r.priceCents === 0 && r.proposedCents == null),
    propuesto: enriched.filter((r) => r.proposed),
    bajo: enriched.filter((r) => r.low),
    listas: enriched.filter((r) => r.p && !r.low && !r.proposed),
  };
  const q = (sp.q ?? "").trim().toLowerCase();
  const f = sp.f as keyof typeof groups | undefined;
  const list = (f && groups[f] ? groups[f] : enriched).filter((r) => !q || r.name.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q));
  const pendingNote = [enriched.some((r) => r.packagingCents == null) && "el empaque de algunas piezas", s.adsPct == null && "la publicidad", s.warrantyPct == null && "la reserva de garantía"].filter(Boolean) as string[];
  const chip = (key: keyof typeof groups | undefined, text: string, n: number) => {
    const on = f === key;
    const qs = new URLSearchParams(Object.entries({ f: key, q: sp.q }).filter(([, v]) => v) as [string, string][]);
    return (
      <Link href={`/admin/finanzas/precios${qs.size ? `?${qs}` : ""}`} aria-current={on ? "page" : undefined}
        className={`press inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full border px-3 text-[13px] ${on ? "border-ink bg-ink font-semibold text-on-dark" : "border-line bg-surface"}`}>{text} <span className="ml-1 tabular opacity-70">{n}</span></Link>
    );
  };

  return (
    <div>
      <form role="search" className="mb-3">
        {f && <input type="hidden" name="f" value={f} />}
        <label className="relative block">
          <span className="sr-only">Buscar pieza</span>
          <Search aria-hidden="true" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
          <input name="q" type="search" defaultValue={sp.q ?? ""} placeholder="Buscar por nombre o SKU" className={`${inputCls} pl-9`} />
        </label>
      </form>
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" aria-label="Filtros">
        {chip(undefined, "Todas", enriched.length)}
        {chip("sincosto", "Sin costo", groups.sincosto.length)}
        {chip("propuesto", "Precio propuesto", groups.propuesto.length)}
        {chip("sinprecio", "Sin precio", groups.sinprecio.length)}
        {chip("bajo", "Bajo tu mínimo", groups.bajo.length)}
        {chip("listas", "Con buen margen", groups.listas.length)}
      </div>
      {!s.marginsDefined && (
        <p className="mb-4 rounded-[4px] border border-gold/40 bg-gold/10 p-3 text-[14px]">
          Aún no defines tus márgenes: por ahora solo se calcula el precio para no perder. <Link href="/admin/finanzas/ajustes" className="font-semibold underline underline-offset-4">Definir márgenes</Link>
        </p>
      )}
      {pendingNote.length > 0 && (
        <p className="mb-4 rounded-[4px] border border-line bg-ivory p-3 text-[14px]">
          Las ganancias son <strong>provisionales</strong> («hasta»): falta {pendingNote.join(", ").replace(/, ([^,]*)$/, " y $1")}. Lo que falta no se cuenta como $0, así que la ganancia final será igual o menor.
        </p>
      )}
      {list.length === 0 ? (
        <p className="rounded-[4px] border border-line bg-surface p-6 text-[15px]">
          {f ? "Ninguna pieza en este grupo. " : "Todavía no hay piezas. "}<Link href="/admin/finanzas/precios" className="underline underline-offset-4">Ver todas</Link>
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-[4px] border border-line bg-surface">
          {list.map((r, i) => (
            <li key={r.variantId} className="rise" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
              <Link href={`/admin/finanzas/precios/${r.variantId}`} className="press flex items-center gap-3 p-3 hover:bg-ivory">
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[15px] font-semibold leading-snug">{r.name}{r.variantsInProduct > 1 ? ` · ${r.variantTitle}` : ""}</p>
                  <p className="mt-0.5 text-[13px] text-ink-2">
                    <span className="tabular">SKU {r.sku}</span>{" · "}
                    {r.costCents != null ? <>Costo <span className="tabular text-ink">{formatUSDTagged(r.costCents)}</span>{r.kitComponents.length ? ` (${r.kitComponents.length} piezas)` : r.kitRole === "set_base" ? " (cadena + dije)" : ""}</>
                      : <span className="text-gold-deep">{MISSING[r.missing!]}{r.missing === "fx" && r.ownPendingCop != null ? ` · ${formatCOP(r.ownPendingCop)}` : ""}</span>}
                    {" · "}{r.priceCents > 0 ? <>Precio <span className="tabular text-ink">{formatUSDTagged(r.priceCents)}</span></>
                      : r.proposedCents != null ? <>Propuesto <span className="tabular text-ink">{formatUSDTagged(r.proposedCents)}</span></> : <span>Sin precio</span>}
                  </p>
                </div>
                {r.p ? (
                  <div className="shrink-0 text-right">
                    <p className={`text-[17px] font-semibold leading-none tabular ${r.low ? "text-danger" : "text-ink"}`}>{r.ceiling ? "≤ " : ""}{r.p.marginPct}%</p>
                    <p className="mt-1 text-[12px] text-ink-2 tabular">{r.low ? "bajo mínimo" : `${r.ceiling ? "hasta " : "+"}${formatUSDTagged(r.p.profitCents)}`}</p>
                  </div>
                ) : null}
                <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-ink-3" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
