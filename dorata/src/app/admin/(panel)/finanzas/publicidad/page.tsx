import Link from "next/link";
import { Plus } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { ActionForm } from "@/components/admin/forms";
import { Card, Disclosure, btnPrimary, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { ConfirmDelete } from "@/components/admin/finance/ConfirmDelete";
import { CampaignDates } from "@/components/admin/finance/CampaignDates";
import { CountUp } from "@/components/admin/CountUp";
import { CampaignLink } from "@/components/admin/finance/CampaignLink";
import { LinkBuilder } from "@/components/admin/finance/LinkBuilder";
import { MARGIN_RANGES, MarginAfterAds, type Margin, type MarginRange } from "@/components/admin/finance/MarginAfterAds";
import { getCategories, listProducts } from "@/server/catalog";
import { formatUSDTagged } from "@/lib/money";
import { adLink } from "@/lib/utm";
import { createCampaignLink, deleteAdCampaign, deleteAdReport, saveAdCampaign, saveAdReport, setCampaignBudget } from "../packaging-actions";

export const metadata = { title: "Publicidad" };

const PLATFORM: Record<string, string> = { meta: "Instagram / Facebook", google: "Google Ads", tiktok: "TikTok", pinterest: "Pinterest", influencer: "Influencer", other: "Otra" };
type Camp = { id: string; name: string; platform: string; starts_on: string; ends_on: string | null; notes: string | null; utm_campaign: string | null; budget_cents: number | null };
type Result = { spend_cents: number; anon_entries: number; measured_sessions: number; carts: number; orders: number; orders_by_code: number; revenue_cents: number; profit_cents: number };
type Report = { id: string; campaign_id: string; period_start: string; period_end: string; impressions: number | null; reach: number | null; link_clicks: number | null; reported_purchases: number | null; reported_spend_cents: number | null; notes: string | null };
const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://maxlojewelry.com";
const EMPTY: Result = { spend_cents: 0, anon_entries: 0, measured_sessions: 0, carts: 0, orders: 0, orders_by_code: 0, revenue_cents: 0, profit_cents: 0 };

const nf = (n: number) => n.toLocaleString("es-US");
const usd = (c: number) => formatUSDTagged(Math.round(c));
const date = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });
const status = (c: Camp, today: string) => (c.starts_on > today ? "Programada" : c.ends_on && c.ends_on < today ? "Terminada" : "Activa");

/** Suma de lo que reporta la plataforma (los reportes de una campaña no se cruzan de fechas: el servidor lo impide). */
function sumReports(rs: Report[]) {
  const add = (k: keyof Report) => (rs.some((r) => r[k] !== null) ? rs.reduce((n, r) => n + Number(r[k] ?? 0), 0) : null);
  return { impressions: add("impressions"), reach: add("reach"), clicks: add("link_clicks"), purchases: add("reported_purchases"), spend: add("reported_spend_cents") };
}

/** Métricas comparables de una campaña o de una plataforma completa. Gasto real = Gastos › Publicidad; clics/impresiones = lo que anotó la dueña. */
function metrics(budget: number | null, r: Result, rep: ReturnType<typeof sumReports>) {
  const spend = Number(r.spend_cents);
  const after = Number(r.profit_cents) - spend;
  return {
    budget, spend, after,
    // Sin pagos registrados, el costo por clic se estima con el gasto que reporta la plataforma (y se dice).
    cpc: rep.clicks && spend > 0 ? usd(spend / rep.clicks) : rep.clicks && rep.spend ? usd(rep.spend / rep.clicks) : "—",
    cpcNote: rep.clicks && spend > 0 ? "gasto real ÷ clics" : rep.clicks && rep.spend ? "estimado con el gasto que reporta" : "registra un pago para calcularlo",
    cpa: r.orders > 0 && spend > 0 ? usd(spend / r.orders) : "—",
    roas: spend > 0 && r.revenue_cents > 0 ? `${(Number(r.revenue_cents) / spend).toLocaleString("es-US", { maximumFractionDigits: 2 })}×` : "—",
  };
}

