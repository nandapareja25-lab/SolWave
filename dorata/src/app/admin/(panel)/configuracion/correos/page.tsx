import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { Card } from "@/components/admin/ui";
import { EmailFrame, EmailPicker } from "@/components/admin/EmailPreview";
import { orderConfirmationEmail, orderShippedEmail, type OrderEmail } from "@/server/email";
import { claimEmail, pickupReminderEmail, refundEmail, returnEmail, staffNoticeEmail, type ClaimEmail, type ReturnEmail } from "@/server/email-flows";

export const metadata = { title: "Correos" };

type Lang = "es" | "en";
type Store = OrderEmail["store"];
type Preview = { key: string; group: string; label: string; when: string; esOnly?: boolean; build: (lang: Lang, store: Store) => { subject: string; html: string } };

/* Datos de EJEMPLO para ver el diseño: no salen de ningún pedido real. */
const plusDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const order = (lang: Lang, store: Store): OrderEmail => ({
  order_number: 1042, locale: lang, email: null, name: "Laura Gómez", subtotal_cents: 8_900, discount_cents: 890, shipping_cents: 950, tax_cents: 0, total_cents: 8_960,
  shipping_address: { name: "Laura Gómez", line1: "100 Main St", line2: null, city: "Austin", state: "TX", postal_code: "78701", country: "US" },
  items: [
    { name: lang === "en" ? "Sample necklace" : "Collar de ejemplo", variant: "45 cm", quantity: 1, total_cents: 5_400, warranty_months: 12 },
    { name: lang === "en" ? "Sample bracelet" : "Pulsera de ejemplo", variant: null, quantity: 1, total_cents: 3_500, warranty_months: 48 },
  ],
  addons: [], shipment: { carrier: "USPS", tracking_number: "9400 1000 0000 0000 0000 00", tracking_url: "https://tools.usps.com/" }, store,
});
const ret = (lang: Lang, store: Store, over: Partial<ReturnEmail> = {}): ReturnEmail => ({
  number: 7, kind: "return", cause: "change_of_mind", status: "requested", reason: "", decision_notes: null, ship_by: plusDays(7), inspection_result: null,
  inspection_notes: null, refund_due_on: plusDays(7), customer_pays_return: true, order_number: 1042, locale: lang, email: null, name: "Laura Gómez",
  item: lang === "en" ? "Sample necklace · 45 cm" : "Collar de ejemplo · 45 cm", refund_cents: null, return_address: null, store, ...over,
});
const claim = (lang: Lang, store: Store, over: Partial<ClaimEmail> = {}): ClaimEmail => ({
  number: 12, status: "submitted", reason: "color", description: "", decision_notes: null, resolution: null, order_number: 1042, locale: lang,
  email: null, name: "Laura Gómez", item: lang === "en" ? "Sample bracelet" : "Pulsera de ejemplo", store, ...over,
});
/**
 * El panel no carga recursos de otros dominios (política de seguridad). En la vista previa, el logo y las
 * fuentes MAXLO se sirven desde la propia tienda; el correo real los pide a maxlojewelry.com y Google Fonts.
 */
const PREVIEW_FONTS = `<style>
@font-face{font-family:'Nunito';font-weight:400 700;font-display:swap;src:url(/fonts/email/nunito-latin.woff2) format('woff2')}
@font-face{font-family:'Shantell Sans';font-weight:600;font-display:swap;src:url(/fonts/email/shantell-600-latin.woff2) format('woff2')}
</style>`;
const forPreview = (html: string) => html
  .replace(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>/, PREVIEW_FONTS)
  .replace(/src="[^"]*\/brand\/maxlo-logo-email\.png"/g, 'src="/brand/maxlo-logo-email.png"');

const ADDRESS = "Dirección de ejemplo\n(la real se escribe en Configuración › Tienda)";

