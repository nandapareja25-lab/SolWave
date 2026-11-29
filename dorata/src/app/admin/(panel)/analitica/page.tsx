import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, CreditCard, Lock, ShoppingBag } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { Card, PageHeader } from "@/components/admin/ui";
import { CountUp } from "@/components/admin/CountUp";
import { BarList, BarSeries, type Point } from "@/components/admin/charts";
import { AutoRefresh, PeriodNav, RetryButton } from "@/components/admin/AnalyticsControls";
import { PERIODS, type PeriodKey, addDays, dayLabel, parsePeriod, resolveRange, todayIn } from "@/lib/periods";
import { formatUSD } from "@/lib/money";

export const metadata = { title: "Analítica" };

type Named = { name: string; count: number };
type Data = {
  settings: { abandon_minutes: number; session_minutes: number; retention_days: number; timezone: string };
  live_visitors: number; visitors: number; page_views: number;
  series: { day: string; visitors: number; sales_cents: number; orders: number }[];
  sources: Named[]; devices: Named[]; countries: Named[]; regions: Named[];
  top_pages: { path: string; count: number }[];
  top_products: { product_id: string; name: string | null; count: number }[];
  top_added: { product_id: string; name: string | null; carts: number; units: number }[];
  add_to_cart_events: number;
  carts: { created: number; active_now: number; active_now_value_cents: number; abandoned: number; abandoned_value_cents: number; recoverable: number; converted: number };
  funnel: { sessions: number; viewed_product: number; added_to_cart: number; checkouts: number; orders: number };
  sales: { orders: number; total_cents: number; average_cents: number };
};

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
  const days = d.series.map((s, i) => ({ ...s, dayObj: addDays(range.first, i) }));
  const visitorPoints: Point[] = days.map((s) => ({
    label: dayLabel(s.dayObj, true), short: String(s.dayObj.d), value: s.visitors, compact: short(s.visitors),
    display: `${s.visitors} ${s.visitors === 1 ? "visita" : "visitas"}`,
  }));
  const salesPoints: Point[] = days.map((s) => ({
    label: dayLabel(s.dayObj, true), short: String(s.dayObj.d), value: s.sales_cents, compact: short(Math.round(s.sales_cents / 100)),
    display: `${formatUSD(s.sales_cents)} · ${s.orders} ${s.orders === 1 ? "pedido" : "pedidos"}`,
  }));
  const conversion = pct(d.sales.orders, d.funnel.sessions);
  const f = d.funnel;
  const funnel = [
    { name: "Visitas", value: f.sessions },
    { name: "Vieron un producto", value: f.viewed_product },
    { name: "Agregaron al carrito", value: f.added_to_cart },
    { name: "Iniciaron el pago", value: f.checkouts },
    { name: "Compraron", value: f.orders },
  ];
  const today = todayIn(tz);
  const maxDay = Math.max(0, ...days.map((x) => x.visitors));
  const tops = days.filter((x) => x.visitors === maxDay && maxDay > 0);
  const doneDays = days.filter((x) => !(range.isCurrent && x.dayObj.y === today.y && x.dayObj.m === today.m && x.dayObj.d >= today.d)); // días ya terminados
  const avgPerDay = doneDays.length ? Math.round(doneDays.reduce((n, x) => n + x.visitors, 0) / doneDays.length) : 0;
  const MODE_LABEL: Record<string, string> = { coming_soon: "Próximamente", catalog: "Catálogo", live: "Venta activa", maintenance: "Mantenimiento" };
  const { data: modeRow } = await sb.from("store_settings").select("store_mode").eq("id", 1).maybeSingle();
  const storeMode = MODE_LABEL[(modeRow?.store_mode as string) ?? ""] ?? "—";
  const isEmpty = d.visitors === 0 && d.page_views === 0 && d.carts.created === 0 && d.carts.active_now === 0 && d.sales.orders === 0 && (p?.visitors ?? 0) === 0;
  const hasSales = d.sales.orders > 0 || (p?.sales.orders ?? 0) > 0;
  const updated = new Intl.DateTimeFormat("es-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date());

  return (
    <>
      {header}
      {nav(isEmpty ? (
        <section className="rise filete-doble rounded-[4px] border border-line bg-surface p-6 md:p-8">
          <div className="max-w-xl">
            <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Visitas</p>
            <h2 className="mt-2 font-display text-[28px] leading-[1.15]">Todavía no hay visitas que mostrar</h2>
            <p className="mt-3 text-[15px] leading-[1.55] text-ink-2">
              Las visitas se cuentan cuando la tienda está en <strong className="text-ink">Catálogo</strong> o <strong className="text-ink">Venta activa</strong> y alguien entra aceptando la medición.
              Hoy la tienda está en <strong className="text-ink">{storeMode}</strong>.
            </p>
            <Link href="/admin/configuracion" className="press mt-5 inline-flex h-11 items-center rounded-full bg-ink px-5 text-[14px] font-semibold text-on-dark">Ver estado de la tienda</Link>
          </div>
          <div className="mt-8 border-t border-line pt-6">
            <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Cuando lleguen visitas verás aquí</p>
            <ul className="mt-3 grid gap-3 text-[15px] sm:grid-cols-2">
              {[
                ["Visitas por día", "con la comparación contra el período anterior"],
                ["De dónde llegan", "Instagram, TikTok, Google, WhatsApp o directo"],
                ["Camino a la compra", "quién ve una pieza, la agrega y compra"],
                ["Carritos abandonados", `y su valor (abandonado tras ${d.settings.abandon_minutes} min sin actividad)`],
                ["Piezas más vistas", "y las más agregadas al carrito"],
                ["Celular o computadora", "y país/estado aproximado, sin datos personales"],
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
              <div>
                <h2 className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Visitas</h2>
                <p className="mt-2 font-display text-[48px] leading-none tracking-[-0.02em] lg:text-[56px]"><CountUp value={d.visitors} format="int" /></p>
                <Delta cur={d.visitors} prev={p ? p.visitors : null} vs={vsShort} />
              </div>
              {range.isCurrent && (
                <p className="flex items-center gap-2 text-[13px] text-ink-2">
                  <AutoRefresh />
                  <span aria-hidden="true" className={`size-2 rounded-full ${d.live_visitors > 0 ? "animate-pulse bg-success motion-reduce:animate-none" : "bg-ink-3"}`} />
                  <span><strong className="font-semibold text-ink tabular">{d.live_visitors}</strong> {d.live_visitors === 1 ? "persona" : "personas"} en la tienda · actualizado {updated}</span>
                </p>
              )}
            </div>
            {key !== "hoy" && d.visitors > 0 && (
              <p className="mt-4 text-[13px] text-ink-2">Promedio <strong className="font-semibold text-ink tabular">{avgPerDay}</strong> por día · {(d.page_views / Math.max(1, d.visitors)).toLocaleString("es-US", { maximumFractionDigits: 1 })} páginas por visita</p>
            )}
            {key !== "hoy" && (
              <div className="mt-6">
                <BarSeries points={visitorPoints} todayIndex={range.isCurrent ? days.findIndex((x) => x.dayObj.y === today.y && x.dayObj.m === today.m && x.dayObj.d === today.d) : undefined} ariaLabel="Visitas por día" empty="Todavía no hay visitas registradas en este período." />
              </div>
            )}
          </section>

          {/* Indicadores del período, con comparación */}
          <section aria-label="Resumen del período" className="grid grid-cols-2 content-start gap-3 lg:grid-cols-1 lg:grid-rows-[auto_auto_1fr] lg:content-stretch">
            <div className="rise rise-1 rounded-[4px] border border-line bg-surface p-4">
              <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Páginas vistas</p>
              <p className="mt-2 font-display text-[28px] leading-none"><CountUp value={d.page_views} format="int" /></p>
              <Delta compact cur={d.page_views} prev={p ? p.page_views : null} vs={vsShort} />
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
                <p className="mt-2 text-[13px] text-ink-2 tabular">{d.sales.orders} {d.sales.orders === 1 ? "pedido" : "pedidos"} · ticket promedio {formatUSD(d.sales.average_cents)} · {conversion.toLocaleString("es-US", { maximumFractionDigits: 1 })}% de las visitas compran</p>
              </div>
            ) : (
              <div className="rise rise-3 col-span-2 rounded-[4px] border border-line bg-surface p-4 lg:col-span-1">
                <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Quedó en carritos</p>
                <p className="mt-2 font-display text-[28px] leading-none"><CountUp value={d.carts.abandoned_value_cents} format="usd" /></p>
                <p className="mt-2 text-[13px] text-ink-2">{d.carts.abandoned} {d.carts.abandoned === 1 ? "carrito abandonado" : "carritos abandonados"} en el período</p>
                <p className="mt-4 flex items-start gap-2 border-t border-line pt-3 text-[13px] text-ink-2">
                  <CreditCard size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-gold-deep" />
                  <span>Las ventas y los pedidos aparecerán aquí cuando se active el pago en línea.</span>
                </p>
              </div>
            )}
          </section>
          </div>

          {hasSales && key !== "hoy" && (
            <Card heading="title" title="Ventas por día" step={2} className="lg:col-span-2">
              <BarSeries points={salesPoints} ariaLabel="Ventas por día" empty="Sin ventas en este período." />
            </Card>
          )}

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <Card heading="title" title="Camino a la compra" step={2} aside={<span className="text-[13px] text-ink-2">% de las visitas</span>}>
            <ol className="grid gap-3">
              {(f.checkouts === 0 && f.orders === 0 ? funnel.slice(0, 3) : funnel).map((s, i) => {
                const share = pct(s.value, f.sessions);
                return (
                  <li key={s.name} className="grid gap-1">
                    <div className="flex items-baseline justify-between gap-3 text-[15px]">
                      <span className="min-w-0 truncate">{s.name}</span>
                      <span className="shrink-0 tabular text-ink-2"><strong className="font-semibold text-ink">{s.value.toLocaleString("es-US")}</strong> · {fmtPct(share)}</span>
                    </div>
                    <div className="h-2 rounded-[2px] bg-cream" aria-hidden="true">
                      <div className={`grow-x h-2 rounded-[2px] bg-ink-3/45`} style={{ width: `${s.value > 0 ? Math.max(2, share) : 0}%`, ["--i" as string]: i }} />
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>

          <Card heading="title" title="De dónde llegan" step={3}>
            <BarList rows={d.sources.map((s) => ({ name: SOURCE[s.name] ?? s.name, value: s.count }))} unit={VISITS} empty="Sin visitas todavía. Aquí verás si llegan por Instagram, TikTok, Google o directo." />
          </Card>
          <Card heading="title" title="Dispositivos" step={3}>
            <BarList rows={d.devices.map((s) => ({ name: DEVICE[s.name] ?? s.name, value: s.count }))} unit={VISITS} empty="Sin visitas todavía." />
          </Card>

          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <Card heading="title" title="Carritos" step={2}>
            <dl className="grid grid-cols-2 gap-3">
              {[
                range.isCurrent
                  ? { t: "Activos ahora", v: d.carts.active_now, s: formatUSD(d.carts.active_now_value_cents) }
                  : { t: "Convertidos", v: d.carts.converted, s: "terminaron en compra" },
                { t: "Abandonados", v: d.carts.abandoned, s: formatUSD(d.carts.abandoned_value_cents) },
                { t: "Nuevos", v: d.carts.created, s: "en el período" },
                { t: "Recuperables", v: d.carts.recoverable, s: "con email y permiso" },
              ].map((c) => (
                <div key={c.t} className="rounded-[4px] bg-ivory p-3">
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
            <p className="mt-2 text-[13px] text-ink-2">También cuenta carritos de quienes rechazaron las cookies de medición.</p>
          </Card>

          <Card heading="title" title="Ubicación aproximada" step={3} collapsible summary={d.countries[0] ? `${countryName(d.countries[0].name)} · ${d.countries[0].count} visitas` : "Sin visitas todavía"}>
            <BarList rows={d.countries.map((s) => ({ name: countryName(s.name), value: s.count }))} unit={VISITS} empty="Sin visitas todavía. El país y el estado salen de la red, sin guardar direcciones IP." />
            {d.regions.length > 0 && (
              <div className="mt-6 border-t border-line pt-4">
                <h3 className="mb-3 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Estados</h3>
                <BarList rows={d.regions.map((s) => {
                  const [c, r] = s.name.split(" · ");
                  return { name: r ?? s.name, hint: c && c !== "US" ? countryName(c) : undefined, value: s.count };
                })} unit={VISITS} empty="" />
              </div>
            )}
          </Card>

          <Card heading="title" title="Páginas más vistas" step={4} collapsible summary={d.top_pages[0] ? `${pageName(d.top_pages[0].path)} · ${d.top_pages[0].count} vistas` : "Sin páginas vistas"}>
            <BarList rows={d.top_pages.map((x) => ({ name: pageName(x.path), value: x.count }))} unit={["vista", "vistas"]} empty="Sin páginas vistas en este período." />
          </Card>

          <Card heading="title" title="Productos" step={4} collapsible summary={d.top_products[0] ? `${d.top_products[0].name ?? "Producto"} · ${d.top_products[0].count} aperturas` : "Sin fichas abiertas todavía"}>
            <h3 className="mb-3 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Fichas más abiertas</h3>
            <BarList rows={d.top_products.map((x) => ({ name: x.name ?? "Producto sin nombre", value: x.count }))} unit={["apertura", "aperturas"]} empty="Nadie ha abierto una ficha de producto en este período." />
            <div className="mt-6 border-t border-line pt-4">
              <h3 className="mb-3 text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Más agregados al carrito</h3>
              <BarList rows={d.top_added.map((x) => ({ name: x.name ?? "Producto sin nombre", value: x.carts, hint: `${x.units} ${x.units === 1 ? "unidad" : "unidades"}` }))} unit={["carrito", "carritos"]} empty="Aún no se ha agregado nada al carrito en este período." />
            </div>
          </Card>
          </div>
        </div>
      ))}

      <p className="mt-6 flex gap-2 text-[13px] text-ink-2">
        <Lock size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
        <span>Datos anónimos y agregados, sin IP ni nombres. Las visitas cuentan solo con permiso de analítica; los carritos, siempre. Detalle diario por {d.settings.retention_days} días.</span>
      </p>
    </>
  );
}
