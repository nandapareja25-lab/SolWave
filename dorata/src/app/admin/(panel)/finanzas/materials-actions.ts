"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import { financeError } from "@/server/admin/finance";
import type { ActionResult } from "@/components/admin/forms";

const fail = (message: string): ActionResult => ({ ok: false, message });
const refresh = () => { revalidatePath("/admin/finanzas", "layout"); revalidatePath("/admin/productos", "layout"); };
const uuid = z.string().uuid();
const CATEGORY = ["packaging", "bracelet_raw", "tools"] as const;
const PURCHASE_UNIT = ["unidad", "par", "rollo", "hoja", "paquete", "caja", "cm", "m", "g"] as const;
const USAGE_UNIT = ["unidad", "par", "cm", "m", "g", "tarjeta", "sticker", "etiqueta", "hoja"] as const;

/** "1.250,5" / "1250.5" / "1,5" → número; "" → null. */
function num(raw: FormDataEntryValue | null): number | null {
  const t = String(raw ?? "").trim().replace(/\s/g, "");
  if (!t) return null;
  const norm = t.includes(",") && t.includes(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(",", ".");
  return /^-?\d{1,7}(\.\d{1,4})?$/.test(norm) ? Number(norm) : NaN;
}

/** Categoría, unidades y rendimiento. Rendimiento vacío = pendiente (no se inventa). */
export async function saveMaterialSetup(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const s = z.object({
    id: uuid, category: z.enum(CATEGORY), purchase_unit: z.enum(PURCHASE_UNIT), unit: z.enum(USAGE_UNIT),
  }).safeParse({ id: form.get("id"), category: form.get("category"), purchase_unit: form.get("purchase_unit"), unit: form.get("unit") });
  if (!s.success) return fail("Revisa la categoría y las unidades.");
  const yieldPer = num(form.get("yield"));
  const life = num(form.get("life"));
  if (yieldPer !== null && (Number.isNaN(yieldPer) || yieldPer <= 0 || yieldPer > 1_000_000)) return fail("El rendimiento es un número mayor que 0, por ejemplo 5000 (cm por rollo) o 4 (tarjetas por hoja). Déjalo vacío si aún no lo sabes.");
  if (life !== null && (Number.isNaN(life) || life < 1 || !Number.isInteger(life))) return fail("La vida útil es un número entero de usos, por ejemplo 500. Déjala vacía si no la sabes.");
  const same = s.data.purchase_unit === s.data.unit;
  const { error } = await auth.sb.from("materials").update({
    category: s.data.category, purchase_unit: s.data.purchase_unit, unit: s.data.unit,
    yield_per_unit: same ? 1 : yieldPer, useful_life_uses: s.data.category === "tools" ? life : null,
  }).eq("id", s.data.id);
  if (error) return fail(financeError(error.message));
  refresh();
  if (!same && yieldPer === null) return { ok: true, message: "Guardado. El rendimiento queda pendiente: mientras tanto no hay costo por unidad de uso ni se puede descontar." };
  return { ok: true, message: "Guardado. El costo por unidad de uso ya se calcula con este rendimiento." };
}

/** Uso suelto de un material (pruebas, muestras, merma), en unidades de USO. */
export async function consumeMaterial(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const id = String(form.get("id") ?? ""), reason = String(form.get("reason") ?? "").trim();
  if (!uuid.safeParse(id).success) return fail("Material no válido.");
  const q = num(form.get("qty"));
  if (q === null || Number.isNaN(q) || q <= 0) return fail("Escribe cuánto usaste, por ejemplo 30.");
  if (reason.length < 3) return fail("Escribe para qué lo usaste (queda en el historial).");
  const { data, error } = await auth.sb.rpc("admin_consume_material", { p_material: id, p_usage: q, p_reason: reason.slice(0, 300) });
  if (error) return fail(financeError(error.message));
  refresh();
  return { ok: true, message: `Descontado. Costo de lo usado: US$${Number(data).toFixed(2)}.` };
}

/** Ajuste de existencias por conteo físico, en unidades de COMPRA. */
export async function adjustMaterialStock(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const id = String(form.get("id") ?? ""), reason = String(form.get("reason") ?? "").trim();
  if (!uuid.safeParse(id).success) return fail("Material no válido.");
  const d = num(form.get("delta"));
  if (d === null || Number.isNaN(d) || d === 0) return fail("Escribe cuánto sumar (ej: 2) o restar (ej: -1).");
  if (reason.length < 3) return fail("Escribe el motivo del ajuste (ej: conteo físico).");
  const { error } = await auth.sb.rpc("admin_adjust_material_stock", { p_material: id, p_delta: d, p_reason: reason.slice(0, 300) });
  if (error) return fail(financeError(error.message));
  refresh();
  return { ok: true, message: "Existencias ajustadas (queda en el historial)." };
}

/** Fabricar piezas con su receta: descuenta materiales y suma las piezas al inventario. */
export async function fabricate(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const id = String(form.get("variant_id") ?? "");
  const q = Number(form.get("qty"));
  if (!uuid.safeParse(id).success) return fail("Pieza no válida.");
  if (!Number.isInteger(q) || q < 1 || q > 500) return fail("Escribe cuántas fabricaste (de 1 a 500).");
  const { data, error } = await auth.sb.rpc("admin_fabricate", { p_variant: id, p_qty: q });
  if (error) return fail(financeError(error.message));
  refresh();
  return { ok: true, message: `Listo: ${q} ${q === 1 ? "pieza sumada" : "piezas sumadas"} al inventario. Materiales usados: US$${Number(data).toFixed(2)}.` };
}

/** Preparar pedidos con un tipo de empaque: descuenta cajas, bolsas, etc. */
export async function prepareOrders(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const id = String(form.get("type_id") ?? "");
  const q = Number(form.get("qty"));
  if (!uuid.safeParse(id).success) return fail("Elige el tipo de empaque.");
  if (!Number.isInteger(q) || q < 1 || q > 500) return fail("Escribe cuántos pedidos preparaste (de 1 a 500).");
  const { data, error } = await auth.sb.rpc("admin_prepare_orders", { p_type: id, p_qty: q, p_reason: String(form.get("reason") ?? "").trim().slice(0, 300) || null });
  if (error) return fail(financeError(error.message));
  refresh();
  return { ok: true, message: `Descontado el empaque de ${q} ${q === 1 ? "pedido" : "pedidos"}. Costo: US$${Number(data).toFixed(2)}.` };
}
