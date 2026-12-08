import Link from "next/link";
import { Plus } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { ActionForm } from "@/components/admin/forms";
import { Card, Disclosure, btnPrimary, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { ConfirmDelete } from "@/components/admin/finance/ConfirmDelete";
import { CampaignDates } from "@/components/admin/finance/CampaignDates";
import { CountUp } from "@/components/admin/CountUp";
import { CampaignLink } from "@/components/admin/finance/CampaignLink";
import { formatUSDTagged } from "@/lib/money";
import { adLink } from "@/lib/utm";
import { createCampaignLink, deleteAdCampaign, saveAdCampaign } from "../packaging-actions";

export const metadata = { title: "Publicidad" };

const PLATFORM: Record<string, string> = { meta: "Instagram / Facebook", google: "Google", tiktok: "TikTok", pinterest: "Pinterest", influencer: "Influencer", other: "Otra" };
type Camp = { id: string; name: string; platform: string; starts_on: string; ends_on: string | null; notes: string | null; utm_campaign: string | null };
type Result = { spend_cents: number; anon_entries: number; measured_sessions: number; carts: number; orders: number; orders_by_code: number; revenue_cents: number; profit_cents: number };
const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://maxlojewelry.com";

/** Resultados de una campaña: solo lo que tiene evidencia (enlace del anuncio, código de descuento o misma clienta con permiso). */
function Results({ r }: { r: Result }) {
  const spend = Number(r.spend_cents);
  const cpa = r.orders > 0 && spend > 0 ? formatUSDTagged(Math.round(spend / r.orders)) : "—";
  const roas = spend > 0 && r.revenue_cents > 0 ? `${(r.revenue_cents / spend).toLocaleString("es-US", { maximumFractionDigits: 2 })}×` : "—";
  const after = Number(r.profit_cents) - spend;
  const cells: [string, string, string?][] = [
    ["Visitas", String(r.anon_entries), "conteo anónimo, aprox."],
    ["Con permiso", String(r.measured_sessions), "sesiones medidas"],
    ["Carritos", String(r.carts), "de visitas con permiso"],
    ["Ventas atribuidas", String(r.orders), r.orders_by_code ? `${r.orders_by_code} por código` : undefined],
    ["Ingresos", formatUSDTagged(Number(r.revenue_cents)), "netos de descuentos"],
    ["Costo por venta", cpa, "CPA"],
    ["Retorno", roas, "ROAS: ingresos ÷ inversión"],
    ["Ganancia tras publicidad", formatUSDTagged(after), "ganancia de esas ventas − inversión"],
  ];
  return (
    <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {cells.map(([t, v, h]) => (
        <div key={t} className="min-w-0 rounded-[8px] bg-ivory p-2.5">
          <dt className="text-[12px] font-semibold text-ink-2">{t}</dt>
          <dd className={`mt-1 text-[16px] font-semibold leading-tight tabular ${t === "Ganancia tras publicidad" && after < 0 ? "text-danger" : ""}`}>{v}</dd>
          {h && <dd className="text-[12px] leading-snug text-ink-2">{h}</dd>}
        </div>
      ))}
    </dl>
  );
}
const date = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });

