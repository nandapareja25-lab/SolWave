import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Info, Lock } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { Card, PageHeader } from "@/components/admin/ui";
import { CountUp } from "@/components/admin/CountUp";
import { AnalyticsTabs } from "@/components/admin/live/AnalyticsTabs";
import { BarList, BarSeries, type Point } from "@/components/admin/charts";
import { AutoRefresh, ExcludeDevice, PeriodNav, RetryButton } from "@/components/admin/AnalyticsControls";
import { type PeriodKey, type Range, addDays, dayLabel, parsePeriod, resolveCustom, resolveRange, todayIn } from "@/lib/periods";
import { formatUSD } from "@/lib/money";
import { channelRows } from "@/lib/channels";

export const metadata = { title: "Analítica" };

type Named = { name: string; count: number };
type Channel = { source: string; medium: string; count: number };
type Data = {
  settings: { abandon_minutes: number; session_minutes: number; retention_days: number; timezone: string; anon_since: string | null; visitor_id_since: string | null };
  live_visitors: number; visitors: number; page_views: number;
  series: { day: string; visitors: number; entries: number; views: number; sales_cents: number; orders: number }[];
  sources: Named[]; devices: Named[]; countries: Named[]; regions: Named[];
  top_pages: { path: string; count: number }[];
  top_products: { product_id: string; name: string | null; count: number }[];
  top_added: { product_id: string; name: string | null; carts: number; units: number }[];
  carts: { created: number; active_now: number; active_now_value_cents: number; abandoned: number; abandoned_value_cents: number; recoverable: number; converted: number };
  funnel: { sessions: number; viewed_product: number; added_to_cart: number; checkouts: number; orders: number };
  sales: { orders: number; web_orders: number; total_cents: number; average_cents: number };
  measured: { sessions: number; with_visitor_id: number; unique_visitors: number; new_visitors: number; returning_visitors: number;
    avg_seconds: number; paid_sessions: number; campaigns: Named[]; cities: Named[] };
  anon: { entries: number; views: number; product_views: number; live_views_5m: number; paid_entries: number;
    sources: Named[]; campaigns: Named[]; devices: Named[]; locales: Named[];
    countries: Named[]; regions: Named[]; cities: Named[]; top_pages: { path: string; count: number }[];
    top_products: { product_id: string; name: string | null; count: number }[] };
};
type Extra = {
  online_total_cents: number; online_orders: number; all_total_cents: number; all_orders: number;
  measured_orders: number; checkouts_paid: number; ad_spend_cents: number; ad_campaigns_active: number;
  anon_channels: Channel[]; measured_channels: Channel[];
};

type FunnelGroup = { product: number; cart: number; checkout: number };
type Funnel = {
  anon: FunnelGroup & { entries: number; steps_since: string | null };
  measured: FunnelGroup & { sessions: number; checkout_since: string | null };
  web_orders: number;
};
const STAGES = ["Llegaron a la tienda", "Vieron un producto", "Agregaron al carrito", "Iniciaron el pago", "Compraron"] as const;

