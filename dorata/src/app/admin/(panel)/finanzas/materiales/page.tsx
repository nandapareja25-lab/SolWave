import Link from "next/link";
import { requireAdmin } from "@/server/admin/auth";
import { ActionForm } from "@/components/admin/forms";
import { Card, Disclosure, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { CostCorrection } from "@/components/admin/finance/CostCorrection";
import { CountUp } from "@/components/admin/CountUp";
import { formatUSDTagged } from "@/lib/money";
import { saveMaterial } from "../actions";
import { adjustMaterialStock, consumeMaterial, saveMaterialSetup } from "../materials-actions";

export const metadata = { title: "Materiales" };

const CATEGORY: Record<string, { title: string; help: string }> = {
  packaging: { title: "Empaques y presentación", help: "Cajas, bolsas, papel para tarjetas, vinilo y cinta." },
  bracelet_raw: { title: "Materia prima de pulseras", help: "Hilos, balines, neopreno y herrajes." },
  tools: { title: "Herramientas y organización", help: "No se cargan al costo de una sola joya." },
};
// Singular / plural de cada unidad.
const U: Record<string, [string, string]> = {
  unidad: ["unidad", "unidades"], par: ["par", "pares"], rollo: ["rollo", "rollos"], hoja: ["hoja", "hojas"], paquete: ["paquete", "paquetes"],
  caja: ["caja", "cajas"], cm: ["cm", "cm"], m: ["metro", "metros"], g: ["gramo", "gramos"], tarjeta: ["tarjeta", "tarjetas"],
  sticker: ["sticker", "stickers"], etiqueta: ["etiqueta", "etiquetas"],
};
const unit = (u: string, n: number) => (U[u] ?? [u, u])[Math.abs(n) === 1 ? 0 : 1];
const qty = (n: number) => n.toLocaleString("es-CO", { maximumFractionDigits: 3 });
const usd = (v: number) => `$${v.toFixed(v < 1 ? 4 : 2)}`;
const FILTERS = [["", "Todos"], ["packaging", "Empaques"], ["bracelet_raw", "Pulseras"], ["tools", "Herramientas"], ["pendiente", "Rendimiento pendiente"]] as const;

type Row = { material_id: string; name: string; category: string; unit: string; purchase_unit: string; yield_per_unit: number | null; useful_life_uses: number | null;
  purchase_unit_cost_usd: number | null; usage_unit_cost_usd: number | null };

export default async function MaterialsPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { c = "" } = await searchParams;
  const { sb } = await requireAdmin("admin");
  const [{ data: costs }, { data: stock }, { data: mats }, { data: used }] = await Promise.all([
    sb.from("v_material_costs").select("material_id,name,category,unit,purchase_unit,yield_per_unit,useful_life_uses,purchase_unit_cost_usd,usage_unit_cost_usd").order("name"),
    sb.from("v_material_stock").select("material_id,on_hand"),
    sb.from("materials").select("id,reference,is_active"),
    sb.from("recipe_items").select("material_id"),
  ]);
  const active = new Map(((mats ?? []) as { id: string; reference: string | null; is_active: boolean }[]).map((m) => [m.id, m]));
  const onHand = new Map(((stock ?? []) as { material_id: string; on_hand: number }[]).map((s) => [s.material_id, Number(s.on_hand)]));
  const uses = new Map<string, number>();
  for (const u of (used ?? []) as { material_id: string }[]) uses.set(u.material_id, (uses.get(u.material_id) ?? 0) + 1);
  const all = ((costs ?? []) as Row[]).filter((r) => active.get(r.material_id)?.is_active);
  const pending = (r: Row) => r.yield_per_unit == null;
  const rows = all.filter((r) => (c === "pendiente" ? pending(r) : !c || r.category === c));

  const value = (r: Row) => (onHand.get(r.material_id) ?? 0) * Number(r.purchase_unit_cost_usd ?? 0);
  const consumableCents = Math.round(all.filter((r) => r.category !== "tools").reduce((n, r) => n + value(r), 0) * 100);
  const toolsCents = Math.round(all.filter((r) => r.category === "tools").reduce((n, r) => n + value(r), 0) * 100);
  const pendingN = all.filter(pending).length;
  const count = (k: string) => (k === "pendiente" ? pendingN : k ? all.filter((r) => r.category === k).length : all.length);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
      <div className="grid grid-cols-1 gap-6">
        <Card step={1} className="filete-doble p-6!">
          <p className="text-[12px] font-semibold uppercase tracking-[.14em] text-ink-2">Materiales en existencia, a costo</p>
          <p className="mt-3 font-display text-[48px] leading-none tabular"><CountUp value={consumableCents} format="usd-tag" /></p>
          <p className="mt-3 text-[14px] text-ink-2">
            Empaques y materia prima. Herramientas aparte: <span className="tabular text-ink">{formatUSDTagged(toolsCents)}</span>.
            {pendingN > 0 && <> <Link href="?c=pendiente" className="font-semibold text-gold-deep underline underline-offset-4">{pendingN} sin rendimiento</Link>: su costo por cm o por tarjeta queda pendiente.</>}
          </p>
        </Card>

        <nav aria-label="Filtrar materiales" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
          {FILTERS.map(([k, label]) => (
            <Link key={k} href={k ? `?c=${k}` : "?"} aria-current={c === k ? "page" : undefined}
              className={`press inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-[14px] ${c === k ? "border-ink bg-ink text-on-dark" : "border-line bg-surface"}`}>
              {label}<span className="tabular opacity-70">{count(k)}</span>
            </Link>
          ))}
        </nav>

        {(["packaging", "bracelet_raw", "tools"] as const).map((cat, i) => {
          const list = rows.filter((r) => r.category === cat);
          if (!list.length) return null;
          return (
            <Card key={cat} title={`${CATEGORY[cat]!.title} (${list.length})`} step={i + 2}>
              <p className="-mt-2 mb-2 text-[14px] text-ink-2">{CATEGORY[cat]!.help}</p>
              <ul className="divide-y divide-line">
                {list.map((r) => <MaterialRow key={r.material_id} r={r} stock={onHand.get(r.material_id) ?? 0} reference={active.get(r.material_id)?.reference ?? null} recipes={uses.get(r.material_id) ?? 0} />)}
              </ul>
            </Card>
          );
        })}
        {rows.length === 0 && (
          <Card step={2}>
            <p className="font-display text-[20px]">Nada en este filtro</p>
            <p className="mt-1 text-[14px] text-ink-2">{c === "pendiente" ? "Todos tus materiales tienen rendimiento." : "Crea el material y agrégalo a la compra donde lo pagaste."} <Link href="?" className="font-semibold underline underline-offset-4">Ver todos</Link></p>
          </Card>
        )}
      </div>

      <Card title="Nuevo material" step={5}>
        <ActionForm action={saveMaterial} submitLabel="Crear material">
          <label className={labelCls}>Nombre<input name="name" required maxLength={120} placeholder="Ej: Hilo de nylon dorado" className={inputCls} /></label>
          <label className={labelCls}>Categoría
            <select name="category" defaultValue="bracelet_raw" className={inputCls}>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v.title}</option>)}</select>
          </label>
          <UnitsFields />
          <label className={labelCls}><span>Referencia del proveedor <span className={helpCls}>(opcional)</span></span><input name="reference" maxLength={60} className={inputCls} /></label>
          <input type="hidden" name="notes" value="" />
        </ActionForm>
      </Card>
    </div>
  );
}

