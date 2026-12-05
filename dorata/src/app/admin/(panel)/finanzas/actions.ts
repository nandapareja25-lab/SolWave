"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import { refreshStore } from "@/server/admin/result";
import { syncProductAfterSave } from "@/server/stripe-catalog";
import { financeError, loadFinanceSettings, loadMarketRefs, loadPricingRows, rowPricingParams } from "@/server/admin/finance";
import type { ActionResult } from "@/components/admin/forms";
import { priceTiers, summarizeMarket, type TierKey } from "@/lib/pricing";
import { FX_MAX, FX_MIN, parseFxRate } from "@/lib/cop";

export type FinResult = { ok: boolean; message: string; id?: string } | null;
const fail = (message: string): FinResult => ({ ok: false, message });
const uuid = z.string().uuid();
const refresh = () => revalidatePath("/admin/finanzas", "layout");

/** "4.100,50" o "4100.5" → número (formato colombiano o con punto decimal). */
function num(s: string, opts: { cop?: boolean } = {}): number | null {
  let t = s.trim().replace(/[$\s]/g, "");
  if (!t) return null;
  if (opts.cop) t = t.replace(/\./g, "").replace(",", ".");
  else t = t.replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}
const opt = (v: FormDataEntryValue | null) => String(v ?? "");

// ---------- Ajustes ----------
export async function saveFinanceSettings(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const pct = (k: string, max = 95) => { const v = num(opt(form.get(k))); return v === null ? null : Number.isNaN(v) || v > max ? NaN : Math.round(v * 100) / 100; };
  const cents = (k: string) => { const v = num(opt(form.get(k))); return v === null ? 0 : Number.isNaN(v) || v > 1000 ? NaN : Math.round(v * 100); };
  const m = { minimum_margin_pct: pct("minimum"), competitive_margin_pct: pct("competitive"), target_margin_pct: pct("recommended"), premium_margin_pct: pct("premium") };
  const fee = pct("fee_pct", 20), variable = pct("variable_pct", 50);
  const warranty = pct("warranty_pct", 30), launch = pct("launch_pct", 60);
  const labor = num(opt(form.get("labor_rate")));
  const values = {
    ...m, stripe_fee_pct: fee ?? 0, variable_cost_pct: variable ?? 0,
    stripe_fee_fixed_cents: cents("fee_fixed"),
    warranty_reserve_pct: warranty, launch_discount_max_pct: launch,
    labor_rate_cents_per_hour: labor === null ? null : Number.isNaN(labor) || labor > 1000 ? NaN : Math.round(labor * 100),
    price_rounding: opt(form.get("rounding")), market_freshness_days: Number(form.get("freshness")), market_min_refs: Number(form.get("min_refs")),
  };
  if (Object.values(values).some((v) => typeof v === "number" && Number.isNaN(v))) return fail("Revisa los números: márgenes de 0 a 95, garantía hasta 30 % y montos en dólares (ej: 1.50).");
  if (!["none", "x.99", "x.00", "x.95"].includes(values.price_rounding)) return fail("Elige cómo terminar los precios.");
  if (!(values.market_freshness_days >= 7 && values.market_freshness_days <= 730) || !(values.market_min_refs >= 1 && values.market_min_refs <= 20)) return fail("Revisa los ajustes del mercado.");
  const ordered = [m.minimum_margin_pct, m.competitive_margin_pct, m.target_margin_pct, m.premium_margin_pct].filter((x): x is number => x != null);
  if (ordered.some((x, i) => i > 0 && x < ordered[i - 1]!)) return fail(financeError("margins_ordered"));
  const { error } = await auth.sb.from("business_settings").update(values).eq("id", 1);
  if (error) return fail(financeError(error.message));
  refresh(); revalidatePath("/admin/productos", "layout");
  return { ok: true, message: "Guardado. Los precios sugeridos ya usan estos valores." };
}

// ---------- Compras ----------
const lineSchema = z.object({
  kind: z.enum(["product", "material"]), ref_id: uuid, description: z.string().trim().min(1).max(200),
  quantity: z.string().trim().max(12), unit_amount: z.string().trim().max(16),
});
const chargeSchema = z.object({
  kind: z.enum(["shipping", "transfer_fee", "customs", "packaging", "tax", "discount", "other"]), description: z.string().trim().max(200),
  currency: z.enum(["COP", "USD"]), amount: z.string().trim().max(16),
});
const purchaseSchema = z.object({
  id: z.string().uuid().or(z.literal("")), supplier_id: z.string().uuid().or(z.literal("")),
  reference: z.string().trim().min(1, "Escribe el número de la factura.").max(60),
  purchased_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elige la fecha de la compra."),
  currency: z.enum(["COP", "USD"]), fx: z.string().trim().max(14), fx_note: z.string().trim().max(200),
  allocation_method: z.enum(["value", "units"]), notes: z.string().trim().max(1000),
  lines: z.array(lineSchema).max(300), charges: z.array(chargeSchema).max(30),
});
export type PurchaseInput = z.infer<typeof purchaseSchema>;

