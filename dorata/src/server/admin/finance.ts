import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MarketRef, PricingParams, Rounding } from "@/lib/pricing";
import { packagingCost, type ProfitInput } from "@/lib/profit";

export type FinanceSettings = PricingParams & {
  laborRateCents: number | null; freshnessDays: number; minRefs: number; marginsDefined: boolean;
  /** null = sin definir (nunca se toma como 0). */
  adsPct: number | null; warrantyPct: number | null; launchMaxPct: number | null;
};

/** Parámetros de precio guardados en Finanzas › Ajustes (solo administración). */
export async function loadFinanceSettings(sb: SupabaseClient): Promise<FinanceSettings> {
  const { data: b } = await sb.from("business_settings")
    .select("stripe_fee_pct,stripe_fee_fixed_cents,default_packaging_cents,variable_cost_pct,minimum_margin_pct,competitive_margin_pct,target_margin_pct,premium_margin_pct,price_rounding,labor_rate_cents_per_hour,market_freshness_days,market_min_refs,ads_pct,warranty_reserve_pct,launch_discount_max_pct")
    .eq("id", 1).single();
  const n = (v: unknown) => (v == null ? null : Number(v));
  const margins = { minimum: n(b?.minimum_margin_pct), competitive: n(b?.competitive_margin_pct), recommended: n(b?.target_margin_pct), premium: n(b?.premium_margin_pct) };
  return {
    packagingCents: b?.default_packaging_cents ?? 0, feePct: Number(b?.stripe_fee_pct ?? 0), feeFixedCents: b?.stripe_fee_fixed_cents ?? 0,
    variablePct: Number(b?.variable_cost_pct ?? 0), rounding: (b?.price_rounding ?? "x.99") as Rounding, margins,
    laborRateCents: b?.labor_rate_cents_per_hour ?? null, freshnessDays: b?.market_freshness_days ?? 180, minRefs: b?.market_min_refs ?? 3,
    marginsDefined: margins.recommended != null,
    adsPct: n(b?.ads_pct), warrantyPct: n(b?.warranty_reserve_pct), launchMaxPct: n(b?.launch_discount_max_pct),
  };
}

/**
 * Parámetros de precio de UNA pieza: su empaque propio (si está costeado) y los porcentajes que crecen con la venta.
 * Lo pendiente no suma aquí, por eso la ficha marca esos precios como provisionales.
 */
export function rowPricingParams(row: PricingRow, s: FinanceSettings): PricingParams {
  return { ...s, packagingCents: row.packagingCents ?? 0, variablePct: s.variablePct + (s.adsPct ?? 0) + (s.warrantyPct ?? 0) };
}

/** Entrada de la calculadora de ganancia para una pieza: precio vigente o, si no tiene, el propuesto. */
export function rowProfitInput(row: PricingRow, s: FinanceSettings, priceCents?: number | null): ProfitInput {
  return {
    priceCents: priceCents !== undefined ? priceCents : row.priceCents > 0 ? row.priceCents : row.proposedCents,
    acquisitionCents: row.costCents == null ? null : row.costCents - row.importCents,
    importCents: row.importCents, packagingCents: row.packagingCents,
    feePct: s.feePct, feeFixedCents: s.feeFixedCents, otherPct: s.variablePct, adsPct: s.adsPct, warrantyPct: s.warrantyPct,
  };
}

export type CostRow = {
  id: string; variant_id: string; source: string; original_currency: string; original_amount: number; fx_cop_per_usd: number | null;
  intl_shipping_cents: number; packaging_cents: number; other_cents: number; total_unit_cost_cents: number | null;
  notes: string | null; created_at: string; is_current: boolean; breakdown: Record<string, unknown> | null;
};
export const COST_COLUMNS = "id,variant_id,source,original_currency,original_amount,fx_cop_per_usd,intl_shipping_cents,packaging_cents,other_cents,total_unit_cost_cents,notes,created_at,is_current,breakdown";

export const COST_SOURCE: Record<string, string> = {
  purchase: "Compra", fabrication: "Receta de fabricación", adjustment: "Corrección", legacy: "De la factura, en pesos", manual: "Registro manual", assembly: "Suma de sus piezas",
};

/** Referencias del mercado que aplican a una pieza: las de la pieza y las de su categoría. */
export async function loadMarketRefs(sb: SupabaseClient, productId: string, categoryId: string | null) {
  const or = categoryId ? `product_id.eq.${productId},and(product_id.is.null,category_id.eq.${categoryId})` : `product_id.eq.${productId}`;
  const { data } = await sb.from("market_references")
    .select("id,competitor_name,url,description,observed_price_cents,observed_at,material_class,is_comparable,product_id,source_note")
    .or(or).order("observed_at", { ascending: false });
  const rows = (data ?? []) as { id: string; competitor_name: string; url: string; description: string | null; observed_price_cents: number; observed_at: string; material_class: string; is_comparable: boolean; product_id: string | null; source_note: string | null }[];
  const refs: MarketRef[] = rows.map((r) => ({ priceCents: r.observed_price_cents, observedAt: r.observed_at, comparable: r.is_comparable }));
  return { rows, refs };
}

