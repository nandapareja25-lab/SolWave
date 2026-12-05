import Link from "next/link";
import { Plus } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { isForSale, loadPricingRows } from "@/server/admin/finance";
import { ActionForm } from "@/components/admin/forms";
import { Card, Disclosure, btnQuiet, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { ConfirmDelete } from "@/components/admin/finance/ConfirmDelete";
import { formatUSDTagged } from "@/lib/money";
import { packagingCost } from "@/lib/profit";
import { assignPackaging, deletePackagingType, savePackagingItem, savePackagingItems, savePackagingType } from "../packaging-actions";
import { prepareOrders } from "../materials-actions";
import { GiftBags } from "./GiftBags";

export const metadata = { title: "Empaques" };

const KIND: Record<string, string> = {
  box: "Caja de joyería", bag: "Bolsa", warranty_card: "Certificado de garantía", thank_you_card: "Tarjeta de agradecimiento",
  sticker: "Sticker", shipping: "Material de envío", other: "Otro accesorio",
};
type Item = { id: string; kind: string; name: string; unit_cost_usd: number | null; material_id: string | null };
type PType = { id: string; name: string; notes: string | null; packaging_type_items: { item_id: string; quantity: number }[] };
type Mat = { material_id: string; name: string; unit: string; usage_unit_cost_usd: number | null; yield_per_unit: number | null };

const usd = (v: number) => `$${v.toFixed(v < 1 ? 4 : 2)}`;

export default async function PackagingPage() {
  const { sb } = await requireAdmin("admin");
  const [{ data: it }, { data: eff }, { data: ty }, { data: mats }, rows] = await Promise.all([
    sb.from("packaging_items").select("id,kind,name,unit_cost_usd,material_id").eq("is_active", true).order("created_at"),
    sb.from("v_packaging_item_costs").select("item_id,unit_cost_usd,source"),
    sb.from("packaging_types").select("id,name,notes,packaging_type_items(item_id,quantity)").order("name"),
    sb.from("v_material_costs").select("material_id,name,unit,usage_unit_cost_usd,yield_per_unit").eq("category", "packaging").order("name"),
    loadPricingRows(sb),
  ]);
  const items = (it ?? []) as Item[];
  const types = (ty ?? []) as PType[];
  const materials = (mats ?? []) as Mat[];
  const effective = new Map(((eff ?? []) as { item_id: string; unit_cost_usd: number | null; source: string }[]).map((e) => [e.item_id, e]));
  const costOf = (id: string) => { const v = effective.get(id)?.unit_cost_usd; return v == null ? null : Number(v); };
  const nameOf = new Map(items.map((i) => [i.id, i.name]));
  const typeCost = (t: PType) => packagingCost(t.packaging_type_items.map((x) => ({ quantity: Number(x.quantity), unitCostUsd: costOf(x.item_id) })));
  const products = [...new Map(rows.filter(isForSale).map((r) => [r.productId, r])).values()];
  const { data: assigned } = await sb.from("products").select("id,packaging_type_id").in("id", products.map((p) => p.productId));
  const current = new Map(((assigned ?? []) as { id: string; packaging_type_id: string | null }[]).map((a) => [a.id, a.packaging_type_id]));
  const pendingItems = items.filter((i) => costOf(i.id) == null).length;
  const unassigned = products.filter((p) => !current.get(p.productId)).length;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
      <GiftBags sb={sb} />
      <div className="grid grid-cols-1 gap-6">
        <Card step={1} className="filete-doble p-6!">
          <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Insumos de empaque con costo</p>
          <p className="mt-3 font-display text-[48px] leading-none tabular">{items.length - pendingItems}<span className="text-[24px] text-ink-2"> de {items.length}</span></p>
          <p className="mt-3 text-[14px] text-ink-2">
            {pendingItems ? <>Faltan {pendingItems}: mientras tanto la ganancia de las piezas que los usan es provisional (nunca cuenta como $0).</> : "Todos tus insumos tienen costo."}
            {unassigned > 0 && <> <Link href="#asignar" className="font-semibold text-gold-deep underline underline-offset-4">{unassigned} piezas sin empaque</Link>.</>}
          </p>
        </Card>

        <Card title="Insumos de empaque" step={2}
          aside={pendingItems ? <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[12px] font-semibold text-gold-deep">{pendingItems} sin costo</span> : undefined}>
          <p className="-mt-1 mb-3 text-[14px] text-ink-2">Liga cada insumo al material que compraste y su costo sale solo (con su parte de impuestos). Si no hay material, escribe el costo a mano.</p>
          <ActionForm action={savePackagingItems} submitLabel="Guardar costos">
            <ul className="divide-y divide-line">
              {items.map((i) => {
                const e = effective.get(i.id);
                const c = costOf(i.id);
                return (
                  <li key={i.id} className="grid gap-2 py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="min-w-0 text-[15px] font-semibold">{i.name}</p>
                      <p className={`shrink-0 text-[15px] font-semibold tabular ${c == null ? "text-gold-deep" : ""}`}>{c == null ? (e?.source === "material_pending" ? "Rendimiento pendiente" : "Pendiente") : usd(c)}</p>
                    </div>
                    <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] items-end gap-3">
                      <label className={labelCls}>Costo desde
                        <select name={`mat_${i.id}`} defaultValue={i.material_id ?? ""} className={`${inputCls} min-w-0`} aria-label={`Material de ${i.name}`}>
                          <option value="">Escrito a mano</option>
                          {materials.map((m) => <option key={m.material_id} value={m.material_id}>{m.name}</option>)}
                        </select>
                      </label>
                      <label className={labelCls}>A mano (USD)
                        <input name={`cost_${i.id}`} inputMode="decimal" defaultValue={i.material_id ? "" : i.unit_cost_usd == null ? "" : String(Number(i.unit_cost_usd))}
                          placeholder={i.material_id ? "Del material" : "Pendiente"} className={`${inputCls} min-w-0 tabular`} aria-label={`Costo a mano de ${i.name}`} />
                      </label>
                    </div>
                  </li>
                );
              })}
            </ul>
          </ActionForm>
          <Disclosure className="mt-2" label="Agregar otro insumo">
            <ActionForm action={savePackagingItem} submitLabel="Agregar insumo" className="mt-3">
              <input type="hidden" name="id" value="" />
              <label className={labelCls}>Tipo
                <select name="kind" defaultValue="other" className={inputCls}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </label>
              <label className={labelCls}>Nombre<input name="name" required maxLength={120} placeholder="Ej: Caja negra con logo" className={inputCls} /></label>
              <label className={labelCls}><span>Costo por unidad (USD) <span className={helpCls}>(opcional)</span></span><input name="cost" inputMode="decimal" placeholder="Pendiente" className={`${inputCls} tabular`} /></label>
              <input type="hidden" name="notes" value="" />
            </ActionForm>
          </Disclosure>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6">
        <Card title={`Tipos de empaque (${types.length})`} step={3}>
          <p className="-mt-1 mb-3 text-[14px] text-ink-2">Un tipo junta lo que lleva cada pedido. Ej.: “Caja premium” = 1 caja + 1 bolsa + 1 tarjeta.</p>
          <ul className="grid gap-3">
            {types.map((t) => {
              const c = typeCost(t);
              return (
                <li key={t.id} className="rounded-[4px] border border-line p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold">{t.name}</p>
                      <p className="text-[13px] text-ink-2">{t.packaging_type_items.map((x) => `${Number(x.quantity)} × ${nameOf.get(x.item_id) ?? "?"}`).join(" · ")}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className={`text-[16px] font-semibold tabular ${c == null ? "text-gold-deep" : ""}`}>{c == null ? "Pendiente" : formatUSDTagged(c)}</span>
                      <ConfirmDelete action={deletePackagingType} id={t.id} label={`Eliminar ${t.name}`} question={`¿Eliminar el tipo “${t.name}”? Los productos que lo usan quedan sin empaque.`} />
                    </div>
                  </div>
                  <Disclosure small label="Editar"><TypeForm items={items} type={t} costOf={costOf} /></Disclosure>
                </li>
              );
            })}
          </ul>
          <Disclosure id="crear-tipo" open={types.length === 0} className={types.length ? "mt-3" : ""} label={types.length ? "Crear otro tipo de empaque" : "Crea tu primer tipo de empaque"}>
            <TypeForm items={items} costOf={costOf} />
          </Disclosure>
        </Card>

        {types.length > 0 && (
          <Card title="Preparé pedidos" step={4}>
            <p className="-mt-1 mb-3 text-[14px] text-ink-2">Descuenta de tus existencias las cajas, bolsas y demás materiales del empaque.</p>
            <ActionForm action={prepareOrders} submitLabel="Descontar empaque">
              <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-3">
                <label className={labelCls}>Empaque
                  <select name="type_id" required className={`${inputCls} min-w-0`}>{types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
                </label>
                <label className={labelCls}>Pedidos<input name="qty" type="number" min={1} max={500} defaultValue={1} required className={`${inputCls} min-w-0 tabular`} /></label>
              </div>
              <label className={labelCls}><span>Nota <span className={helpCls}>(opcional)</span></span><input name="reason" maxLength={300} placeholder="Ej: pedidos de Instagram del lunes" className={inputCls} /></label>
            </ActionForm>
          </Card>
        )}

        <Card id="asignar" title="Empaque de cada producto" step={5}
          aside={unassigned ? <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[12px] font-semibold text-gold-deep">{unassigned} sin asignar</span> : undefined}>
          {types.length === 0 ? (
            <div className="grid gap-3">
              <p className="text-[14px] text-ink-2">Primero crea un tipo de empaque; luego lo asignas a tus piezas aquí.</p>
              <Link href="#crear-tipo" className={`${btnQuiet} w-fit`}><Plus aria-hidden="true" size={15} />Crear tipo de empaque</Link>
            </div>
          ) : (
            <ActionForm action={assignPackaging} submitLabel="Guardar asignaciones">
              <ul className="divide-y divide-line">
                {products.map((p) => (
                  <li key={p.productId} className="grid gap-1 py-2 sm:grid-cols-[minmax(0,1fr)_200px] sm:items-center sm:gap-3">
                    <label htmlFor={`pk-${p.productId}`} className="min-w-0 text-[14px]"><span className="line-clamp-2">{p.name}</span><span className={`tabular ${helpCls}`}>SKU {p.sku}</span></label>
                    <select id={`pk-${p.productId}`} name={`p_${p.productId}`} defaultValue={current.get(p.productId) ?? ""} className={inputCls}>
                      <option value="">Sin asignar</option>
                      {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </li>
                ))}
              </ul>
            </ActionForm>
          )}
        </Card>
      </div>
    </div>
  );
}

function TypeForm({ items, type, costOf }: { items: Item[]; type?: PType; costOf: (id: string) => number | null }) {
  const qty = new Map((type?.packaging_type_items ?? []).map((x) => [x.item_id, Number(x.quantity)]));
  return (
    <ActionForm action={savePackagingType} submitLabel={type ? "Guardar tipo" : "Crear tipo"} className="mt-3">
      <input type="hidden" name="id" value={type?.id ?? ""} />
      <label className={labelCls}>Nombre<input name="name" required maxLength={80} defaultValue={type?.name ?? ""} placeholder="Ej: Caja premium" className={inputCls} /></label>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-[13px] font-medium text-ink-2">Cantidad de cada insumo (vacío = no lo lleva)</legend>
        {items.map((i) => (
          <label key={i.id} className="grid grid-cols-[minmax(0,1fr)_88px] items-center gap-3 text-[14px]">
            <span className="min-w-0">{i.name}{costOf(i.id) == null && <span className={`ml-1 ${helpCls}`}>· costo pendiente</span>}</span>
            <input name={`qty_${i.id}`} inputMode="decimal" defaultValue={qty.get(i.id) ?? ""} placeholder="0" className={`${inputCls} tabular`} />
          </label>
        ))}
      </fieldset>
      <input type="hidden" name="notes" value={type?.notes ?? ""} />
    </ActionForm>
  );
}
