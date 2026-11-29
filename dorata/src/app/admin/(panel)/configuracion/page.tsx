import { requireAdmin } from "@/server/admin/auth";
import { Card, areaCls, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { ActionForm } from "@/components/admin/forms";
import { BUSINESS_TIMEZONES, formatInZone, tzLabel, utcToWallTime } from "@/lib/tz";
import { StoreModeFields, type ReadinessCheck } from "@/components/admin/StoreModeFields";
import { saveAnalyticsSettings, saveGeneral, saveRate, saveStoreMode } from "./actions";

export const metadata = { title: "Configuración" };


export default async function StoreConfigPage() {
  const { sb, role } = await requireAdmin("admin");
  const [{ data: s }, { data: b }, { data: rates }, { data: readiness }] = await Promise.all([
    sb.from("store_settings").select("store_mode,live_at,maintenance_message,timezone,contact_email,privacy_email,legal_name,whatsapp_e164,social_links,packaging_note,newsletter_enabled").eq("id", 1).single(),
    sb.from("business_settings").select("cop_per_usd,cop_rate_updated_at,cart_abandon_minutes,session_timeout_minutes,analytics_retention_days").eq("id", 1).single(),
    sb.from("exchange_rates").select("cop_per_usd,note,effective_at").order("effective_at", { ascending: false }).limit(5),
    sb.rpc("admin_store_readiness"),
  ]);
  if (!s) return <p>No se pudo cargar la configuración.</p>;
  const tz = s.timezone as string;
  const social = (s.social_links ?? {}) as Record<string, string>;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Estado de la tienda" step={1}>
        <ActionForm action={saveStoreMode} submitLabel="Guardar estado de la tienda">
          <StoreModeFields mode={s.store_mode} liveAt={utcToWallTime(s.live_at, tz)} maintenance={(s.maintenance_message as Record<string, string>)?.es ?? ""} timezone={tz}
            readiness={readiness as { ready: boolean; checks: ReadinessCheck[] } | null} />
        </ActionForm>
      </Card>

      <Card id="contacto" title="Contacto, datos legales, redes y presentación" step={2}>
        <ActionForm action={saveGeneral} submitLabel="Guardar contacto y presentación">
          <label className={labelCls}>Correo de contacto
            <input name="contact_email" type="email" defaultValue={s.contact_email ?? ""} placeholder="Ej: hola@tu-dominio.com" className={inputCls} />
            {!s.contact_email && <span className="text-[12px] font-normal text-gold-deep">Sin correo, tus clientas no tienen cómo escribirte desde la tienda.</span>}
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={labelCls}>Nombre legal de la empresa
              <input name="legal_name" maxLength={160} defaultValue={s.legal_name ?? ""} placeholder="Como aparece en tus documentos" className={inputCls} />
              <span className={helpCls}>Aparece en políticas, recibos y certificados. Requisito para abrir la venta.</span>
            </label>
            <label className={labelCls}>Correo para temas de privacidad
              <input name="privacy_email" type="email" defaultValue={s.privacy_email ?? ""} placeholder="Ej: privacidad@tu-dominio.com" className={inputCls} />
              <span className={helpCls}>Donde llegan las solicitudes de datos personales. Puede ser el mismo de contacto.</span>
            </label>
          </div>
          <label className={labelCls}>
            WhatsApp
            <input name="whatsapp_e164" inputMode="tel" placeholder="Ej: +1 305 555 0100" defaultValue={s.whatsapp_e164 ?? ""} className={inputCls} />
            <span className={helpCls}>Con + y código de país. Mientras esté vacío, el botón de WhatsApp no aparece en la tienda.</span>
          </label>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className={labelCls}>Instagram<input name="instagram" defaultValue={social.instagram ?? ""} placeholder="https://www.instagram.com/…" className={inputCls} /></label>
            <label className={labelCls}>TikTok<input name="tiktok" defaultValue={social.tiktok ?? ""} placeholder="https://www.tiktok.com/@…" className={inputCls} /></label>
            <label className={labelCls}>Facebook<input name="facebook" defaultValue={social.facebook ?? ""} placeholder="https://www.facebook.com/…" className={inputCls} /></label>
          </div>
          <label className={labelCls}>
            Texto de empaque (déjalo vacío para no mencionarlo)
            <textarea name="packaging_note" rows={2} maxLength={160} defaultValue={(s.packaging_note as Record<string, string>)?.es ?? ""} className={`resize-none ${areaCls}`} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={labelCls}>
              Zona horaria del negocio
              <select name="timezone" defaultValue={tz} className={inputCls}>
                {BUSINESS_TIMEZONES.map((z) => <option key={z} value={z}>{tzLabel(z)}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-3 self-end text-[14px]">
              <input type="checkbox" name="newsletter_enabled" defaultChecked={s.newsletter_enabled} className="size-5 accent-[var(--ink)]" />
              Mostrar suscripción a novedades en la tienda
            </label>
          </div>
        </ActionForm>
      </Card>

      {role !== "staff" && b && (
        <Card id="analitica" title="Analítica y carritos" step={3}>
          <p className="mb-4 text-[14px] text-ink-2">Definen cómo se cuentan las visitas y cuándo un carrito pasa a “abandonado” en Analíticas.</p>
          <ActionForm action={saveAnalyticsSettings} submitLabel="Guardar analítica">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={labelCls}>Carrito abandonado tras (minutos sin actividad)
                <input name="cart_abandon_minutes" type="number" inputMode="numeric" min={15} max={10080} required defaultValue={b.cart_abandon_minutes} className={`${inputCls} tabular`} />
                <span className={helpCls}>Con productos y sin pedido. De 15 minutos a 7 días.</span>
              </label>
              <label className={labelCls}>Visita termina tras (minutos sin actividad)
                <input name="session_timeout_minutes" type="number" inputMode="numeric" min={5} max={240} required defaultValue={b.session_timeout_minutes} className={`${inputCls} tabular`} />
                <span className={helpCls}>Si vuelve después, cuenta como otra visita. De 5 a 240 minutos.</span>
              </label>
            </div>
            <p className={helpCls}>El detalle de visitas se borra solo a los {b.analytics_retention_days} días; los totales por día se conservan.</p>
          </ActionForm>
        </Card>
      )}

      {role !== "staff" && (
        <Card title="Tasa de cambio COP / USD" step={4}>
          <p className="mb-4 text-[14px] text-ink-2">
            Se usa para convertir el costo de tus piezas compradas en pesos colombianos. No cambia sola: tú la defines.
            {b?.cop_per_usd ? <> Vigente: <strong className="tabular">{Number(b.cop_per_usd).toLocaleString("es-US")} COP</strong> por 1 USD{b.cop_rate_updated_at ? ` (desde ${formatInZone(b.cop_rate_updated_at, tz)})` : ""}.</> : <> Aún no hay tasa definida.</>}
          </p>
          <ActionForm action={saveRate} submitLabel="Guardar tasa">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={labelCls}>COP por 1 USD<input name="cop_per_usd" inputMode="decimal" required placeholder="Ej: 4100" className={inputCls} /></label>
              <label className={labelCls}>Nota (opcional)<input name="note" maxLength={200} placeholder="Tasa de mi compra de diciembre" className={inputCls} /></label>
            </div>
          </ActionForm>
          {(rates ?? []).length > 0 && (
            <ul className="mt-4 divide-y divide-line text-[13px] text-ink-2">
              {(rates ?? []).map((r) => (
                <li key={r.effective_at} className="flex justify-between gap-3 py-2"><span>{formatInZone(r.effective_at, tz)}{r.note ? ` · ${r.note}` : ""}</span><span className="tabular font-semibold text-ink">{Number(r.cop_per_usd).toLocaleString("es-US")}</span></li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
