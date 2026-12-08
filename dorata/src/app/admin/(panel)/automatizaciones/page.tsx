import { AlertTriangle, CheckCircle2, MailX } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { ActionForm } from "@/components/admin/forms";
import { Card, Disclosure, PageHeader, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { listProducts, getStoreSettings } from "@/server/catalog";
import { automationEmail, type AutoAddress, type AutoKind, type AutoMessage } from "@/server/email-automations";
import { formatUSDTagged } from "@/lib/money";
import { saveAutomation, saveMarketingContact } from "./actions";

export const metadata = { title: "Correos automáticos" };
export const dynamic = "force-dynamic";

type Stat = { scheduled: number; sent: number; held: number; cancelled_purchase: number; cancelled_other: number; failed: number; clicked: number; recovered: number; recovered_cents: number };
type Data = {
  settings: Record<AutoKind, { enabled: boolean; delay_minutes: number; updated_at: string }>;
  has_address: boolean; address: AutoAddress | null; review_url: string | null; consents: number; optouts: number;
  stats: Partial<Record<AutoKind, Stat>>;
};
const ZERO: Stat = { scheduled: 0, sent: 0, held: 0, cancelled_purchase: 0, cancelled_other: 0, failed: 0, clicked: 0, recovered: 0, recovered_cents: 0 };

const INFO: Record<AutoKind, { title: string; what: string; unit: "horas" | "días"; div: number; min: number; max: number; range: string; why: string }> = {
  cart_reminder_1: { title: "Recordatorio de carrito 1", what: "Le recuerda a la clienta las piezas que dejó, con sus fotos. Sin descuentos.", unit: "horas", div: 60, min: 0.5, max: 12,
    range: "Entre 0.5 y 12 horas después de dejar el carrito.", why: "Solo a quien marcó la casilla en el carrito." },
  cart_reminder_2: { title: "Recordatorio de carrito 2 (último)", what: "Ofrece ayuda con dudas (medidas, oro laminado, envío). Es el último: no hay un tercero.", unit: "horas", div: 60, min: 2, max: 72,
    range: "Entre 2 y 72 horas; siempre después del primero.", why: "Se cancela solo si compra o se da de baja." },
  review_request: { title: "Solicitud de reseña", what: "Después de la entrega confirmada, invita a dejar su opinión en tu enlace de reseñas.", unit: "días", div: 1440, min: 1, max: 30,
    range: "Entre 1 y 30 días después de la entrega.", why: "Nunca a pedidos entregados antes de activar esta función, ni si hay una devolución abierta." },
};
const nf = (n: number) => Number(n).toLocaleString("es-US");

function preview(kind: AutoKind, address: AutoAddress | null, reviewUrl: string | null, store: Omit<AutoMessage["store"], "address">, items: AutoMessage["items"]): string {
  return automationEmail({
    id: "preview", kind, email: "clienta@ejemplo.com", locale: "es", token: "00000000-0000-0000-0000-000000000000", items,
    order: kind === "review_request" ? { order_number: 1042, name: "Ana" } : null, review_url: reviewUrl ?? "https://maxlojewelry.com",
    store: { ...store, address: address ?? { line1: "[Tu dirección comercial]", city: "Ciudad", state: "NJ", postal_code: "00000" } },
  }).html;
}

export default async function AutomationsPage() {
  const { sb } = await requireAdmin("admin");
  const [{ data, error }, products, settings] = await Promise.all([sb.rpc("admin_automations", { p_days: 30 }), listProducts({ sort: "new" }), getStoreSettings()]);
  if (error || !data) return <PageHeader title="Correos automáticos" description="No se pudieron cargar los datos. Recarga la página en unos minutos." />;
  const d = data as Data;
  const anyOn = (Object.keys(INFO) as AutoKind[]).some((k) => d.settings[k]?.enabled);
  const items = products.filter((p) => p.image.url).slice(0, 2).map((p, i) => ({ name: p.name, variant: null, quantity: 1, price_cents: p.priceCents, image_path: null, image_url: p.image.url, ...(i === 1 ? { quantity: 2 } : {}) }));
  const store = { contact_email: settings.contactEmail ?? null, whatsapp: settings.whatsappE164 ?? null, legal_name: (await sb.from("store_settings").select("legal_name").limit(1).maybeSingle()).data?.legal_name ?? null };
  const a = d.address;

  return (
    <>
      <PageHeader eyebrow="Marketing" title="Correos automáticos"
        description="Recordatorios de carrito (máximo 2) y solicitud de reseña. Solo salen si tú los enciendes, hay dirección comercial y la clienta dio permiso. Puede darse de baja con un clic." />

      <div role="status" className={`rise mb-4 flex items-start gap-3 rounded-[16px] border px-4 py-3 text-[14px] ${anyOn ? "border-success/40 bg-success/5" : "border-line bg-ivory"}`}>
        {anyOn ? <CheckCircle2 aria-hidden="true" size={20} className="mt-0.5 shrink-0 text-success" /> : <MailX aria-hidden="true" size={20} className="mt-0.5 shrink-0 text-ink-2" />}
        <p>{anyOn ? "Hay correos automáticos encendidos. Revisa abajo cuáles." : "Todo apagado: no sale ningún correo automático. La casilla del carrito tampoco se muestra."}</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Dirección comercial y enlace de reseñas" step={1} className="lg:col-span-2">
          {!d.has_address && (
            <p className="mb-4 flex items-start gap-2 rounded-[8px] bg-warning/10 px-3 py-2 text-[13px] text-ink">
              <AlertTriangle aria-hidden="true" size={16} className="mt-0.5 shrink-0 text-warning" />
              La ley de EE. UU. (CAN-SPAM) exige una dirección postal válida al pie de estos correos. No uses la de tu casa: usa un apartado postal (PO Box de USPS) o un buzón comercial.
            </p>
          )}
          <ActionForm action={saveMarketingContact} submitLabel="Guardar dirección y enlace">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={`${labelCls} sm:col-span-2`}>Dirección (línea 1)<input name="line1" defaultValue={a?.line1 ?? ""} maxLength={120} placeholder="PO Box 123" autoComplete="off" className={inputCls} /></label>
              <label className={`${labelCls} sm:col-span-2`}><span>Línea 2 <span className={helpCls}>(opcional)</span></span><input name="line2" defaultValue={a?.line2 ?? ""} maxLength={120} autoComplete="off" className={inputCls} /></label>
              <label className={labelCls}>Ciudad<input name="city" defaultValue={a?.city ?? ""} maxLength={80} autoComplete="off" className={inputCls} /></label>
              <div className="grid grid-cols-2 gap-3">
                <label className={labelCls}>Estado<input name="state" defaultValue={a?.state ?? ""} maxLength={2} placeholder="NJ" autoCapitalize="characters" autoComplete="off" className={`${inputCls} uppercase`} /></label>
                <label className={labelCls}>Código postal<input name="postal_code" defaultValue={a?.postal_code ?? ""} maxLength={10} inputMode="numeric" autoComplete="off" className={inputCls} /></label>
              </div>
              <label className={`${labelCls} sm:col-span-2`}><span>Enlace para dejar reseñas <span className={helpCls}>(p. ej. tu perfil de Google; empieza por https://)</span></span>
                <input name="review_url" type="url" defaultValue={d.review_url ?? ""} maxLength={300} placeholder="https://" className={inputCls} /></label>
            </div>
            <label className="flex min-h-11 items-start gap-3 text-[14px]">
              <input type="checkbox" name="confirm" defaultChecked={d.has_address} className="mt-1 size-5 shrink-0 accent-[var(--ink)]" />
              <span>Confirmo que es una dirección comercial (apartado postal o buzón), no mi casa. Se verá al pie de cada correo.</span>
            </label>
            <p className={helpCls}>Si borras la dirección, todos los correos automáticos se apagan solos.</p>
          </ActionForm>
        </Card>

        {(Object.keys(INFO) as AutoKind[]).map((k, i) => {
          const info = INFO[k];
          const st = { ...ZERO, ...(d.stats[k] ?? {}) };
          const s = d.settings[k];
          const blocked = !d.has_address ? "Necesita la dirección comercial." : k === "review_request" && !d.review_url ? "Necesita el enlace de reseñas." : null;
          const isCart = k !== "review_request";
          return (
            <Card key={k} title={info.title} step={2 + i} heading="title"
              aside={<span className={`inline-flex h-7 items-center rounded-full px-3 text-[12px] font-semibold ${s?.enabled ? "bg-success/10 text-success" : "bg-ivory text-ink-2"}`}>{s?.enabled ? "Encendido" : "Apagado"}</span>}>
              <p className="text-[14px] text-ink-2">{info.what} {info.why}</p>
              <ActionForm action={saveAutomation} submitLabel="Guardar este correo" className="mt-4">
                <input type="hidden" name="key" value={k} />
                <label className={`flex min-h-11 items-center gap-3 text-[15px] font-medium ${blocked && !s?.enabled ? "opacity-60" : ""}`}>
                  <input type="checkbox" name="enabled" defaultChecked={s?.enabled} disabled={!!blocked && !s?.enabled} className="size-5 shrink-0 accent-[var(--ink)]" />
                  Enviar este correo
                </label>
                {blocked && <p className="text-[13px] text-warning">{blocked}</p>}
                <label className={labelCls}><span>Esperar ({info.unit}) <span className={helpCls}>{info.range}</span></span>
                  <input name="delay" inputMode="decimal" defaultValue={String(Math.round((s?.delay_minutes ?? 60) / info.div * 100) / 100)} className={`${inputCls} max-w-32`} /></label>
              </ActionForm>
              <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {([
                  ["Enviados", nf(st.sent)], ["Abrieron el enlace", nf(st.clicked)],
                  isCart ? ["Compraron después", nf(st.recovered), st.recovered_cents > 0 ? formatUSDTagged(st.recovered_cents) : "en 7 días"] : ["Pendientes", nf(st.scheduled)],
                  ...(isCart ? [["Cancelados por compra", nf(st.cancelled_purchase)], ["Pendientes", nf(st.scheduled)]] : []),
                  ["Retenidos (apagado)", nf(st.held), "no salen después"], ...(st.failed > 0 ? [["Fallidos", nf(st.failed)]] : []),
                ] as [string, string, string?][]).map(([t, v, h]) => (
                  <div key={t} className="min-w-0 rounded-[8px] bg-ivory p-2.5">
                    <dt className="text-[12px] font-semibold text-ink-2">{t}</dt>
                    <dd className="mt-1 text-[16px] font-semibold leading-tight tabular">{v}</dd>
                    {h && <dd className="text-[12px] leading-snug text-ink-2">{h}</dd>}
                  </div>
                ))}
              </dl>
              <p className={`${helpCls} mt-2`}>Últimos 30 días. «Compraron después» cuenta pedidos pagados del mismo correo hasta 7 días tras el aviso.</p>
              <Disclosure label="Ver cómo se ve el correo" small className="mt-3">
                <iframe title={`Vista previa: ${info.title}`} sandbox="" srcDoc={preview(k, a, d.review_url, store, items)}
                  className="mt-2 h-[640px] w-full rounded-[8px] border border-line bg-white" />
                <p className={`${helpCls} mt-1`}>Ejemplo con piezas reales del catálogo. La versión en inglés se envía a quien compra en inglés.</p>
              </Disclosure>
            </Card>
          );
        })}

        <Card title="Permisos" step={5}>
          <dl className="grid grid-cols-2 gap-2">
            <div className="rounded-[8px] bg-ivory p-2.5"><dt className="text-[12px] font-semibold text-ink-2">Aceptaron recordatorios</dt><dd className="mt-1 text-[16px] font-semibold tabular">{nf(d.consents)}</dd></div>
            <div className="rounded-[8px] bg-ivory p-2.5"><dt className="text-[12px] font-semibold text-ink-2">Se dieron de baja</dt><dd className="mt-1 text-[16px] font-semibold tabular">{nf(d.optouts)}</dd></div>
          </dl>
          <p className={`${helpCls} mt-2`}>Últimos 30 días. La casilla del carrito siempre empieza desmarcada.</p>
        </Card>
      </div>
    </>
  );
}