export async function savePurchase(input: PurchaseInput): Promise<FinResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const p = purchaseSchema.safeParse(input); if (!p.success) return fail(p.error.issues[0]?.message ?? "Revisa los datos de la compra.");
  const d = p.data;
  if (d.purchased_at > new Date().toISOString().slice(0, 10)) return fail("La fecha de la compra no puede ser futura.");
  const fx = parseFxRate(d.fx);
  if (fx !== null && (Number.isNaN(fx) || fx < FX_MIN || fx > FX_MAX)) return fail("Revisa la tasa: escribe cuántos pesos costó 1 dólar, por ejemplo 3.950.");
  const lines = [];
  for (const [i, l] of d.lines.entries()) {
    const q = num(l.quantity), a = num(l.unit_amount, { cop: d.currency === "COP" });
    if (!q || Number.isNaN(q) || q <= 0) return fail(`Línea ${i + 1}: la cantidad debe ser mayor que 0.`);
    if (a === null || Number.isNaN(a)) return fail(`Línea ${i + 1}: escribe el precio por unidad${d.currency === "COP" ? " en pesos, por ejemplo 40.000" : " en dólares, por ejemplo 12.50"}.`);
    lines.push({ kind: l.kind, variant_id: l.kind === "product" ? l.ref_id : "", material_id: l.kind === "material" ? l.ref_id : "", description: l.description, quantity: q, unit_amount: a });
  }
  const charges = [];
  for (const [i, c] of d.charges.entries()) {
    const a = num(c.amount, { cop: c.currency === "COP" });
    if (!a || Number.isNaN(a) || a <= 0) return fail(`Gasto ${i + 1}: escribe el monto.`);
    charges.push({ kind: c.kind, description: c.description, currency: c.currency, amount: a });
  }
  const { data, error } = await auth.sb.rpc("admin_save_purchase", { p: {
    id: d.id, supplier_id: d.supplier_id, reference: d.reference, purchased_at: d.purchased_at, currency: d.currency,
    fx_cop_per_usd: fx === null ? "" : String(fx), fx_note: d.fx_note, allocation_method: d.allocation_method, notes: d.notes, lines, charges,
  } });
  if (error) return fail(financeError(error.message));
  refresh();
  return { ok: true, message: "Compra guardada como borrador.", id: data as string };
}

export async function confirmPurchase(id: string): Promise<FinResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!uuid.safeParse(id).success) return fail("Compra no válida.");
  const { data, error } = await auth.sb.rpc("admin_confirm_purchase", { p_id: id });
  if (error) return fail(financeError(error.message));
  refresh(); revalidatePath("/admin/productos", "layout");
  return { ok: true, message: `Compra confirmada: ${data} costos registrados. Ya no se puede modificar.`, id };
}

export async function deletePurchase(id: string): Promise<FinResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!uuid.safeParse(id).success) return fail("Compra no válida.");
  const { error } = await auth.sb.rpc("admin_delete_purchase", { p_id: id });
  if (error) return fail(financeError(error.message));
  refresh();
  return { ok: true, message: "Borrador eliminado." };
}

// ---------- Materiales y correcciones ----------
export async function saveMaterial(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const s = z.object({
    name: z.string().trim().min(2, "Escribe el nombre del material.").max(120),
    category: z.enum(["packaging", "bracelet_raw", "tools"]),
    purchase_unit: z.enum(["unidad", "par", "rollo", "hoja", "paquete", "caja", "cm", "m", "g"]),
    unit: z.enum(["unidad", "par", "cm", "m", "g", "tarjeta", "sticker", "etiqueta", "hoja"]),
    reference: z.string().trim().max(60), notes: z.string().trim().max(500),
  }).safeParse({ name: form.get("name") ?? "", category: form.get("category") ?? "bracelet_raw", purchase_unit: form.get("purchase_unit") ?? "unidad",
    unit: form.get("unit") ?? "unidad", reference: form.get("reference") ?? "", notes: form.get("notes") ?? "" });
  if (!s.success) return fail(s.error.issues[0]?.message ?? "Revisa el material.");
  const y = num(opt(form.get("yield")));
  if (y !== null && (Number.isNaN(y) || y <= 0)) return fail("El rendimiento es un número mayor que 0. Déjalo vacío si aún no lo sabes.");
  const same = s.data.purchase_unit === s.data.unit;
  const { error } = await auth.sb.from("materials").insert({ name: s.data.name, category: s.data.category, purchase_unit: s.data.purchase_unit, unit: s.data.unit,
    yield_per_unit: same ? 1 : y, reference: s.data.reference || null, notes: s.data.notes || null });
  if (error) return fail(error.code === "23505" ? "Ya existe un material con ese nombre." : financeError(error.message));
  refresh();
  return { ok: true, message: `Material “${s.data.name}” creado. Su costo y sus existencias llegan al confirmar la compra donde lo pagaste.` };
}

