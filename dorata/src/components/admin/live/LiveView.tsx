"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CircleCheck, CreditCard, Eye, Gem, Minus, Plus, ShoppingCart, WifiOff } from "lucide-react";
import { Card } from "@/components/admin/ui";
import { CountUp } from "@/components/admin/CountUp";
import { formatUSD } from "@/lib/money";
import { channelLabel } from "@/lib/channels";
import { LiveMap } from "./LiveMap";
import { type LiveFeedItem, type LiveSnapshot, deviceLabel, placeLabel, useLiveSnapshot } from "./useLiveSnapshot";

const time = new Intl.DateTimeFormat("es-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
const sourceLabel = (s: string | null, m: string | null) => channelLabel(s ?? "directo", m ?? "");

function ago(iso: string, now: number) {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return `hace ${s} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `hace ${m} min` : `hace ${Math.round(m / 60)} h`;
}

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}

export function LiveDot({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" className="relative inline-flex size-3 shrink-0">
      {on && <span className="absolute inset-0 animate-ping rounded-full bg-success/60 motion-reduce:hidden" />}
      <span className={`relative inline-flex size-3 rounded-full ${on ? "bg-success" : "bg-ink-3"}`} />
    </span>
  );
}

export function LiveView() {
  const { data, error, connected, updatedAt, reload } = useLiveSnapshot();
  const now = useNow();

  if (error === "forbidden") return <Card><p className="text-[14px] text-ink-2">Esta sección es solo para administradoras.</p></Card>;
  if (!data) {
    return error ? (
      <Card>
        <p className="text-[14px] text-ink-2">No pudimos cargar la actividad en vivo. Revisa tu conexión e inténtalo de nuevo.</p>
        <button type="button" onClick={() => void reload()} className="press mt-3 min-h-11 rounded-[8px] border border-line px-4 text-[14px] font-medium">Reintentar</button>
      </Card>
    ) : <LiveSkeleton />;
  }
  return <LiveBody d={data} connected={connected} updatedAt={updatedAt} now={now} stale={error === "failed"} />;
}

function LiveSkeleton() {
  return (
    <div aria-busy="true" aria-label="Cargando actividad en vivo" className="grid gap-4">
      {[160, 120, 280].map((h, i) => <div key={i} className="skeleton rounded-[16px]" style={{ height: h }} />)}
    </div>
  );
}

function LiveBody({ d, connected, updatedAt, now, stale, sample = false }: { d: LiveSnapshot; connected: boolean; updatedAt: Date | null; now: number; stale: boolean;
  /** Solo la vista previa de diseño: marca los números como de ejemplo. */
  sample?: boolean }) {
  const t = d.today;
  const live = connected && !stale;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {sample && <p role="note" className="rounded-[8px] border border-warning/40 bg-warning/10 px-3 py-2 text-[14px] text-ink">Datos de ejemplo (vista previa de diseño).</p>}
      {/* 1. Héroe tipo Shopify: cuántas personas hay ahora y en qué etapa están */}
      <Card step={1} className="!rounded-[20px] !p-0 overflow-hidden border-t-4 !border-t-pink">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-3 md:px-6">
          <span className="inline-flex items-center gap-2 text-[14px] font-medium text-ink-2"><LiveDot on={live} />
            {live ? `Actualizado ${updatedAt ? ago(updatedAt.toISOString(), now) : "ahora"}` : "Reconectando…"}
          </span>
          {!live && <WifiOff aria-hidden="true" size={14} className="text-warning" />}
        </div>
        <div className="grid gap-5 p-4 md:p-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:items-center lg:gap-8">
          <div>
            <h2 className="text-[14px] font-medium text-ink-2">Visitantes en este momento</h2>
            <p className="sr-only" aria-live="polite">{`${d.online} visitantes ahora: ${d.browsing} navegando, ${d.active_carts} con carrito, ${d.checking_out} en el pago`}</p>
            <p aria-hidden="true" className="mt-1 font-display text-[56px] leading-none tabular text-ink"><CountUp value={d.online} format="int" /></p>
            <span aria-hidden="true" className="mt-3 block h-0.5 w-16 rounded-full bg-gradient-to-r from-gold to-gold/0" />
            <p className="mt-2 text-[12px] text-ink-3">Personas distintas activas en los últimos 5 min{d.left_30m > 0 ? ` · ${d.left_30m} ${d.left_30m === 1 ? "se fue" : "se fueron"} en los últimos 30 min` : ""}</p>
          </div>
          <Stages d={d} />
        </div>
      </Card>

      {/* 2. Hoy (desde la medianoche, hora de Nueva York) */}
      <Card step={2} title="Hoy" aside={<span className="text-[12px] text-ink-3">Desde la medianoche (Nueva York)</span>}>
        <div className="grid grid-cols-2 gap-x-4 gap-y-5 lg:grid-cols-4">
          <Metric i={2} gold label="Ventas" value={formatUSD(t.sales_cents)} sub={`${t.purchases} compra${t.purchases === 1 ? "" : "s"} confirmada${t.purchases === 1 ? "" : "s"}`} />
          <Metric i={3} label="Visitantes" value={t.visitors} sub="Personas distintas" />
          <Metric i={4} label="Páginas vistas" value={t.page_views} sub={t.visitors > 0 ? `${(t.page_views / t.visitors).toFixed(1)} por visitante` : "Aún sin visitas"} />
          <Metric i={5} label="Agregados al carrito" value={t.adds} sub={`Veces, no personas · ${t.removes} ${t.removes === 1 ? "se quitó" : "se quitaron"}`} />
        </div>
      </Card>

      {/* 2. Registro de actividad: en el celular va justo después de las cifras */}
      <div className="lg:order-last"><Feed items={d.feed} now={now} /></div>

      {/* 3. Embudo de hoy */}
      <Card step={6} title="Embudo de hoy" aside={<span className="text-[12px] text-ink-3">Personas · % que siguió del paso anterior</span>}>
        <Funnel rows={[
          ["Visitaron la tienda", t.visitors], ["Miraron o eligieron una joya", t.v_viewed], ["Agregaron al carrito", t.v_added],
          ["Iniciaron el pago", t.v_checkout], ["Compraron", t.v_purchased],
        ]} />
      </Card>

      {/* 4. Mapa + desglose de quienes están en línea */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start">
        <Breakdown d={d} />
        <div className="grid content-start gap-4">
          <Card step={12} collapsible title="Cómo se cuenta" summary="Personas reales, sin duplicados, sin robots ni tus propias visitas">
        <ul className="grid gap-2 text-[14px] text-ink-2">
          <li><strong className="font-semibold text-ink">En línea:</strong> personas distintas con actividad en los últimos 5 min. Recargar, abrir otra pestaña o pasar de una joya a otra no suma.</li>
          <li><strong className="font-semibold text-ink">Carritos activos:</strong> personas en línea con al menos una joya en el carrito. «Agregados» cuenta veces, no carritos.</li>
          <li><strong className="font-semibold text-ink">Compras:</strong> solo las que Stripe confirma como pagadas (nunca por llegar a la página de gracias).</li>
          <li><strong className="font-semibold text-ink">En línea / Ya se fue:</strong> cada línea del registro indica si esa persona sigue en la tienda ahora o si fue actividad anterior.</li>
          <li><strong className="font-semibold text-ink">No cuenta:</strong> robots, visitas de prueba, tus visitas con el panel abierto en ese navegador, navegadores con «No rastrear» (GPC/DNT), dispositivos del equipo marcados en{" "}
            <Link href="/admin/analitica" className="-my-3 inline-block py-3 underline underline-offset-2">Historial</Link> ni a quien rechazó las estadísticas.</li>
          <li>{sample ? "Esta vista previa usa datos de ejemplo." : "Todo sale de la tienda en este momento, sin datos de ejemplo."} La actividad se borra a los 7 días.</li>
        </ul>
          </Card>
        </div>
      </div>

    </div>
  );
}

type BreakKey = "places" | "sources" | "devices" | "viewing";
function Breakdown({ d }: { d: LiveSnapshot }) {
  const [tab, setTab] = useState<BreakKey>("places");
  const tabs: { key: BreakKey; label: string }[] = [{ key: "places", label: "Lugar" }, { key: "sources", label: "Origen" }, { key: "devices", label: "Aparato" }, { key: "viewing", label: "Qué miran" }];
  const rows = tab === "sources" ? d.sources.map((s) => ({ key: `${s.source}-${s.medium}`, label: sourceLabel(s.source, s.medium), n: s.n }))
    : tab === "devices" ? d.devices.map((x) => ({ key: x.device, label: deviceLabel(x.device), n: x.n }))
    : d.viewing.map((x) => ({ key: x.product_id, label: x.name, n: x.n }));
  return (
    <Card step={7} title="Quiénes están en línea" aside={<span className="text-[12px] text-ink-3">Solo personas en línea ahora</span>}>
      <div role="tablist" aria-label="Desglose" className="mb-4 flex gap-1 rounded-[12px] bg-pink-soft p-1">
        {tabs.map((x) => (
          <button key={x.key} type="button" role="tab" aria-selected={tab === x.key} onClick={() => setTab(x.key)}
            className={`press min-h-11 flex-1 rounded-[8px] px-1.5 text-[13px] font-medium ${tab === x.key ? "bg-surface text-ink shadow-[0_1px_2px_rgb(17_17_17/.1)]" : "text-ink-2"}`}>{x.label}</button>
        ))}
      </div>
      <div role="tabpanel" key={tab} className="fade-in">
        {tab === "places" ? <LiveMap places={d.places} /> : <Bars rows={rows} total={Math.max(1, d.online)} empty={tab === "viewing" ? "Nadie está en una ficha de producto" : "Nadie en línea ahora"} />}
      </div>
    </Card>
  );
}

function Metric({ i, label, value, sub, gold = false }: { i: number; label: string; value: number | string; sub: React.ReactNode; gold?: boolean }) {
  return (
    <div className="min-w-0 border-l-2 border-pink-soft pl-3" data-step={i}>
      <p className="flex items-center gap-1.5 truncate text-[12px] font-medium text-ink-2">{gold && <Gem aria-hidden="true" size={13} className="shrink-0 text-gold-deep" />}{label}</p>
      <p className={`mt-2 font-display text-[32px] leading-none tabular text-ink`}>{typeof value === "number" ? <CountUp value={value} format="int" /> : value}</p>
      <p className="mt-2 line-clamp-2 text-[12px] leading-snug text-ink-3">{sub}</p>
    </div>
  );
}

/** Comportamiento ahora (como «Customer behavior» de Shopify): cada persona en línea está en UNA sola etapa. */
function Stages({ d }: { d: LiveSnapshot }) {
  const total = Math.max(1, d.online);
  const stages = [
    { key: "browsing", icon: Eye, label: "Navegando", n: d.browsing, sub: "Mirando, sin carrito", bar: "bg-ink-3/40", dot: "bg-ink-3/40" },
    { key: "carts", icon: ShoppingCart, label: "Con carrito", n: d.active_carts, sub: d.active_carts > 0 ? `${formatUSD(d.active_carts_value_cents)} en carritos` : "Ningún carrito activo", bar: "bg-pink", dot: "bg-pink" },
    { key: "checkout", icon: CreditCard, label: "En el pago", n: d.checking_out, sub: d.checking_out > 0 ? "Abrieron el pago de Stripe" : d.purchased_10m > 0 ? `${d.purchased_10m} compra${d.purchased_10m === 1 ? "" : "s"} reciente${d.purchased_10m === 1 ? "" : "s"}` : "Nadie pagando", bar: "bg-gold", dot: "bg-gold" },
  ];
  return (
    <div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full border border-line bg-pink-soft" role="img"
        aria-label={`${d.browsing} navegando, ${d.active_carts} con carrito, ${d.checking_out} en el pago`}>
        {stages.map((s) => s.n > 0 && <div key={s.key} className={`grow-x h-full origin-left ${s.bar}`} style={{ width: `${(s.n / total) * 100}%` }} />)}
      </div>
      <dl className="mt-4 grid grid-cols-3 divide-x divide-line">
        {stages.map((s, i) => (
          <div key={s.key} className={i === 0 ? "pr-3" : "px-3"}>
            <dt className="flex items-center gap-1.5 text-[12px] font-medium text-ink-2"><span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${s.dot}`} /><span className="truncate">{s.label}</span></dt>
            <dd className={`mt-1 font-display text-[32px] leading-none tabular ${s.n > 0 ? "text-ink" : "text-ink-3"}`}><CountUp value={s.n} format="int" /></dd>
            <dd className="mt-1.5 line-clamp-2 text-[12px] leading-snug text-ink-3">{s.sub}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Funnel({ rows }: { rows: [string, number][] }) {
  const top = Math.max(1, rows[0]![1]);
  return (
    <ol className="grid gap-3">
      {rows.map(([label, n], i) => {
        const prev = i > 0 ? rows[i - 1]![1] : n;
        const pct = Math.round((n / top) * 100);
        const step = prev > 0 ? Math.round((n / prev) * 100) : 0;
        return (
          <li key={label}>
            <div className="flex items-baseline justify-between gap-3 text-[14px]">
              <span className="min-w-0 truncate text-ink">{label}</span>
              <span className="shrink-0 tabular"><strong className="font-semibold">{n}</strong>
                <span className="ml-2 inline-block w-12 text-right text-[12px] text-ink-3">{i === 0 ? "" : prev > 0 ? `${step}%` : "—"}</span></span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-pink-soft">
              <div className={`grow-x h-full origin-left rounded-full ${i === rows.length - 1 ? "bg-gold" : "bg-pink"}`} style={{ width: `${n > 0 ? Math.max(pct, 2) : 0}%`, animationDelay: `${i * 60}ms` }} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Bars({ rows, empty, total }: { rows: { key: string; label: string; n: number }[]; empty: string; total: number }) {
  if (rows.length === 0) return <p className="text-[14px] text-ink-3">{empty}</p>;
  const max = total;
  return (
    <ul className="grid gap-2.5">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-3 text-[14px]"><span className="min-w-0 truncate text-ink">{r.label}</span><span className="shrink-0 tabular"><strong className="font-semibold">{r.n}</strong><span className="ml-2 inline-block w-10 text-right text-[12px] text-ink-3">{Math.round((r.n / total) * 100)}%</span></span></div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-pink-soft"><div className="grow-x h-full origin-left rounded-full bg-pink" style={{ width: `${(r.n / max) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

// ---------- Registro de actividad ----------
/** Colores de la ficha para el código de cada visitante (agrupa a la misma persona a simple vista). */
const WHO = ["bg-pink", "bg-gold", "bg-ink", "bg-gold-deep", "bg-[var(--velvet-line)]"];
type FilterKey = "all" | "online" | "cart" | "checkout" | "views";
const FILTERS: { key: FilterKey; label: string; kinds: LiveFeedItem["kind"][] }[] = [
  { key: "all", label: "Todo", kinds: [] },
  { key: "online", label: "En línea", kinds: [] },
  { key: "cart", label: "Carrito", kinds: ["add_to_cart", "remove_from_cart"] },
  { key: "checkout", label: "Pago", kinds: ["checkout_started", "purchase"] },
  { key: "views", label: "Vistas", kinds: ["page_view", "product_view"] },
];

const KIND: Record<LiveFeedItem["kind"], { icon: typeof Eye; tone: string }> = {
  page_view: { icon: Eye, tone: "bg-cream text-ink-2" },
  product_view: { icon: Gem, tone: "bg-cream text-ink-2" },
  add_to_cart: { icon: Plus, tone: "bg-pink text-ink" },
  remove_from_cart: { icon: Minus, tone: "bg-cream text-ink-2" },
  checkout_started: { icon: CreditCard, tone: "bg-pink text-ink" },
  purchase: { icon: CircleCheck, tone: "bg-gold-soft text-gold-deep" },
};

const PAGES: Record<string, string> = {
  "": "la página de inicio", carrito: "el carrito", "carrito/recuperar": "su carrito guardado", tienda: "toda la tienda",
  colecciones: "las colecciones", contacto: "contacto", favoritos: "sus favoritos", "mi-pedido": "Mi pedido",
  "pedido/gracias": "la página de gracias tras pagar", gracias: "la página de gracias tras pagar",
};
function pageName(p: string | null) {
  const clean = (p ?? "/").replace(/^\/(es|en)(?=\/|$)/, "").replace(/^\/+|\/+$/g, "");
  if (clean in PAGES) return PAGES[clean]!;
  const parts = clean.split("/");
  if (parts[0] === "colecciones") return "una colección";
  if (parts.length === 2) return "la ficha de una joya";
  if (parts.length === 1) return `la categoría «${parts[0]!.replace(/-/g, " ")}»`;
  return "una página de la tienda";
}

function describe(e: LiveFeedItem): React.ReactNode {
  const item = e.product ? <strong className="font-semibold">{e.product}{e.variant && e.variant !== "Default" ? ` · ${e.variant}` : ""}</strong> : "una joya";
  const qtyValue = e.quantity ? <span className="whitespace-nowrap"> · {e.quantity} × {formatUSD(e.value_cents ?? 0)}</span> : null;
  switch (e.kind) {
    case "page_view": return <>Abrió {pageName(e.path)}</>;
    case "product_view": return <>Está viendo {item}</>;
    case "add_to_cart": return <>Agregó {item}{qtyValue}</>;
    case "remove_from_cart": return <>Quitó {item}{qtyValue}</>;
    case "checkout_started": return <>Inició el pago</>;
    case "purchase": return <>Compró · pedido {e.order_number ? `#${e.order_number}` : ""} · <strong className="font-semibold">{formatUSD(e.value_cents ?? 0)}</strong></>;
  }
}


function Feed({ items, now }: { items: LiveFeedItem[]; now: number }) {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [frozen, setFrozen] = useState<LiveFeedItem[] | null>(null);
  const [limit, setLimit] = useState(6);
  const list = frozen ?? items;
  // Etiqueta «En línea / Ya se fue» solo en la actividad más reciente de cada visitante (las demás llevan solo el punto).
  const latest = useMemo(() => { const seen = new Set<string>(); const ids = new Set<number>();
    for (const e of list) { const k = e.lid ?? `x${e.id}`; if (!seen.has(k)) { seen.add(k); ids.add(e.id); } } return ids; }, [list]);
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key.toLowerCase() !== "p" || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if ((ev.target as HTMLElement)?.closest("input, textarea, select, [contenteditable]")) return;
      setFrozen((f) => (f ? null : items));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items]);
  const fresh = frozen ? items.filter((e) => !frozen.some((f) => f.id === e.id)).length : 0;
  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter)!;
    if (f.key === "online") return list.filter((e) => e.online);
    return f.kinds.length ? list.filter((e) => f.kinds.includes(e.kind)) : list;
  }, [list, filter]);
  return (
    <Card step={11} title="Actividad en vivo" aside={
      <button type="button" onClick={() => setFrozen(frozen ? null : items)} aria-pressed={!!frozen}
        className="press min-h-11 rounded-[8px] border border-line px-3 text-[14px] font-medium text-ink">
        {frozen ? `Reanudar${fresh ? ` (${fresh} nuevas)` : ""}` : "Pausar"}<kbd className="ml-2 hidden rounded border border-line px-1 text-[11px] text-ink-3 lg:inline">P</kbd>
      </button>}>
      <div className="relative -mx-1 mb-3"><div role="group" aria-label="Filtrar actividad" className="flex gap-1.5 overflow-x-auto px-1 pb-1 pr-8">
        {FILTERS.map((f) => (
          <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}
            className={`press min-h-11 shrink-0 rounded-full border px-2.5 text-[13px] font-medium ${filter === f.key ? "border-pink bg-pink text-ink" : "border-line bg-surface text-ink-2"}`}>
            {f.label}
          </button>
        ))}
      </div><span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-surface to-surface/0" /></div>
      {shown.length === 0 ? (
        <div className="rounded-[16px] border border-dashed border-line p-6 text-center">
          <p className="text-[14px] font-semibold text-ink">{list.length === 0 ? "Todavía no hay actividad hoy" : filter === "online" ? "Nadie de esta lista sigue en la tienda" : "Nada de este tipo en las últimas 24 h"}</p>
          <p className="mt-1 text-[14px] text-ink-3">Cada visita, joya agregada o pago aparecerá aquí al instante.</p>
        </div>
      ) : (
        <ol className="divide-y divide-pink/50" aria-live={frozen ? "off" : "polite"} aria-relevant="additions">
          {shown.slice(0, limit).map((e) => {
            const k = KIND[e.kind];
            const meta = [e.city ?? placeLabel(e), sourceLabel(e.source, e.medium), deviceLabel(e.device)];
            const when = ago(e.at, now);
            const fresh = e.kind === "purchase" && now - new Date(e.at).getTime() < 60_000;
            const who = e.lid ? e.lid.slice(0, 4).toUpperCase() : null;
            return (
              <li key={e.id} className={`fade-in flex gap-3 py-3 ${fresh ? "shine -mx-2 rounded-[8px] bg-gold-soft/60 px-2" : ""}`} title={e.lid ? `Visitante temporal ${e.lid.slice(0, 4).toUpperCase()} (cambia tras 30 min sin actividad)` : undefined}>
                <span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-full ${k.tone}`}><k.icon aria-hidden="true" size={16} strokeWidth={2} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-2"><p className="min-w-0 flex-1 text-[14px] leading-snug text-ink">{describe(e)}</p>
                    <time dateTime={e.at} title={time.format(new Date(e.at))} className="shrink-0 pt-0.5 text-[12px] tabular text-ink-3">{when}</time></div>
                  <p className="mt-1 flex min-w-0 items-center gap-1.5 text-[12px] text-ink-3">
                    <span className={`size-2 shrink-0 rounded-full ${e.online ? "bg-success" : "bg-ink-3/40"}`} aria-hidden="true" />
                    {latest.has(e.id) && <span className={`shrink-0 font-medium ${e.online ? "text-success" : "text-ink-3"}`}>{e.online ? "En línea" : "Ya se fue"}<span aria-hidden="true"> ·</span></span>}
                    {!latest.has(e.id) && <span className="sr-only">{e.online ? "En línea" : "Ya se fue"}</span>}
                    {who && <span className="inline-flex shrink-0 items-center gap-1 font-medium text-ink-2"><span aria-hidden="true" className={`size-2 rounded-[2px] ${WHO[parseInt(who, 16) % WHO.length]}`} />{who}<span aria-hidden="true" className="font-normal text-ink-3"> ·</span></span>}
                    <span className="min-w-0 truncate">{meta.join(" · ")}</span>
                  </p>

                </div>
              </li>
            );
          })}
        </ol>
      )}
      {shown.length > limit && (
        <button type="button" onClick={() => setLimit((l) => l + 20)} className="press mt-2 min-h-11 w-full rounded-[8px] border border-line text-[14px] font-medium text-ink">
          Ver más actividad ({shown.length - limit})
        </button>
      )}
    </Card>
  );
}