const BASIS = { anon: "Conteo anónimo · aprox.", measured: "Solo visitas con permiso" } as const;
function Basis({ b }: { b: keyof typeof BASIS }) {
  return <span className="inline-block rounded-[10px] bg-cream px-2.5 py-1 text-[12px] font-medium leading-snug text-ink-2">{BASIS[b]}</span>;
}
const DEVICE: Record<string, string> = { mobile: "Celular", desktop: "Computadora", tablet: "Tablet", other: "Otro" };
const VISITS: [string, string] = ["visita", "visitas"];
const regionNames = new Intl.DisplayNames(["es"], { type: "region" });
const countryName = (c: string) => { if (c === "??" || !c) return "Sin dato"; try { return regionNames.of(c) ?? c; } catch { return c; } };
const pct = (a: number, b: number) => (b > 0 ? Math.min(100, (a / b) * 100) : 0);
const pctLabel = (a: number, b: number) => (b > 0 ? `${((a / b) * 100).toLocaleString("es-US", { maximumFractionDigits: 1 })}%` : "—");
const short = (n: number) => (n >= 1000 ? `${(n / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k` : String(n));
const duration = (sec: number) => (sec < 60 ? `${sec} s` : `${Math.floor(sec / 60)} min${sec % 60 ? ` ${sec % 60} s` : ""}`);
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("es-US")} ${n === 1 ? one : many}`;

/** Comparación con el período anterior. Con poca base muestra el número anterior en vez de un % engañoso. */
function Delta({ cur, prev, vs }: { cur: number; prev: number | null; vs: string }) {
  if (prev === null || (prev === 0 && cur === 0)) return null;
  if (prev === 0) return <p className="mt-1 text-[13px] text-ink-2">{vs}: 0</p>;
  if (prev < 30 || cur / prev > 3) return <p className="mt-1 text-[13px] text-ink-2 tabular">{vs}: {prev.toLocaleString("es-US")}</p>;
  const change = Math.round(((cur - prev) / prev) * 100);
  const Icon = change >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <p className={`mt-1 text-[13px] ${change === 0 ? "text-ink-2" : change > 0 ? "text-success" : "text-danger"}`}>
      {change !== 0 && <Icon size={13} aria-hidden="true" className="mr-0.5 inline align-[-2px]" />}
      <span className="font-semibold tabular">{change === 0 ? "Igual" : `${Math.abs(change)}%`}</span> <span className="text-ink-2">vs período anterior</span>
    </p>
  );
}

function Kpi({ title, value, sub, tag, i }: { title: string; value: React.ReactNode; sub?: React.ReactNode; tag?: React.ReactNode; i: number }) {
  return (
    <div className={`rise rise-${Math.min(i, 5)} min-w-0 rounded-[12px] border border-line bg-surface p-4`}>
      <p className="text-[12px] font-semibold uppercase tracking-[.12em] text-ink-2">{title}</p>
      <p className="mt-2 font-display text-[28px] leading-none tabular">{value}</p>
      {tag && <div className="mt-2">{tag}</div>}
      {sub && <div className="mt-1 text-[13px] leading-snug text-ink-2">{sub}</div>}
    </div>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<{ p?: string; o?: string; d1?: string; d2?: string }> }) {
  const { sb } = await requireAdmin("admin");
  const sp = await searchParams;
  const { data: tzRow } = await sb.from("store_settings").select("timezone,store_mode").eq("id", 1).maybeSingle();
  const tz = (tzRow?.timezone as string | undefined) ?? "America/New_York";
  const t = todayIn(tz);
  const todayIso = `${t.y}-${String(t.m).padStart(2, "0")}-${String(t.d).padStart(2, "0")}`;

  // Período: Hoy, Ayer, 7 días, 30 días o fechas elegidas.
  const { key, offset } = parsePeriod(sp.p, sp.o);
  const custom = key === "rango" && sp.d1 && sp.d2 ? { d1: sp.d1, d2: sp.d2 } : null;
  let range: Range = resolveRange(key === "rango" ? "7d" : key, offset, tz);
  let prevRange: Range = resolveRange(key === "rango" ? "7d" : key, offset + 1, tz);
  if (custom) {
    const r = resolveCustom(custom.d1, custom.d2, offset, tz);
    const pr = resolveCustom(custom.d1, custom.d2, offset + 1, tz);
    if (r && pr) { range = r; prevRange = pr; }
  }
  const activeKey: PeriodKey = custom && range.key === "rango" ? "rango" : key === "rango" ? "7d" : key;
  // Período en curso: se compara contra el mismo tramo del anterior (no un día a medias contra uno completo).
  const elapsed = Math.min(Date.parse(range.toIso), Date.now()) - Date.parse(range.fromIso);
  const prevTo = range.isCurrent ? new Date(Date.parse(prevRange.fromIso) + Math.max(elapsed, 60_000)).toISOString() : prevRange.toIso;

  const vsLabel = `Antes (${prevRange.label})`;
  const [cur, prev, ext, prevExt, prods, cats, fun, prevFun] = await Promise.all([
    sb.rpc("admin_analytics", { p_from: range.fromIso, p_to: range.toIso }),
    sb.rpc("admin_analytics", { p_from: prevRange.fromIso, p_to: prevTo }),
    sb.rpc("admin_analytics_extra", { p_from: range.fromIso, p_to: range.toIso }),
    sb.rpc("admin_analytics_extra", { p_from: prevRange.fromIso, p_to: prevTo }),
    sb.from("product_translations").select("slug,name").eq("locale", "es"),
    sb.from("category_translations").select("slug,name").eq("locale", "es"),
    sb.rpc("admin_funnel", { p_from: range.fromIso, p_to: range.toIso }),
    sb.rpc("admin_funnel", { p_from: prevRange.fromIso, p_to: prevTo }),
  ]);
  const fn = fun.error ? null : (fun.data as Funnel | null);
  const pfn = prevFun.error ? null : (prevFun.data as Funnel | null);
  const d = cur.data as Data | null;
  const x = ext.data as Extra | null;
  const p = prev.error ? null : (prev.data as Data | null);
  const px = prevExt.error ? null : (prevExt.data as Extra | null);

  const header = <><PageHeader title="Analítica" eyebrow="Tienda en línea" /><AnalyticsTabs active="history" /></>;
  const nav = (children: React.ReactNode) => (
    <PeriodNav options={[{ key: "hoy", label: "Hoy" }, { key: "ayer", label: "Ayer" }, { key: "7d", label: "7 días" }, { key: "30d", label: "30 días" }]}
      active={activeKey} offset={offset} label={range.label} isCurrent={range.isCurrent} custom={custom} today={todayIso}>{children}</PeriodNav>
  );
  if (cur.error || ext.error || !d || !x) {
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

  const a = d.anon;
  const m = d.measured;
  // Una sola base por cifra: el conteo anónimo si existe en el período; si no, las visitas con permiso. Nunca se suman.
  const hasAnon = a.entries > 0 || a.views > 0;
  const basis: "anon" | "measured" = hasAnon ? "anon" : "measured";
  const visits = hasAnon ? a.entries : m.sessions;
  const visitsPrev = p ? (hasAnon ? p.anon.entries : p.measured.sessions) : null;
  const views = hasAnon ? a.views : d.page_views;
  const anonSince = d.settings.anon_since ? new Date(d.settings.anon_since) : null;
  const sinceLabel = anonSince ? new Intl.DateTimeFormat("es-US", { timeZone: tz, day: "numeric", month: "short", year: "numeric" }).format(anonSince) : null;

  const days = d.series.map((s, i) => ({ ...s, dayObj: addDays(range.first, i), shown: hasAnon ? s.entries : s.visitors }));
  const todayIdx = range.isCurrent ? days.findIndex((s) => s.dayObj.y === t.y && s.dayObj.m === t.m && s.dayObj.d === t.d) : -1;
  const visitPoints: Point[] = days.map((s) => ({
    label: dayLabel(s.dayObj, true), short: String(s.dayObj.d), value: s.shown, compact: short(s.shown), display: plural(s.shown, "visita", "visitas"),
  }));
  const salesPoints: Point[] = days.map((s) => ({
    label: dayLabel(s.dayObj, true), short: String(s.dayObj.d), value: s.sales_cents, compact: short(Math.round(s.sales_cents / 100)),
    display: `${formatUSD(s.sales_cents)} · ${plural(s.orders, "pedido", "pedidos")} (todos los canales)`,
  }));

  const pick = <T,>(anon: T[], measured: T[]) => (hasAnon ? anon : measured);
  const channels = channelRows(pick(x.anon_channels, x.measured_channels));
  const paidVisits = channels.filter((c) => c.group === "pagado").reduce((n, c) => n + c.value, 0);
  const shoppingVisits = channels.filter((c) => c.group === "shopping").reduce((n, c) => n + c.value, 0);
  const campaigns = pick(a.campaigns, m.campaigns);
  const products = pick(a.top_products, d.top_products);
  const pages = pick(a.top_pages, d.top_pages);
  const devices = pick(a.devices, d.devices);
  const countries = pick(a.countries, d.countries);
  const regions = pick(a.regions, d.regions);
  const cities = pick(a.cities, m.cities);
  const updated = new Intl.DateTimeFormat("es-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date());
  const isEmpty = !hasAnon && m.sessions === 0 && d.carts.created === 0 && x.all_orders === 0 && (p?.anon.entries ?? 0) === 0 && (p?.measured.sessions ?? 0) === 0;

  const f = d.funnel;
  // Embudo de 5 etapas en dos grupos que nunca se mezclan: cada % es sobre la primera etapa DEL MISMO grupo.
  const groups = fn ? [
    { key: "anon" as const, title: "Todas las visitas", basis: "anon" as const,
      values: [fn.anon.entries, fn.anon.product, fn.anon.cart, fn.anon.checkout, x.online_orders],
      prev: pfn && px ? [pfn.anon.entries, pfn.anon.product, pfn.anon.cart, pfn.anon.checkout, px.online_orders] : null,
      since: fn.anon.steps_since },
    { key: "measured" as const, title: "Visitas con permiso", basis: "measured" as const,
      values: [fn.measured.sessions, fn.measured.product, fn.measured.cart, fn.measured.checkout, x.measured_orders],
      prev: pfn && px ? [pfn.measured.sessions, pfn.measured.product, pfn.measured.cart, pfn.measured.checkout, px.measured_orders] : null,
      since: fn.measured.checkout_since },
  ] : [];
  const sinceText = (iso: string | null) => iso ? new Intl.DateTimeFormat("es-US", { timeZone: tz, day: "numeric", month: "short" }).format(new Date(iso)) : null;
  const funnel = [
    { name: "Visitas con permiso", value: f.sessions },
    { name: "Vieron un producto", value: f.viewed_product },
    { name: "Agregaron al carrito (con permiso)", value: f.added_to_cart },
    { name: "Compraron", value: x.measured_orders },
  ];

  const regionRows = (rows: Named[]) => rows.map((s) => {
    const [c, r] = s.name.split(" · ");
    return { name: r ?? s.name, hint: c && c !== "US" ? countryName(c) : undefined, value: s.count };
  });
  const cityRows = (rows: Named[]) => rows.map((s) => {
    const [city, where] = s.name.split(" · ");
    return { name: city ?? s.name, hint: where && /^[A-Z]{2}$/.test(where) ? countryName(where) : where, value: s.count };
  });

  if (isEmpty) {
    return (
      <>{header}{nav(
        <section className="rise rounded-[16px] border border-line bg-surface p-6 md:p-8">
          <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Visitas</p>
          <h2 className="mt-2 font-display text-h2">Todavía no hay visitas en estas fechas</h2>
          <p className="mt-3 max-w-xl text-[15px] leading-[1.55] text-ink-2">Prueba con otro período o revisa que la tienda esté en Catálogo o Venta activa.</p>
          <Link href="/admin/configuracion" className="press mt-5 inline-flex h-11 items-center rounded-[8px] btn-primary px-5 text-[14px] font-semibold">Ver estado de la tienda</Link>
        </section>,
      )}</>
    );
  }

  return (
    <>
      {header}
      {nav(
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          {/* 1. Resumen: lo que importa primero */}
          <section aria-label="Resumen del período" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Kpi i={0} title="Ingresos online" value={<CountUp value={x.online_total_cents} format="usd" />}
              sub={<>Pedidos web pagados.<br />Todo el negocio: <strong className="font-semibold text-ink tabular">{formatUSD(x.all_total_cents)}</strong></>} />
            <Kpi i={1} title="Pedidos online" value={<CountUp value={x.online_orders} format="int" />}
              sub={<>{px ? <Delta cur={x.online_orders} prev={px.online_orders} vs={vsLabel} /> : null}De {plural(x.all_orders, "pedido", "pedidos")} en total (incluye WhatsApp y en persona)</>} />
            <Kpi i={2} title="Visitas" value={<CountUp value={visits} format="int" />} tag={<Basis b={basis} />}
              sub={<><Delta cur={visits} prev={visitsPrev} vs={vsLabel} />{plural(views, "página vista", "páginas vistas")}</>} />
            <Kpi i={3} title="Páginas vistas (5 min)" value={<>{a.live_views_5m}</>}
              sub={<span className="flex items-start gap-1.5"><AutoRefresh /><span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${a.live_views_5m > 0 || d.live_visitors > 0 ? "animate-pulse bg-success motion-reduce:animate-none" : "bg-ink-3"}`} /><span>no son personas: las personas en línea están en <Link href="/admin/en-vivo" className="-my-3 inline-block py-3 underline underline-offset-2">En vivo</Link> · {updated}</span></span>} />
            <Kpi i={4} title="Inversión publicitaria" value={<CountUp value={x.ad_spend_cents} format="usd" />}
              sub={<>Pagos registrados en estas fechas · {plural(x.ad_campaigns_active, "campaña activa", "campañas activas")} · <Link href="/admin/finanzas/publicidad" className="-my-3 inline-block py-3 underline underline-offset-2">Ver campañas</Link></>} />
            <Kpi i={5} title="Conversión" value={hasAnon ? pctLabel(x.online_orders, a.entries) : pctLabel(x.measured_orders, m.sessions)}
              tag={<Basis b={basis} />}
              sub={hasAnon
                ? <>{x.online_orders} pedidos web ÷ {a.entries} visitas.<br />Con permiso: {pctLabel(x.measured_orders, m.sessions)} ({x.measured_orders} ÷ {m.sessions})</>
                : <>{x.measured_orders} compras ÷ {m.sessions} visitas, ambas de quienes aceptaron estadísticas</>} />
          </section>
          <p className="-mt-1 flex items-start gap-2 text-[13px] text-ink-2">
            <Info size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span>Las visitas anónimas son aproximadas (una persona que vuelve puede contarse dos veces) y nunca se suman con las medidas con permiso.{sinceLabel && anonSince && Date.parse(range.fromIso) < anonSince.getTime() ? ` El conteo anónimo empezó el ${sinceLabel}.` : ""}</span>
          </p>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2 lg:items-start">
            {/* 2. Evolución del tráfico */}
            <Card heading="title" title="Evolución del tráfico" step={2} aside={<Basis b={basis} />}>
              {days.length > 1
                ? <BarSeries points={visitPoints} todayIndex={todayIdx >= 0 ? todayIdx : undefined} ariaLabel="Visitas por día" empty="Sin visitas en este período." />
                : <p className="rounded-[8px] bg-ivory p-4 text-[14px] text-ink-2">Un solo día: <strong className="text-ink tabular">{plural(visits, "visita", "visitas")}</strong> y {plural(views, "página vista", "páginas vistas")}. Elige 7 o 30 días para ver la evolución.</p>}
            </Card>

            {/* 3. Embudo de compra: todo del MISMO grupo (quienes aceptaron estadísticas) */}
            <Card heading="title" title="Embudo de compra" step={2}>
              {groups.length > 0 ? (
                <div className="grid gap-5">
                  {groups.map((g) => {
                    const base = g.values[0]!;
                    const startsAfter = g.since && Date.parse(range.fromIso) < Date.parse(g.since);
                    return (
                      <section key={g.key} aria-label={g.title} className="grid gap-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-[15px] font-semibold">{g.title}</h3>{g.key === "anon" && <Basis b={g.basis} />}
                        </div>
                        {g.prev && <p className="-mt-1 text-[12px] text-ink-2">Cantidad · % de llegadas · <span className="text-ink-3">gris: {vsLabel}</span></p>}
                        {g.key === "anon" && base === 0 && g.values[4]! === 0 && <p className="rounded-[8px] bg-ivory p-3 text-[13px] text-ink-2">El conteo anónimo todavía no registra visitas en estas fechas.</p>}
                        <ol className="grid gap-2.5">
                          {STAGES.map((name, i) => {
                            const v = g.values[i]!;
                            const share = pct(v, base);
                            return (
                              <li key={name} className="grid gap-1">
                                <div className="flex items-baseline justify-between gap-3 text-[14px]">
                                  <span className="min-w-0 truncate">{name}</span>
                                  <span className="shrink-0 tabular text-ink-2"><strong className="font-semibold text-ink">{v.toLocaleString("es-US")}</strong>{i > 0 && base > 0 ? ` · ${pctLabel(v, base)}` : ""}{g.prev ? <span className="text-ink-3"> · {g.prev[i]!.toLocaleString("es-US")}</span> : null}</span>
                                </div>
                                <div className="h-2 rounded-[2px] bg-cream" aria-hidden="true">
                                  <div className="grow-x h-2 rounded-[2px] bg-ink-3/45" style={{ width: `${v > 0 ? Math.max(2, share) : 0}%`, ["--i" as string]: i }} />
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                        {startsAfter && <p className="text-[12px] text-ink-2">{g.key === "anon" ? "Los pasos de producto, carrito y pago" : "«Iniciaron el pago»"} se cuentan desde el {sinceText(g.since)}; antes aparecen en 0.</p>}
                        {!g.since && <p className="text-[12px] text-ink-2">{g.key === "anon" ? "Los pasos de producto, carrito y pago" : "«Iniciaron el pago»"} se empiezan a contar con esta actualización.</p>}
                      </section>
                    );
                  })}
                  <p className="flex items-start gap-2 rounded-[8px] bg-ivory p-3 text-[13px] leading-[1.5] text-ink-2">
                    <Info size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
                    <span>Los dos grupos no se mezclan. «Todas las visitas» cuenta visitas, no personas.{groups[0]!.values[0]! < 100 ? " Con menos de 100 visitas, compara cantidades, no %." : ""}</span>
                  </p>
                </div>
              ) : (
              <ol className="grid gap-3">
                {funnel.map((s, i) => {
                  const share = pct(s.value, f.sessions);
                  return (
                    <li key={s.name} className="grid gap-1">
                      <div className="flex items-baseline justify-between gap-3 text-[15px]">
                        <span className="min-w-0 truncate">{s.name}</span>
                        <span className="shrink-0 tabular text-ink-2"><strong className="font-semibold text-ink">{s.value.toLocaleString("es-US")}</strong>{f.sessions > 0 ? ` · ${Math.round(share)}%` : ""}</span>
                      </div>
                      <div className="h-2 rounded-[2px] bg-cream" aria-hidden="true">
                        <div className="grow-x h-2 rounded-[2px] bg-ink-3/45" style={{ width: `${s.value > 0 ? Math.max(2, share) : 0}%`, ["--i" as string]: i }} />
                      </div>
                    </li>
                  );
                })}
              </ol>
              )}
              <div className="mt-4 rounded-[8px] bg-ivory p-3 text-[14px]">
                <p className="text-[12px] font-semibold uppercase tracking-[.12em] text-ink-2">Pagos que se completaron (registro de Stripe)</p>
                <p className="mt-1 tabular"><strong className="font-semibold">{x.checkouts_paid}</strong> de <strong className="font-semibold">{f.checkouts}</strong> páginas de pago abiertas en Stripe terminaron en compra{f.checkouts > 0 ? ` (${pctLabel(x.checkouts_paid, f.checkouts)})` : ""}. Incluye a todas las clientas, por eso puede no coincidir con el embudo.</p>
              </div>
            </Card>

            {/* 4. Fuentes de tráfico */}
            <Card heading="title" title="Fuentes de tráfico" step={3} aside={<Basis b={basis} />}>
              {visits > 0 && (
                <dl className="mb-4 grid grid-cols-3 gap-2">
                  {[["Pagado", paidVisits], ["Shopping gratis", shoppingVisits], ["Orgánico y directo", Math.max(0, visits - paidVisits - shoppingVisits)]].map(([tt, v]) => (
                    <div key={tt as string} className="min-w-0 rounded-[8px] bg-ivory p-2.5">
                      <dt className="text-[12px] font-semibold leading-tight text-ink-2">{tt}</dt>
                      <dd className="mt-1 text-[18px] font-semibold leading-none tabular">{pctLabel(v as number, visits)}</dd>
                      <dd className="text-[12px] text-ink-2 tabular">{plural(v as number, "visita", "visitas")}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <BarList rows={channels.map((c) => ({ name: c.name, value: c.value }))} unit={VISITS} empty="Sin visitas todavía." />
              {campaigns.length > 0 && (
                <details className="group/d mt-4 border-t border-line pt-2">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-[14px] font-semibold [&::-webkit-details-marker]:hidden">Campañas ({campaigns.length})<span aria-hidden="true" className="text-ink-3 group-open/d:rotate-180">⌄</span></summary>
                  <BarList rows={campaigns.map((c) => ({ name: c.name, value: c.count }))} unit={VISITS} empty="" />
                  <Link href="/admin/finanzas/publicidad" className="mt-1 inline-block py-3 text-[13px] underline underline-offset-2">Ver inversión y resultados por campaña</Link>
                </details>
              )}
              <p className="mt-3 text-[13px] text-ink-2">Google Ads se reconoce por la marca automática del clic (gclid) o por el enlace de la campaña; Shopping gratis, por la marca de Merchant Center. Las marcas se leen sin guardarlas.</p>
            </Card>

            {/* 5. Productos más visitados */}
            <Card heading="title" title="Productos más visitados" step={3} aside={<Basis b={basis} />}>
              <BarList rows={products.map((r) => ({ name: r.name ?? "Producto sin nombre", value: r.count }))} unit={["visita", "visitas"]} empty="Nadie ha abierto una ficha de producto en este período." />
              {d.top_added.length > 0 && (
                <details className="group/d mt-4 border-t border-line pt-2">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-[14px] font-semibold [&::-webkit-details-marker]:hidden">Más agregados al carrito<span aria-hidden="true" className="text-ink-3 group-open/d:rotate-180">⌄</span></summary>
                  <BarList rows={d.top_added.map((r) => ({ name: r.name ?? "Producto sin nombre", value: r.carts, hint: plural(r.units, "unidad", "unidades") }))} unit={["carrito", "carritos"]} empty="" />
                </details>
              )}
            </Card>

            {/* 6. Mapa de visitantes (ubicación aproximada) */}
            <Card heading="title" title="Mapa de visitantes" step={4} className="lg:col-span-2" aside={<Basis b={basis} />}>
              <div className="grid gap-6 md:grid-cols-3">
                <div><h3 className="mb-3 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Países</h3>
                  <BarList rows={countries.map((s) => ({ name: countryName(s.name), value: s.count }))} unit={VISITS} empty="Sin datos de ubicación todavía." /></div>
                <div><h3 className="mb-3 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Estados</h3>
                  <BarList rows={regionRows(regions)} unit={VISITS} empty="Sin datos todavía." /></div>
                <div><h3 className="mb-3 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Ciudades aprox.</h3>
                  <BarList rows={cityRows(cities)} unit={VISITS} empty="Sin datos todavía." /></div>
              </div>
              <p className="mt-3 text-[13px] text-ink-2">La ubicación sale de la red en el momento de la visita, sin guardar la IP. La ciudad puede ser la del proveedor de internet.</p>
            </Card>
          </div>

          {/* 7. Detalle secundario, plegado */}
          <h2 className="mt-2 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Más detalles</h2>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2 lg:items-start">
            <Card heading="title" title="Ventas por día" collapsible summary={`${formatUSD(x.all_total_cents)} en todos los canales · ${formatUSD(x.online_total_cents)} online`}>
              <BarSeries points={salesPoints} ariaLabel="Ventas por día" empty="Sin ventas en este período." />
              <p className="mt-2 text-[13px] text-ink-2">Incluye web, WhatsApp y ventas en persona. Ticket promedio: {formatUSD(d.sales.average_cents)}.</p>
            </Card>
            <Card heading="title" title="Carritos y pagos" collapsible summary={`${plural(d.carts.created, "carrito", "carritos")} de todas las clientas · ${d.carts.abandoned} abandonados (${formatUSD(d.carts.abandoned_value_cents)})`}>
              <dl className="grid grid-cols-2 gap-2">
                {[
                  ["Carritos iniciados", d.carts.created, "en el período"],
                  ["Abandonados", d.carts.abandoned, formatUSD(d.carts.abandoned_value_cents)],
                  range.isCurrent ? ["Activos ahora", d.carts.active_now, formatUSD(d.carts.active_now_value_cents)] : ["Convertidos", d.carts.converted, "terminaron en compra"],
                  ["Recuperables", d.carts.recoverable, "con email y permiso"],
                  ["Pagos iniciados", f.checkouts, "llegaron al pago"],
                  ["Compras online", x.online_orders, "pedidos web pagados"],
                ].map(([tt, v, s]) => (
                  <div key={tt as string} className="min-w-0 rounded-[8px] bg-ivory p-3">
                    <dt className="text-[12px] font-semibold text-ink-2">{tt}</dt>
                    <dd className="mt-1 text-[18px] font-semibold leading-none tabular">{(v as number).toLocaleString("es-US")}</dd>
                    <dd className="mt-1 text-[12px] text-ink-2 tabular">{s}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-[13px] text-ink-2">Un carrito se da por abandonado tras {d.settings.abandon_minutes} min sin actividad (<Link href="/admin/configuracion#analitica" className="-my-3 inline-block py-3 underline underline-offset-2">cambiar</Link>). Cuenta a todas las clientas; las pruebas del equipo no.</p>
            </Card>
            <Card heading="title" title="Visitantes con permiso" collapsible summary={`${plural(m.sessions, "visita medida", "visitas medidas")} · ${m.with_visitor_id < m.sessions && m.unique_visitors === 0 ? "sin identificador" : `${m.unique_visitors} únicos`}`}>
              <dl className="grid grid-cols-2 gap-2">
                {[
                  ["Visitas medidas", String(m.sessions), "aceptaron estadísticas"],
                  ["Visitantes únicos", String(m.unique_visitors), m.with_visitor_id < m.sessions ? `de ${m.with_visitor_id} visitas con identificador` : "personas distintas"],
                  ["Nuevos · recurrentes", `${m.new_visitors} · ${m.returning_visitors}`, "en el período"],
                  ["Tiempo en la tienda", m.sessions > 0 ? duration(m.avg_seconds) : "—", "promedio por visita, aprox."],
                ].map(([tt, v, s]) => (
                  <div key={tt} className="min-w-0 rounded-[8px] bg-ivory p-3">
                    <dt className="text-[12px] font-semibold text-ink-2">{tt}</dt>
                    <dd className="mt-1 text-[18px] font-semibold leading-none tabular">{v}</dd>
                    <dd className="mt-1 text-[12px] text-ink-2">{s}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-[13px] text-ink-2">Únicos, recurrentes y tiempo solo existen para quienes aceptaron estadísticas; no se estiman para el resto.</p>
            </Card>
            <Card heading="title" title="Dispositivos y páginas" collapsible summary={devices[0] ? `${DEVICE[devices[0].name] ?? devices[0].name} primero · ${pages[0] ? pageName(pages[0].path) : "sin páginas"}` : "Sin datos"}>
              <div className="mb-3"><Basis b={basis} /></div>
              <BarList rows={devices.map((s) => ({ name: DEVICE[s.name] ?? s.name, value: s.count }))} unit={VISITS} empty="Sin visitas todavía." />
              <h3 className="mb-3 mt-5 border-t border-line pt-4 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Páginas más vistas</h3>
              <BarList rows={pages.map((r) => ({ name: pageName(r.path), value: r.count }))} unit={["vista", "vistas"]} empty="Sin páginas vistas en este período." />
            </Card>
          </div>
        </div>,
      )}

      <div className="mt-6 grid gap-3">
        <ExcludeDevice />
        <p className="flex gap-2 text-[13px] text-ink-2">
          <Lock size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>Sin IP ni nombres. El conteo anónimo guarda solo totales por día, sin cookies ni identificadores, y se apaga con «No rastrear». Lo medido con permiso guarda el detalle {d.settings.retention_days} días. Las pruebas del equipo (campaña <span className="font-mono text-[12px]">prueba-qa</span>) no se cuentan.</span>
        </p>
      </div>
    </>
  );
}