export async function adjustCost(kind: "variant" | "material", id: string, amount: string, reason: string): Promise<FinResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!uuid.safeParse(id).success) return fail("No válido.");
  const v = num(amount);
  if (v === null || Number.isNaN(v)) return fail("Escribe el costo en dólares, por ejemplo 12.50");
  if (reason.trim().length < 3) return fail(financeError("REASON_REQUIRED"));
  const { error } = await auth.sb.rpc("admin_adjust_cost", { p_kind: kind, p_id: id, p_amount_usd: v, p_reason: reason.trim().slice(0, 250) });
  if (error) return fail(financeError(error.message));
  refresh(); revalidatePath("/admin/productos", "layout");
  return { ok: true, message: "Corrección guardada. El costo anterior queda en el historial." };
}

// ---------- Receta ----------
const recipeSchema = z.object({
  items: z.array(z.object({ material_id: uuid, quantity: z.string().trim().max(10) })).max(40),
  labor_minutes: z.string().trim().max(8), labor_rate: z.string().trim().max(10), waste_pct: z.string().trim().max(6),
  adjustment: z.string().trim().max(10), adjustment_note: z.string().trim().max(200),
});
export type RecipeInput = z.infer<typeof recipeSchema>;

export async function saveRecipe(variantId: string, input: RecipeInput): Promise<FinResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const p = recipeSchema.safeParse(input); if (!p.success || !uuid.safeParse(variantId).success) return fail("Revisa la receta.");
  const d = p.data;
  const items = [];
  for (const it of d.items) {
    const q = num(it.quantity);
    if (!q || Number.isNaN(q)) return fail("Cada material necesita una cantidad mayor que 0.");
    items.push({ material_id: it.material_id, quantity: q });
  }
  const minutes = num(d.labor_minutes) ?? 0, waste = num(d.waste_pct) ?? 0, rate = num(d.labor_rate);
  const adjRaw = d.adjustment.trim().replace(",", ".");
  const adj = adjRaw === "" ? 0 : /^-?\d+(\.\d{1,2})?$/.test(adjRaw) ? Math.round(Number(adjRaw) * 100) : NaN;
  if ([minutes, waste, adj].some(Number.isNaN) || (rate !== null && Number.isNaN(rate))) return fail("Revisa los números de la receta.");
  if (waste > 100 || minutes > 6000) return fail("El desperdicio va de 0 a 100 % y el tiempo en minutos.");
  if (adj !== 0 && d.adjustment_note.length < 3) return fail("Explica el ajuste en una frase corta (queda en el historial).");
  const { data, error } = await auth.sb.rpc("admin_save_recipe", { p_variant: variantId, p: {
    items, labor_minutes: minutes, waste_pct: waste, adjustment_cents: adj, adjustment_note: d.adjustment_note,
    labor_rate_cents_per_hour: rate === null ? "" : String(Math.round(rate * 100)),
  } });
  if (error) return fail(financeError(error.message));
  refresh(); revalidatePath("/admin/productos", "layout");
  const total = (data as { total_usd: number } | null)?.total_usd;
  return { ok: true, message: `Receta guardada: costo de fabricación ${total != null ? `$${Number(total).toFixed(2)}` : ""}. El anterior queda en el historial.` };
}

