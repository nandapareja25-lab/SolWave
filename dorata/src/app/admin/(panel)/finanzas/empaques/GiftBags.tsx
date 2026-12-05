import Link from "next/link";
import type { requireAdmin } from "@/server/admin/auth";
import { ActionForm } from "@/components/admin/forms";
import { Card, Disclosure, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { AddonPhoto } from "@/components/admin/finance/AddonPhoto";
import { formatUSD } from "@/lib/money";
import { adjustMaterialStock } from "../materials-actions";
import { correctAddonCost, saveAddon } from "../addon-actions";

type Addon = { id: string; sku: string; name: Record<string, string>; description: Record<string, string>; price_cents: number;
  image_path: string | null; material_id: string | null; is_active: boolean };
type Sb = Awaited<ReturnType<typeof requireAdmin>>["sb"];

/** Bolsa de regalo (extra del carrito): precio, foto, costo, existencias, disponibilidad y rentabilidad.
 *  Usa el mismo material de Empaques: existencias y costo salen de la compra registrada, nunca se duplica. */
export async function GiftBags({ sb }: { sb: Sb }) {
  const { data } = await sb.from("store_addons").select("id,sku,name,description,price_cents,image_path,material_id,is_active").order("code");
  const addons = (data ?? []) as Addon[];
  if (!addons.length) return null;
  const matIds = addons.map((a) => a.material_id).filter((x): x is string => !!x);
  const [{ data: costs }, { data: moves }, { data: sold }] = await Promise.all([
    sb.from("v_material_costs").select("material_id,name,usage_unit_cost_usd").in("material_id", matIds),
    sb.from("material_movements").select("material_id,quantity").in("material_id", matIds),
    sb.from("order_addons").select("addon_id,quantity,line_total_cents,cost_usd,orders!inner(payment_status)").in("addon_id", addons.map((a) => a.id))
      .in("orders.payment_status", ["paid", "partially_refunded"]),
  ]);
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const matCosts = (costs ?? []) as { material_id: string; name: string; usage_unit_cost_usd: number | null }[];
  const movements = (moves ?? []) as { material_id: string; quantity: number }[];
  const sales = (sold ?? []) as unknown as { addon_id: string; quantity: number; line_total_cents: number; cost_usd: number | null }[];

  return (
    <>
      {addons.map((a) => {
        const mat = matCosts.find((c) => c.material_id === a.material_id);
        const unitCost = mat?.usage_unit_cost_usd == null ? null : Number(mat.usage_unit_cost_usd);
        const onHand = a.material_id ? Math.floor(movements.filter((m) => m.material_id === a.material_id).reduce((t, m) => t + Number(m.quantity), 0)) : null;
        const rows = sales.filter((r) => r.addon_id === a.id);
        const units = rows.reduce((t, r) => t + r.quantity, 0);
        const revenue = rows.reduce((t, r) => t + r.line_total_cents, 0);
        const cogs = Math.round(rows.reduce((t, r) => t + Number(r.cost_usd ?? 0), 0) * 100);
        const profit = unitCost == null ? null : a.price_cents - Math.round(unitCost * 100);
        const margin = profit == null || a.price_cents === 0 ? null : Math.round((profit / a.price_cents) * 100);
        const url = !a.image_path ? null : a.image_path.startsWith("/") ? a.image_path : `${base}/storage/v1/object/public/category-media/${a.image_path}`;
        const name = a.name.es ?? a.sku;
        const offered = a.is_active && (onHand == null || onHand > 0);
        const status = !a.is_active ? "Oculta en el carrito" : offered ? "Se ofrece en el carrito" : "Agotada: no se ofrece";
        const stats: [string, string][] = [
          ["Precio", formatUSD(a.price_cents)],
          ["Costo por bolsa", unitCost == null ? "Pendiente" : `$${unitCost.toFixed(2)}`],
          ["Ganancia por bolsa", profit == null ? "Pendiente" : `${formatUSD(profit)}${margin == null ? "" : ` · ${margin} %`}`],
          ["En existencia", onHand == null ? "—" : `${onHand} u`],
        ];
        return (
          <Card key={a.id} title={name} className="lg:col-span-2"
            aside={<span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${offered ? "bg-success/10 text-success" : "bg-gold/15 text-gold-deep"}`}>{status}</span>}>
            <p className="-mt-1 mb-4 text-[14px] text-ink-2">Extra opcional del carrito: máx. 1 por joya y nunca preseleccionada. El estuche siempre va incluido. SKU {a.sku}.</p>
            <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {stats.map(([k, v]) => (
                <div key={k} className="min-w-0 rounded-[12px] border border-line bg-surface p-3">
                  <dt className="text-[12px] text-ink-2">{k}</dt><dd className="mt-1 text-[18px] font-semibold tabular">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mb-5 text-[14px] text-ink-2">
              {units ? <>Vendidas: <b className="text-ink">{units}</b> · ingresos {formatUSD(revenue)} · costo {formatUSD(cogs)} · ganancia <b className="text-ink">{formatUSD(revenue - cogs)}</b>.</>
                : "Aún no se ha vendido ninguna. Con la primera venta verás aquí ingresos, costo y ganancia."}
            </p>
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="grid min-w-0 content-start gap-5">
                <AddonPhoto id={a.id} url={url} name={name} />
                <ActionForm action={saveAddon} submitLabel="Guardar bolsa">
                  <input type="hidden" name="id" value={a.id} />
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
                    <label className={labelCls}>Precio (USD)<input name="price" inputMode="decimal" defaultValue={(a.price_cents / 100).toFixed(2)} required className={`${inputCls} tabular`} /></label>
                    <label className="flex h-11 items-center gap-2 text-[14px]"><input type="checkbox" name="is_active" defaultChecked={a.is_active} className="size-5 accent-ink" />Ofrecer en el carrito</label>
                  </div>
                  <label className={labelCls}>Nombre<input name="name_es" required maxLength={80} defaultValue={a.name.es ?? ""} className={inputCls} /></label>
                  <label className={labelCls}>Descripción<textarea name="desc_es" maxLength={300} defaultValue={a.description.es ?? ""} className={`${inputCls} h-auto min-h-20 py-2`} /></label>
                  <label className={labelCls}>Nombre en inglés<input name="name_en" maxLength={80} defaultValue={a.name.en ?? ""} className={inputCls} /></label>
                  <label className={labelCls}>Descripción en inglés<textarea name="desc_en" maxLength={300} defaultValue={a.description.en ?? ""} className={`${inputCls} h-auto min-h-20 py-2`} /></label>
                </ActionForm>
              </div>
              <div className="grid min-w-0 content-start gap-4">
                {a.material_id ? (
                  <>
                    <p className="text-[14px] text-ink-2">Material ligado: <b className="text-ink">{mat?.name ?? "—"}</b>. Existencias y costo vienen de tu compra registrada; cada venta descuenta 1 bolsa.</p>
                    <Disclosure label="Ajustar existencias (conteo físico)">
                      <ActionForm action={adjustMaterialStock} submitLabel="Ajustar existencias" className="mt-3">
                        <input type="hidden" name="id" value={a.material_id} />
                        <label className={labelCls}>Sumar o restar<input name="delta" inputMode="decimal" placeholder="Ej: -2" required className={`${inputCls} tabular`} /></label>
                        <label className={labelCls}>Motivo<input name="reason" required maxLength={300} placeholder="Ej: conteo físico, 2 dañadas" className={inputCls} /></label>
                      </ActionForm>
                    </Disclosure>
                    <Disclosure label="Corregir costo por bolsa">
                      <ActionForm action={correctAddonCost} submitLabel="Corregir costo" className="mt-3">
                        <input type="hidden" name="material_id" value={a.material_id} />
                        <label className={labelCls}>Costo por bolsa (USD)<input name="cost" inputMode="decimal" defaultValue={unitCost?.toFixed(2) ?? ""} required className={`${inputCls} tabular`} /></label>
                        <label className={labelCls}>Motivo<input name="reason" required maxLength={250} placeholder="Ej: incluye el lazo de satén" className={inputCls} /></label>
                        <span className={helpCls}>No registra otra compra: solo cambia el costo con que se calcula la ganancia.</span>
                      </ActionForm>
                    </Disclosure>
                    <Link href="/admin/finanzas/materiales" className="min-h-11 text-[14px] font-semibold underline underline-offset-4">Ver historial en Materiales</Link>
                  </>
                ) : <p className="text-[14px] text-ink-2">Sin material ligado: no descuenta existencias.</p>}
              </div>
            </div>
          </Card>
        );
      })}
    </>
  );
}
