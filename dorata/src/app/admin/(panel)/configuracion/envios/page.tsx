import { CheckCircle2, ChevronDown, CircleAlert, Package } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { Card, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { ActionForm } from "@/components/admin/forms";
import { formatUSD } from "@/lib/money";
import { easypostConfigured, easypostTestMode } from "@/server/easypost";
import { invalidateRates, saveOrigin, savePackage, saveQuoteRules, saveShippingMethod } from "./actions";

export const metadata = { title: "Envíos" };
const usd = (c: number | null) => (c === null || c === undefined ? "" : (c / 100).toFixed(2));
const DAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const TYPE: Record<string, string> = { standard: "USPS calculado", express: "Exprés", free: "Gratis", pickup: "Recogida local", local_delivery: "Entrega local gratis" };
type Pkg = { id: string; name: string; length_in: number; width_in: number; height_in: number; empty_weight_oz: number; max_items: number; is_active: boolean };
type Tr = { locale: string; name: string; description: string | null };

function Status({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? <CheckCircle2 aria-hidden="true" size={18} className="mt-0.5 shrink-0 text-success" /> : <CircleAlert aria-hidden="true" size={18} className="mt-0.5 shrink-0 text-gold-deep" />}
      <span>{children}</span>
    </li>
  );
}

function PackageForm({ p }: { p: Pkg | null }) {
  return (
    <ActionForm action={savePackage} submitLabel={p ? "Guardar caja" : "Agregar caja"}>
      <input type="hidden" name="id" value={p?.id ?? "new"} />
      <label className={labelCls}>Nombre<input name="name" maxLength={60} required defaultValue={p?.name ?? ""} placeholder="Caja pequeña" className={inputCls} /></label>
      <div className="grid grid-cols-3 gap-3">
        <label className={labelCls}>Largo (in)<input name="length_in" inputMode="decimal" required defaultValue={p?.length_in ?? ""} className={`${inputCls} tabular`} /></label>
        <label className={labelCls}>Ancho (in)<input name="width_in" inputMode="decimal" required defaultValue={p?.width_in ?? ""} className={`${inputCls} tabular`} /></label>
        <label className={labelCls}>Alto (in)<input name="height_in" inputMode="decimal" required defaultValue={p?.height_in ?? ""} className={`${inputCls} tabular`} /></label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className={labelCls}>Peso vacío (oz)<input name="empty_weight_oz" inputMode="decimal" required defaultValue={p?.empty_weight_oz ?? ""} className={`${inputCls} tabular`} /></label>
        <label className={labelCls}>Hasta cuántas joyas<input name="max_items" inputMode="numeric" required defaultValue={p?.max_items ?? 4} className={`${inputCls} tabular`} /></label>
      </div>
      <label className="flex items-center gap-3 text-[15px] font-medium">
        <input type="checkbox" name="is_active" defaultChecked={p?.is_active ?? true} className="size-5 accent-[var(--ink)]" />Usar esta caja
      </label>
    </ActionForm>
  );
}

