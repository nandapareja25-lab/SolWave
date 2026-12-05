import Link from "next/link";
import { ChevronLeft, ChevronRight, FileText, Plus, X } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { Card, btnPrimary, helpCls } from "@/components/admin/ui";
import { CountUp } from "@/components/admin/CountUp";
import { ExpenseForm } from "@/components/admin/finance/ExpenseForm";
import { ExpenseRowActions } from "@/components/admin/finance/ExpenseRowActions";
import { formatUSDTagged } from "@/lib/money";
import { formatCOP } from "@/lib/cop";
import { PAYMENT_LABEL, monthRange } from "@/lib/expenses";

export const metadata = { title: "Gastos" };

type Cat = { id: string; code: string | null; name: string; help: string | null; uses_warranty_reserve: boolean };
type Exp = {
  id: string; incurred_on: string; category_id: string | null; description: string; original_currency: "USD" | "COP"; original_amount: number;
  fx_cop_per_usd: number | null; amount_usd_cents: number; supplier: string | null; reference: string | null; payment_method: keyof typeof PAYMENT_LABEL | null;
  receipt_path: string | null; voided_at: string | null; void_reason: string | null; campaign_id: string | null;
};
const monthName = (key: string) => new Date(`${key}-15T12:00:00`).toLocaleDateString("es-CO", { month: "long", year: "numeric" });
const day = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short" });

