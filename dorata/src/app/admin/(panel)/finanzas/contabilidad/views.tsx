import type { SupabaseClient } from "@supabase/supabase-js";
import { CheckCircle2, Gift, Landmark, Scale } from "lucide-react";
import { balanceSheet, incomeStatement, SOURCE_LABEL, trialBalance, type AccountBalance, type JournalLine, type Line } from "@/lib/accounting";
import { formatUSD, formatUSDTagged } from "@/lib/money";
import { BankLineForm, EntryForm, InlineAction, PaidFromSelect } from "@/components/admin/finance/Accounting";
import { classifyGift, deleteBankLine, reconcileBankLine, setPaidFrom, voidEntry } from "./actions";

const lbl = "text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2";
const card = "rounded-[16px] border border-line bg-surface p-5";
const money = (c: number) => formatUSDTagged(c);
const short = (c: number) => formatUSD(c);
const nyToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());

function Rows({ items, total, totalLabel, strong }: { items: Line[]; total?: number; totalLabel?: string; strong?: boolean }) {
  return (
    <dl className="divide-y divide-line">
      {items.map((x) => (
        <div key={x.code} className="flex items-baseline justify-between gap-4 py-2 text-[14px]">
          <dt className="min-w-0 text-ink-2"><span className="text-ink-3 tabular">{x.code}</span> {x.name}</dt>
          <dd className="shrink-0 tabular">{money(x.amount)}</dd>
        </div>
      ))}
      {totalLabel && (
        <div className={`flex items-baseline justify-between gap-4 py-2.5 ${strong ? "text-[16px] font-semibold" : "text-[14px] font-semibold"}`}>
          <dt>{totalLabel}</dt><dd className="shrink-0 tabular">{money(total ?? 0)}</dd>
        </div>
      )}
    </dl>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 rounded-[12px] bg-cream px-4 py-6 text-center text-[14px] text-ink-2">{children}</p>;
}

export async function AccountingViews({ sb, view, from, to, monthLabel }: { sb: SupabaseClient; view: string; from: string; to: string; monthLabel: string }) {
  if (view === "estados") {
    const [p, c] = await Promise.all([
      sb.rpc("admin_account_balances", { p_from: from, p_to: to }),
      sb.rpc("admin_account_balances", { p_from: "2000-01-01", p_to: to }),
    ]);
    if (p.error || c.error) return <p role="alert" className="text-[14px] text-danger">No pudimos cargar la contabilidad. Recarga la página.</p>;
    const period = (p.data ?? []) as AccountBalance[], cumulative = (c.data ?? []) as AccountBalance[];
    const is = incomeStatement(period), bs = balanceSheet(cumulative), tb = trialBalance(period);
    return (
      <>
        <section aria-labelledby="er" className={card}>
          <h2 id="er" className={lbl}>Estado de resultados · {monthLabel}</h2>
          <p className={`mt-3 font-display text-[40px] leading-none tabular ${is.netIncome < 0 ? "text-danger" : ""}`}>{money(is.netIncome)}</p>
          <p className="mt-2 text-[14px] text-ink-2">{is.netIncome >= 0 ? "Utilidad del mes" : "Pérdida del mes"}: ventas menos costo de lo vendido y gastos.</p>
          {is.revenue.length + is.costs.length + is.expenses.length === 0 ? <Empty>Sin ventas ni gastos en {monthLabel}.</Empty> : (
            <div className="mt-4 grid gap-4">
              <Rows items={is.revenue} total={is.netRevenue} totalLabel="Ventas netas" />
              <Rows items={is.costs} total={is.grossProfit} totalLabel="Utilidad bruta" />
              <Rows items={is.expenses} total={is.netIncome} totalLabel="Utilidad neta" strong />
            </div>
          )}
        </section>

        <section aria-labelledby="bg" className={card}>
          <div className="flex items-center justify-between gap-3">
            <h2 id="bg" className={lbl}>Balance general al cierre de {monthLabel}</h2>
            {bs.balanced
              ? <span className="inline-flex items-center gap-1 text-[13px] text-success"><CheckCircle2 aria-hidden="true" size={16} />Cuadra</span>
              : <span role="alert" className="text-[13px] text-danger">No cuadra</span>}
          </div>
          <div className="mt-4 grid gap-5">
            <div><h3 className="mb-1 text-[15px] font-semibold">Lo que tiene el negocio</h3><Rows items={bs.assets} total={bs.totalAssets} totalLabel="Total activos" /></div>
            <div><h3 className="mb-1 text-[15px] font-semibold">Lo que debe</h3>
              {bs.liabilities.length ? <Rows items={bs.liabilities} total={bs.totalLiabilities} totalLabel="Total pasivos" /> : <p className="py-2 text-[14px] text-ink-2">Sin deudas registradas.</p>}</div>
            <div><h3 className="mb-1 text-[15px] font-semibold">Lo que es tuyo</h3>
              <Rows items={[...bs.equity, { code: "—", name: "Utilidades acumuladas", amount: bs.retainedEarnings }]} total={bs.totalEquity} totalLabel="Total patrimonio" /></div>
            <p className="rounded-[12px] bg-cream px-3 py-2 text-[13px] text-ink-2 tabular">Activos {money(bs.totalAssets)} = Pasivos {money(bs.totalLiabilities)} + Patrimonio {money(bs.totalEquity)}</p>
          </div>
        </section>

        <section aria-labelledby="bc" className={card}>
          <div className="flex items-center justify-between gap-3">
            <h2 id="bc" className={lbl}><Scale aria-hidden="true" size={14} className="mr-1 inline" />Balance de comprobación · {monthLabel}</h2>
            <span className={`text-[13px] ${tb.balanced ? "text-success" : "text-danger"}`}>{tb.balanced ? "Cuadra" : "Descuadre"}</span>
          </div>
          {tb.rows.length === 0 ? <Empty>Sin movimientos contables en {monthLabel}.</Empty> : (
            <div className="mt-3">
              <table className="w-full text-[13px]">
                <thead><tr className="text-left text-ink-3"><th className="py-2 font-medium">Cuenta</th><th className="py-2 text-right font-medium">Debe</th><th className="py-2 text-right font-medium">Haber</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {tb.rows.map((a) => <tr key={a.code}><td className="py-2 pr-2"><span className="text-ink-3 tabular">{a.code}</span> {a.name}</td><td className="py-2 text-right tabular">{a.debit ? short(a.debit) : ""}</td><td className="py-2 text-right tabular">{a.credit ? short(a.credit) : ""}</td></tr>)}
                </tbody>
                <tfoot><tr className="border-t border-ink font-semibold"><td className="py-2">Totales</td><td className="py-2 text-right tabular">{short(tb.debit)}</td><td className="py-2 text-right tabular">{short(tb.credit)}</td></tr></tfoot>
              </table>
            </div>
          )}
        </section>
        <p className="text-[12px] leading-[1.45] text-ink-3">Contabilidad de doble partida armada con tus ventas, compras, gastos, inventario y asientos manuales. No es una declaración de impuestos: tu contadora decide cómo reportarlo.</p>
      </>
    );
  }

  if (view === "diario") {
    const { data, error } = await sb.rpc("admin_journal", { p_from: from, p_to: to });
    if (error) return <p role="alert" className="text-[14px] text-danger">No pudimos cargar el diario. Recarga la página.</p>;
    const lines = (data ?? []) as JournalLine[];
    const { data: accs } = await sb.from("accounts").select("code,name");
    const name = new Map((accs ?? []).map((a) => [a.code as string, a.name as string]));
    const groups = new Map<string, JournalLine[]>();
    for (const l of lines) { const k = `${l.date}|${l.source}|${l.ref}|${l.description}`; groups.set(k, [...(groups.get(k) ?? []), l]); }
    const dr = lines.reduce((s, l) => s + l.debit, 0), cr = lines.reduce((s, l) => s + l.credit, 0);
    return (
      <section aria-labelledby="dj" className={card}>
        <div className="flex items-center justify-between gap-3">
          <h2 id="dj" className={lbl}>Libro diario · {monthLabel}</h2>
          <span className={`text-[13px] tabular ${dr === cr ? "text-success" : "text-danger"}`}>{money(dr)} = {money(cr)}</span>
        </div>
        {groups.size === 0 ? <Empty>Sin asientos en {monthLabel}.</Empty> : (
          <ol className="mt-3 divide-y divide-line">
            {[...groups.entries()].map(([k, ls]) => (
              <li key={k} className="py-3">
                <p className="text-[14px] font-semibold">{SOURCE_LABEL[ls[0]!.source] ?? ls[0]!.source} {ls[0]!.ref && <span className="font-normal text-ink-3">{ls[0]!.ref}</span>}</p>
                <p className="text-[13px] text-ink-2">{ls[0]!.description}</p>
                <p className="text-[12px] text-ink-3 tabular">{ls[0]!.date}</p>
                <table className="mt-2 w-full text-[13px]"><tbody>
                  {[...ls].sort((x, y) => (y.debit ? 1 : 0) - (x.debit ? 1 : 0)).map((l, i) => (
                    <tr key={i}><td className={`py-0.5 ${l.credit ? "pl-5" : ""}`}><span className="text-ink-3 tabular">{l.account}</span> {name.get(l.account) ?? ""}</td>
                      <td className="w-[76px] py-0.5 text-right tabular">{l.debit ? short(l.debit) : ""}</td><td className="w-[76px] py-0.5 text-right tabular">{l.credit ? short(l.credit) : ""}</td></tr>
                  ))}
                </tbody></table>
              </li>
            ))}
          </ol>
        )}
      </section>
    );
  }

  if (view === "asientos") {
    const [{ data: accs }, { data: entries }] = await Promise.all([
      sb.from("accounts").select("code,name").order("sort_order"),
      sb.from("journal_entries").select("id,entry_date,kind,description,reference,voided_at,journal_lines(account_code,debit_cents,credit_cents)")
        .gte("entry_date", from).lt("entry_date", to).order("entry_date", { ascending: false }),
    ]);
    return (
      <>
        <section aria-labelledby="na" className={card}>
          <h2 id="na" className={lbl}>Nuevo asiento</h2>
          <p className="mb-4 mt-2 text-[14px] text-ink-2">Para lo que no pasa por la tienda: tus aportes, retiros, la constitución de la LLC, depósitos de Stripe al banco o el pago del impuesto. Las ventas, compras y gastos ya se registran solos.</p>
          <EntryForm accounts={(accs ?? []) as { code: string; name: string }[]} today={nyToday()} />
        </section>
        <section aria-labelledby="am" className={card}>
          <h2 id="am" className={lbl}>Asientos manuales · {monthLabel}</h2>
          {!entries?.length ? <Empty>Sin asientos manuales en {monthLabel}.</Empty> : (
            <ul className="mt-2 divide-y divide-line">
              {entries.map((e) => {
                const ls = (e.journal_lines ?? []) as { account_code: string; debit_cents: number; credit_cents: number }[];
                const total = ls.reduce((s, l) => s + l.debit_cents, 0);
                return (
                  <li key={e.id as string} className={`py-3 ${e.voided_at ? "opacity-60" : ""}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold">{e.description as string}</p>
                        <p className="text-[12px] text-ink-3 tabular">{e.entry_date as string}{e.reference ? ` · ${e.reference}` : ""} · {ls.map((l) => `${l.account_code} ${l.debit_cents ? "debe" : "haber"}`).join(" / ")}</p>
                      </div>
                      <p className="shrink-0 text-[14px] font-semibold tabular">{money(total)}</p>
                    </div>
                    {e.voided_at ? <p className="mt-1 text-[12px] text-ink-3">Anulado</p>
                      : <div className="mt-2"><InlineAction action={voidEntry} fields={{ id: e.id as string }} label="Anular" tone="danger" confirm="¿Anular este asiento?" /></div>}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </>
    );
  }

  if (view === "banco") {
    const { data: rows } = await sb.from("bank_statement_lines").select("id,account_code,posted_on,description,amount_cents,matched_ref,reconciled_at")
      .gte("posted_on", from).lt("posted_on", to).order("posted_on", { ascending: false });
    const pending = (rows ?? []).filter((r) => !r.reconciled_at).length;
    const ACC: Record<string, string> = { "1000": "Banco", "1010": "Stripe", "2200": "Tarjeta" };
    return (
      <>
        <section aria-labelledby="cb" className={card}>
          <h2 id="cb" className={lbl}><Landmark aria-hidden="true" size={14} className="mr-1 inline" />Conciliación bancaria · {monthLabel}</h2>
          <p className="mt-2 text-[14px] text-ink-2">Copia los movimientos de tu estado de cuenta y márcalos cuando los encuentres en el diario. Así confirmas que tus libros coinciden con el banco.</p>
          <p className="mt-3 text-[15px] font-semibold">{pending === 0 ? "Todo conciliado" : `${pending} ${pending === 1 ? "movimiento pendiente" : "movimientos pendientes"}`}</p>
          {!rows?.length ? <Empty>Aún no agregas movimientos del estado de cuenta de {monthLabel}.</Empty> : (
            <ul className="mt-2 divide-y divide-line">
              {rows.map((r) => (
                <li key={r.id as string} className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><p className="truncate text-[14px] font-semibold">{r.description as string}</p>
                      <p className="text-[12px] text-ink-3 tabular">{r.posted_on as string} · {ACC[r.account_code as string]}{r.matched_ref ? ` · ${r.matched_ref}` : ""}</p></div>
                    <p className="shrink-0 text-[14px] font-semibold tabular">{money(r.amount_cents as number)}</p>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <InlineAction action={reconcileBankLine} fields={{ id: r.id as string, on: r.reconciled_at ? "0" : "1" }} label={r.reconciled_at ? "Conciliado ✓" : "Marcar conciliado"} tone={r.reconciled_at ? "on" : "default"} />
                    {!r.reconciled_at && <InlineAction action={deleteBankLine} fields={{ id: r.id as string }} label="Eliminar" tone="danger" confirm="¿Eliminar este movimiento?" />}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="nm" className={card}>
          <h2 id="nm" className={`${lbl} mb-4`}>Agregar movimiento del estado de cuenta</h2>
          <BankLineForm today={nyToday()} />
        </section>
      </>
    );
  }

  if (view === "regalos") {
    const { data } = await sb.rpc("admin_list_gifts");
    const gifts = (data ?? []) as { id: string; given_on: string; quantity: number; unit_cost_cents: number; classification: string | null; note: string | null; sku: string; internal_code: string | null; name: string | null }[];
    return (
      <section aria-labelledby="rg" className={card}>
        <h2 id="rg" className={lbl}><Gift aria-hidden="true" size={14} className="mr-1 inline" />Piezas regaladas</h2>
        <p className="mt-2 text-[14px] text-ink-2">Salieron del inventario a su costo, sin venta ni ingreso. Elige si cada regalo fue personal (cuenta como retiro tuyo) o promocional (gasto de promoción).</p>
        {gifts.length === 0 ? <Empty>No has registrado regalos.</Empty> : (
          <ul className="mt-2 divide-y divide-line">
            {gifts.map((g) => (
              <li key={g.id} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><p className="text-[14px] font-semibold">{g.name ?? g.note ?? g.sku}</p>
                    <p className="text-[12px] text-ink-3 tabular">{g.given_on} · {g.internal_code ?? ""} · ref. {g.sku} · {g.quantity} u.</p></div>
                  <p className="shrink-0 text-[14px] font-semibold tabular">{money(g.unit_cost_cents * g.quantity)}</p>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {!g.classification && <span className="text-[13px] text-warning">Por clasificar</span>}
                  <InlineAction action={classifyGift} fields={{ id: g.id, classification: "personal" }} label="Personal" tone={g.classification === "personal" ? "on" : "default"} />
                  <InlineAction action={classifyGift} fields={{ id: g.id, classification: "promotional" }} label="Promocional" tone={g.classification === "promotional" ? "on" : "default"} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  if (view === "impuestos") {
    const { data, error } = await sb.rpc("admin_sales_tax_report", { p_from: from, p_to: to });
    type TaxRow = { order_number: number; sale_date: string; state: string; delivery_mode: string | null; taxable_cents: number; due_cents: number;
      collected_cents: number; absorbed_cents: number; reversed_cents: number; status: string; refunded: boolean };
    const r = (data ?? { rows: [], pending_total_cents: 0, pending_absorbed_cents: 0, pending_collected_cents: 0 }) as
      { rows: TaxRow[]; pending_total_cents: number; pending_absorbed_cents: number; pending_collected_cents: number };
    const month = r.rows.reduce((a, x) => ({ due: a.due + x.due_cents, col: a.col + x.collected_cents, abs: a.abs + x.absorbed_cents - x.reversed_cents }), { due: 0, col: 0, abs: 0 });
    const mode = (m: string | null) => (m === "pickup" ? "Recogida" : m === "local" ? "Entrega local" : "Envío");
    return (
      <div className="grid gap-4">
        {error && <p role="alert" className="text-[14px] text-danger">No pudimos cargar los impuestos. Recarga la página.</p>}
        <section aria-labelledby="tx" className={card}>
          <h2 id="tx" className={lbl}><Landmark aria-hidden="true" size={14} className="mr-1 inline" />Impuesto sobre las ventas por pagar (todo lo pendiente)</h2>
          <p className="mt-3 font-display text-[40px] leading-none tabular">{short(r.pending_total_cents)}</p>
          <dl className="mt-4 divide-y divide-line text-[14px]">
            <div className="flex justify-between gap-4 py-2"><dt className="text-ink-2">Cobrado a clientas por Stripe</dt><dd className="tabular">{money(r.pending_collected_cents)}</dd></div>
            <div className="flex justify-between gap-4 py-2"><dt className="text-ink-2">Asumido por MAXLO (no cobrado)</dt><dd className="tabular">{money(r.pending_absorbed_cents)}</dd></div>
          </dl>
          <p className="mt-3 text-[13px] text-ink-2">Ventas con destino New Jersey (envío a NJ, recogida y entrega local) al 6,625 % sobre joyas − descuento + bolsas + envío. Lo asumido ya está en Contabilidad como gasto 6800 y deuda 2100. Al pagar al estado, regístralo en Asientos como «Pago de impuestos».</p>
        </section>
        <section aria-labelledby="txm" className={card}>
          <h2 id="txm" className={lbl}>Pedidos de {monthLabel}</h2>
          {r.rows.length === 0 ? <Empty>Sin ventas con impuesto de New Jersey en {monthLabel}.</Empty> : (
            <>
              <ul className="mt-2 divide-y divide-line">
                {r.rows.map((x) => (
                  <li key={x.order_number} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0"><p className="text-[14px] font-semibold">Pedido #{x.order_number} · {x.state}</p>
                      <p className="text-[12px] text-ink-3 tabular">{x.sale_date} · {mode(x.delivery_mode)} · base {short(x.taxable_cents)}{x.refunded ? " · con reembolso" : ""}</p></div>
                    <div className="shrink-0 text-right text-[13px] tabular"><p className="text-[14px] font-semibold">{money(x.due_cents)}</p>
                      <p className="text-ink-3">{x.absorbed_cents - x.reversed_cents > 0 ? `asumido ${short(x.absorbed_cents - x.reversed_cents)}` : "cobrado por Stripe"}</p></div>
                  </li>
                ))}
              </ul>
              <p className="mt-3 border-t border-line pt-3 text-[14px] font-semibold tabular">Total del mes: {money(month.due)} · cobrado {short(month.col)} · asumido {short(month.abs)}</p>
            </>
          )}
        </section>
      </div>
    );
  }

  // view === "pagos"
  const [pu, ex] = await Promise.all([
    sb.from("purchases").select("id,reference,purchased_at,paid_from,suppliers(name)").eq("status", "confirmed").gte("purchased_at", from).lt("purchased_at", to).order("purchased_at"),
    sb.from("expenses").select("id,incurred_on,description,amount_usd_cents,paid_from").is("voided_at", null).gte("incurred_on", from).lt("incurred_on", to).order("incurred_on"),
  ]);
  const one = <T,>(x: T | T[] | null) => (Array.isArray(x) ? x[0] : x) ?? null;
  return (
    <section aria-labelledby="pg" className={card}>
      <h2 id="pg" className={lbl}>¿Con qué pagaste? · {monthLabel}</h2>
      <p className="mt-2 text-[14px] text-ink-2">Por defecto, todo se registra como pagado con tu dinero personal (aporte tuyo). Cámbialo si salió del banco del negocio o de una tarjeta.</p>
      {!pu.data?.length && !ex.data?.length ? <Empty>Sin compras ni gastos en {monthLabel}.</Empty> : (
        <ul className="mt-2 divide-y divide-line">
          {(pu.data ?? []).map((p) => (
            <li key={p.id as string} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0"><p className="text-[14px] font-semibold">Compra {p.reference as string}</p>
                <p className="text-[12px] text-ink-3 tabular">{p.purchased_at as string} · {one(p.suppliers as unknown as { name: string } | null)?.name ?? ""}</p></div>
              <PaidFromSelect action={setPaidFrom} kind="purchase" id={p.id as string} value={p.paid_from as string} />
            </li>
          ))}
          {(ex.data ?? []).map((e) => (
            <li key={e.id as string} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0"><p className="text-[14px] font-semibold">{e.description as string}</p>
                <p className="text-[12px] text-ink-3 tabular">{e.incurred_on as string} · {money(e.amount_usd_cents as number)}</p></div>
              <PaidFromSelect action={setPaidFrom} kind="expense" id={e.id as string} value={e.paid_from as string} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