function Grid({ cells, narrow = false }: { cells: [string, string, string?, boolean?][]; narrow?: boolean }) {
  return (
    <dl className={`grid grid-cols-2 gap-2 ${narrow ? "" : "sm:grid-cols-4"}`}>
      {cells.map(([t, v, h, bad]) => (
        <div key={t} className="min-w-0 rounded-[8px] bg-ivory p-2.5">
          <dt className="text-[12px] font-semibold text-ink-2">{t}</dt>
          <dd className={`mt-1 text-[16px] font-semibold leading-tight tabular ${bad ? "text-danger" : ""}`}>{v}</dd>
          {h && <dd className="text-[12px] leading-snug text-ink-2">{h}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** Formulario para copiar las cifras que muestra Instagram o Google. No crea gastos. */
function ReportForm({ campaignId, today, platform }: { campaignId: string; today: string; platform: string }) {
  const where = platform === "google" ? "Google Ads" : platform === "meta" ? "Instagram" : "la plataforma";
  return (
    <ActionForm action={saveAdReport} submitLabel="Guardar cifras">
      <input type="hidden" name="campaign_id" value={campaignId} />
      <div className="grid grid-cols-2 gap-3">
        <label className={labelCls}>Desde<input name="period_start" type="date" required max={today} className={`${inputCls} min-w-0`} /></label>
        <label className={labelCls}>Hasta<input name="period_end" type="date" required max={today} defaultValue={today} className={`${inputCls} min-w-0`} /></label>
        <label className={labelCls}>Impresiones<input name="impressions" inputMode="numeric" className={inputCls} /></label>
        <label className={labelCls}>Alcance<input name="reach" inputMode="numeric" className={inputCls} /></label>
        <label className={labelCls}>Clics al enlace<input name="link_clicks" inputMode="numeric" className={inputCls} /></label>
        <label className={labelCls}>Compras que reporta<input name="reported_purchases" inputMode="numeric" className={inputCls} /></label>
      </div>
      <label className={labelCls}><span>Gasto que muestra {where} <span className={helpCls}>(solo para comparar)</span></span><input name="reported_spend" inputMode="decimal" placeholder="Ej: 35.20" className={inputCls} /></label>
      <label className={labelCls}><span>Nota <span className={helpCls}>(opcional)</span></span><input name="notes" maxLength={300} className={inputCls} /></label>
      <p className={helpCls}>Copia los números tal como aparecen en {where}. Deja en blanco lo que no tengas. Esto no se suma a tus gastos.</p>
    </ActionForm>
  );
}

/** Publicidad = gastos reales (Gastos › Publicidad) + lo que mide MAXLO + lo que reporta cada plataforma, por separado. */
export default async function AdsPage({ searchParams }: { searchParams: Promise<{ margen?: string }> }) {
  const { sb } = await requireAdmin("admin");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  const sp = await searchParams;
  const range: MarginRange = sp.margen && sp.margen in MARGIN_RANGES ? (sp.margen as MarginRange) : "30";
  const nyToday = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const from = range === "todo" ? "2020-01-01" : range === "mes" ? `${nyToday.slice(0, 8)}01` : new Date(Date.now() - 29 * 864e5).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const { data: marginRaw } = await sb.rpc("admin_margin_after_ads", { p_from: from, p_to: nyToday });
  const [cats, prods, { data }, { data: spend }, { data: loose }, { data: resultsRaw }, { data: repRaw }] = await Promise.all([
    getCategories(), listProducts(),
    sb.from("ad_campaigns").select("id,name,platform,starts_on,ends_on,notes,utm_campaign,budget_cents").order("starts_on", { ascending: false }),
    sb.from("v_campaign_spend").select("campaign_id,spend_cents,entries"),
    sb.from("expenses").select("amount_usd_cents,expense_categories!inner(code)").eq("expense_categories.code", "ads").is("campaign_id", null).is("voided_at", null),
    sb.rpc("admin_ad_results"),
    sb.from("ad_platform_reports").select("id,campaign_id,period_start,period_end,impressions,reach,link_clicks,reported_purchases,reported_spend_cents,notes").order("period_end", { ascending: false }),
  ]);
  const results = (resultsRaw ?? {}) as Record<string, Result>;
  const camps = (data ?? []) as Camp[];
  const reports = (repRaw ?? []) as Report[];
  const by = new Map(((spend ?? []) as { campaign_id: string; spend_cents: number; entries: number }[]).map((s) => [s.campaign_id, s]));
  const looseCents = ((loose ?? []) as { amount_usd_cents: number }[]).reduce((n, e) => n + e.amount_usd_cents, 0);
  const totalCents = camps.reduce((n, c) => n + Number(by.get(c.id)?.spend_cents ?? 0), 0) + looseCents;
  const repsOf = (id: string) => reports.filter((r) => r.campaign_id === id);
  const resOf = (c: Camp): Result => ({ ...EMPTY, ...results[c.id], spend_cents: Number(by.get(c.id)?.spend_cents ?? results[c.id]?.spend_cents ?? 0) });

  // Comparación por plataforma: Instagram y Google siempre (es donde hay anuncios), más cualquier otra con campañas.
  const platforms = ["meta", "google", ...[...new Set(camps.map((c) => c.platform))].filter((p) => p !== "meta" && p !== "google")];
  const compare = platforms.map((p) => {
    const cs = camps.filter((c) => c.platform === p);
    const r = cs.reduce<Result>((a, c) => { const x = resOf(c); (Object.keys(a) as (keyof Result)[]).forEach((k) => { a[k] = Number(a[k]) + Number(x[k]); }); return a; }, { ...EMPTY });
    const rep = sumReports(cs.flatMap((c) => repsOf(c.id)));
    const budgets = cs.filter((c) => c.budget_cents !== null);
    return { p, n: cs.length, r, rep, m: metrics(budgets.length ? budgets.reduce((n, c) => n + Number(c.budget_cents), 0) : null, r, rep) };
  });

  const form = (
    <ActionForm action={saveAdCampaign} submitLabel="Crear campaña" primary>
      <label className={labelCls}>Nombre<input name="name" required maxLength={120} placeholder="Ej: Lanzamiento sets Navidad" className={inputCls} /></label>
      <label className={labelCls}>Dónde
        <select name="platform" defaultValue="meta" className={inputCls}>{Object.entries(PLATFORM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </label>
      <CampaignDates today={today} />
      <label className={labelCls}><span>Presupuesto asignado <span className={helpCls}>(opcional, en dólares)</span></span><input name="budget" inputMode="decimal" placeholder="Ej: 50" className={inputCls} /></label>
      <label className={labelCls}><span>Notas <span className={helpCls}>(opcional)</span></span><input name="notes" maxLength={500} className={inputCls} /></label>
    </ActionForm>
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
      <div className="grid min-w-0 grid-cols-1 gap-6">
        <Card step={1} className="filete-doble p-6!">
          <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Gastado en publicidad</p>
          <p className={`mt-2 font-display leading-none tabular ${totalCents > 0 ? "text-[48px]" : "text-[32px]"}`}><CountUp value={totalCents} format="usd-tag" /></p>
          <p className="mt-2 text-[14px] text-ink-2">{totalCents > 0 ? "Solo lo que registraste como pagado en Gastos, sin porcentajes supuestos." : "Aún no registras pagos. Anota cada cobro de Instagram o Google en Gastos para ver cuánto te cuesta cada campaña."}</p>
          {camps.length > 0 && <Link href="/admin/finanzas/gastos?cat=ads#nuevo-gasto" className={`${btnPrimary} mt-4 w-full sm:w-auto`}><Plus aria-hidden="true" size={16} /> Registrar un pago de publicidad</Link>}
          {looseCents > 0 && <p className={`mt-3 ${helpCls}`}>{usd(looseCents)} registrados sin campaña (cuentan en el total, no en ninguna plataforma).</p>}
        </Card>

        {marginRaw && <MarginAfterAds m={marginRaw as Margin} range={range} step={2} />}

        <Card title="Instagram vs Google" step={2}>
          <div className="grid gap-4 md:grid-cols-2">
            {compare.map(({ p, n, r, rep, m }) => (
              <section key={p} aria-label={PLATFORM[p]} className="min-w-0 rounded-[12px] border border-line p-3">
                <h3 className="flex items-baseline justify-between gap-2 text-[15px] font-semibold"><span>{PLATFORM[p] ?? p}</span><span className={helpCls}>{n} {n === 1 ? "campaña" : "campañas"}</span></h3>
                {n === 0 ? <p className={`mt-2 ${helpCls}`}>Sin campañas todavía. Crea una para medirla aquí.</p> : (
                  <div className="mt-2"><Grid cells={[
                    ["Presupuesto", m.budget === null ? "—" : usd(m.budget)],
                    ["Gasto real", usd(m.spend), "registrado en Gastos"],
                    ["Impresiones", rep.impressions === null ? "—" : nf(rep.impressions), "según la plataforma"],
                    ["Clics", rep.clicks === null ? "—" : nf(rep.clicks), "según la plataforma"],
                    ["Visitas en MAXLO", nf(r.anon_entries), "conteo anónimo"],
                    ["Costo por clic", m.cpc, m.cpcNote],
                    ["Carritos", nf(r.carts), "de visitas con permiso"],
                    ["Ventas atribuidas", nf(r.orders), "con evidencia en MAXLO"],
                    ["Compras que reporta", rep.purchases === null ? "—" : nf(rep.purchases), "según la plataforma"],
                    ["Gasto que reporta", rep.spend === null ? "—" : usd(rep.spend), "no se suma a Gastos"],
                    ["Costo por venta", m.cpa, "CPA"],
                    ["Ingresos", usd(Number(r.revenue_cents)), "netos de descuentos"],
                    ["Retorno", m.roas, "ROAS"],
                    ["Ganancia tras publicidad", usd(m.after), undefined, m.after < 0],
                  ]} narrow /></div>
                )}
              </section>
            ))}
          </div>
          <p className={`mt-3 ${helpCls}`}>Impresiones y clics son lo que tú copias de cada plataforma. Visitas, carritos y ventas los mide MAXLO. Si no coinciden es normal: cada lado cuenta distinto.</p>
        </Card>

        <Card title={camps.length ? `Campañas (${camps.length})` : "Tu primera campaña"} step={3}>
          {camps.length === 0 ? (
            <>
              <p className="mb-4 text-[14px]">Crea una campaña por cada anuncio de Instagram o Google. Al crearla te damos su enlace y los pasos para usarlo.</p>
              <div className="border-t border-line pt-4 lg:hidden">{form}</div>
              <p className={`mt-3 ${helpCls}`}>¿Ya pagaste sin campaña? <Link href="/admin/finanzas/gastos?cat=ads#nuevo-gasto" className="font-semibold text-ink underline underline-offset-4">Regístralo en Gastos</Link>.</p>
            </>
          ) : (
            <ul className="divide-y divide-line">
              {camps.map((c) => {
                const s = by.get(c.id);
                const r = resOf(c);
                const reps = repsOf(c.id);
                const rep = sumReports(reps);
                const m = metrics(c.budget_cents, r, rep);
                const st = status(c, today);
                return (
                  <li key={c.id} className="min-w-0 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold">{c.name}</p>
                        <p className="text-[13px] text-ink-2">{PLATFORM[c.platform] ?? c.platform} · {date(c.starts_on)}{c.ends_on ? ` – ${date(c.ends_on)}` : " · sin fecha de fin"}</p>
                      </div>
                      <div className="flex shrink-0 items-start gap-2">
                        <span className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${st === "Activa" ? "bg-ink text-on-ink" : "border border-line text-ink-2"}`}>{st}</span>
                        {!s?.entries && <ConfirmDelete action={deleteAdCampaign} id={c.id} label={`Eliminar ${c.name}`} question={`¿Eliminar la campaña “${c.name}”? No tiene pagos registrados.`} />}
                      </div>
                    </div>
                    <CampaignLink id={c.id} link={c.utm_campaign ? adLink(SITE, c.platform, c.utm_campaign) : null} create={createCampaignLink} />

                    <h4 className="mt-4 mb-2 text-[13px] font-semibold uppercase tracking-[.1em] text-ink-2">Registrado en MAXLO</h4>
                    <Grid cells={[
                      ["Presupuesto", m.budget === null ? "—" : usd(m.budget), m.budget !== null && m.spend > m.budget ? "superado" : undefined, m.budget !== null && m.spend > m.budget],
                      ["Gasto real", usd(m.spend), s?.entries ? `${s.entries} ${s.entries === 1 ? "pago" : "pagos"}` : "sin pagos"],
                      ["Visitas", nf(r.anon_entries), "conteo anónimo"],
                      ["Carritos", nf(r.carts), "de visitas con permiso"],
                      ["Ventas atribuidas", nf(r.orders), r.orders_by_code ? `${r.orders_by_code} por código` : "con evidencia"],
                      ["Ingresos", usd(Number(r.revenue_cents)), "netos de descuentos"],
                      ["Costo por venta", m.cpa, "CPA"],
                      ["Retorno", m.roas, "ROAS"],
                      ["Ganancia tras publicidad", usd(m.after), "ganancia − gasto", m.after < 0],
                      ["Costo por clic", m.cpc, m.cpcNote],
                    ]} />

                    <h4 className="mt-4 mb-2 text-[13px] font-semibold uppercase tracking-[.1em] text-ink-2">Reportado por {c.platform === "google" ? "Google" : c.platform === "meta" ? "Instagram" : "la plataforma"}</h4>
                    {reps.length === 0 ? <p className={helpCls}>Sin cifras anotadas. Cópialas de la app del anuncio para comparar.</p> : (
                      <>
                        <Grid cells={[
                          ["Impresiones", rep.impressions === null ? "—" : nf(rep.impressions)],
                          ["Alcance", rep.reach === null ? "—" : nf(rep.reach)],
                          ["Clics al enlace", rep.clicks === null ? "—" : nf(rep.clicks)],
                          ["Compras que reporta", rep.purchases === null ? "—" : nf(rep.purchases), "según la plataforma"],
                          ["Gasto que reporta", rep.spend === null ? "—" : usd(rep.spend), "no se suma a Gastos"],
                        ]} />
                      </>
                    )}

                    <div className="mt-2 grid gap-0 sm:grid-cols-2 sm:gap-4">
                      <Disclosure label={`${reps.length ? "Ver o anotar" : "Anotar"} cifras de ${c.platform === "google" ? "Google" : c.platform === "meta" ? "Instagram" : "la plataforma"}`} className="border-t border-line"><div className="pb-2">
                        {reps.length > 0 && (
                          <ul className="mb-3 grid gap-1 text-[13px]">
                            {reps.map((x) => (
                              <li key={x.id} className="flex items-center justify-between gap-2">
                                <span className="min-w-0 text-ink-2">Cifras del {date(x.period_start)} al {date(x.period_end)}{x.notes ? ` · ${x.notes}` : ""}</span>
                                <ConfirmDelete action={deleteAdReport} id={x.id} label={`Borrar las cifras del ${date(x.period_start)} al ${date(x.period_end)}`} question="¿Borrar las cifras de este período? Tus gastos no cambian." />
                              </li>
                            ))}
                          </ul>
                        )}
                        <ReportForm campaignId={c.id} today={today} platform={c.platform} />
                      </div></Disclosure>
                      <Disclosure label="Presupuesto y pagos" className="border-t border-line"><div className="grid gap-3 pb-2">
                        <ActionForm action={setCampaignBudget} submitLabel="Guardar presupuesto">
                          <input type="hidden" name="id" value={c.id} />
                          <label className={labelCls}><span>Presupuesto asignado <span className={helpCls}>(en dólares; vacío = sin presupuesto)</span></span>
                            <input name="budget" inputMode="decimal" defaultValue={c.budget_cents === null ? "" : (c.budget_cents / 100).toFixed(2)} className={inputCls} /></label>
                        </ActionForm>
                        <Link href={`/admin/finanzas/gastos?cat=ads&campaign=${c.id}#nuevo-gasto`} className="press inline-flex min-h-11 items-center gap-1 text-[14px] font-semibold underline underline-offset-4">
                          <Plus aria-hidden="true" size={14} /> Registrar un pago de esta campaña
                        </Link>
                      </div></Disclosure>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {camps.length > 0 && <Disclosure label="Crear otra campaña" className="mt-2 border-t border-line pt-2 lg:hidden"><div className="pt-2">{form}</div></Disclosure>}
        </Card>

        <Card title="Enlaces para redes y anuncios" step={4} collapsible summary="Producto o categoría + Instagram, historias, Marketplace, TikTok, WhatsApp o Google">
          <LinkBuilder site={SITE} campaigns={camps.filter((c) => c.utm_campaign).map((c) => ({ slug: c.utm_campaign!, name: c.name }))}
            destinations={[
              { path: "/", name: "Portada", group: "Tienda" }, { path: "/tienda", name: "Toda la tienda", group: "Tienda" },
              ...cats.filter((c) => !c.autoRule).map((c) => ({ path: `/${c.slug}`, name: c.name, group: "Categorías" })),
              ...prods.map((p) => ({ path: `/${p.categorySlug}/${p.slug}`, name: p.name, group: "Productos" })),
            ]} />
        </Card>

        {camps.length > 0 && (
          <Card title="Cómo usar el enlace en tus anuncios" step={5} collapsible defaultOpen={reports.length === 0} summary="Instagram y Google Ads, paso a paso">
            <h3 className="text-[15px] font-semibold">Instagram</h3>
            <ol className="mt-2 grid gap-2 text-[14px] leading-[1.5]">
              {[
                "Copia el enlace de la campaña de Instagram.",
                "En la app toca «Promocionar» en la publicación, elige «Visitas a tu sitio web» y pega el enlace completo.",
                "Un anuncio ya activo no cambia su enlace: crea una promoción nueva con el enlace de la campaña.",
              ].map((t, i) => <li key={t} className="flex items-start gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-gold/15 text-[13px] font-semibold text-gold-deep">{i + 1}</span><span className="min-w-0 pt-0.5">{t}</span></li>)}
            </ol>
            <h3 className="mt-5 text-[15px] font-semibold">Google Ads</h3>
            <ol className="mt-2 grid gap-2 text-[14px] leading-[1.5]">
              {[
                "Copia el enlace de la campaña de Google. Puedes usarlo como URL final del anuncio, o copiar solo lo que va después del «?» en «Sufijo de URL final» de la campaña.",
                "Deja activado el etiquetado automático de Google Ads: MAXLO reconoce que la visita viene de un anuncio sin guardar el código de Google.",
                "Las visitas desde las fichas gratis de Google Shopping se cuentan aparte, no como Google Ads.",
              ].map((t, i) => <li key={t} className="flex items-start gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-gold/15 text-[13px] font-semibold text-gold-deep">{i + 1}</span><span className="min-w-0 pt-0.5">{t}</span></li>)}
            </ol>
            <p className={`mt-4 ${helpCls}`}>Haz una prueba abriendo el anuncio y revisa en Analítica › Fuentes que aparezca. Cada pago que te cobren regístralo en Gastos eligiendo la campaña. Una venta solo se atribuye con evidencia: código de descuento de la campaña, o visita por su enlace (con permiso de cookies) en los 7 días anteriores; si no hay evidencia, no se asigna.</p>
          </Card>
        )}
      </div>

      <Card title="Crear campaña" step={6} className="max-lg:hidden">{form}</Card>
    </div>
  );
}
