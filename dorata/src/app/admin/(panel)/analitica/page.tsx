import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, CreditCard, Info, Lock, ShieldCheck, ShoppingBag } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { Card, PageHeader } from "@/components/admin/ui";
import { CountUp } from "@/components/admin/CountUp";
import { BarList, BarSeries, type Point } from "@/components/admin/charts";
import { AutoRefresh, ExcludeDevice, PeriodNav, RetryButton } from "@/components/admin/AnalyticsControls";
import { PERIODS, type PeriodKey, addDays, dayLabel, parsePeriod, resolveRange, todayIn } from "@/lib/periods";
import { formatUSD } from "@/lib/money";

export const metadata = { title: "Analítica" };

type Named = { name: string; count: number };
type Data = {
  settings: { abandon_minutes: number; session_minutes: number; retention_days: number; timezone: string; anon_since: string | null; visitor_id_since: string | null };
  live_visitors: number; visitors: number; page_views: number;
  series: { day: string; visitors: number; entries: number; views: number; sales_cents: number; orders: number }[];
  sources: Named[]; devices: Named[]; countries: Named[]; regions: Named[];
  top_pages: { path: string; count: number }[];
  top_products: { product_id: string; name: string | null; count: number }[];
  top_added: { product_id: string; name: string | null; carts: number; units: number }[];
  add_to_cart_events: number;
  carts: { created: number; active_now: number; active_now_value_cents: number; abandoned: number; abandoned_value_cents: number; recoverable: number; converted: number };
  funnel: { sessions: number; viewed_product: number; added_to_cart: number; checkouts: number; orders: number };
  sales: { orders: number; web_orders: number; total_cents: number; average_cents: number };
  measured: { sessions: number; with_visitor_id: number; unique_visitors: number; new_visitors: number; returning_visitors: number;
    avg_seconds: number; paid_sessions: number; campaigns: Named[]; cities: Named[] };
  anon: { entries: number; views: number; product_views: number; live_views_5m: number; paid_entries: number;
    sources: { name: string; count: number }[]; campaigns: Named[]; devices: { name: string; count: number }[]; locales: Named[];
    countries: Named[]; regions: Named[]; cities: Named[]; top_pages: { path: string; count: number }[];
    top_products: { product_id: string; name: string | null; count: number }[] };
};

/** Elige el conteo anónimo si hay datos en el período; si no (períodos anteriores a su inicio), las visitas con permiso. */
function pickBasis<T>(anon: T[], measured: T[], anonHasData: boolean): { rows: T[]; basis: "anon" | "measured" } {
  return anonHasData ? { rows: anon, basis: "anon" } : { rows: measured, basis: "measured" };
}
const BASIS: Record<"anon" | "measured", string> = { anon: "Conteo anónimo · aprox.", measured: "Solo visitas con permiso" };
function Basis({ b }: { b: "anon" | "measured" }) {
  return <span className="rounded-full bg-cream px-2.5 py-1 text-[12px] font-medium text-ink-2">{BASIS[b]}</span>;
}
const duration = (sec: number) => (sec < 60 ? `${sec} s` : `${Math.floor(sec / 60)} min${sec % 60 ? ` ${sec % 60} s` : ""}`);

