import Link from "next/link";
import { ArrowLeft, Camera, Ticket } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { Card, PageHeader, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { ActionForm } from "@/components/admin/forms";
import { CopyButton } from "@/components/admin/CopyButton";
import { formatUSD } from "@/lib/money";
import { fmtDay, nyDate } from "@/lib/after-sale";
import { createIgCoupon, igCouponAction } from "../instagram-actions";

export const metadata = { title: "Promoción Instagram" };

const CAMPAIGN = "instagram_ugc";
type Stats = { codes: number; active: number; delivered: number; used: number; orders: number; net_sales_cents: number; discount_cents: number;
  cogs_cents: number; cogs_missing_lines: number; gross_profit_cents: number };
type Row = { id: string; code: string; instagram_handle: string | null; customer_id: string | null; is_active: boolean; times_used: number;
  ends_at: string | null; delivered_at: string | null; created_at: string; customers: { full_name: string | null; email: string } | null;
  discount_redemptions: { created_at: string; order_id: string; amount_cents: number }[] };

export default async function InstagramPromoPage({ searchParams }: { searchParams: Promise<{ v?: string }> }) {
  const { sb } = await requireAdmin("admin");
  const { v } = await searchParams;
  const [{ data: st }, { data }] = await Promise.all([
    sb.rpc("admin_campaign_stats", { p_campaign: CAMPAIGN }),
    sb.from("discounts").select("id,code,instagram_handle,customer_id,is_active,times_used,ends_at,delivered_at,created_at,customers(full_name,email),discount_redemptions(created_at,order_id,amount_cents)")
      .eq("campaign", CAMPAIGN).order("created_at", { ascending: false }).limit(200),
  ]);
  const s = (st ?? null) as Stats | null;
  const all = (data ?? []) as unknown as Row[];
  const now = Date.now();
  const state = (d: Row) => d.times_used > 0 ? "used" : !d.is_active ? "off" : d.ends_at && Date.parse(d.ends_at) <= now ? "expired" : d.delivered_at ? "delivered" : "pending";
  const LABEL = { used: "Usado", off: "Inactivo", expired: "Vencido", delivered: "Entregado", pending: "Por entregar" } as const;
  const TONE = { used: "bg-success/10 text-success", off: "bg-line/60 text-ink-2", expired: "bg-line/60 text-ink-2", delivered: "bg-cream text-ink", pending: "bg-gold/20 text-gold-deep" } as const;
  const VIEWS = [["", "Todos"], ["pending", "Por entregar"], ["delivered", "Entregados"], ["used", "Usados"], ["off", "Inactivos o vencidos"]] as const;
  const rows = all.filter((d) => !v ? true : v === "off" ? ["off", "expired"].includes(state(d)) : state(d) === v);
  const chip = (a: boolean) => `press inline-flex h-10 shrink-0 items-center rounded-full border px-4 text-[13px] ${a ? "border-ink bg-ink font-semibold text-on-ink" : "border-line bg-surface text-ink"}`;
  const kpis: [string, string][] = s ? [
    ["Códigos creados", String(s.codes)], ["Entregados", String(s.delivered)], ["Usados", String(s.used)],
    ["Total descontado", formatUSD(s.discount_cents)], ["Ganancia bruta", formatUSD(s.gross_profit_cents)],
  ] : [];
  const dm = (d: Row) => `¡Gracias por lucir tus joyas MAXLO y etiquetarnos! Tu código de 10 % para tu próxima compra en maxlojewelry.com es ${d.code}. Es de un solo uso${d.ends_at ? ` y vale hasta el ${fmtDay(d.ends_at)}` : ""}.`;
  const empty = !s || s.codes === 0;
  const form = (
    <Card title="Crear código para una clienta" step={1}>
      <ActionForm action={createIgCoupon} submitLabel="Crear código del 10 %" primary>
        <label className={labelCls}>Usuario de Instagram<input name="instagram" required maxLength={31} pattern="@?[A-Za-z0-9._]{1,30}" title="Letras, números, punto y guion bajo" placeholder="@usuario" autoComplete="off" className={inputCls} /></label>
        <label className={labelCls}>Correo de la clienta (opcional)
          <input name="email" type="email" maxLength={254} className={inputCls} />
          <span className={helpCls}>Si ya te compró, el código queda ligado a su ficha.</span>
        </label>
        <label className={labelCls}>Vence (opcional)<input name="ends_on" type="date" lang="es" min={nyDate()} className={inputCls} /></label>
        <p className={helpCls}>Código único, un solo uso, toda la tienda. No se acumula: el pago acepta un solo código.</p>
      </ActionForm>
    </Card>
  );

  return (
    <>
      <Link href="/admin/descuentos" className="press mb-3 inline-flex min-h-11 items-center gap-1 text-[14px] text-ink-2"><ArrowLeft aria-hidden="true" size={16} /> Descuentos</Link>
      <PageHeader title="Promoción Instagram" description="Tarjeta en la caja: 10 % en la próxima compra si la clienta sigue a @maxlojewelry, publica una foto o video con sus joyas y etiqueta la cuenta. Tú revisas la publicación, creas su código y se lo envías por mensaje directo." />

      {s && !empty && (
        <section aria-label="Resultados de la campaña" className="rise mb-6 rounded-[4px] border border-line bg-surface p-4 shadow-[0_1px_2px_rgb(89_74_54/.06),0_6px_16px_-10px_rgb(89_74_54/.14)]">
          <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Ventas generadas</p>
          <p className="digit tabular mt-1 font-display text-[44px] leading-none">{formatUSD(s.net_sales_cents)}</p>
          <p className="mt-1 text-[13px] text-ink-2">{s.orders === 1 ? "1 pedido" : `${s.orders} pedidos`} con códigos de esta promoción</p>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-3 sm:grid-cols-5">
            {kpis.map(([k, val], i) => (
              <div key={k} className="rise" style={{ animationDelay: `${60 + i * 50}ms` }}>
                <dt className="text-[12px] text-ink-2">{k}</dt>
                <dd className="tabular text-[20px] font-semibold leading-tight">{val}</dd>
              </div>
            ))}
          </dl>
          <p className={`${helpCls} mt-3`}>
            Ventas = piezas menos descuento y reembolsos, sin envío ni impuesto. Ganancia bruta = ventas − costo de las piezas.
            {s.cogs_missing_lines > 0 && <span className="text-danger"> {s.cogs_missing_lines} {s.cogs_missing_lines === 1 ? "pieza vendida no tiene" : "piezas vendidas no tienen"} costo registrado: la ganancia sale más alta de lo real.</span>}
          </p>
        </section>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[380px_minmax(0,1fr)] lg:items-start">
        {form}

        <div className="min-w-0">
          {all.length > 0 && <nav aria-label="Filtrar códigos" className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1">
            {VIEWS.map(([k, label]) => <Link key={k} href={k ? `/admin/descuentos/instagram?v=${k}` : "/admin/descuentos/instagram"} aria-current={(v ?? "") === k ? "page" : undefined} className={chip((v ?? "") === k)}>{label}</Link>)}
          </nav>}
          {rows.length === 0 ? (
            <div className="filete-doble rise rise-2 grid place-items-center rounded-[4px] bg-cream px-6 py-12 text-center">
              <Camera aria-hidden="true" size={32} strokeWidth={1.5} className="text-gold-deep" />
              <p className="mt-4 text-[17px] font-semibold">{all.length ? "Ningún código en esta vista" : "Aún no has creado códigos"}</p>
              <p className="mt-1 max-w-sm text-[14px] text-ink-2">{all.length ? "Prueba con otro filtro." : "Cuando una clienta publique con sus joyas y te etiquete, créale su código con el formulario. Los resultados de la campaña aparecerán aquí."}</p>
            </div>
          ) : (
            <ul className="grid gap-3">
              {rows.map((d, i) => {
                const st2 = state(d);
                const red = d.discount_redemptions[0];
                return (
                  <li key={d.id} className="rise rounded-[4px] border border-line bg-surface p-3 shadow-[0_1px_2px_rgb(89_74_54/.06)]" style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}>
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-2 text-[16px] font-semibold tracking-[.08em] tabular"><Ticket aria-hidden="true" size={16} className="shrink-0 text-gold-deep" />{d.code}</span>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold ${TONE[st2]}`}>{LABEL[st2]}</span>
                    </div>
                    <p className="mt-1 truncate text-[14px]">
                      {d.instagram_handle ? <a href={`https://instagram.com/${d.instagram_handle}`} target="_blank" rel="noreferrer" className="underline underline-offset-4">@{d.instagram_handle}</a> : "Sin Instagram"}
                      {d.customer_id && <> · <Link href={`/admin/clientes/${d.customer_id}`} className="underline underline-offset-4">{d.customers?.full_name ?? d.customers?.email ?? "ficha"}</Link></>}
                    </p>
                    <p className="mt-1 text-[12px] text-ink-2 tabular">
                      Creado {fmtDay(d.created_at)}{d.delivered_at ? ` · entregado ${fmtDay(d.delivered_at)}` : ""}{red ? ` · usado ${fmtDay(red.created_at)}` : ""}{d.ends_at ? ` · vence ${fmtDay(d.ends_at)}` : ""}
                    </p>
                    {red && <p className="mt-1 text-[13px]"><Link href={`/admin/pedidos/${red.order_id}`} className="underline underline-offset-4">Ver pedido</Link> · descuento {formatUSD(red.amount_cents)}</p>}
                    {st2 !== "used" && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {d.is_active && <CopyButton text={d.code} label="Copiar código" />}
                        {d.is_active && <CopyButton text={dm(d)} label="Copiar mensaje" />}
                      </div>
                    )}
                    {st2 !== "used" && (
                      <div className="mt-2 flex flex-wrap gap-x-4">
                        {d.is_active && (
                          <ActionForm action={igCouponAction} submitLabel={d.delivered_at ? "Anular entrega" : "Marcar entregado"} primary={!d.delivered_at} className="!gap-1">
                            <input type="hidden" name="discount_id" value={d.id} /><input type="hidden" name="op" value={d.delivered_at ? "undeliver" : "deliver"} />
                          </ActionForm>
                        )}
                        <ActionForm action={igCouponAction} submitLabel={d.is_active ? "Desactivar" : "Activar"} className="!gap-1">
                          <input type="hidden" name="discount_id" value={d.id} /><input type="hidden" name="op" value={d.is_active ? "deactivate" : "activate"} />
                        </ActionForm>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