/** Publicidad = gastos reales. Cada pago se registra en Gastos › Publicidad y se asocia a su campaña (una sola fuente). */
export default async function AdsPage() {
  const { sb } = await requireAdmin("admin");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  const [{ data }, { data: spend }, { data: loose }, { data: resultsRaw }] = await Promise.all([
    sb.from("ad_campaigns").select("id,name,platform,starts_on,ends_on,notes,utm_campaign").order("starts_on", { ascending: false }),
    sb.from("v_campaign_spend").select("campaign_id,spend_cents,entries"),
    sb.from("expenses").select("amount_usd_cents,expense_categories!inner(code)").eq("expense_categories.code", "ads").is("campaign_id", null).is("voided_at", null),
    sb.rpc("admin_ad_results"),
  ]);
  const results = (resultsRaw ?? {}) as Record<string, Result>;
  const camps = (data ?? []) as Camp[];
  const by = new Map(((spend ?? []) as { campaign_id: string; spend_cents: number; entries: number }[]).map((s) => [s.campaign_id, s]));
  const looseCents = ((loose ?? []) as { amount_usd_cents: number }[]).reduce((n, e) => n + e.amount_usd_cents, 0);
  const totalCents = camps.reduce((n, c) => n + Number(by.get(c.id)?.spend_cents ?? 0), 0) + looseCents;
  const byPlatform = Object.entries(camps.reduce<Record<string, number>>((acc, c) => { acc[c.platform] = (acc[c.platform] ?? 0) + Number(by.get(c.id)?.spend_cents ?? 0); return acc; }, {}))
    .filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);

  const form = (
    <ActionForm action={saveAdCampaign} submitLabel="Crear campaña" primary>
      <label className={labelCls}>Nombre<input name="name" required maxLength={120} placeholder="Ej: Lanzamiento sets Navidad" className={inputCls} /></label>
      <label className={labelCls}>Dónde
        <select name="platform" defaultValue="meta" className={inputCls}>{Object.entries(PLATFORM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </label>
      <CampaignDates today={today} />
      <label className={labelCls}><span>Notas <span className={helpCls}>(opcional)</span></span><input name="notes" maxLength={500} className={inputCls} /></label>
    </ActionForm>
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
      <div className="grid grid-cols-1 gap-6">
        <Card step={1} className="filete-doble p-6!">
          <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Gastado en publicidad</p>
          <p className={`mt-2 font-display leading-none tabular ${totalCents > 0 ? "text-[48px]" : "text-[32px]"}`}><CountUp value={totalCents} format="usd-tag" /></p>
          <p className="mt-2 text-[14px] text-ink-2">{totalCents > 0 ? "Solo lo que pagaste de verdad, sin porcentajes supuestos." : "Aún no registras pagos. Crea una campaña y anota cada pago para ver cuánto te cuesta cada una."}</p>
          {camps.length > 0 && <Link href="/admin/finanzas/gastos?cat=ads#nuevo-gasto" className={`${btnPrimary} mt-4 w-full sm:w-auto`}><Plus aria-hidden="true" size={16} /> Registrar un pago de publicidad</Link>}
          {byPlatform.length > 0 && (
            <ul className="mt-4 grid gap-1 text-[14px]">
              {byPlatform.map(([p, v]) => <li key={p} className="flex justify-between gap-3"><span>{PLATFORM[p] ?? p}</span><span className="font-semibold tabular">{formatUSDTagged(v)}</span></li>)}
              {looseCents > 0 && <li className="flex justify-between gap-3 text-ink-2"><span>Sin campaña</span><span className="tabular">{formatUSDTagged(looseCents)}</span></li>}
            </ul>
          )}
        </Card>

        <Card title={camps.length ? `Campañas (${camps.length})` : "Tu primera campaña"} step={2}>
          {camps.length === 0 ? (
            <>
              <ol className="mb-4 grid gap-3 text-[14px]">
                {["Crea la campaña: nombre, dónde y fechas.", "Paga el anuncio donde lo publiques.", "Registra cada pago y elige la campaña: así ves cuánto te costó cada una."].map((step, i) => (
                  <li key={step} className="flex items-start gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-gold/15 text-[13px] font-semibold text-gold-deep">{i + 1}</span><span className="pt-0.5">{step}</span></li>
                ))}
              </ol>
              <div className="border-t border-line pt-4 lg:hidden">{form}</div>
              <p className={`mt-3 ${helpCls}`}>¿Ya pagaste sin campaña? <Link href="/admin/finanzas/gastos?cat=ads#nuevo-gasto" className="font-semibold text-ink underline underline-offset-4">Regístralo en Gastos</Link>.</p>
            </>
          ) : (
            <ul className="divide-y divide-line">
              {camps.map((c) => {
                const s = by.get(c.id);
                return (
                  <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold">{c.name}</p>
                      <p className="text-[13px] text-ink-2">{PLATFORM[c.platform] ?? c.platform} · {date(c.starts_on)}{c.ends_on ? ` – ${date(c.ends_on)}` : " · en curso"}</p>
                      <Link href={`/admin/finanzas/gastos?cat=ads&campaign=${c.id}#nuevo-gasto`} className="press mt-1 inline-flex min-h-11 items-center gap-1 text-[14px] font-semibold underline underline-offset-4">
                        <Plus aria-hidden="true" size={14} /> Registrar un pago
                      </Link>
                      <CampaignLink id={c.id} link={c.utm_campaign ? adLink(SITE, c.platform, c.utm_campaign) : null} create={createCampaignLink} />
                      {results[c.id] && <Results r={results[c.id]!} />}
                    </div>
                    <div className="flex shrink-0 items-start gap-2">
                      <span className="text-right">
                        <span className="block text-[16px] font-semibold tabular">{formatUSDTagged(Number(s?.spend_cents ?? 0))}</span>
                        <span className={`block ${helpCls}`}>{s?.entries ? `${s.entries} ${s.entries === 1 ? "pago" : "pagos"}` : "sin pagos"}</span>
                      </span>
                      {!s?.entries && <ConfirmDelete action={deleteAdCampaign} id={c.id} label={`Eliminar ${c.name}`} question={`¿Eliminar la campaña “${c.name}”? No tiene pagos registrados.`} />}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {camps.length > 0 && <Disclosure label="Crear otra campaña" className="mt-2 border-t border-line pt-2 lg:hidden"><div className="pt-2">{form}</div></Disclosure>}
        </Card>

        <Card title="Cómo medir un anuncio de Instagram" step={3}>
          <ol className="grid gap-3 text-[14px] leading-[1.5]">
            {[
              "Copia el enlace de la campaña (arriba). Lleva el nombre de la campaña y la marca «paid» para que la tienda sepa que la visita viene del anuncio.",
              "En la app de Instagram toca «Promocionar» en la publicación, elige «Visitas a tu sitio web» y pega el enlace completo en la dirección web. No necesitas página de Facebook para esto (el Administrador de anuncios de Meta sí la pide).",
              "Haz una prueba: abre el anuncio desde la vista previa y revisa en Analítica › Campañas que aparezca el nombre de la campaña. Si Instagram quitara el final del enlace, usa además un código de descuento con el mismo nombre de campaña: también cuenta como evidencia.",
              "Un anuncio que ya está activo no cambia su enlace: hay que crear una promoción nueva con el enlace de la campaña.",
              "Registra lo que pagues en Gastos › Publicidad eligiendo esta campaña. Aquí verás visitas, carritos, ventas, costo por venta y retorno.",
            ].map((t, i) => (
              <li key={i} className="flex items-start gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-gold/15 text-[13px] font-semibold text-gold-deep">{i + 1}</span><span className="min-w-0 pt-0.5">{t}</span></li>
            ))}
          </ol>
          <p className={`mt-4 ${helpCls}`}>Una venta solo se atribuye a una campaña con evidencia: la clienta usó su código de descuento, o llegó por su enlace (con permiso de cookies) en la misma visita o en los 7 días anteriores. Si no hay evidencia, la venta no se asigna a ninguna campaña.</p>
        </Card>
      </div>

      <Card title="Crear campaña" step={4} className="max-lg:hidden">{form}</Card>
    </div>
  );
}