export const MATERIAL_CLASS: Record<string, { label: string; help: string }> = {
  oro_laminado: { label: "Oro laminado", help: "La tienda lo vende como oro laminado / layered" },
  gold_filled: { label: "Gold filled", help: "Capa de oro gruesa unida a otro metal" },
  gold_plated: { label: "Chapado / plated", help: "Baño de oro delgado — no comparable" },
  vermeil: { label: "Vermeil", help: "Plata con baño de oro — no comparable" },
  solid_gold: { label: "Oro sólido", help: "Oro macizo — nunca comparable" },
  other: { label: "Otro / no dice", help: "No comparable" },
};

/** Convierte el error de la base a una frase simple. */
export function financeError(message: string | undefined): string {
  const m = message ?? "";
  if (m.includes("FX_REQUIRED")) return "Falta la tasa de cambio: escribe cuántos pesos pagaste por cada dólar en esta compra.";
  if (m.includes("PURCHASE_CONFIRMED")) return "Esta compra ya está confirmada y no se puede cambiar. Si hay un error, corrige el costo de la pieza con una corrección.";
  if (m.includes("PURCHASE_EMPTY")) return "Agrega al menos una pieza o material a la compra.";
  if (m.includes("ALLOCATION_ZERO_VALUE")) return "Las líneas suman 0: no hay cómo repartir los gastos por valor. Usa reparto por unidades.";
  if (m.includes("MATERIAL_WITHOUT_COST")) return `Estos materiales aún no tienen costo: ${m.split("MATERIAL_WITHOUT_COST:")[1]?.trim() ?? ""}. Regístralos en una compra o con una corrección.`;
  const after = (k: string) => m.split(`${k}:`)[1]?.trim() ?? "";
  if (m.includes("MATERIAL_YIELD_PENDING")) return `Falta el rendimiento de: ${after("MATERIAL_YIELD_PENDING")}. Escríbelo en Materiales (cuántos cm, tarjetas o unidades salen de cada rollo u hoja).`;
  if (m.includes("MATERIAL_IS_TOOL")) return `Las herramientas no se cargan a una pieza: ${after("MATERIAL_IS_TOOL")}.`;
  if (m.includes("MATERIAL_SHORT")) return `No alcanza el material${after("MATERIAL_SHORT") ? `: ${after("MATERIAL_SHORT")}` : ""}. Revisa las existencias en Materiales.`;
  if (m.includes("PACKAGING_NO_MATERIALS")) return "Este empaque no tiene insumos ligados a un material, así que no hay nada que descontar. Liga sus insumos en Empaques.";
  if (m.includes("MOVEMENT_IMMUTABLE")) return "Los movimientos de materiales no se editan: registra un ajuste con su motivo.";
  if (m.includes("LABOR_RATE_MISSING")) return "Falta el valor de tu hora de trabajo (Finanzas › Ajustes) o escríbelo en la receta.";
  if (m.includes("RECIPE_EMPTY")) return "Agrega al menos un material a la receta.";
  if (m.includes("COST_REQUIRED")) return "Esta pieza todavía no tiene costo en dólares.";
  if (m.includes("REASON_REQUIRED")) return "Escribe el motivo de la corrección (queda en el historial).";
  if (m.includes("margins_ordered")) return "Los márgenes deben ir de menor a mayor: mínimo ≤ competitivo ≤ recomendado ≤ premium.";
  if (m.includes("market_references_comparable")) return "Solo el oro laminado y el gold filled pueden marcarse como comparables.";
  if (m.includes("market_references_url")) return "Pega el enlace completo de la página donde viste el precio (empieza con https://).";
  if (m.includes("purchases_supplier_reference")) return "Ya existe una compra con ese número de factura para este proveedor.";
  if (m.includes("KIT_COMPONENT_SHORT")) return `No hay unidades disponibles de una pieza del conjunto (${m.split("KIT_COMPONENT_SHORT:")[1]?.trim() ?? ""}).`;
  if (m.includes("KIT_COMPONENT_NO_COST")) return `Una pieza del conjunto aún no tiene costo en dólares (${m.split("KIT_COMPONENT_NO_COST:")[1]?.trim() ?? ""}).`;
  if (m.includes("KIT_NOT_AVAILABLE")) return "No hay conjuntos armados disponibles para desarmar.";
  if (m.includes("packaging_items_name") || m.includes("packaging_types_name")) return "Ya existe uno con ese nombre.";
  if (m.includes("EXPENSE_NO_DELETE")) return "Los gastos no se borran: anúlalo y quedará en el historial.";
  if (m.includes("EXPENSE_VOIDED")) return "Ese gasto está anulado. Restáuralo primero si necesitas cambiarlo.";
  if (m.includes("EXPENSE_CAMPAIGN_NOT_ADS")) return "Solo los gastos de Publicidad se asocian a una campaña.";
  if (m.includes("expenses_amount_positive")) return "El valor debe ser mayor que 0.";
  if (m.includes("FORBIDDEN") || m.includes("42501")) return "Tu rol no permite esta acción.";
  return "No se pudo guardar. Vuelve a intentarlo.";
}