/** Gastos operativos: lo que pagas para operar (no la mercancía ni los materiales, que van en Compras). */
export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ m?: string; c?: string; cat?: string; campaign?: string }> }) {
  const { sb } = await requireAdmin("admin");
  const sp = await searchParams;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  const range = monthRange(sp.m, today);
  const [{ data: cats }, { data: camps }, { data: monthRows }, { data: allRows }] = await Promise.all([
    sb.from("expense_categories").select("id,code,name,help,uses_warranty_reserve").not("code", "is", null).order("sort_order"),
    sb.from("ad_campaigns").select("id,name").order("starts_on", { ascending: false }),
    sb.from("expenses").select("id,incurred_on,category_id,description,original_currency,original_amount,fx_cop_per_usd,amount_usd_cents,supplier,reference,payment_method,receipt_path,voided_at,void_reason,campaign_id")
      .gte("incurred_on", range.start).lt("incurred_on", range.end).order("incurred_on", { ascending: false }).order("created_at", { ascending: false }),
    sb.from("expenses").select("amount_usd_cents").is("voided_at", null),
  ]);
  const categories = (cats ?? []) as Cat[];
  const byId = new Map(categories.map((c) => [c.id, c]));
  const filter = categories.find((c) => c.code === sp.c);
  const month = (monthRows ?? []) as Exp[];
  const active = month.filter((e) => !e.voided_at);
  const shown = filter ? month.filter((e) => e.category_id === filter.id) : month;
  const monthCents = active.reduce((n, e) => n + e.amount_usd_cents, 0);
  const allCents = ((allRows ?? []) as { amount_usd_cents: number }[]).reduce((n, e) => n + e.amount_usd_cents, 0);
  const perCat = categories.map((c) => ({ c, cents: active.filter((e) => e.category_id === c.id).reduce((n, e) => n + e.amount_usd_cents, 0) }))
    .filter((x) => x.cents > 0).sort((a, b) => b.cents - a.cents);
  const campName = new Map(((camps ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));

  // Enlaces firmados (5 min) para ver los comprobantes: la carpeta es privada.
  const paths = shown.map((e) => e.receipt_path).filter((p): p is string => !!p);
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data } = await sb.storage.from("expense-receipts").createSignedUrls(paths, 300);
    for (const s of data ?? []) if (s.path && s.signedUrl) signed.set(s.path, s.signedUrl);
  }
  const q = (o: { m?: string; c?: string | null }) => {
    const p = new URLSearchParams();
    const m = o.m ?? range.key; if (m !== today.slice(0, 7)) p.set("m", m);
    const c = o.c === undefined ? filter?.code : o.c; if (c) p.set("c", c);
    const s = p.toString(); return `/admin/finanzas/gastos${s ? `?${s}` : ""}`;
  };
  const isFuture = range.next > today.slice(0, 7);
  const initialCat = categories.find((c) => c.code === sp.cat)?.id;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[auto_1fr] lg:items-start">
        <Card step={1} className="filete-doble p-6! lg:col-start-1">
          <div className="flex items-center justify-between gap-2">
            <Link href={q({ m: range.prev })} aria-label="Mes anterior" className="press grid size-11 place-items-center rounded-full border border-line"><ChevronLeft aria-hidden="true" size={18} /></Link>
            <p className="text-center text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Gastos · {monthName(range.key).replace(" de ", " ")}</p>
            {isFuture ? <span aria-disabled="true" title="Aún no llega" className="grid size-11 place-items-center rounded-full border border-line text-ink-3 opacity-50"><ChevronRight aria-hidden="true" size={18} /></span> : <Link href={q({ m: range.next })} aria-label="Mes siguiente" className="press grid size-11 place-items-center rounded-full border border-line"><ChevronRight aria-hidden="true" size={18} /></Link>}
          </div>
          <p className="mt-3 text-center font-display text-[48px] leading-none tabular"><CountUp value={monthCents} format="usd-tag" /></p>
          <p className="mt-3 text-center text-[14px] text-ink-2">{active.length ? `${active.length} ${active.length === 1 ? "gasto" : "gastos"} este mes` : "Sin gastos este mes"}{allCents > 0 && allCents !== monthCents ? <> · desde el inicio <span className="tabular">{formatUSDTagged(allCents)}</span></> : allCents === 0 ? " · aún no registras ninguno" : null}</p>
          {perCat.length > 0 && (
            <ul className="mt-5 grid gap-2">
              {perCat.slice(0, 4).map(({ c, cents }) => (
                <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-[14px]">
                  <span className="truncate">{c.name}</span><span className="tabular font-semibold">{formatUSDTagged(cents)}</span>
                  <span className="col-span-2 h-2 overflow-hidden rounded-[2px] bg-cream"><span className="grow-x block h-full rounded-[2px] bg-gold" style={{ width: `${Math.max(4, Math.round((cents / monthCents) * 100))}%` }} /></span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* En el celular: botón principal que despliega el formulario. En computadora: abierto al lado. */}
        <details id="nuevo-gasto" open={!!sp.cat} className="group rise scroll-mt-20 lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2 lg:row-start-1" style={{ animationDelay: "120ms" }}>
          <summary className={`${btnPrimary} w-full cursor-pointer list-none group-open:hidden [&::-webkit-details-marker]:hidden`}><Plus aria-hidden="true" size={16} /> Registrar un gasto</summary>
          <section className="rounded-[4px] border border-line bg-surface p-4 shadow-[0_1px_2px_rgb(89_74_54/.06),0_6px_16px_-10px_rgb(89_74_54/.14)] md:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Registrar gasto</h2>
              <button type="button" aria-label="Cerrar formulario" data-close-details className="press grid size-11 place-items-center rounded-full text-ink-2 lg:hidden"><X aria-hidden="true" size={18} /></button>
            </div>
            <ExpenseForm categories={categories} campaigns={(camps ?? []) as { id: string; name: string }[]} today={today}
              initialCategory={initialCat} initialCampaign={sp.campaign} />
          </section>
        </details>

        <Card title={`Movimientos (${shown.length})`} step={3} className="lg:col-start-1">
          {month.length > 0 && <nav aria-label="Filtrar por categoría" className="relative -mx-4 mb-3 md:mx-0">
            <ul className="flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:flex-wrap md:px-0 [&::-webkit-scrollbar]:hidden">
              <li className="shrink-0"><Link href={q({ c: null })} aria-current={!filter ? "page" : undefined} className={`press flex h-10 items-center rounded-full border px-3 text-[13px] ${!filter ? "border-ink bg-ink font-semibold text-on-ink" : "border-line"}`}>Todas</Link></li>
              {categories.map((c) => (
                <li key={c.id} className="shrink-0"><Link href={q({ c: c.code })} aria-current={filter?.id === c.id ? "page" : undefined} className={`press flex h-10 items-center whitespace-nowrap rounded-full border px-3 text-[13px] ${filter?.id === c.id ? "border-ink bg-ink font-semibold text-on-ink" : "border-line"}`}>{c.name}</Link></li>
              ))}
            </ul>
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-surface md:hidden" />
          </nav>}
          {filter && <p className={`mb-2 ${helpCls}`}>Mostrando solo {filter.name.toLowerCase()} · <Link href={q({ c: null })} className="underline underline-offset-4">ver todas</Link></p>}
          {shown.length === 0 ? (
            <div className="rounded-[4px] bg-cream p-4">
              <p className="text-[15px] font-semibold">{filter ? `Sin gastos de ${filter.name.toLowerCase()} en ${monthName(range.key)}` : `Nada registrado en ${monthName(range.key)}`}</p>
              <p className="mt-1 text-[14px] text-ink-2">Anota aquí lo que pagas para operar: anuncios, apps, dominio, transporte… Las joyas, materiales y empaques que compras van en <Link href="/admin/finanzas/compras" className="underline underline-offset-4">Compras</Link>, así nada se cuenta dos veces.</p>
              {!filter && (
                <div className="mt-3">
                  <p className="text-[13px] font-semibold text-ink-2">Registra el primero:</p>
                  <ul className="mt-2 grid grid-cols-2 gap-2">
                    {categories.slice(0, 4).map((c) => (
                      <li key={c.id}><Link href={`/admin/finanzas/gastos?cat=${c.code}#nuevo-gasto`} className="press flex h-10 min-w-0 items-center justify-center gap-1 rounded-[8px] border border-ink/30 bg-surface px-3 text-[13px] font-semibold"><Plus aria-hidden="true" size={14} className="shrink-0" /><span className="truncate">{c.name}</span></Link></li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {shown.map((e) => {
                const cat = e.category_id ? byId.get(e.category_id) : undefined;
                const off = !!e.voided_at;
                const meta = [cat?.name, e.campaign_id ? campName.get(e.campaign_id) : null, e.supplier, e.payment_method ? PAYMENT_LABEL[e.payment_method] : null, day(e.incurred_on)].filter(Boolean).join(" · ");
                const url = e.receipt_path ? signed.get(e.receipt_path) : undefined;
                return (
                  <li key={e.id} className="flex flex-wrap items-start gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className={`text-[15px] font-semibold ${off ? "text-ink-3 line-through" : ""}`}>{e.description}</p>
                      <p className="text-[13px] text-ink-2">{meta}</p>
                      {off && <p className="text-[13px] text-gold-deep">Anulado{e.void_reason ? `: ${e.void_reason}` : ""}</p>}
                    </div>
                    <div className="flex shrink-0 items-start gap-2">
                      <span className="text-right">
                        <span className={`block text-[15px] font-semibold tabular ${off ? "text-ink-3 line-through" : ""}`}>{formatUSDTagged(e.amount_usd_cents)}</span>
                        {e.original_currency === "COP" && <span className={`block ${helpCls} tabular`}>{formatCOP(Number(e.original_amount))} · tasa {Number(e.fx_cop_per_usd).toLocaleString("es-CO")}</span>}
                      </span>
                      {url && <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Ver comprobante de ${e.description}`} title="Ver comprobante" className="press grid size-11 place-items-center rounded-full border border-line text-ink-2"><FileText aria-hidden="true" size={16} /></a>}
                    </div>
                    <ExpenseRowActions id={e.id} voided={off} label={e.description} />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
    </div>
  );
}
