import { requireAdmin } from "@/server/admin/auth";
import { isForSale, loadPricingRows } from "@/server/admin/finance";
import { ActionForm } from "@/components/admin/forms";
import { Card, Disclosure, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { ConfirmDelete } from "@/components/admin/finance/ConfirmDelete";
import { formatUSDTagged } from "@/lib/money";
import { packagingCost } from "@/lib/profit";
import { assignPackaging, deletePackagingType, savePackagingItem, savePackagingType } from "../packaging-actions";

export const metadata = { title: "Empaques" };

const KIND: Record<string, string> = {
  box: "Caja de joyería", bag: "Bolsa", warranty_card: "Certificado de garantía", thank_you_card: "Tarjeta de agradecimiento",
  sticker: "Sticker", shipping: "Material de envío", other: "Otro accesorio",
};
type Item = { id: string; kind: string; name: string; unit_cost_usd: number | null; notes: string | null };
type PType = { id: string; name: string; notes: string | null; packaging_type_items: { item_id: string; quantity: number }[] };

const cost = (v: number | null) => (v == null ? "" : String(Number(v)));

export default async function PackagingPage() {
  const { sb } = await requireAdmin("admin");
  const [{ data: it }, { data: ty }, rows] = await Promise.all([
    sb.from("packaging_items").select("id,kind,name,unit_cost_usd,notes").eq("is_active", true).order("created_at"),
    sb.from("packaging_types").select("id,name,notes,packaging_type_items(item_id,quantity)").order("name"),
    loadPricingRows(sb),
  ]);
  const items = (it ?? []) as Item[];
  const types = (ty ?? []) as PType[];
  const byId = new Map(items.map((i) => [i.id, i]));
  const typeCost = (t: PType) => packagingCost(t.packaging_type_items.map((x) => ({ quantity: Number(x.quantity), unitCostUsd: byId.get(x.item_id)?.unit_cost_usd == null ? null : Number(byId.get(x.item_id)!.unit_cost_usd) })));
  // Un renglón por producto (no por variante) de lo que está a la venta.
  const products = [...new Map(rows.filter(isForSale).map((r) => [r.productId, r])).values()];
  const { data: assigned } = await sb.from("products").select("id,packaging_type_id").in("id", products.map((p) => p.productId));
  const current = new Map(((assigned ?? []) as { id: string; packaging_type_id: string | null }[]).map((a) => [a.id, a.packaging_type_id]));
  const pendingItems = items.filter((i) => i.unit_cost_usd == null).length;
  const unassigned = products.filter((p) => !current.get(p.productId)).length;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
      <Card title="Insumos de empaque" step={1}
        aside={pendingItems ? <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[12px] font-semibold text-gold-deep">{pendingItems} sin costo</span> : undefined}>
        <p className="-mt-1 mb-3 text-[14px] text-ink-2">Escribe el costo por unidad cuando lo sepas. Si lo dejas vacío queda <strong>pendiente</strong> (nunca cuenta como $0) y la ganancia de las piezas que lo usan sale como provisional.</p>
        <ul className="divide-y divide-line">
          {items.map((i) => (
            <li key={i.id} className="py-3">
              <ActionForm action={savePackagingItem} submitLabel="Guardar" className="gap-2!">
                <input type="hidden" name="id" value={i.id} />
                <input type="hidden" name="kind" value={i.kind} />
                <div className="grid grid-cols-[minmax(0,1fr)_120px] items-end gap-3">
                  <label className={labelCls}>{KIND[i.kind] ?? "Insumo"}<input name="name" defaultValue={i.name} required maxLength={120} className={inputCls} /></label>
                  <label className={labelCls}>Costo (USD)<input name="cost" inputMode="decimal" defaultValue={cost(i.unit_cost_usd)} placeholder="Pendiente" className={`${inputCls} tabular`} /></label>
                </div>
                <input type="hidden" name="notes" value={i.notes ?? ""} />
              </ActionForm>
            </li>
          ))}
        </ul>
        <Disclosure className="mt-2" label="Agregar otro insumo">
          <ActionForm action={savePackagingItem} submitLabel="Agregar insumo" className="mt-3">
            <input type="hidden" name="id" value="" />
            <label className={labelCls}>Tipo
              <select name="kind" defaultValue="other" className={inputCls}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <label className={labelCls}>Nombre<input name="name" required maxLength={120} placeholder="Ej: Caja negra con logo" className={inputCls} /></label>
            <label className={labelCls}><span>Costo por unidad (USD) <span className={helpCls}>(opcional)</span></span><input name="cost" inputMode="decimal" placeholder="Pendiente" className={`${inputCls} tabular`} /></label>
            <label className={labelCls}><span>Notas <span className={helpCls}>(opcional)</span></span><input name="notes" maxLength={300} className={inputCls} /></label>
          </ActionForm>
        </Disclosure>
      </Card>

      <div className="grid grid-cols-1 gap-6">
        <Card title={`Tipos de empaque (${types.length})`} step={2}>
          <p className="-mt-1 mb-3 text-[14px] text-ink-2">Un tipo junta los insumos que lleva un pedido. Ej.: “Caja premium” = caja + bolsa + certificado + tarjeta.</p>
          {types.length === 0 && <p className="mb-3 rounded-[4px] bg-ivory p-3 text-[14px]">Aún no hay tipos. Crea el primero abajo y luego asígnalo a tus productos.</p>}
          <ul className="grid gap-3">
            {types.map((t) => {
              const c = typeCost(t);
              return (
                <li key={t.id} className="rounded-[4px] border border-line p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold">{t.name}</p>
                      <p className="text-[13px] text-ink-2">{t.packaging_type_items.map((x) => `${Number(x.quantity)} × ${byId.get(x.item_id)?.name ?? "?"}`).join(" · ")}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className={`text-[16px] font-semibold tabular ${c == null ? "text-gold-deep" : ""}`}>{c == null ? "Pendiente" : formatUSDTagged(c)}</span>
                      <ConfirmDelete action={deletePackagingType} id={t.id} label={`Eliminar ${t.name}`} question={`¿Eliminar el tipo “${t.name}”? Los productos que lo usan quedan sin empaque.`} />
                    </div>
                  </div>
                  <Disclosure small label="Editar">
                    <TypeForm items={items} type={t} />
                  </Disclosure>
                </li>
              );
            })}
          </ul>
          <Disclosure className="mt-3" label="Crear un tipo de empaque">
            <TypeForm items={items} />
          </Disclosure>
        </Card>

        <Card title="Empaque de cada producto" step={3}
          aside={unassigned ? <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[12px] font-semibold text-gold-deep">{unassigned} sin asignar</span> : undefined}>
          {types.length === 0 ? <p className="text-[14px] text-ink-2">Primero crea un tipo de empaque.</p> : (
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

function TypeForm({ items, type }: { items: Item[]; type?: PType }) {
  const qty = new Map((type?.packaging_type_items ?? []).map((x) => [x.item_id, Number(x.quantity)]));
  return (
    <ActionForm action={savePackagingType} submitLabel={type ? "Guardar tipo" : "Crear tipo"} className="mt-3">
      <input type="hidden" name="id" value={type?.id ?? ""} />
      <label className={labelCls}>Nombre<input name="name" required maxLength={80} defaultValue={type?.name ?? ""} placeholder="Ej: Caja premium" className={inputCls} /></label>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-[13px] font-medium text-ink-2">Cantidad de cada insumo (vacío = no lo lleva)</legend>
        {items.map((i) => (
          <label key={i.id} className="grid grid-cols-[minmax(0,1fr)_88px] items-center gap-3 text-[14px]">
            <span className="min-w-0">{i.name}{i.unit_cost_usd == null && <span className={`ml-1 ${helpCls}`}>· costo pendiente</span>}</span>
            <input name={`qty_${i.id}`} inputMode="decimal" defaultValue={qty.get(i.id) ?? ""} placeholder="0" className={`${inputCls} tabular`} />
          </label>
        ))}
      </fieldset>
      <input type="hidden" name="notes" value={type?.notes ?? ""} />
    </ActionForm>
  );
}