export type PricingRow = {
  variantId: string; productId: string; name: string; variantTitle: string; variantsInProduct: number; status: string;
  sku: string; internalCode: string; proposedCents: number | null;
  /** Gastos de traerla incluidos en el costo (envío, comisión de transferencia…). */
  importCents: number;
  /** Costo del empaque de este producto. null = sin tipo asignado o con un insumo sin costo. */
  packagingCents: number | null; packagingName: string | null;
  kitComponents: { sku: string; name: string; quantity: number }[];
  /** En cuántos conjuntos se usa esta pieza (0 = no es componente). */
  inKits: number;
  categoryId: string | null; kitRole: string | null; priceCents: number; onHand: number; available: number;
  ownCostCents: number | null; ownPendingCop: number | null; ownSource: string | null;
  pendantName: string | null; pendantCostCents: number | null;
  /** Costo que debe cubrir el precio: la pieza, y en un set también su dije. null = aún no se puede calcular. */
  costCents: number | null;
  missing: "cost" | "fx" | "pendant" | "pendant_cost" | null;
  review: boolean;
};

/** Una fila por variante activa con su costo vigente (y el del dije si es un set). */
export async function loadPricingRows(sb: SupabaseClient): Promise<PricingRow[]> {
  const [{ data: products }, { data: costs }, { data: stock }, { data: ptypes }, { data: kits }, { data: itemCosts }] = await Promise.all([
    sb.from("products").select("id,status,primary_category_id,kit_role,set_pendant_product_id,packaging_type_id,tags,product_translations(locale,name),product_variants(id,sku,internal_code,title,price_cents,proposed_price_cents,is_active,is_default)"),
    sb.from("variant_costs").select("variant_id,total_unit_cost_cents,intl_shipping_cents,other_cents,original_amount,original_currency,source").eq("is_current", true),
    sb.from("v_inventory_status").select("variant_id,on_hand,available"),
    sb.from("packaging_types").select("id,name,packaging_type_items(item_id,quantity)"),
    sb.from("kit_components").select("kit_variant_id,component_variant_id,quantity,position").order("position"),
    sb.from("v_packaging_item_costs").select("item_id,unit_cost_usd"),
  ]);
  type V = { id: string; sku: string; internal_code: string; title: string; price_cents: number; proposed_price_cents: number | null; is_active: boolean; is_default: boolean };
  type P = { id: string; status: string; primary_category_id: string | null; kit_role: string | null; set_pendant_product_id: string | null; packaging_type_id: string | null; tags: string[] | null; product_translations: { locale: string; name: string }[]; product_variants: V[] };
  type T = { id: string; name: string; packaging_type_items: { item_id: string; quantity: number }[] };
  // Costo efectivo de cada insumo: el del material ligado (por unidad de uso) o el escrito a mano; null = pendiente.
  const itemCost = new Map(((itemCosts ?? []) as { item_id: string; unit_cost_usd: number | null }[]).map((c) => [c.item_id, c.unit_cost_usd == null ? null : Number(c.unit_cost_usd)]));
  const pack = new Map(((ptypes ?? []) as T[]).map((t) => [t.id, {
    name: t.name, cents: packagingCost(t.packaging_type_items.map((i) => ({ quantity: Number(i.quantity), unitCostUsd: itemCost.get(i.item_id) ?? null }))),
  }]));
  const cost = new Map(((costs ?? []) as { variant_id: string; total_unit_cost_cents: number | null; intl_shipping_cents: number; other_cents: number; original_amount: number; original_currency: string; source: string }[]).map((c) => [c.variant_id, c]));
  const variantInfo = new Map<string, { sku: string; name: string }>();
  const st = new Map(((stock ?? []) as { variant_id: string; on_hand: number; available: number }[]).map((s) => [s.variant_id, s]));
  const byId = new Map(((products ?? []) as P[]).map((p) => [p.id, p]));
  const name = (p: P) => p.product_translations.find((t) => t.locale === "es")?.name ?? "(sin nombre)";
  for (const p of byId.values()) for (const v of p.product_variants) variantInfo.set(v.id, { sku: v.sku, name: name(p) });
  const comps = new Map<string, PricingRow["kitComponents"]>();
  const usedIn = new Map<string, number>();
  for (const k of (kits ?? []) as { kit_variant_id: string; component_variant_id: string; quantity: number }[]) {
    usedIn.set(k.component_variant_id, (usedIn.get(k.component_variant_id) ?? 0) + 1);
    const info = variantInfo.get(k.component_variant_id);
    comps.set(k.kit_variant_id, [...(comps.get(k.kit_variant_id) ?? []), { sku: info?.sku ?? "?", name: info?.name ?? "?", quantity: k.quantity }]);
  }
  const rows: PricingRow[] = [];
  for (const p of byId.values()) {
    const vs = p.product_variants.filter((v) => v.is_active);
    for (const v of vs) {
      const c = cost.get(v.id);
      const own = c?.total_unit_cost_cents ?? null;
      let pendantName: string | null = null, pendantCost: number | null = null, missing: PricingRow["missing"] = null;
      if (!c) missing = "cost"; else if (own == null) missing = "fx";
      if (p.kit_role === "set_base") {
        const pend = p.set_pendant_product_id ? byId.get(p.set_pendant_product_id) : undefined;
        if (!pend) missing ??= "pendant";
        else {
          pendantName = name(pend);
          const pv = pend.product_variants.find((x) => x.is_default) ?? pend.product_variants[0];
          pendantCost = pv ? cost.get(pv.id)?.total_unit_cost_cents ?? null : null;
          if (pendantCost == null) missing ??= "pendant_cost";
        }
      }
      const pk = p.packaging_type_id ? pack.get(p.packaging_type_id) : undefined;
      rows.push({
        variantId: v.id, productId: p.id, name: name(p), variantTitle: v.title, variantsInProduct: vs.length, status: p.status,
        sku: v.sku, internalCode: v.internal_code, proposedCents: v.proposed_price_cents,
        importCents: c ? c.intl_shipping_cents + c.other_cents : 0,
        packagingCents: pk?.cents ?? null, packagingName: pk?.name ?? null, kitComponents: comps.get(v.id) ?? [], inKits: usedIn.get(v.id) ?? 0,
        categoryId: p.primary_category_id, kitRole: p.kit_role, priceCents: v.price_cents,
        onHand: st.get(v.id)?.on_hand ?? 0, available: st.get(v.id)?.available ?? 0,
        ownCostCents: own, ownPendingCop: c && own == null && c.original_currency === "COP" ? Number(c.original_amount) : null, ownSource: c?.source ?? null,
        pendantName, pendantCostCents: pendantCost,
        costCents: missing ? null : (own ?? 0) + (p.kit_role === "set_base" ? pendantCost ?? 0 : 0),
        missing, review: (p.tags ?? []).includes("revisar"),
      });
    }
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name, "es"));
}

