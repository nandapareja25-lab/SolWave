import Link from "next/link";
import { requireAdmin } from "@/server/admin/auth";
import { Card, areaCls, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { ActionForm } from "@/components/admin/forms";
import { BUSINESS_TIMEZONES, tzLabel, utcToWallTime } from "@/lib/tz";
import { StoreModeFields, type ReadinessCheck } from "@/components/admin/StoreModeFields";
import { saveReturnAddress } from "../pedidos/actions";
import { PushToggle } from "@/components/admin/PushToggle";
import { saveAnalyticsSettings, saveGeneral, saveStoreMode, saveTaxMode, testEmail, testInbound, verifyStripe } from "./actions";

export const metadata = { title: "Configuración" };


export default async function StoreConfigPage() {
  const { sb, role } = await requireAdmin("admin");
  const [{ data: s }, { data: b }, { data: readiness }] = await Promise.all([
    sb.from("store_settings").select("store_mode,live_at,maintenance_message,timezone,contact_email,privacy_email,legal_name,whatsapp_e164,social_links,packaging_note,newsletter_enabled").eq("id", 1).single(),
    sb.from("business_settings").select("cart_abandon_minutes,session_timeout_minutes,analytics_retention_days,tax_mode,payments_ready,email_ready").eq("id", 1).single(),
    sb.rpc("admin_store_readiness"),
  ]);
  const { data: priv } = await sb.from("private_settings").select("return_address").eq("id", 1).maybeSingle();
  if (!s) return <p>No se pudo cargar la configuración.</p>;
  const tz = s.timezone as string;
  const social = (s.social_links ?? {}) as Record<string, string>;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card id="avisos" title="Avisos de pedidos en tu celular" step={1}>
        <PushToggle publicKey={process.env.VAPID_PUBLIC_KEY ?? null} />
      </Card>

      <Card id="estado" title="Estado de la tienda" step={1}>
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
          <label className={labelCls}>
            Texto de empaque en inglés (lo ven quienes compran en inglés)
            <textarea name="packaging_note_en" rows={2} maxLength={160} defaultValue={(s.packaging_note as Record<string, string>)?.en ?? ""} className={`resize-none ${areaCls}`} />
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
        <Card id="cobros" title="Cobros e impuestos" step={3}>
          <div className="grid gap-5">
            <div>
              <p className="text-[14px] font-semibold">Pago en línea (Stripe)</p>
              <p className={`mt-1 text-[14px] ${b.payments_ready ? "text-success" : "text-gold-deep"}`}>
                {b.payments_ready ? "Conectado y verificado." : "Sin verificar: la tienda no puede cobrar todavía."}
              </p>
              <ActionForm action={verifyStripe} submitLabel="Verificar conexión con Stripe" primary>
                <p className={helpCls}>Comprueba la clave guardada en el servidor sin mover dinero. Con clave de prueba solo se puede comprar desde la vista previa.</p>
              </ActionForm>
            </div>
            <div>
              <p className="text-[14px] font-semibold">Correos de pedidos (Resend)</p>
              <p className={`mt-1 text-[14px] ${b.email_ready ? "text-success" : "text-gold-deep"}`}>
                {b.email_ready ? "Funcionando: tus clientas reciben la confirmación y el aviso de envío." : "Sin verificar: necesita tu dominio verificado en Resend."}
              </p>
              <ActionForm action={testEmail} submitLabel="Enviarme un correo de prueba">
                <p className={helpCls}>Llega a tu propio correo. Es un requisito para abrir la venta.</p>
              </ActionForm>
              <ActionForm action={testInbound} submitLabel="Probar los buzones de la tienda">
                <p className={helpCls}>Envía un correo a hola@, pedidos@ y garantias@maxlojewelry.com. Si te llegan los 3, las clientas pueden escribirte sin problema.</p>
              </ActionForm>
            </div>
            <ActionForm action={saveTaxMode} submitLabel="Guardar impuestos">
              <fieldset className="grid gap-3">
                <legend className="text-[14px] font-semibold">Impuesto sobre las ventas</legend>
                <label className="flex items-start gap-3 text-[14px]">
                  <input type="radio" name="tax_mode" value="stripe_tax" defaultChecked={b.tax_mode === "stripe_tax"} className="mt-1 size-5 accent-[var(--ink)]" required />
                  <span><b>Lo calcula Stripe Tax</b> según la dirección de envío y lo suma al total. Requiere activar Stripe Tax y tus registros estatales en Stripe (Stripe cobra una comisión por este servicio).</span>
                </label>
                <label className="flex items-start gap-3 text-[14px]">
                  <input type="radio" name="tax_mode" value="not_collected" defaultChecked={b.tax_mode === "not_collected"} className="mt-1 size-5 accent-[var(--ink)]" />
                  <span><b>No se cobra por ahora.</b> Úsalo solo si tu contador confirmó que todavía no estás obligada a cobrarlo.</span>
                </label>
                {b.tax_mode === "undecided" && <p className="text-[13px] text-gold-deep">Sin definir: es un requisito para abrir la venta.</p>}
              </fieldset>
            </ActionForm>
          </div>
        </Card>
      )}

      {role !== "staff" && b && (
        <Card id="analitica" title="Analítica y carritos" step={4}>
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
        <Card id="devoluciones" title="Dirección para devoluciones">
          <p className="mb-4 text-[14px] text-ink-2">Es privada: no aparece en la tienda ni en las políticas. Solo se incluye en el correo que recibe la clienta cuando apruebas una devolución que ella envía.</p>
          <ActionForm action={saveReturnAddress} submitLabel="Guardar dirección">
            <label className={labelCls}>Dirección completa (nombre, calle, ciudad, estado y código postal)
              <textarea name="return_address" rows={3} maxLength={400} defaultValue={priv?.return_address ?? ""} className={areaCls} />
              <span className={helpCls}>{priv?.return_address ? "Guardada." : "Sin dirección: el correo le dirá a la clienta que se la enviarás tú."} Para borrarla, deja el campo vacío y guarda.</span>
            </label>
          </ActionForm>
        </Card>
      )}

      {role !== "staff" && (
        <p className="text-[14px] text-ink-2">
          La tasa de cambio ahora se guarda en cada compra, con lo que de verdad pagaste: <Link href="/admin/finanzas/compras" className="font-semibold text-ink underline underline-offset-4">Finanzas › Compras</Link>.
        </p>
      )}
    </div>
  );
}