// ---------- Precio ----------
/** Recalcula en el servidor (nunca confía en números del navegador), guarda el registro y aplica si se pidió. */
export async function recordPrice(variantId: string, choice: TierKey | "custom" | "save" | "proposed", custom = ""): Promise<FinResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!uuid.safeParse(variantId).success) return fail("Pieza no válida.");
  const row = (await loadPricingRows(auth.sb)).find((r) => r.variantId === variantId);
  if (!row) return fail("Pieza no encontrada.");
  if (row.costCents == null) return fail(row.missing === "pendant" ? "Este set aún no tiene dije asignado." : row.missing === "pendant_cost" ? "El dije de este set todavía no tiene costo en dólares." : financeError("COST_REQUIRED"));
  const { data: cost } = await auth.sb.from("variant_costs").select("id").eq("variant_id", variantId).eq("is_current", true).single();
  const params = await loadFinanceSettings(auth.sb);
  const { refs } = await loadMarketRefs(auth.sb, row.productId, row.categoryId);
  const market = summarizeMarket(refs, new Date(), params.freshnessDays, params.minRefs);
  const tiers = priceTiers(row.costCents, rowPricingParams(row, params), market);
  const get = (k: TierKey) => tiers.find((t) => t.key === k)?.priceCents;
  let apply: number | null = null;
  if (choice === "custom") {
    const n = num(custom);
    if (n === null || Number.isNaN(n) || n < 1) return fail("Escribe el precio en dólares, por ejemplo 29.99");
    apply = Math.round(n * 100);
  } else if (choice === "proposed") {
    if (row.proposedCents == null) return fail("Esta pieza no tiene precio propuesto.");
    apply = row.proposedCents;
  } else if (choice !== "save") {
    apply = get(choice) ?? null;
    if (apply == null) return fail("Ese precio todavía no se puede calcular: define su margen en Ajustes.");
  }
  const minimum = get("minimum")!;
  const { error } = await auth.sb.rpc("admin_record_price", { p_variant: variantId, p_apply_cents: apply, p: {
    total_cost_cents: row.costCents, minimum_price_cents: minimum,
    competitive_price_cents: get("competitive") ?? "", recommended_price_cents: get("recommended") ?? minimum,
    premium_price_cents: get("premium") ?? get("recommended") ?? minimum,
    market_backed: market.backed, market_refs: market.count,
    inputs: { cost_id: cost?.id, own_cost_cents: row.ownCostCents, pendant_cost_cents: row.pendantCostCents, params: { ...params }, market, choice },
  } });
  if (error) return fail(financeError(error.message));
  refresh(); revalidatePath("/admin/productos", "layout");
  if (apply != null) { refreshStore(); await syncProductAfterSave(auth.sb, row.productId); }
  return { ok: true, message: apply != null
    ? `Precio aplicado: $${(apply / 100).toFixed(2)}.${apply < minimum ? " ⚠ Está por debajo de tu precio mínimo." : ""}`
    : "Cálculo guardado en el historial (el precio no cambió)." };
}

// ---------- Mercado ----------
export async function addMarketRef(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const s = z.object({
    category_id: z.string().uuid().or(z.literal("")), product_id: z.string().uuid().or(z.literal("")),
    competitor_name: z.string().trim().min(2, "Escribe el nombre de la tienda.").max(120),
    url: z.string().trim().url("Pega el enlace completo (https://…).").max(600).refine((u) => /^https?:\/\//.test(u), "El enlace debe empezar con https://"),
    description: z.string().trim().max(300), price: z.string().trim().max(12),
    observed_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elige la fecha en que viste el precio."),
    material_class: z.enum(["oro_laminado", "gold_filled", "gold_plated", "vermeil", "solid_gold", "other"]),
    is_comparable: z.string().optional(), source_note: z.string().trim().max(300),
  }).safeParse(Object.fromEntries(form));
  if (!s.success) return fail(s.error.issues[0]?.message ?? "Revisa la referencia.");
  const d = s.data;
  if (!d.category_id && !d.product_id) return fail("Elige la categoría o la pieza a la que se parece.");
  if (d.observed_at > new Date().toISOString().slice(0, 10)) return fail("La fecha no puede ser futura.");
  const price = num(d.price);
  if (!price || Number.isNaN(price)) return fail("Escribe el precio que viste en dólares, por ejemplo 45.00");
  const comparable = d.is_comparable === "on" && ["oro_laminado", "gold_filled"].includes(d.material_class);
  const { error } = await auth.sb.from("market_references").insert({
    category_id: d.category_id || null, product_id: d.product_id || null, competitor_name: d.competitor_name, url: d.url,
    description: d.description || null, observed_price_cents: Math.round(price * 100), observed_at: d.observed_at,
    material_class: d.material_class, is_comparable: comparable, source_note: d.source_note || null, created_by: auth.user.id,
  });
  if (error) return fail(financeError(error.message));
  refresh();
  return { ok: true, message: comparable ? "Referencia guardada y cuenta para el rango del mercado." : "Referencia guardada como NO comparable (se muestra aparte)." };
}

export async function deleteMarketRef(id: string): Promise<FinResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!uuid.safeParse(id).success) return fail("No válida.");
  const { error } = await auth.sb.from("market_references").delete().eq("id", id);
  if (error) return fail(financeError(error.message));
  refresh();
  return { ok: true, message: "Referencia eliminada (queda registrada en la auditoría)." };
}