/** Lo que se ofrece a la venta: ni dijes reservados, ni archivados, ni piezas que ya se usaron todas en conjuntos. */
export const isForSale = (r: PricingRow) => r.kitRole !== "set_component" && r.status !== "archived" && !(r.inKits > 0 && r.onHand <= 0);

/** Opciones para el editor de compras: proveedores, piezas (variante) y materiales activos. */
export async function loadPurchaseOptions(sb: SupabaseClient) {
  const [{ data: sup }, { data: prods }, { data: mats }] = await Promise.all([
    sb.from("suppliers").select("id,name").eq("is_active", true).order("name"),
    sb.from("products").select("status,kit_role,product_translations(locale,name),product_variants(id,title,is_active)").neq("status", "archived"),
    sb.from("materials").select("id,name,unit").eq("is_active", true).order("name"),
  ]);
  type P = { kit_role: string | null; product_translations: { locale: string; name: string }[]; product_variants: { id: string; title: string; is_active: boolean }[] };
  const variants = ((prods ?? []) as P[]).flatMap((p) => {
    const n = p.product_translations.find((t) => t.locale === "es")?.name ?? "(sin nombre)";
    const vs = p.product_variants.filter((v) => v.is_active);
    return vs.map((v) => ({ id: v.id, label: vs.length > 1 ? `${n} · ${v.title}` : n }));
  }).sort((a, b) => a.label.localeCompare(b.label, "es"));
  return {
    suppliers: ((sup ?? []) as { id: string; name: string }[]).map((s) => ({ id: s.id, label: s.name })),
    variants,
    materials: ((mats ?? []) as { id: string; name: string; unit: string }[]).map((m) => ({ id: m.id, label: `${m.name} (${m.unit})` })),
  };
}