const PREVIEWS: Preview[] = [
  { key: "confirmacion", group: "Pedidos", label: "Confirmación de compra", when: "Cuando Stripe confirma el pago.", build: (l, s) => orderConfirmationEmail(order(l, s)) },
  { key: "enviado", group: "Pedidos", label: "Pedido enviado", when: "Cuando marcas el pedido como enviado o compras la guía.", build: (l, s) => orderShippedEmail(order(l, s)) },
  { key: "recogida", group: "Pedidos", label: "Recordatorio de recogida", when: "Cuando presionas «Enviar recordatorio de recogida» en el pedido.", build: (l, s) => pickupReminderEmail(order(l, s), plusDays(9)) },
  { key: "reembolso", group: "Pedidos", label: "Reembolso", when: "Cuando registras un reembolso.", build: (l, s) => refundEmail(order(l, s), 5_400) },
  { key: "dev-recibida", group: "Cambios y devoluciones", label: "Solicitud recibida", when: "Cuando la clienta la pide desde Mi pedido.", build: (l, s) => returnEmail("received", ret(l, s)) },
  { key: "dev-aprobada", group: "Cambios y devoluciones", label: "Aprobada · cambio de opinión", when: "La clienta envía la pieza.", build: (l, s) => returnEmail("approved", ret(l, s, { return_address: ADDRESS })) },
  { key: "dev-aprobada-maxlo", group: "Cambios y devoluciones", label: "Aprobada · defecto o error", when: "MAXLO organiza y paga el envío.", build: (l, s) => returnEmail("approved", ret(l, s, { cause: "defective", customer_pays_return: false })) },
  { key: "dev-rechazada", group: "Cambios y devoluciones", label: "No aprobada", when: "Cuando la rechazas (con el motivo que escribes).", build: (l, s) => returnEmail("rejected", ret(l, s, { decision_notes: l === "en" ? "The request arrived after the 14-day window." : "La solicitud llegó después de los 14 días." })) },
  { key: "dev-inspeccion-ok", group: "Cambios y devoluciones", label: "Inspección aprobada", when: "Cuando guardas la inspección como aprobada.", build: (l, s) => returnEmail("inspection", ret(l, s, { inspection_result: "accepted", refund_due_on: plusDays(7) })) },
  { key: "dev-inspeccion-no", group: "Cambios y devoluciones", label: "Inspección no aprobada", when: "Cuando la pieza no cumple las condiciones.", build: (l, s) => returnEmail("inspection", ret(l, s, { inspection_result: "rejected", inspection_notes: l === "en" ? "The piece shows signs of wear." : "La pieza tiene señales de uso." })) },
  { key: "gar-recibido", group: "Garantía", label: "Reclamo recibido", when: "Cuando la clienta envía un reclamo desde Mi pedido.", build: (l, s) => claimEmail("received", claim(l, s)) },
  { key: "gar-aprobado", group: "Garantía", label: "Reclamo aprobado", when: "Cuando cambias el reclamo a «Aprobado».", build: (l, s) => claimEmail("approved", claim(l, s)) },
  { key: "gar-rechazado", group: "Garantía", label: "Reclamo no cubierto", when: "Cuando cambias el reclamo a «Rechazado» (con el motivo).", build: (l, s) => claimEmail("rejected", claim(l, s, { decision_notes: l === "en" ? "The piece was altered outside MAXLO." : "La pieza fue modificada fuera de MAXLO." })) },
  { key: "gar-resuelto", group: "Garantía", label: "Reclamo resuelto", when: "Cuando cambias el reclamo a «Resuelto».", build: (l, s) => claimEmail("resolved", claim(l, s, { resolution: "replacement" })) },
  { key: "aviso-devolucion", group: "Avisos para ti (solo español)", label: "Nueva devolución → pedidos@", when: "Te llega a pedidos@ cuando una clienta pide un cambio o devolución.", esOnly: true, build: (_l, s) => staffNoticeEmail({ kind: "return", number: 7, order_number: 1042, detail: "return · change_of_mind · Ejemplo: el color no es el que esperaba." }, s) },
  { key: "aviso-garantia", group: "Avisos para ti (solo español)", label: "Nuevo reclamo → garantias@", when: "Te llega a garantias@ cuando una clienta envía un reclamo.", esOnly: true, build: (_l, s) => staffNoticeEmail({ kind: "claim", number: 12, order_number: 1042, detail: "color · Ejemplo: perdió el color en una zona." }, s) },
  { key: "aviso-contacto", group: "Avisos para ti (solo español)", label: "Mensaje de contacto → hola@", when: "Te llega a tu correo de contacto con cada mensaje del formulario.", esOnly: true, build: (_l, s) => staffNoticeEmail({ kind: "contact", name: "Laura Gómez", email: "ejemplo@example.com", topic: "producto", order_number: null, message: "Mensaje de ejemplo." }, s) },
];

