import { requireAdmin } from "@/server/admin/auth";
import { ActionForm } from "@/components/admin/forms";
import { Card, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { CostCorrection } from "@/components/admin/finance/CostCorrection";
import { saveMaterial } from "../actions";

export const metadata = { title: "Materiales" };

const UNIT: Record<string, string> = { unidad: "unidad", par: "par", cm: "cm", m: "metro", g: "gramo" };
type M = { id: string; name: string; unit: string; reference: string | null; notes: string | null; material_costs: { unit_cost_usd: number; is_current: boolean; source: string; notes: string | null; created_at: string }[] };

export default async function MaterialsPage() {
  const { sb } = await requireAdmin("admin");
  const [{ data }, { data: used }] = await Promise.all([
    sb.from("materials").select("id,name,unit,reference,notes,material_costs(unit_cost_usd,is_current,source,notes,created_at)").eq("is_active", true).order("name"),
    sb.from("recipe_items").select("material_id"),
  ]);
  const rows = (data ?? []) as M[];
  const uses = new Map<string, number>();
  for (const u of (used ?? []) as { material_id: string }[]) uses.set(u.material_id, (uses.get(u.material_id) ?? 0) + 1);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
      <Card title={`Tus materiales (${rows.length})`} step={1}>
        {rows.length === 0 ? (
          <div className="py-4">
            <p className="font-display text-[20px]">Aún no hay materiales</p>
            <p className="mt-1 max-w-[52ch] text-[14px] text-ink-2">Crea lo que usas para fabricar pulseras (balines, neopreno, herrajes, cierres). Después agrégalos a la compra donde los pagaste: al confirmarla, cada material recibe su costo real por unidad.</p>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((m) => {
              const cur = m.material_costs.find((c) => c.is_current);
              const n = uses.get(m.id) ?? 0;
              return (
                <li key={m.id} className="grid gap-2 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold">{m.name}</p>
                      <p className="text-[13px] text-ink-2">Por {UNIT[m.unit] ?? m.unit}{m.reference ? ` · ref. ${m.reference}` : ""}{n ? ` · en ${n} ${n === 1 ? "receta" : "recetas"}` : ""}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={`text-[17px] font-semibold tabular ${cur ? "" : "text-gold-deep"}`}>{cur ? `$${Number(cur.unit_cost_usd).toFixed(Number(cur.unit_cost_usd) < 1 ? 4 : 2)}` : "Sin costo"}</p>
                      {cur && <p className={helpCls}>{cur.source === "purchase" ? cur.notes ?? "De una compra" : "Corrección"}</p>}
                    </div>
                  </div>
                  <CostCorrection kind="material" id={m.id} label={cur ? "Corregir costo" : "Registrar costo en dólares"} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <Card title="Nuevo material" step={2}>
        <ActionForm action={saveMaterial} submitLabel="Crear material">
          <label className={labelCls}>Nombre<input name="name" required maxLength={120} placeholder="Ej: Balín 4 mm oro laminado" className={inputCls} /></label>
          <label className={labelCls}>Se cuenta por
            <select name="unit" defaultValue="unidad" className={inputCls}>
              {Object.entries(UNIT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className={labelCls}><span>Referencia del proveedor <span className={helpCls}>(opcional)</span></span><input name="reference" maxLength={60} className={inputCls} /></label>
          <label className={labelCls}><span>Notas <span className={helpCls}>(opcional)</span></span><input name="notes" maxLength={500} className={inputCls} /></label>
        </ActionForm>
      </Card>
    </div>
  );
}
