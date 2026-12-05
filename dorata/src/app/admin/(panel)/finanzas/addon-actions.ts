"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import { syncAddonAfterSave } from "@/server/stripe-catalog";
import type { ActionResult } from "@/components/admin/forms";

const fail = (message: string, field?: string): ActionResult => ({ ok: false, message, field });
const refresh = () => { revalidatePath("/admin/finanzas", "layout"); revalidatePath("/", "layout"); };
/** "2.99" / "2,99" → centavos; inválido → NaN. */
function cents(raw: FormDataEntryValue | null): number {
  const t = String(raw ?? "").trim().replace(/[$\s]/g, "").replace(",", ".");
  return /^\d{1,4}(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : NaN;
}

/** Precio, disponibilidad y textos (español e inglés) de un extra del carrito, como la bolsa de regalo. */
export async function saveAddon(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const s = z.object({
    id: z.string().uuid(), name_es: z.string().trim().min(3).max(80), name_en: z.string().trim().max(80),
    desc_es: z.string().trim().max(300), desc_en: z.string().trim().max(300),
  }).safeParse({ id: form.get("id"), name_es: form.get("name_es"), name_en: form.get("name_en") ?? "", desc_es: form.get("desc_es") ?? "", desc_en: form.get("desc_en") ?? "" });
  if (!s.success) {
    const f = s.error.issues[0]?.path[0] as string | undefined;
    return fail(f === "name_es" ? "Escribe el nombre en español (mínimo 3 letras)." : "Revisa los textos (máximo 300 letras).", f);
  }
  const price = cents(form.get("price"));
  if (!Number.isFinite(price) || price < 0 || price > 100000) return fail("Escribe el precio en dólares, por ejemplo 2.99.", "price");
  const d = s.data;
  const { error } = await auth.sb.rpc("admin_update_addon", { p_id: d.id, p: {
    price_cents: price, is_active: form.get("is_active") === "on",
    name: { es: d.name_es, ...(d.name_en ? { en: d.name_en } : {}) },
    description: { es: d.desc_es, ...(d.desc_en ? { en: d.desc_en } : {}) },
  } });
  if (error) return fail(error.message.includes("NOT_FOUND") ? "Ese extra ya no existe. Recarga la página." : "No se pudo guardar. Intenta de nuevo.");
  refresh();
  await syncAddonAfterSave(auth.sb, d.id);
  return { ok: true, message: form.get("is_active") === "on" ? "Guardado. Ya se ofrece en el carrito." : "Guardado. Quedó oculta en el carrito." };
}

/** Foto ya subida al almacenamiento (addons/<id>/...): solo se guarda la ruta. */
export async function saveAddonPhoto(id: string, path: string): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!z.string().uuid().safeParse(id).success || !path.startsWith(`addons/${id}/`) || path.length > 300) return fail("Foto no válida.");
  const { data: cur } = await auth.sb.from("store_addons").select("price_cents,image_path").eq("id", id).maybeSingle();
  if (!cur) return fail("Ese extra ya no existe. Recarga la página.");
  const { error } = await auth.sb.rpc("admin_update_addon", { p_id: id, p: { price_cents: cur.price_cents, image_path: path } });
  if (error) return fail("No se pudo guardar la foto. Intenta de nuevo.");
  const old = cur.image_path as string | null;
  if (old?.startsWith(`addons/${id}/`)) await auth.sb.storage.from("category-media").remove([old]);
  refresh();
  await syncAddonAfterSave(auth.sb, id);
  return { ok: true, message: "Foto guardada." };
}

/** Corrección del costo por unidad del material ligado (no crea otra compra). */
export async function correctAddonCost(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const id = z.string().uuid().safeParse(form.get("material_id"));
  if (!id.success) return fail("Este extra no tiene material ligado.");
  const t = String(form.get("cost") ?? "").trim().replace(/[$\s]/g, "").replace(",", ".");
  if (!/^\d{1,4}(\.\d{1,4})?$/.test(t) || Number(t) <= 0) return fail("Escribe el costo por unidad en dólares, por ejemplo 0.76.", "cost");
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 3) return fail("Escribe el motivo (queda en el historial), por ejemplo: incluye el lazo.", "reason");
  const { error } = await auth.sb.rpc("admin_adjust_cost", { p_kind: "material", p_id: id.data, p_amount_usd: Number(t), p_reason: reason.slice(0, 250) });
  if (error) return fail("No se pudo guardar el costo. Intenta de nuevo.");
  refresh();
  return { ok: true, message: "Costo corregido. La ganancia de las próximas ventas usa este costo; no se registró otra compra." };
}