export default async function ShippingPage() {
  const { sb } = await requireAdmin("admin");
  const monthStart = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
  monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const [{ data }, { data: s }, { data: pkgs }, { data: calls }, { data: quotes }] = await Promise.all([
    sb.from("shipping_methods")
      .select("id,code,type,provider,price_cents,free_over_cents,min_subtotal_cents,eta_min_days,eta_max_days,is_active,shipping_method_translations(locale,name,description)")
      .in("code", ["standard", "local_delivery", "pickup"]).order("sort_order"),
    sb.from("shipping_settings").select("*").eq("id", 1).single(),
    sb.from("shipping_packages").select("id,name,length_in,width_in,height_in,empty_weight_oz,max_items,is_active").order("sort_order").order("max_items"),
    sb.from("shipping_api_calls").select("kind,ok").gte("created_at", monthStart.toISOString()).limit(20000),
    sb.from("shipping_quotes").select("hits,expires_at,fetched_at"),
  ]);
  const methods = data ?? [];
  const packages = (pkgs ?? []) as Pkg[];
  const connected = easypostConfigured(), test = easypostTestMode();
  const webhook = !!process.env.EASYPOST_WEBHOOK_SECRET;
  const originOk = !!(s?.origin_street1 && s.origin_city && s.origin_state && s.origin_zip);
  const pkgOk = packages.some((p) => p.is_active);
  const n = (k: string) => (calls ?? []).filter((c) => c.kind === k && c.ok).length;
  const quoteCalls = (calls ?? []).filter((c) => c.kind === "quote").length;
  const labelsBought = n("label_buy");
  const rateCalls = quoteCalls + n("label_rates");
  // Tarifas de EasyPost (plan sin mensualidad): etiquetas gratis hasta 3.000/mes; cotizaciones gratis hasta 3× las etiquetas, luego $0.02.
  const extraQuotes = Math.max(0, rateCalls - 3 * labelsBought);
  const estFeeCents = extraQuotes * 2 + Math.max(0, labelsBought - 3000) * 8;
  const valid = (quotes ?? []).filter((q) => new Date(q.expires_at) > new Date() && s && new Date(q.fetched_at) >= new Date(s.rates_valid_from));
  const cacheHits = (quotes ?? []).reduce((a, q) => a + (q.hits ?? 0), 0);

  return (
    <div className="grid gap-6">
      <Card title="Estado de los envíos USPS">
        <ul className="grid gap-2 text-[14px]">
          <Status ok={connected}>{connected ? (test ? "Conectado en modo prueba: las etiquetas no se cobran ni sirven para enviar." : "Conectado: las etiquetas se pagan con tu saldo de EasyPost.") : "Falta conectar tu cuenta de EasyPost (la clave se guarda en Cloudflare)."}</Status>
          <Status ok={webhook}>{webhook ? "Seguimiento automático activo: el pedido se marca enviado y entregado solo." : "Falta activar el seguimiento automático. Queda listo al conectar tu cuenta de EasyPost."}</Status>
          <Status ok={originOk}>{originOk ? `Origen: ${s?.origin_city}, ${s?.origin_state} ${s?.origin_zip}` : "Falta la dirección de origen."}</Status>
          <Status ok={pkgOk}>{pkgOk ? (() => { const k = packages.filter((p) => p.is_active).length; return k === 1 ? "1 caja activa" : `${k} cajas activas`; })() : "Falta activar una caja con medidas y peso reales."}</Status>
        </ul>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <Card title="Dirección de origen (remitente)">
          <ActionForm action={saveOrigin} submitLabel="Guardar origen">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={labelCls}>Nombre<input name="origin_name" maxLength={60} defaultValue={s?.origin_name ?? ""} className={inputCls} /></label>
              <label className={labelCls}>Empresa<input name="origin_company" maxLength={60} defaultValue={s?.origin_company ?? "MAXLO"} className={inputCls} /></label>
            </div>
            <label className={labelCls}>Dirección<input name="origin_street1" maxLength={100} required autoComplete="address-line1" defaultValue={s?.origin_street1 ?? ""} className={inputCls} /></label>
            <label className={labelCls}>Apto, suite (opcional)<input name="origin_street2" maxLength={100} autoComplete="address-line2" defaultValue={s?.origin_street2 ?? ""} className={inputCls} /></label>
            <div className="grid grid-cols-[1fr_72px_96px] gap-3">
              <label className={labelCls}>Ciudad<input name="origin_city" maxLength={60} required defaultValue={s?.origin_city ?? ""} className={inputCls} /></label>
              <label className={labelCls}>Estado<input name="origin_state" maxLength={2} required placeholder="FL" defaultValue={s?.origin_state ?? ""} className={`${inputCls} uppercase`} /></label>
              <label className={labelCls}>ZIP<input name="origin_zip" maxLength={5} inputMode="numeric" required defaultValue={s?.origin_zip ?? ""} className={`${inputCls} tabular`} /></label>
            </div>
            <label className={labelCls}>Teléfono (opcional)<input name="origin_phone" maxLength={20} inputMode="tel" defaultValue={s?.origin_phone ?? ""} className={inputCls} /></label>
            <p className={helpCls}>Sale impresa en la etiqueta como remitente. No se muestra en la tienda.</p>
          </ActionForm>
        </Card>
        <Card title="Avanzado">
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-[14px] font-medium text-ink-2 [&::-webkit-details-marker]:hidden">Consumo del mes, límites y tarifas guardadas<ChevronDown aria-hidden="true" size={16} className="shrink-0 text-ink-3 transition-transform group-open:rotate-180 motion-reduce:transition-none" /></summary>
            <div className="grid gap-5 pt-3">
        <dl className="grid grid-cols-2 gap-3 text-[14px] sm:grid-cols-4">
          <div><dt className="text-ink-2">Consultas de precio este mes</dt><dd className="tabular text-[20px] font-semibold">{quoteCalls}<span className="text-[13px] font-normal text-ink-2"> / {s?.max_quote_calls_month}</span></dd></div>
          <div><dt className="text-ink-2">Respondidas desde lo guardado</dt><dd className="tabular text-[20px] font-semibold">{cacheHits}</dd></div>
          <div><dt className="text-ink-2">Etiquetas compradas</dt><dd className="tabular text-[20px] font-semibold">{labelsBought}</dd></div>
          <div><dt className="text-ink-2">Cargo estimado de EasyPost</dt><dd className="tabular text-[20px] font-semibold">{formatUSD(estFeeCents)}</dd></div>
        </dl>
        <p className={`${helpCls} mt-3`}>Plan sin mensualidad: etiquetas gratis hasta 3.000 al mes y cotizaciones gratis hasta 3 veces las etiquetas compradas (después $0.02 c/u). Lo que pagas por cada etiqueta es el franqueo de USPS. {valid.length} tarifa(s) guardada(s) vigentes.</p>
        <div className="mt-3">
          <ActionForm action={invalidateRates} submitLabel="Renovar tarifas guardadas">
            <p className={helpCls}>Úsalo si USPS cambia precios (normalmente en enero y julio): las tarifas guardadas dejan de usarse y cada destino se vuelve a cotizar.</p>
          </ActionForm>
        </div>
          <ActionForm action={saveQuoteRules} submitLabel="Guardar reglas">
            <label className={labelCls}>Peso de cada joya (oz)<input name="default_item_weight_oz" inputMode="decimal" required defaultValue={s?.default_item_weight_oz ?? 1} className={`${inputCls} tabular`} />
              <span className={helpCls}>Se suma al peso de la caja. Si una pieza tiene su propio peso en el producto, se usa ese.</span></label>
            <label className={labelCls}>Horas que se reutiliza un precio ya consultado<input name="quote_ttl_hours" inputMode="numeric" required defaultValue={s?.quote_ttl_hours ?? 72} className={`${inputCls} tabular`} />
              <span className={helpCls}>Una tarifa solo se reutiliza para el mismo origen, la misma zona de destino (3 primeros dígitos del ZIP), el mismo peso y la misma caja.</span></label>
            <label className={labelCls}>Máximo de consultas de precio al mes<input name="max_quote_calls_month" inputMode="numeric" required defaultValue={s?.max_quote_calls_month ?? 300} className={`${inputCls} tabular`} />
              <span className={helpCls}>Si se alcanza, el carrito ofrece solo la recogida local (si está activa) y te escribimos en el registro. Evita cargos por abuso.</span></label>
          </ActionForm>
            </div>
          </details>
        </Card>
      </div>


      <Card title="Cajas">
        <p className={`${helpCls} mb-4`}>La tienda elige la caja activa más pequeña donde caben las joyas del pedido. Pesa la caja vacía con su relleno, bolsa y tarjeta.</p>
        <div className="grid gap-6 lg:grid-cols-2">
          {packages.map((p) => (
            <details key={p.id} className="group rounded-[8px] border border-line px-4 py-2">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[14px] [&::-webkit-details-marker]:hidden">
                <Package aria-hidden="true" size={16} className="shrink-0 text-ink-2" />
                <span className="min-w-0 flex-1"><b>{p.name}</b><span className="block text-ink-2 tabular">{p.length_in}×{p.width_in}×{p.height_in} in · {p.empty_weight_oz} oz · hasta {p.max_items} joyas{p.is_active ? "" : " · sin usar"}</span></span>
                <ChevronDown aria-hidden="true" size={16} className="shrink-0 text-ink-3 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
              </summary>
              <div className="pb-2 pt-3"><PackageForm p={p} /></div>
            </details>
          ))}
          <div className="rounded-[8px] border border-dashed border-line p-4"><p className="mb-3 text-[14px] font-semibold">Agregar otra caja</p><PackageForm p={null} /></div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        {methods.map((m) => {
          const trs = m.shipping_method_translations as Tr[];
          const t = trs.find((x) => x.locale === "es"), en = trs.find((x) => x.locale === "en");
          const calculated = m.provider === "easypost", pickup = m.code === "pickup", local = m.code === "local_delivery";
          return (
            <Card key={m.id} title={`${pickup ? TYPE.pickup : local ? TYPE.local_delivery : m.code === "standard" ? (calculated ? "Envío USPS calculado" : "Envío USPS tarifa fija") : TYPE[m.type] ?? m.type} · ${m.is_active ? "Activo" : "Inactivo"}`}>
              <ActionForm action={saveShippingMethod} submitLabel={pickup ? "Guardar recogida" : local ? "Guardar entrega local" : "Guardar envío USPS"}>
                <input type="hidden" name="id" value={m.id} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={labelCls}>Nombre (español)<input name="name" maxLength={60} required defaultValue={t?.name ?? ""} className={inputCls} /></label>
                  <label className={labelCls}>Nombre (inglés)<input name="name_en" maxLength={60} defaultValue={en?.name ?? ""} className={inputCls} /></label>
                </div>
                <label className={labelCls}>Descripción (opcional)<textarea name="description" maxLength={200} rows={2} defaultValue={t?.description ?? ""} className={`${inputCls} h-auto py-2`} /></label>
                {m.code === "standard" && (
                  <fieldset className="grid gap-2">
                    <legend className="mb-1 text-[14px] font-medium">Cómo se cobra el envío</legend>
                    <label className="flex min-h-11 items-start gap-3 rounded-[8px] border border-line px-3 py-2 text-[14px]">
                      <input type="radio" name="pricing" value="fixed" defaultChecked={!calculated} className="mt-0.5 size-5 accent-[var(--ink)]" />
                      <span><b>Tarifa fija</b><span className="block text-ink-2">Todas pagan lo mismo. Compras la etiqueta tú en usps.com y la registras en el pedido.</span></span>
                    </label>
                    <label className="flex min-h-11 items-start gap-3 rounded-[8px] border border-line px-3 py-2 text-[14px]">
                      <input type="radio" name="pricing" value="easypost" defaultChecked={calculated} className="mt-0.5 size-5 accent-[var(--ink)]" />
                      <span><b>Calculada por USPS</b><span className="block text-ink-2">Cada clienta paga lo que cuesta su envío; etiquetas con un clic. Necesita EasyPost con saldo.</span></span>
                    </label>
                  </fieldset>
                )}
                {!pickup && !local && <label className={labelCls}>Tarifa fija (USD)<input name="price" inputMode="decimal" defaultValue={usd(m.price_cents)} placeholder="9.50" className={`${inputCls} tabular`} /><span className={helpCls}>Se usa cuando eliges «Tarifa fija». Con USPS calculado se ignora.</span></label>}
                {!pickup && (
                  <div className={`grid gap-3 ${local ? "grid-cols-2" : "grid-cols-3"}`}>
                    {!local && <label className={labelCls}>Gratis desde (USD)<input name="free_over" inputMode="decimal" defaultValue={usd(m.free_over_cents)} placeholder="Sin umbral" className={inputCls} /></label>}
                    <label className={labelCls}>Días mín.<input name="eta_min" inputMode="numeric" defaultValue={m.eta_min_days ?? ""} className={inputCls} /></label>
                    <label className={labelCls}>Días máx.<input name="eta_max" inputMode="numeric" defaultValue={m.eta_max_days ?? ""} className={inputCls} /></label>
                  </div>
                )}
                {!pickup && !local && <p className={helpCls}>“Gratis desde” se compara con el total de joyas después de descuentos.</p>}
                {local && (<>
                    <label className={labelCls}>Radio (millas)<input name="local_radius" type="number" min={1} max={30} inputMode="numeric" required defaultValue={s?.local_radius_miles ?? 20} className={`${inputCls} tabular`} />
                      <span className={helpCls}>Máximo 30 millas en línea recta desde Dover ({s?.local_center_zip ?? "07801"}). Al guardar se recalculan solos los códigos postales: hoy {(s?.local_zips ?? []).length}.</span></label>
                    <fieldset className="grid gap-2">
                      <legend className={labelCls}>Días disponibles (entrega y recogida)</legend>
                      <div className="grid grid-cols-4 gap-2">
                        {DAYS.map((d, i) => (
                          <label key={d} className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-2 text-[14px] font-medium has-[:checked]:bg-[var(--brand-pink-soft)]">
                            <input type="checkbox" name="local_days" value={i} defaultChecked={(s?.local_days ?? [1, 2, 3, 4, 5, 6]).includes(i)} className="size-4 accent-[var(--ink)]" />{d}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <label className={labelCls}>Mínimo de compra para entrega gratis a domicilio (USD)<input name="local_min" inputMode="decimal" defaultValue={usd(m.min_subtotal_cents)} placeholder="Sin mínimo" className={`${inputCls} tabular`} />
                      <span className={helpCls}>Opcional. Déjalo vacío para no pedir mínimo. La recogida siempre es gratis y sin mínimo.</span></label>
                    <details className="text-[13px] text-[var(--ink-2)]"><summary className="cursor-pointer py-2 font-medium">Ver los {(s?.local_zips ?? []).length} códigos postales de la zona</summary>
                      <p className="tabular leading-6">{(s?.local_zips ?? []).join(", ")}</p></details>
                </>)}
                {pickup && (<>
                    <label className={labelCls}>Zona que ve la clienta<input name="pickup_area" maxLength={120} required defaultValue={s?.pickup_area ?? ""} placeholder="Ej. Dover, NJ" className={inputCls} />
                      <span className={helpCls}>Solo la zona; la dirección exacta se da por WhatsApp. Los días disponibles son los mismos de la entrega local.</span></label>
                    <label className={labelCls}>Nota (español)<textarea name="pickup_note_es" maxLength={300} rows={2} defaultValue={s?.pickup_note_es ?? ""} placeholder="Te escribimos por WhatsApp para coordinar día y hora." className={`${inputCls} h-auto py-2`} /></label>
                    <label className={labelCls}>Nota (inglés)<textarea name="pickup_note_en" maxLength={300} rows={2} defaultValue={s?.pickup_note_en ?? ""} placeholder="We’ll message you on WhatsApp to set a day and time." className={`${inputCls} h-auto py-2`} /></label>
                </>)}
                <label className="flex items-center gap-3 text-[15px] font-medium">
                  <input type="checkbox" name="is_active" defaultChecked={m.is_active} className="size-5 accent-[var(--ink)]" />Ofrecer en la tienda
                </label>
              </ActionForm>
            </Card>
          );
        })}
      </div>
      <p className="text-[13px] text-ink-3">Solo envíos dentro de EE. UU.</p>
    </div>
  );
}