function UnitsFields({ r }: { r?: Row }) {
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
        <label className={labelCls}>Se compra por
          <select name="purchase_unit" defaultValue={r?.purchase_unit ?? "unidad"} className={`${inputCls} min-w-0`}>
            {["unidad", "rollo", "hoja", "paquete", "caja", "par", "cm", "m", "g"].map((k) => <option key={k} value={k}>{unit(k, 1)}</option>)}
          </select>
        </label>
        <label className={labelCls}>Se usa por
          <select name="unit" defaultValue={r?.unit ?? "unidad"} className={`${inputCls} min-w-0`}>
            {["unidad", "cm", "m", "g", "tarjeta", "sticker", "etiqueta", "hoja", "par"].map((k) => <option key={k} value={k}>{unit(k, 1)}</option>)}
          </select>
        </label>
      </div>
      <label className={labelCls}>
        <span>Rendimiento <span className={helpCls}>(cuántas unidades de uso salen de una de compra)</span></span>
        <input name="yield" inputMode="decimal" defaultValue={r?.yield_per_unit != null && r.purchase_unit !== r.unit ? qty(Number(r.yield_per_unit)) : ""} placeholder="Pendiente" className={`${inputCls} tabular`} />
        <span className={helpCls}>Ej.: 5000 cm por rollo o 4 tarjetas por hoja. Si se compra y se usa igual (caja → caja) es 1. Vacío = pendiente: no se inventa.</span>
      </label>
    </>
  );
}