const SOURCE: Record<string, string> = {
  directo: "Directo", google: "Google", instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook", pinterest: "Pinterest",
  youtube: "YouTube", whatsapp: "WhatsApp", email: "Email", bing: "Bing", otro: "Otros sitios",
};
const DEVICE: Record<string, string> = { mobile: "Celular", desktop: "Computadora", tablet: "Tablet", other: "Otro" };
const VISITS: [string, string] = ["visita", "visitas"];
const regionNames = new Intl.DisplayNames(["es"], { type: "region" });
const countryName = (c: string) => { if (c === "??") return "Sin dato"; try { return regionNames.of(c) ?? c; } catch { return c; } };
const pct = (a: number, b: number) => (b > 0 ? Math.min(100, (a / b) * 100) : 0);
const fmtPct = (v: number) => `${Math.round(v)}%`;
const short = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k` : String(n));

/** Comparación con el período anterior: "↑ 12% vs 13 nov – 19 nov". */
function Delta({ cur, prev, vs, compact }: { cur: number; prev: number | null; vs: string; compact?: boolean }) {
  if (prev === null) return <p className="mt-2 text-[13px] text-ink-2">Comparación no disponible; recarga en un momento</p>;
  if (prev === 0 && cur === 0) return null;
  if (prev === 0) return <p className="mt-2 text-[13px] text-ink-2">Primer período con datos (antes: 0)</p>;
  // Con una base muy chica el porcentaje engaña ("+656%"): se muestra el número anterior y se avisa.
  if (prev < 30 || cur / prev > 3) return <p className="mt-2 text-[13px] text-ink-2"><span className="tabular">Antes {prev.toLocaleString("es-US")}</span> · poca base para comparar</p>;
  const change = Math.round(((cur - prev) / prev) * 100);
  const up = change >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <p className={`mt-2 ${compact ? "text-[13px]" : "text-[15px]"} ${change === 0 ? "text-ink-2" : up ? "text-success" : "text-danger"}`}>
      {change !== 0 && <Icon size={14} aria-hidden="true" className="mr-1 inline align-[-2px]" />}
      <span className="mr-1 font-semibold tabular">{change === 0 ? "Igual" : `${Math.abs(change)}%`}</span>
      <span className="text-ink-2">{compact ? "" : `vs ${vs} `}<span className="whitespace-nowrap tabular">(antes {prev.toLocaleString("es-US")})</span></span>
    </p>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ p?: string; o?: string }> }) {
  const { sb } = await requireAdmin("admin");
  const { key, offset } = parsePeriod((await searchParams).p, (await searchParams).o);
  const { data: tzRow } = await sb.from("store_settings").select("timezone").eq("id", 1).maybeSingle();
  const tz = (tzRow?.timezone as string | undefined) ?? "America/New_York";
  const range = resolveRange(key, offset, tz);
  const prevRange = resolveRange(key, offset + 1, tz);
  // Período en curso: se compara contra el mismo tramo de tiempo del anterior (no una semana a medias contra una completa).
  const elapsed = Math.min(Date.parse(range.toIso), Date.now()) - Date.parse(range.fromIso);
  const prevTo = range.isCurrent ? new Date(Date.parse(prevRange.fromIso) + Math.max(elapsed, 60_000)).toISOString() : prevRange.toIso;
  const [cur, prev, prods, cats] = await Promise.all([
    sb.rpc("admin_analytics", { p_from: range.fromIso, p_to: range.toIso }),
    sb.rpc("admin_analytics", { p_from: prevRange.fromIso, p_to: prevTo }),
    sb.from("product_translations").select("slug,name").eq("locale", "es"),
    sb.from("category_translations").select("slug,name").eq("locale", "es"),
  ]);
  const d = cur.data as Data | null;
  const p = prev.error ? null : (prev.data as Data | null);

  const header = (
    <PageHeader title="Analítica" eyebrow="Tienda en línea" />
  );
  const nav = (children: React.ReactNode) => (
    <PeriodNav options={(Object.keys(PERIODS) as PeriodKey[]).map((k) => ({ key: k, label: PERIODS[k] }))}
      active={key} offset={offset} label={range.label} isCurrent={range.isCurrent}>{children}</PeriodNav>
  );
  if (cur.error || !d) {
    return <>{header}{nav(<Card><p className="text-[14px] text-ink-2">No pudimos cargar los números en este momento. Suele resolverse en unos segundos.</p><RetryButton /></Card>)}</>;
  }

  const productBySlug = new Map((prods.data ?? []).map((r) => [r.slug as string, r.name as string]));
  const catBySlug = new Map((cats.data ?? []).map((r) => [r.slug as string, r.name as string]));
  const pageName = (path: string) => {
    const parts = path.replace(/^\/(es|en)(?=\/|$)/, "").split("/").filter(Boolean);
    if (parts.length === 0) return "Inicio";
    if (parts.length === 1) return catBySlug.get(parts[0]!) ?? `/${parts[0]}`;
    if (parts.length === 2 && catBySlug.has(parts[0]!)) return productBySlug.get(parts[1]!) ?? path;
    return path;
  };

  const vsShort = { hoy: "ayer", "7d": "semana pasada", "30d": "30 días previos", mes: "mes pasado" }[key];
  const a = d.anon;
  const m = d.measured;
  const hasAnon = a.entries > 0 || a.views > 0;
  const anonSince = d.settings.anon_since ? new Date(d.settings.anon_since) : null;
  const sinceLabel = anonSince ? new Intl.DateTimeFormat("es-US", { timeZone: tz, day: "numeric", month: "short", year: "numeric" }).format(anonSince) : null;
  const anonStartsLater = !anonSince || Date.parse(range.fromIso) < anonSince.getTime();
  // Héroe: llegadas del conteo anónimo; en períodos anteriores a su inicio, las visitas con permiso.
  const heroBasis: "anon" | "measured" = hasAnon ? "anon" : "measured";
  const heroValue = heroBasis === "anon" ? a.entries : d.visitors;
  const heroPrev = p ? (heroBasis === "anon" ? p.anon.entries : p.visitors) : null;
  const viewsValue = hasAnon ? a.views : d.page_views;
  const viewsPrev = p ? (hasAnon ? p.anon.views : p.page_views) : null;

  const days = d.series.map((s, i) => ({ ...s, dayObj: addDays(range.first, i), shown: heroBasis === "anon" ? s.entries : s.visitors }));
  const visitorPoints: Point[] = days.map((s) => ({
    label: dayLabel(s.dayObj, true), short: String(s.dayObj.d), value: s.shown, compact: short(s.shown),
    display: `${s.shown} ${s.shown === 1 ? "visita" : "visitas"}`,
  }));
  const salesPoints: Point[] = days.map((s) => ({
    label: dayLabel(s.dayObj, true), short: String(s.dayObj.d), value: s.sales_cents, compact: short(Math.round(s.sales_cents / 100)),
    display: `${formatUSD(s.sales_cents)} · ${s.orders} ${s.orders === 1 ? "pedido" : "pedidos"}`,
  }));
  const f = d.funnel;
  const funnel = [
    { name: "Visitas con permiso", value: f.sessions },
    { name: "Vieron un producto", value: f.viewed_product },
    { name: "Agregaron al carrito", value: f.added_to_cart },
    { name: "Iniciaron el pago", value: f.checkouts },
    { name: "Compraron", value: f.orders },
  ];
  const today = todayIn(tz);
  const maxDay = Math.max(0, ...days.map((x) => x.shown));
  const tops = days.filter((x) => x.shown === maxDay && maxDay > 0);
  const doneDays = days.filter((x) => !(range.isCurrent && x.dayObj.y === today.y && x.dayObj.m === today.m && x.dayObj.d >= today.d)); // días ya terminados
  const avgPerDay = doneDays.length ? Math.round(doneDays.reduce((n, x) => n + x.shown, 0) / doneDays.length) : 0;
  const MODE_LABEL: Record<string, string> = { coming_soon: "Próximamente", catalog: "Catálogo", live: "Venta activa", maintenance: "Mantenimiento" };
  const { data: modeRow } = await sb.from("store_settings").select("store_mode").eq("id", 1).maybeSingle();
  const storeMode = MODE_LABEL[(modeRow?.store_mode as string) ?? ""] ?? "—";
  const isEmpty = !hasAnon && d.visitors === 0 && d.page_views === 0 && d.carts.created === 0 && d.carts.active_now === 0 && d.sales.orders === 0 && (p?.visitors ?? 0) === 0 && (p?.anon.entries ?? 0) === 0;
  const hasSales = d.sales.orders > 0 || (p?.sales.orders ?? 0) > 0;
  const updated = new Intl.DateTimeFormat("es-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date());

  const sources = pickBasis(a.sources, d.sources, hasAnon);
  const devices = pickBasis(a.devices, d.devices, hasAnon);
  const countries = pickBasis(a.countries, d.countries, hasAnon);
  const regions = pickBasis(a.regions, d.regions, hasAnon);
  const cities = pickBasis(a.cities, m.cities, hasAnon);
  const campaigns = pickBasis(a.campaigns, m.campaigns, hasAnon);
  const pages = pickBasis(a.top_pages, d.top_pages, hasAnon);
  const products = pickBasis(a.top_products, d.top_products, hasAnon);
  const paidValue = hasAnon ? a.paid_entries : m.paid_sessions;
  const totalForPaid = hasAnon ? a.entries : m.sessions;
  const convAnon = a.entries > 0 ? (d.sales.web_orders / a.entries) * 100 : null;
  const convMeasured = m.sessions > 0 ? (d.sales.web_orders / m.sessions) * 100 : null;
  const pctLabel = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("es-US", { maximumFractionDigits: 1 })}%`);
  const regionRows = (rows: Named[]) => rows.map((s) => {
    const [c, r] = s.name.split(" · ");
    return { name: r ?? s.name, hint: c && c !== "US" ? countryName(c) : undefined, value: s.count };
  });
  const cityRows = (rows: Named[]) => rows.map((s) => {
    const [city, where] = s.name.split(" · ");
    return { name: city ?? s.name, hint: where && /^[A-Z]{2}$/.test(where) ? countryName(where) : where, value: s.count };
  });

  return (
    <>
      {header}
      {nav(isEmpty ? (
        <section className="rise filete-doble rounded-[4px] border border-line bg-surface p-6 md:p-8">
          <div className="max-w-xl">
            <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Visitas</p>
            <h2 className="mt-2 font-display text-h2">Todavía no hay visitas que mostrar</h2>
            <p className="mt-3 text-[15px] leading-[1.55] text-ink-2">
              Las visitas se cuentan cuando la tienda está en <strong className="text-ink">Catálogo</strong> o <strong className="text-ink">Venta activa</strong>.
              Hoy la tienda está en <strong className="text-ink">{storeMode}</strong>.
            </p>
            <Link href="/admin/configuracion" className="press mt-5 inline-flex h-11 items-center rounded-[8px] btn-primary px-5 text-[14px] font-semibold">Ver estado de la tienda</Link>
          </div>
          <div className="mt-8 border-t border-line pt-6">
            <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Cuando lleguen visitas verás aquí</p>
            <ul className="mt-3 grid gap-3 text-[15px] sm:grid-cols-2">
              {[
                ["Visitas por día", "con la comparación contra el período anterior"],
                ["De dónde llegan", "Instagram, TikTok, Google, WhatsApp, directo o tu campaña"],
                ["Camino a la compra", "quién ve una pieza, la agrega y compra"],
                ["Carritos abandonados", `y su valor (abandonado tras ${d.settings.abandon_minutes} min sin actividad)`],
                ["Piezas más vistas", "y las más agregadas al carrito"],
                ["Celular o computadora", "y país, estado y ciudad aproximados, sin datos personales"],
              ].map(([t, sub]) => (
                <li key={t} className="flex gap-3">
                  <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-gold-deep" />
                  <span><strong className="font-semibold">{t}</strong> <span className="text-ink-2">{sub}</span></span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2 lg:items-start">
          {/* Héroe: visitas del período + tendencia diaria */}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:col-span-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <section className="rise filete-doble rounded-[4px] border border-line bg-surface p-6 lg:self-start">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Visitas</h2>
                  <Basis b={heroBasis} />
                </div>
                <p className="mt-2 font-display text-[48px] leading-none tracking-[-0.02em] lg:text-[56px]"><CountUp value={heroValue} format="int" /></p>
                <Delta cur={heroValue} prev={heroPrev} vs={vsShort} />
              </div>
              {range.isCurrent && (
                <div className="grid gap-1 text-[13px] text-ink-2">
                  <p className="flex items-center gap-2">
                    <AutoRefresh />
                    <span aria-hidden="true" className={`size-2 rounded-full ${d.live_visitors > 0 || a.live_views_5m > 0 ? "animate-pulse bg-success motion-reduce:animate-none" : "bg-ink-3"}`} />
                    <span>Ahora · actualizado {updated}</span>
                  </p>
                  <p className="tabular"><strong className="font-semibold text-ink">{a.live_views_5m}</strong> {a.live_views_5m === 1 ? "página vista" : "páginas vistas"} en 5 min <span className="text-ink-3">(anónimo)</span></p>
                  <p className="tabular"><strong className="font-semibold text-ink">{d.live_visitors}</strong> {d.live_visitors === 1 ? "persona activa" : "personas activas"} con permiso</p>
                </div>
              )}
            </div>
            {key !== "hoy" && heroValue > 0 && (
              <p className="mt-4 text-[13px] text-ink-2">Promedio <strong className="font-semibold text-ink tabular">{avgPerDay}</strong> por día · {(viewsValue / Math.max(1, heroValue)).toLocaleString("es-US", { maximumFractionDigits: 1 })} páginas por visita</p>
            )}
            {key !== "hoy" && (
              <div className="mt-6">
                <BarSeries points={visitorPoints} todayIndex={range.isCurrent ? days.findIndex((x) => x.dayObj.y === today.y && x.dayObj.m === today.m && x.dayObj.d === today.d) : undefined} ariaLabel="Visitas por día" empty="Todavía no hay visitas registradas en este período." />
              </div>
            )}
            <p className="mt-4 flex items-start gap-2 border-t border-line pt-3 text-[13px] text-ink-2">
              <Info size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
              <span>
                {heroBasis === "anon"
                  ? "Llegadas a la tienda contadas sin cookies: es una cifra aproximada (una persona que vuelve o recarga puede contarse más de una vez)."
                  : "Este período solo tiene visitas medidas con permiso de cookies."}
                {sinceLabel && anonStartsLater ? ` El conteo anónimo empezó el ${sinceLabel}.` : ""}
              </span>
            </p>
          </section>

          {/* Indicadores del período, con comparación */}
          <section aria-label="Resumen del período" className="grid grid-cols-2 content-start gap-3 lg:grid-cols-1 lg:grid-rows-[auto_auto_1fr] lg:content-stretch">
            <div className="rise rise-1 rounded-[4px] border border-line bg-surface p-4">
              <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Páginas vistas</p>
              <p className="mt-2 font-display text-[28px] leading-none"><CountUp value={viewsValue} format="int" /></p>
              <Delta compact cur={viewsValue} prev={viewsPrev} vs={vsShort} />
            </div>
            <div className="rise rise-2 rounded-[4px] border border-line bg-surface p-4">
              <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Mejor día</p>
              <p className="mt-2 truncate font-display text-[28px] leading-none">{tops.length === 0 ? "—" : dayLabel(tops[tops.length - 1]!.dayObj)}</p>
              <p className="mt-2 text-[13px] text-ink-2">{tops.length === 0 ? "Sin visitas todavía" : `${maxDay} ${maxDay === 1 ? "visita" : "visitas"}${tops.length > 1 ? ` · empatado con ${tops.length - 1} ${tops.length === 2 ? "día" : "días"} más` : ""}`}</p>
            </div>
            {hasSales ? (
              <div className="rise rise-3 col-span-2 lg:col-span-1 rounded-[4px] border border-line bg-surface p-4">
                <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Ventas</p>
                <p className="mt-2 font-display text-[28px] leading-none"><CountUp value={d.sales.total_cents} format="usd" /></p>
                <p className="mt-2 text-[13px] text-ink-2 tabular">{d.sales.orders} {d.sales.orders === 1 ? "pedido pagado" : "pedidos pagados"} ({d.sales.web_orders} en la web) · ticket promedio {formatUSD(d.sales.average_cents)}</p>
              </div>
            ) : (
              <div className="rise rise-3 col-span-2 rounded-[4px] border border-line bg-surface p-4 lg:col-span-1">
                <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Quedó en carritos</p>
                <p className="mt-2 font-display text-[28px] leading-none"><CountUp value={d.carts.abandoned_value_cents} format="usd" /></p>
                <p className="mt-2 text-[13px] text-ink-2">{d.carts.abandoned} {d.carts.abandoned === 1 ? "carrito abandonado" : "carritos abandonados"} en el período</p>
                <p className="mt-4 flex items-start gap-2 border-t border-line pt-3 text-[13px] text-ink-2">
                  <CreditCard size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-gold-deep" />
                  <span>Todavía no hay pedidos pagados en este período.</span>
                </p>
              </div>
            )}
          </section>
          </div>

          {/* Medido con permiso: lo único que permite saber personas únicas, recurrentes y permanencia */}
          <Card heading="title" title="Medido con permiso" step={2} className="lg:col-span-2" aside={<span className="flex items-center gap-1.5 text-[13px] text-ink-2"><ShieldCheck size={14} aria-hidden="true" />quienes aceptaron estadísticas</span>}>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { t: "Sesiones", v: m.sessions, s: m.sessions === 1 ? "visita medida" : "visitas medidas" },
                { t: "Visitantes únicos", v: m.unique_visitors, s: m.with_visitor_id < m.sessions ? `de ${m.with_visitor_id} sesiones con identificador` : "personas distintas" },
                { t: "Nuevos · recurrentes", v: null, txt: `${m.new_visitors} · ${m.returning_visitors}`, s: "visitantes en el período" },
                { t: "Permanencia", v: null, txt: m.sessions > 0 ? duration(m.avg_seconds) : "—", s: "promedio por sesión, aprox." },
              ].map((c) => (
                <div key={c.t} className="min-w-0 rounded-[4px] bg-ivory p-3">
                  <dt className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">{c.t}</dt>
                  <dd className="mt-2 text-[20px] font-semibold leading-none tabular">{c.v === null ? c.txt : <CountUp value={c.v} />}</dd>
                  <dd className="mt-1 text-[13px] text-ink-2">{c.s}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-[13px] text-ink-2">
              {hasAnon && a.entries > 0
                ? <>Con permiso se midió <strong className="font-semibold text-ink tabular">{pctLabel(Math.min(100, (m.sessions / a.entries) * 100))}</strong> de las llegadas del conteo anónimo. Únicos y recurrentes solo existen para quienes aceptaron; no se estiman para el resto.</>
                : "Únicos y recurrentes solo se pueden saber de quienes aceptaron las estadísticas; no se estiman para el resto."}
              {" "}La permanencia cuenta hasta el último minuto con la pestaña abierta.
            </p>
          </Card>

          {hasSales && key !== "hoy" && (
            <Card heading="title" title="Ventas por día" step={2} className="lg:col-span-2">
              <BarSeries points={salesPoints} ariaLabel="Ventas por día" empty="Sin ventas en este período." />
            </Card>
          )}

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <Card heading="title" title="Conversión" step={2}>
            <dl className="grid grid-cols-2 gap-3">
              <div className="min-w-0 rounded-[4px] bg-ivory p-3">
                <dt className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Sobre visitas</dt>
                <dd className="mt-2 text-[20px] font-semibold leading-none tabular">{pctLabel(convAnon)}</dd>
                <dd className="mt-1 text-[13px] text-ink-2 tabular">{d.sales.web_orders} compras web ÷ {a.entries} llegadas (anónimo)</dd>
              </div>
              <div className="min-w-0 rounded-[4px] bg-ivory p-3">
                <dt className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Con permiso</dt>
                <dd className="mt-2 text-[20px] font-semibold leading-none tabular">{pctLabel(convMeasured)}</dd>
                <dd className="mt-1 text-[13px] text-ink-2 tabular">{d.sales.web_orders} compras web ÷ {m.sessions} sesiones medidas</dd>
              </div>
            </dl>
            <p className="mt-3 text-[13px] text-ink-2">Solo cuenta pedidos pagados hechos en la web; las ventas por WhatsApp o en persona no entran en la tasa.</p>
          </Card>

          <Card heading="title" title="Camino a la compra" step={2} aside={<Basis b="measured" />}>
            <ol className="grid gap-3">
              {(f.checkouts === 0 && f.orders === 0 ? funnel.slice(0, 3) : funnel).map((s, i) => {
                // Pasos 1-3: base = visitas con permiso. Pagos y compras cuentan a TODAS las clientas web,
                // así que no se dividen entre las visitas con permiso (daría más de 100 %).
                const share = i < 3 ? pct(s.value, f.sessions) : i === 4 ? pct(s.value, f.checkouts) : 100;
                return (
                  <li key={s.name} className={`grid gap-1 ${i === 3 ? "mt-2 border-t border-line pt-3" : ""}`}>
                    {i === 3 && <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Todas las clientas web</p>}
                    <div className="flex items-baseline justify-between gap-3 text-[15px]">
                      <span className="min-w-0 truncate">{s.name}</span>
                      <span className="shrink-0 tabular text-ink-2"><strong className="font-semibold text-ink">{s.value.toLocaleString("es-US")}</strong>{i < 3 ? ` · ${fmtPct(share)}` : i === 4 && f.checkouts > 0 ? ` · ${fmtPct(share)} de los pagos` : ""}</span>
                    </div>
                    <div className="h-2 rounded-[2px] bg-cream" aria-hidden="true">
                      <div className={`grow-x h-2 rounded-[2px] bg-ink-3/45`} style={{ width: `${s.value > 0 ? Math.max(2, share) : 0}%`, ["--i" as string]: i }} />
                    </div>
                  </li>
                );
              })}
            </ol>
            <p className="mt-3 text-[13px] text-ink-2">Los tres primeros pasos son de quienes aceptaron estadísticas (% sobre sus visitas). Pagos y compras incluyen a todas las clientas de la web; las ventas por WhatsApp o en persona no entran.</p>
          </Card>

          <Card heading="title" title="Orgánico y pagado" step={3} aside={<Basis b={hasAnon ? "anon" : "measured"} />}>
            <BarList rows={[
              { name: "Pagado (enlace con campaña)", value: paidValue },
              { name: "Orgánico, directo y otros", value: Math.max(0, totalForPaid - paidValue) },
            ].filter((r) => totalForPaid > 0)} unit={VISITS} empty="Sin visitas todavía." />
            <p className="mt-3 text-[13px] text-ink-2">Una visita cuenta como pagada solo si el enlace del anuncio lleva <span className="font-mono text-[12px]">utm_medium=paid</span>. Sin ese dato, un anuncio de Instagram se ve como «Instagram» orgánico.</p>
            {campaigns.rows.length > 0 && (
              <div className="mt-5 border-t border-line pt-4">
                <h3 className="mb-3 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Campañas</h3>
                <BarList rows={campaigns.rows.map((c) => ({ name: c.name, value: c.count }))} unit={VISITS} empty="" />
                <Link href="/admin/finanzas/publicidad" className="-my-3 mt-1 inline-block py-3 text-[13px] underline underline-offset-2">Ver inversión y resultados por campaña</Link>
              </div>
            )}
          </Card>

          <Card heading="title" title="De dónde llegan" step={3} aside={<Basis b={sources.basis} />}>
            <BarList rows={sources.rows.map((s) => ({ name: SOURCE[s.name] ?? s.name, value: s.count }))} unit={VISITS} empty="Sin visitas todavía. Aquí verás si llegan por Instagram, TikTok, Google o directo." />
          </Card>
          <Card heading="title" title="Dispositivos" step={3} aside={<Basis b={devices.basis} />}>
            <BarList rows={devices.rows.map((s) => ({ name: DEVICE[s.name] ?? s.name, value: s.count }))} unit={VISITS} empty="Sin visitas todavía." />
          </Card>

          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <Card heading="title" title="Carritos y pagos" step={2}>
            <dl className="grid grid-cols-2 gap-3">
              {[
                { t: "Carritos iniciados", v: d.carts.created, s: "en el período" },
                { t: "Abandonados", v: d.carts.abandoned, s: formatUSD(d.carts.abandoned_value_cents) },
                range.isCurrent
                  ? { t: "Activos ahora", v: d.carts.active_now, s: formatUSD(d.carts.active_now_value_cents) }
                  : { t: "Convertidos", v: d.carts.converted, s: "terminaron en compra" },
                { t: "Recuperables", v: d.carts.recoverable, s: "con email y permiso" },
                { t: "Pagos iniciados", v: f.checkouts, s: "llegaron al pago" },
                { t: "Compras", v: d.sales.orders, s: `${d.sales.web_orders} en la web` },
              ].map((c) => (
                <div key={c.t} className="min-w-0 rounded-[4px] bg-ivory p-3">
                  <dt className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">{c.t}</dt>
                  <dd className="mt-2 text-[20px] font-semibold leading-none tabular"><CountUp value={c.v} /></dd>
                  <dd className="mt-1 text-[13px] text-ink-2 tabular">{c.s}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 flex items-center gap-2 text-[13px] text-ink-2">
              <ShoppingBag size={16} aria-hidden="true" className="shrink-0 text-gold-deep" />
              <span>Abandonado tras <strong>{d.settings.abandon_minutes} min</strong> sin actividad · <Link href="/admin/configuracion#analitica" className="-my-3 inline-block px-1 py-3 underline underline-offset-2">Cambiar</Link></span>
            </p>
            <p className="mt-2 text-[13px] text-ink-2">Cuenta los carritos de todas las clientas, también de quienes rechazaron las cookies. Las pruebas del equipo no se cuentan.</p>
          </Card>

          <Card heading="title" title="Ubicación aproximada" step={3} collapsible summary={countries.rows[0] ? `${countryName(countries.rows[0].name)} · ${countries.rows[0].count} ${countries.rows[0].count === 1 ? "visita" : "visitas"}` : "Sin visitas todavía"}>
            <div className="mb-3"><Basis b={countries.basis} /></div>
            <BarList rows={countries.rows.map((s) => ({ name: countryName(s.name), value: s.count }))} unit={VISITS} empty="Sin visitas todavía. El país, el estado y la ciudad salen de la red, sin guardar direcciones IP." />
            {regions.rows.length > 0 && (
              <div className="mt-6 border-t border-line pt-4">
                <h3 className="mb-3 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Estados</h3>
                <BarList rows={regionRows(regions.rows)} unit={VISITS} empty="" />
              </div>
            )}
            {cities.rows.length > 0 && (
              <div className="mt-6 border-t border-line pt-4">
                <h3 className="mb-3 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Ciudades</h3>
                <BarList rows={cityRows(cities.rows)} unit={VISITS} empty="" />
                <p className="mt-2 text-[13px] text-ink-2">La ciudad es aproximada: a veces sale la de la antena o el proveedor de internet.</p>
              </div>
            )}
          </Card>

          <Card heading="title" title="Páginas más vistas" step={4} collapsible summary={pages.rows[0] ? `${pageName(pages.rows[0].path)} · ${pages.rows[0].count} ${pages.rows[0].count === 1 ? "vista" : "vistas"}` : "Sin páginas vistas"}>
            <div className="mb-3"><Basis b={pages.basis} /></div>
            <BarList rows={pages.rows.map((x) => ({ name: pageName(x.path), value: x.count }))} unit={["vista", "vistas"]} empty="Sin páginas vistas en este período." />
          </Card>

          <Card heading="title" title="Productos" step={4} collapsible summary={products.rows[0] ? `${products.rows[0].name ?? "Producto"} · ${products.rows[0].count} ${products.rows[0].count === 1 ? "visita" : "visitas"}` : "Sin fichas abiertas todavía"}>
            <div className="mb-3 flex flex-wrap items-center gap-2"><h3 className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Más visitados</h3><Basis b={products.basis} /></div>
            <BarList rows={products.rows.map((x) => ({ name: x.name ?? "Producto sin nombre", value: x.count }))} unit={["visita", "visitas"]} empty="Nadie ha abierto una ficha de producto en este período." />
            <div className="mt-6 border-t border-line pt-4">
              <h3 className="mb-3 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Más agregados al carrito</h3>
              <BarList rows={d.top_added.map((x) => ({ name: x.name ?? "Producto sin nombre", value: x.carts, hint: `${x.units} ${x.units === 1 ? "unidad" : "unidades"}` }))} unit={["carrito", "carritos"]} empty="Aún no se ha agregado nada al carrito en este período." />
            </div>
          </Card>
          </div>
        </div>
      ))}

      <div className="mt-6 grid gap-3">
        <ExcludeDevice />
        <p className="flex gap-2 text-[13px] text-ink-2">
          <Lock size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>Sin IP ni nombres. El conteo anónimo suma totales por hora sin cookies ni identificadores (se apaga con «No rastrear»). Lo medido con permiso guarda el detalle {d.settings.retention_days} días. Las pruebas del equipo (campaña <span className="font-mono text-[12px]">prueba-qa</span>) no se cuentan.</span>
        </p>
      </div>
    </>
  );
}
