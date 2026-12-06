import Link from "next/link";
import { ChevronLeft, ChevronRight, Download, FileText } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AccountingViews } from "./views";
type Sb = SupabaseClient;
import { loadLedger } from "@/server/admin/ledger";
import { KIND_LABEL, monthRange, summarize } from "@/lib/ledger";
import { formatUSDTagged } from "@/lib/money";

export const metadata = { title: "Contabilidad" };

const VIEWS = [["estados", "Estados"], ["diario", "Diario"], ["asientos", "Asientos"], ["banco", "Conciliación"], ["impuestos", "Impuestos"], ["regalos", "Regalos"], ["pagos", "Con qué pagué"], ["caja", "Libro de caja"]] as const;
type View = (typeof VIEWS)[number][0];

export default async function AccountingPage({ searchParams }: { searchParams: Promise<{ mes?: string; vista?: string }> }) {
  const { sb } = await requireAdmin("admin");
  const sp = await searchParams;
  const { month, from, to } = monthRange(sp.mes);
  const current = monthRange(undefined).month;
  const view: View = (VIEWS.find(([k]) => k === sp.vista)?.[0]) ?? "estados";
  const href = (m: string, v: View) => `/admin/finanzas/contabilidad?mes=${m}${v === "estados" ? "" : `&vista=${v}`}`;
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <nav aria-label="Vistas de contabilidad" className="-mx-4 sm:mx-0">
        <ul className="flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">
          {VIEWS.map(([k, l]) => (
            <li key={k} className="shrink-0"><Link href={href(month, k)} aria-current={view === k ? "page" : undefined}
              className={`press flex h-10 items-center whitespace-nowrap rounded-full px-4 text-[14px] ${view === k ? "bg-pink-soft font-semibold text-ink" : "text-ink-2 hover:bg-cream"}`}>{l}</Link></li>
          ))}
        </ul>
      </nav>
      <div className="flex items-center justify-between gap-2 rounded-[16px] border border-line bg-surface p-2">
        <Link href={href(shift(month, -1), view)} aria-label="Mes anterior" className="press grid size-11 place-items-center rounded-full hover:bg-cream"><ChevronLeft size={20} aria-hidden="true" /></Link>
        <p className="text-[16px] font-semibold">{label(month)}</p>
        {month < current
          ? <Link href={href(shift(month, 1), view)} aria-label="Mes siguiente" className="press grid size-11 place-items-center rounded-full hover:bg-cream"><ChevronRight size={20} aria-hidden="true" /></Link>
          : <span className="size-11" aria-hidden="true" />}
      </div>
      {view === "caja" ? <CashBook sb={sb} month={month} from={from} to={to} /> : <AccountingViews sb={sb} view={view} from={from} to={to} monthLabel={label(month)} />}
    </div>
  );
}

const shift = (m: string, d: number) => { const [y, mo] = m.split("-").map(Number) as [number, number]; const t = y * 12 + (mo - 1) + d; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };
const label = (m: string) => { const t = new Intl.DateTimeFormat("es-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-15T12:00:00Z`)); return t.charAt(0).toUpperCase() + t.slice(1); };

async function CashBook({ sb, month, from, to }: { sb: Sb; month: string; from: string; to: string }) {
  const { rows, error } = await loadLedger(sb, from, to);
  const s = summarize(rows);
  const lines: [string, number, string?][] = [
    ["Ventas cobradas (incluye envío e impuesto)", s.salesGross, `${s.orders} ${s.orders === 1 ? "pedido" : "pedidos"}`],
    ["Impuesto sobre ventas cobrado (no es tuyo: se declara y se paga)", s.taxCollected],
    ["Envíos cobrados a clientas", s.shippingCollected],
    ["Reembolsos", -s.refunds || 0], ["Comisiones de pago", -s.fees || 0], ["Gastos", -s.expenses || 0], ["Compras de inventario", -s.purchases || 0],
  ];
  const lbl = "text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2";
  return (
    <div className="grid gap-4">
      {error && <p role="alert" className="text-[14px] text-danger">No pudimos cargar todos los movimientos. Recarga la página.</p>}

      <section aria-labelledby="caja" className="rounded-[16px] border border-line bg-surface p-5">
        <h2 id="caja" className={lbl}>Libro de caja · MAFER STUDIO LLC</h2>
        <p className="mt-3 font-display text-[40px] leading-none tabular">{formatUSDTagged(s.netCash)}</p>
        <p className="mt-2 text-[14px] text-ink-2">Lo que entró menos lo que salió de la caja este mes.</p>
        <dl className="mt-4 divide-y divide-line">
          {lines.map(([k, v, extra]) => (
            <div key={k} className="flex items-baseline justify-between gap-4 py-2.5 text-[14px]">
              <dt className="text-ink-2">{k}{extra && <span className="block text-[12px] text-ink-3">{extra}</span>}</dt>
              <dd className="shrink-0 font-semibold tabular">{formatUSDTagged(v)}</dd>
            </div>
          ))}
        </dl>
        {s.pendingFx > 0 && <p className="mt-3 rounded-[12px] bg-gold/15 px-3 py-2 text-[13px] text-gold-deep">{s.pendingFx} {s.pendingFx === 1 ? "compra no tiene" : "compras no tienen"} tasa de cambio: no se suman hasta que la escribas en Compras.</p>}
        <a href={`/admin/finanzas/contabilidad/exportar?mes=${month}`} className="press mt-4 flex h-12 items-center justify-center gap-2 rounded-[8px] btn-primary text-[14px] font-semibold">
          <Download aria-hidden="true" size={18} /> Descargar para tu contadora (CSV)
        </a>
        <p className="mt-2 text-[12px] leading-[1.45] text-ink-3">Resumen de caja para tu contabilidad. No es una declaración de impuestos: tu contadora decide cómo reportarlo.</p>
      </section>

      <section aria-labelledby="movs" className="rounded-[16px] border border-line bg-surface p-5">
        <h2 id="movs" className={lbl}>Movimientos del mes</h2>
        {rows.length === 0 ? (
          <div className="mt-4 grid place-items-center rounded-[12px] bg-cream px-4 py-8 text-center">
            <FileText aria-hidden="true" size={24} strokeWidth={1.5} className="text-gold" />
            <p className="mt-2 text-[14px] text-ink-2">Sin movimientos en {label(month)}. Las ventas cobradas, gastos y compras confirmadas aparecerán aquí.</p>
          </div>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {rows.map((r, i) => (
              <li key={i} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold">{KIND_LABEL[r.kind]} <span className="font-normal text-ink-3">{r.reference}</span></p>
                  <p className="truncate text-[13px] text-ink-2">{r.description}</p>
                  <p className="text-[12px] text-ink-3 tabular">{r.date}</p>
                </div>
                <p className={`shrink-0 text-[14px] font-semibold tabular ${r.amountCents < 0 ? "text-ink-2" : "text-ink"}`}>{r.note === "sin_tasa" ? "Sin tasa" : formatUSDTagged(r.amountCents)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