function MaterialRow({ r, stock, reference, recipes }: { r: Row; stock: number; reference: string | null; recipes: number }) {
  const tool = r.category === "tools";
  const conv = r.purchase_unit !== r.unit;
  const pend = r.yield_per_unit == null;
  const cost = r.purchase_unit_cost_usd == null ? null : Number(r.purchase_unit_cost_usd);
  const life = r.useful_life_uses;
  return (
    <li className="grid gap-1 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold">{r.name}</p>
          <p className="text-[13px] text-ink-2 tabular">
            {qty(stock)} {unit(r.purchase_unit, stock)}
            {conv && !pend && <> · ≈ {qty(stock * Number(r.yield_per_unit))} {unit(r.unit, 2)}</>}
            {reference ? ` · ref. ${reference}` : ""}{recipes ? ` · en ${recipes} ${recipes === 1 ? "receta" : "recetas"}` : ""}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className={`text-[16px] font-semibold tabular ${cost == null ? "text-gold-deep" : ""}`}>{cost == null ? "Sin costo" : usd(cost)}</p>
          <p className="text-[12px] text-ink-2">por {unit(r.purchase_unit, 1)}</p>
        </div>
      </div>
      {!tool && conv && (
        <p className="text-[13px]">
          {pend ? <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[12px] font-semibold text-gold-deep">Rendimiento pendiente</span>
            : <span className="text-ink-2">Rinde {qty(Number(r.yield_per_unit))} {unit(r.unit, 2)} por {unit(r.purchase_unit, 1)} · <strong className="tabular text-ink">{r.usage_unit_cost_usd != null ? usd(Number(r.usage_unit_cost_usd)) : "—"}</strong> por {unit(r.unit, 1)}</span>}
        </p>
      )}
      {tool && <p className="text-[13px] text-ink-2">{life ? <>Vida útil {qty(life)} usos · <strong className="tabular text-ink">{cost != null ? usd(cost / life) : "—"}</strong> por uso</> : "Vida útil sin definir: su costo no se carga a ninguna joya."}</p>}
      <Disclosure small label={pend && conv && !tool ? "Completar rendimiento y uso" : "Configurar y registrar uso"}>
        <div className="grid gap-4 pb-2 pt-2">
          <ActionForm action={saveMaterialSetup} submitLabel="Guardar">
            <input type="hidden" name="id" value={r.material_id} />
            <label className={labelCls}>Categoría
              <select name="category" defaultValue={r.category} className={inputCls}>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v.title}</option>)}</select>
            </label>
            <UnitsFields r={r} />
            {tool && <label className={labelCls}><span>Vida útil en usos <span className={helpCls}>(opcional)</span></span><input name="life" inputMode="numeric" defaultValue={life ?? ""} placeholder="Sin definir" className={`${inputCls} tabular`} /></label>}
          </ActionForm>
          {!tool && (
            <ActionForm action={consumeMaterial} submitLabel="Descontar uso">
              <input type="hidden" name="id" value={r.material_id} />
              <p className="text-[14px] font-semibold">Registrar un uso suelto</p>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3">
                <label className={labelCls}>Cantidad ({unit(r.unit, 2)})<input name="qty" inputMode="decimal" required placeholder="Ej: 30" className={`${inputCls} tabular`} /></label>
                <label className={labelCls}>Para qué<input name="reason" required maxLength={300} placeholder="Ej: prueba de diseño" className={inputCls} /></label>
              </div>
              <p className={helpCls}>Las pulseras fabricadas y los pedidos preparados se descuentan solos desde su receta y su empaque.</p>
            </ActionForm>
          )}
          <ActionForm action={adjustMaterialStock} submitLabel="Ajustar existencias">
            <input type="hidden" name="id" value={r.material_id} />
            <p className="text-[14px] font-semibold">Ajustar por conteo</p>
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3">
              <label className={labelCls}>Sumar o restar ({unit(r.purchase_unit, 2)})<input name="delta" inputMode="decimal" required placeholder="Ej: -1" className={`${inputCls} tabular`} /></label>
              <label className={labelCls}>Motivo<input name="reason" required maxLength={300} placeholder="Ej: conteo físico" className={inputCls} /></label>
            </div>
          </ActionForm>
          <CostCorrection kind="material" id={r.material_id} label={cost != null ? `Corregir costo por ${unit(r.purchase_unit, 1)}` : "Registrar costo en dólares"} />
        </div>
      </Disclosure>
    </li>
  );
}
