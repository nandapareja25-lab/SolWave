import Link from "next/link";
import { Plus } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { ActionForm } from "@/components/admin/forms";
import { Card, Disclosure, btnPrimary, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { ConfirmDelete } from "@/components/admin/finance/ConfirmDelete";
import { CampaignDates } from "@/components/admin/finance/CampaignDates";
import { CountUp } from "@/components/admin/CountUp";
import { formatUSDTagged } from "@/lib/money";
import { deleteAdCampaign, saveAdCampaign } from "../packaging-actions";

export const metadata = { title: "Publicidad" };

const PLATFORM: Record<string, string> = { meta: "Instagram / Facebook", google: "Google", tiktok: "TikTok", pinterest: "Pinterest", influencer: "Influencer", other: "Otra" };
type Camp = { id: string; name: string; platform: string; starts_on: string; ends_on: string | null; notes: string | null };
const date = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric" });

/** Publicidad = gastos reales. Cada pago se registra en Gastos › Publicidad y se asocia a su campaña (una sola fuente). */
export default async function AdsPage() {
  const { sb } = await requireAdmin("admin");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  const [{ data }, { data: spend }, { data: loose }] = await Promise.all([
    sb.from("ad_campaigns").select("id,name,platform,starts_on,ends_on,notes").order("starts_on", { ascending: false }),
    sb.from("v_campaign_spend").select("campaign_id,spend_cents,entries"),
    sb.from("expenses").select("amount_usd_cents,expense_categories!inner(code)").eq("expense_categories.code", "ads").is("campaign_id", null).is("voided_at", null),
  ]);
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
      </div>

      <Card title="Crear campaña" step={3} className="max-lg:hidden">{form}</Card>
    </div>
  );
}