export default async function EmailPreviewsPage({ searchParams }: { searchParams: Promise<{ t?: string; lang?: string }> }) {
  const { sb } = await requireAdmin("admin");
  const sp = await searchParams;
  const { data: s } = await sb.from("store_settings").select("contact_email,whatsapp_e164,legal_name").eq("id", 1).single();
  const store: Store = { contact_email: s?.contact_email ?? null, whatsapp: s?.whatsapp_e164 ?? null, legal_name: s?.legal_name ?? null };
  const current = PREVIEWS.find((p) => p.key === sp.t) ?? PREVIEWS[0]!;
  const lang: Lang = sp.lang === "en" && !current.esOnly ? "en" : "es";
  const mail = current.build(lang, store);
  const groups = [...new Set(PREVIEWS.map((p) => p.group))];
  /** Remitente configurado en el servidor (solo la dirección pública; nunca la clave de Resend). */
  const from = process.env.EMAIL_FROM?.trim() || null;
  const href = (key: string, l: Lang = lang) => `/admin/configuracion/correos?t=${key}${l === "en" ? "&lang=en" : ""}`;

  return (
    <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
      {!from && (
        <p role="alert" className="flex items-start gap-2 rounded-[8px] border border-danger/30 bg-surface px-4 py-3 text-[14px] font-semibold text-danger lg:col-span-2">
          <AlertCircle aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
          Falta el correo remitente en el servidor: hasta configurarlo, estos correos no salen. Se configura al activar las ventas, junto con las demás claves.
        </p>
      )}
      <Card title="Correos automáticos">
        <p className="mb-4 text-[14px] text-ink-2">Así se ven los correos que envía la tienda. Los datos son de ejemplo; nada se envía desde esta página.</p>
        <EmailPicker current={current.key} lang={lang} groups={groups.map((g) => ({ group: g, items: PREVIEWS.filter((p) => p.group === g).map((p) => ({ key: p.key, label: p.label })) }))} />
        <nav aria-label="Correos" className="hidden gap-4 lg:grid">
          {groups.map((g) => (
            <div key={g}>
              <p className="mb-1 text-[12px] font-semibold uppercase tracking-[.08em] text-ink-2">{g}</p>
              <ul className="grid">
                {PREVIEWS.filter((p) => p.group === g).map((p) => (
                  <li key={p.key}>
                    <Link href={href(p.key)} aria-current={p.key === current.key ? "page" : undefined}
                      className={`press flex min-h-11 items-center rounded-[8px] border px-3 py-2 text-[14px] ${p.key === current.key ? "border-pink bg-pink-soft font-semibold text-ink" : "border-transparent text-ink-2 hover:bg-pink-soft/50"}`}>
                      {p.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </Card>

      <section aria-label="Vista previa" className="grid min-w-0 gap-3 lg:sticky lg:top-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 id="vista-correo" className="scroll-mt-4 text-[20px] font-semibold">{current.label}</h2>
            <p className="text-[14px] text-ink-2">{current.when}</p>
          </div>
          {!current.esOnly && (
            <div role="group" aria-label="Idioma" className="flex gap-2">
              {(["es", "en"] as const).map((l) => (
                <Link key={l} href={href(current.key, l)} aria-current={l === lang ? "true" : undefined}
                  className={`press flex h-11 items-center rounded-full border px-4 text-[14px] ${l === lang ? "border-pink bg-pink-soft font-semibold text-ink" : "border-line bg-surface"}`}>
                  {l === "es" ? "Español" : "English"}
                </Link>
              ))}
            </div>
          )}
        </div>
        <div className="rounded-[8px] border border-line bg-surface px-4 py-3 text-[14px]">
          <p className="break-words"><span className="text-ink-2">Asunto: </span><b>{mail.subject}</b></p>
          <p className="mt-1 break-words text-[13px] text-ink-3">De: {from ?? "sin configurar"} · Para: {current.esOnly ? "tu buzón de la tienda" : "el correo de la clienta"}</p>
        </div>
        <EmailFrame title={`Vista previa: ${current.label}`} html={forPreview(mail.html)} />
      </section>
    </div>
  );
}
