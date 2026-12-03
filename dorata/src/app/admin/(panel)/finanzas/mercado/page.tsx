import { ExternalLink } from "lucide-react";
import { requireAdmin } from "@/server/admin/auth";
import { MATERIAL_CLASS, loadFinanceSettings } from "@/server/admin/finance";
import { ActionForm } from "@/components/admin/forms";
import { Card, helpCls, inputCls, labelCls } from "@/components/admin/ui";
import { DeleteRefButton } from "@/components/admin/finance/DeleteRefButton";
import { formatUSDTagged } from "@/lib/money";
import { addMarketRef } from "../actions";

export const metadata = { title: "Mercado" };

type Ref = {
  id: string; competitor_name: string; url: string; description: string | null; observed_price_cents: number; observed_at: string;
  material_class: string; is_comparable: boolean; source_note: string | null; product_id: string | null; category_id: string | null;
};
const date = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("es-US", { day: "numeric", month: "short", year: "numeric" });
const es = (t: { locale: string; name: string }[]) => t.find((x) => x.locale === "es")?.name ?? "(sin nombre)";

export default async function MarketPage({ searchParams }: { searchParams: Promise<{ producto?: string }> }) {
  const sp = await searchParams;
  const { sb } = await requireAdmin("admin");
  const [{ data }, { data: cats }, { data: prods }, s] = await Promise.all([
    sb.from("market_references").select("id,competitor_name,url,description,observed_price_cents,observed_at,material_class,is_comparable,source_note,product_id,category_id").order("observed_at", { ascending: false }),
    sb.from("categories").select("id,category_translations(locale,name)").order("sort_order"),
    sb.from("products").select("id,kit_role,product_translations(locale,name)").neq("status", "archived").neq("kit_role", "set_component"),
    loadFinanceSettings(sb),
  ]);
  const refs = (data ?? []) as Ref[];
  const catName = new Map(((cats ?? []) as { id: string; category_translations: { locale: string; name: string }[] }[]).map((c) => [c.id, es(c.category_translations)]));
  const prodName = new Map(((prods ?? []) as { id: string; product_translations: { locale: string; name: string }[] }[]).map((p) => [p.id, es(p.product_translations)]));
  const products = [...prodName.entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
  const fresh = new Date(Date.now() - s.freshnessDays * 864e5).toISOString().slice(0, 10);
  const comparable = refs.filter((r) => r.is_comparable);
  const other = refs.filter((r) => !r.is_comparable);
  const preset = sp.producto && prodName.has(sp.producto) ? sp.producto : "";
  const today = new Date().toISOString().slice(0, 10);

  const list = (items: Ref[]) => (
    <ul className="divide-y divide-line">
      {items.map((r) => (
        <li key={r.id} className="flex items-start gap-3 py-3">
          <div className="min-w-0 flex-1">
            <a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-6 items-center gap-1 text-[15px] font-semibold underline underline-offset-4">{r.competitor_name}<ExternalLink aria-hidden="true" size={13} /></a>
            <p className="text-[13px] text-ink-2">
              {MATERIAL_CLASS[r.material_class]?.label} · {r.product_id ? prodName.get(r.product_id) ?? "pieza" : r.category_id ? `categoría ${catName.get(r.category_id) ?? ""}` : ""} · visto el {date(r.observed_at)}
              {r.observed_at < fresh && <span className="text-gold-deep"> · desactualizada</span>}
            </p>
            {r.description && <p className="text-[13px] text-ink-2">{r.description}</p>}
          </div>
          <span className="shrink-0 pt-0.5 text-[16px] font-semibold tabular">{formatUSDTagged(r.observed_price_cents)}</span>
          <DeleteRefButton id={r.id} name={r.competitor_name} />
        </li>
      ))}
    </ul>
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
      <div className="grid gap-6">
        <Card title={`Comparables (${comparable.length})`} step={1}>
          <p className={`mb-2 ${helpCls}`}>Solo oro laminado o gold filled. Una pieza queda “respaldada por el mercado” con {s.minRefs} o más referencias de los últimos {s.freshnessDays} días.</p>
          {comparable.length ? list(comparable) : (
            <p className="py-2 text-[14px] text-ink-2">Aún no hay referencias comparables. Mientras tanto, los precios sugeridos salen solo de tu fórmula (costo + margen).</p>
          )}
        </Card>
        {other.length > 0 && (
          <Card title={`No comparables (${other.length})`} step={2} collapsible summary="Oro sólido, chapado u otro: solo contexto, no cuentan para el rango.">
            {list(other)}
          </Card>
        )}
      </div>
      <Card title="Agregar referencia" step={3}>
        <ActionForm action={addMarketRef} submitLabel="Guardar referencia">
          <p className={helpCls}>Copia el precio tal como lo viste en la tienda de EE. UU., con su enlace. Sin enlace no se guarda.</p>
          <label className={labelCls}>Tienda<input name="competitor_name" required maxLength={120} placeholder="Ej: nombre de la tienda" className={inputCls} /></label>
          <label className={labelCls}>Enlace de la pieza<input name="url" type="url" required maxLength={600} placeholder="https://…" className={inputCls} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className={labelCls}>Precio (USD)<input name="price" inputMode="decimal" required placeholder="45.00" className={`${inputCls} tabular`} /></label>
            <label className={labelCls}>Visto el<input name="observed_at" type="date" required defaultValue={today} max={today} className={inputCls} /></label>
          </div>
          <label className={labelCls}>Material que dice la tienda
            <select name="material_class" defaultValue="oro_laminado" className={inputCls}>
              {Object.entries(MATERIAL_CLASS).map(([k, v]) => <option key={k} value={k}>{v.label} — {v.help}</option>)}
            </select>
          </label>
          <label className="flex min-h-11 items-start gap-3 text-[14px]">
            <input type="checkbox" name="is_comparable" defaultChecked className="mt-1 size-4 accent-[var(--color-ink)]" />
            <span>Es comparable con mi pieza <span className={`block ${helpCls}`}>Solo cuenta si es oro laminado o gold filled.</span></span>
          </label>
          <label className={labelCls}>Se parece a esta pieza
            <select name="product_id" defaultValue={preset} className={inputCls}>
              <option value="">— Ninguna en particular —</option>
              {products.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </select>
          </label>
          <label className={labelCls}>…o a toda esta categoría
            <select name="category_id" defaultValue="" className={inputCls}>
              <option value="">— Elegir —</option>
              {[...catName.entries()].map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </select>
          </label>
          <label className={labelCls}><span>Qué es <span className={helpCls}>(opcional)</span></span><input name="description" maxLength={300} placeholder="Ej: cadena cartier 3 mm, 45 cm" className={inputCls} /></label>
          <label className={labelCls}><span>Nota <span className={helpCls}>(opcional)</span></span><input name="source_note" maxLength={300} placeholder="Ej: precio con descuento de temporada" className={inputCls} /></label>
        </ActionForm>
      </Card>
    </div>
  );
}
