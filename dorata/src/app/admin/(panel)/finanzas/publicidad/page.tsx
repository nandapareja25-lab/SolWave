import { requireAdmin } from "@/server/admin/auth";
import { loadFinanceSettings } from "@/server/admin/finance";
import { ActionForm } from "@/components/admin/forms";
import { Card, btnPrimary, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { ConfirmDelete } from "@/components/admin/finance/ConfirmDelete";
import { CountUp } from "@/components/admin/CountUp";
import { formatUSDTagged } from "@/lib/money";
import { deleteAdCampaign, saveAdCampaign, saveAdsPct } from "../packaging-actions";

export const metadata = { title: "Publicidad" };

const PLATFORM: Record<string, string> = { meta: "Instagram / Facebook", google: "Google", tiktok: "TikTok", pinterest: "Pinterest", influencer: "Influencer", other: "Otra" };
type Camp = { id: string; name: string; platform: string; starts_on: string; ends_on: string | null; spend_usd: number; notes: string | null };
const date = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("es-US", { day: "numeric", month: "short", year: "numeric" });

export default async function AdsPage() {
  const { sb } = await requireAdmin("admin");
  const [s, { data }] = await Promise.all([
    loadFinanceSettings(sb),
    sb.from("ad_campaigns").select("id,name,platform,starts_on,ends_on,spend_usd,notes").order("starts_on", { ascending: false }),
  ]);
  const camps = (data ?? []) as Camp[];
  const totalCents = Math.round(camps.reduce((n, c) => n + Number(c.spend_usd), 0) * 100);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
      <div className="grid grid-cols-1 gap-6">
        <Card step={1} className="filete-doble p-6!">
          <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Gastado en publicidad</p>
          <p className="mt-2 font-display text-[48px] leading-none tabular"><CountUp value={totalCents} format="usd-tag" /></p>
          <p className="mt-2 text-[14px] text-ink-2">{camps.length ? `${camps.length} ${camps.length === 1 ? "campaña registrada" : "campañas registradas"}. Es lo que pagaste de verdad, aparte del porcentaje que reservas en cada venta.` : "Aún no registras campañas. Cuando pagues una, anótala aquí con lo que gastaste."}</p>
        </Card>

        {camps.length === 0 ? (
          <a href="#registrar" className={`${btnPrimary} w-full sm:w-fit`}>Registrar mi primera campaña</a>
        ) : (
        <Card title={`Campañas (${camps.length})`} step={2}>
          {(
            <ul className="divide-y divide-line">
              {camps.map((c) => (
                <li key={c.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold">{c.name}</p>
                    <p className="text-[13px] text-ink-2">{PLATFORM[c.platform] ?? c.platform} · {date(c.starts_on)}{c.ends_on ? ` – ${date(c.ends_on)}` : " · en curso"}{c.notes ? ` · ${c.notes}` : ""}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-[16px] font-semibold tabular">{formatUSDTagged(Math.round(Number(c.spend_usd) * 100))}</span>
                    <ConfirmDelete action={deleteAdCampaign} id={c.id} label={`Eliminar ${c.name}`} question={`¿Eliminar la campaña “${c.name}”?`} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6">
        <Card title="Reserva por venta" step={3}
          aside={s.adsPct == null ? <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[12px] font-semibold text-gold-deep">Sin definir</span> : undefined}>
          <ActionForm action={saveAdsPct} submitLabel="Guardar porcentaje">
            <label className={labelCls}>Publicidad (% de cada venta)
              <input name="ads_pct" inputMode="decimal" defaultValue={s.adsPct == null ? "" : String(s.adsPct)} placeholder="Sin definir" className={`${inputCls} tabular`} />
              <span className={helpCls}>Déjalo vacío hasta decidirlo. Mientras tanto la ganancia estimada sale como provisional (nunca se toma como 0 %).</span>
            </label>
          </ActionForm>
        </Card>

        <Card id="registrar" title="Registrar campaña" step={4}>
          <ActionForm action={saveAdCampaign} submitLabel="Registrar campaña">
            <label className={labelCls}>Nombre<input name="name" required maxLength={120} placeholder="Ej: Lanzamiento sets Navidad" className={inputCls} /></label>
            <label className={labelCls}>Dónde
              <select name="platform" defaultValue="meta" className={inputCls}>{Object.entries(PLATFORM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
              <label className={labelCls}>Empezó<input name="starts_on" type="date" required max={today} className={`${inputCls} min-w-0`} /></label>
              <label className={labelCls}><span>Terminó <span className={helpCls}>(opcional)</span></span><input name="ends_on" type="date" className={`${inputCls} min-w-0`} /></label>
            </div>
            <label className={labelCls}>Gastado (USD)<input name="spend" inputMode="decimal" required placeholder="Ej: 45.50" className={`${inputCls} tabular`} /></label>
            <label className={labelCls}><span>Notas <span className={helpCls}>(opcional)</span></span><input name="notes" maxLength={500} className={inputCls} /></label>
          </ActionForm>
        </Card>
      </div>
    </div>
  );
}
