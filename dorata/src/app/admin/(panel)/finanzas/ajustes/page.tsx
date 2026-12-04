import { requireAdmin } from "@/server/admin/auth";
import { loadFinanceSettings } from "@/server/admin/finance";
import { ActionForm } from "@/components/admin/forms";
import Link from "next/link";
import { Card, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { priceTiers } from "@/lib/pricing";
import { formatUSDTagged } from "@/lib/money";
import { saveFinanceSettings } from "../actions";

export const metadata = { title: "Ajustes de precios" };

const usd = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2));
const pct = (v: number | null) => (v == null ? "" : String(v));

export default async function FinanceSettingsPage() {
  const { sb } = await requireAdmin("admin");
  const s = await loadFinanceSettings(sb);
  // Ejemplo vivo: una pieza que te cuesta $12 con tus ajustes actuales.
  const example = priceTiers(1200, { ...s, packagingCents: 0, variablePct: s.variablePct + (s.adsPct ?? 0) + (s.warrantyPct ?? 0) });
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <ActionForm action={saveFinanceSettings} submitLabel="Guardar ajustes">
        <Card title="Tus márgenes de ganancia" step={1}>
          <p className="mb-4 text-[14px] text-ink-2">
            Qué parte del precio quieres que te quede limpia, después de pagar la pieza, el empaque y la comisión del pago.
            Tú decides los números; si dejas uno vacío, ese precio no se sugiere.
          </p>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {([["minimum", "Mínimo", s.margins.minimum, "Por debajo de esto no vendes"], ["competitive", "Competitivo", s.margins.competitive, "Para promociones"],
               ["recommended", "Recomendado", s.margins.recommended, "Tu precio normal"], ["premium", "Premium", s.margins.premium, "Piezas especiales"]] as const).map(([k, l, v, h]) => (
              <label key={k} className={labelCls}>{l} (%)
                <input name={k} inputMode="decimal" defaultValue={pct(v)} placeholder="Ej: 50" className={`${inputCls} tabular`} />
                <span className={helpCls}>{h}</span>
              </label>
            ))}
          </div>
          <p className={`mt-3 ${helpCls}`}>Deben ir de menor a mayor. Margen 50 % = de cada $100 vendidos, te quedan $50.</p>
        </Card>

        <Card title="Lo que cuesta cada venta" step={2}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={labelCls}>Publicidad (% de cada venta)
              <input name="ads_pct" inputMode="decimal" defaultValue={pct(s.adsPct)} placeholder="Sin definir" className={`${inputCls} tabular`} />
              <span className={helpCls}>Déjalo vacío hasta decidirlo: mientras tanto la ganancia sale como provisional. El gasto real va en <Link href="/admin/finanzas/publicidad" className="underline underline-offset-4">Publicidad</Link>.</span>
            </label>
            <label className={labelCls}>Reserva para garantías (%)
              <input name="warranty_pct" inputMode="decimal" defaultValue={pct(s.warrantyPct)} placeholder="Ej: 5" className={`${inputCls} tabular`} />
              <span className={helpCls}>Se aparta de cada venta para cubrir cambios por garantía.</span>
            </label>
            <label className={labelCls}>Descuento de lanzamiento máximo (%)
              <input name="launch_pct" inputMode="decimal" defaultValue={pct(s.launchMaxPct)} placeholder="Ej: 10" className={`${inputCls} tabular`} />
              <span className={helpCls}>Se usa para mostrar cuánto ganarías con ese descuento. No crea ningún cupón.</span>
            </label>
            <label className={labelCls}>Merma u otros gastos (%)
              <input name="variable_pct" inputMode="decimal" defaultValue={pct(s.variablePct)} placeholder="0" className={`${inputCls} tabular`} />
              <span className={helpCls}>Piezas que se pierden o dañan. Déjalo en 0 si no aplica.</span>
            </label>
            <label className={labelCls}>Comisión del pago con tarjeta (%)
              <input name="fee_pct" inputMode="decimal" defaultValue={pct(s.feePct)} className={`${inputCls} tabular`} />
            </label>
            <label className={labelCls}>Comisión fija por pago (USD)
              <input name="fee_fixed" inputMode="decimal" defaultValue={usd(s.feeFixedCents)} className={`${inputCls} tabular`} />
            </label>
          </div>
          <p className={`mt-3 ${helpCls}`}>2,9 % + $0.30 es la tarifa estándar de Stripe en EE. UU. Cuando abras tu cuenta, confirma la tuya y cámbiala aquí si es distinta. El empaque ya no va aquí: cada producto usa el de su tipo en <Link href="/admin/finanzas/empaques" className="underline underline-offset-4">Empaques</Link>.</p>
        </Card>

        <Card title="Fabricación y redondeo" step={3}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={labelCls}>Valor de tu hora de trabajo (USD)
              <input name="labor_rate" inputMode="decimal" defaultValue={usd(s.laborRateCents)} placeholder="Ej: 15.00" className={`${inputCls} tabular`} />
              <span className={helpCls}>Se usa en las recetas de pulseras que armas tú.</span>
            </label>
            <label className={labelCls}>Cómo terminan los precios
              <select name="rounding" defaultValue={s.rounding} className={inputCls}>
                <option value="x.99">$29.99</option><option value="x.95">$29.95</option><option value="x.00">$30.00</option><option value="none">Sin redondear</option>
              </select>
              <span className={helpCls}>Siempre se redondea hacia arriba: nunca baja tu margen.</span>
            </label>
          </div>
        </Card>

        <Card title="Referencias del mercado" step={4}>
          <div className="grid grid-cols-2 gap-4">
            <label className={labelCls}>Vigencia (días)
              <input name="freshness" type="number" min={7} max={730} required defaultValue={s.freshnessDays} className={`${inputCls} tabular`} />
              <span className={helpCls}>Referencias más viejas no cuentan.</span>
            </label>
            <label className={labelCls}>Mínimo para “respaldado”
              <input name="min_refs" type="number" min={1} max={20} required defaultValue={s.minRefs} className={`${inputCls} tabular`} />
              <span className={helpCls}>Referencias comparables.</span>
            </label>
          </div>
        </Card>
      </ActionForm>

      <aside className="rounded-[4px] border border-line bg-ivory p-4 lg:sticky lg:top-6" aria-label="Ejemplo con tus ajustes">
        <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Ejemplo</p>
        <p className="mt-1 text-[15px]">Una pieza que te cuesta <strong className="tabular">$12.00</strong> se vendería así:</p>
        <ul className="mt-3 divide-y divide-line">
          {example.map((t) => (
            <li key={t.key} className="flex items-baseline justify-between gap-3 py-2">
              <span className="text-[14px] text-ink-2">{t.label}</span>
              <span className="text-right"><strong className="tabular text-[17px]">{formatUSDTagged(t.priceCents)}</strong><span className={`block ${helpCls}`}>te quedan {formatUSDTagged(t.profitCents)}</span></span>
            </li>
          ))}
        </ul>
        {!s.marginsDefined && <p className="mt-2 text-[13px] text-gold-deep">Solo se ve el precio para no perder hasta que escribas tus márgenes.</p>}
      </aside>
    </div>
  );
}
