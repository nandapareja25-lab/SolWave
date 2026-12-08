"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import { financeError } from "@/server/admin/finance";
import type { ActionResult } from "@/components/admin/forms";
import { campaignSlug } from "@/lib/utm";
import type { supabaseServer } from "@/server/supabase/ssr";

type Res = { ok: boolean; message: string } | null;
const fail = (message: string): Res => ({ ok: false, message });
const refresh = () => revalidatePath("/admin/finanzas", "layout");
const uuid = z.string().uuid();

/** "1.25" / "1,25" / "$1.25" → número; "" → null (pendiente). */
function money(s: string): number | null {
  const t = s.trim().replace(/[$\s]/g, "").replace(",", ".");
  if (!t) return null;
  return /^\d{1,4}(\.\d{1,4})?$/.test(t) ? Number(t) : NaN;
}

const KINDS = ["box", "bag", "warranty_card", "thank_you_card", "sticker", "shipping", "other"] as const;

// ---------- Empaques: insumos ----------
export async function savePackagingItem(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const s = z.object({
    id: uuid.or(z.literal("")), name: z.string().trim().min(2, "Escribe el nombre del insumo.").max(120),
    kind: z.enum(KINDS), cost: z.string().max(12), notes: z.string().trim().max(300),
  }).safeParse({ id: form.get("id") ?? "", name: form.get("name") ?? "", kind: form.get("kind") ?? "other", cost: form.get("cost") ?? "", notes: form.get("notes") ?? "" });
  if (!s.success) return fail(s.error.issues[0]?.message ?? "Revisa el insumo.");
  const cost = money(s.data.cost);
  if (cost !== null && (Number.isNaN(cost) || cost > 1000)) return fail("Escribe el costo por unidad en dólares, por ejemplo 0.85. Déjalo vacío si aún no lo sabes.");
  const row = { name: s.data.name, kind: s.data.kind, unit_cost_usd: cost, notes: s.data.notes || null };
  const { error } = s.data.id
    ? await auth.sb.from("packaging_items").update(row).eq("id", s.data.id)
    : await auth.sb.from("packaging_items").insert(row);
  if (error) return fail(financeError(error.message));
  refresh();
  return { ok: true, message: cost === null ? "Guardado con costo pendiente: las piezas que lo usan siguen como provisionales." : "Guardado. Las ganancias ya usan este costo." };
}

/** Todos los insumos en un solo guardado: cada uno toma su costo de un material (mat_<id>) o escrito a mano (cost_<id>). */
export async function savePackagingItems(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const ids = [...new Set([...form.keys()].filter((k) => k.startsWith("mat_")).map((k) => k.slice(4)))];
  if (!ids.length || ids.some((id) => !uuid.safeParse(id).success)) return fail("Revisa los insumos.");
  for (const id of ids) {
    const mat = String(form.get(`mat_${id}`) ?? "");
    if (mat && !uuid.safeParse(mat).success) return fail("Revisa el material elegido.");
    const cost = mat ? null : money(String(form.get(`cost_${id}`) ?? ""));
    if (cost !== null && (Number.isNaN(cost) || cost > 1000)) return fail("Escribe cada costo en dólares, por ejemplo 0.85. Déjalo vacío si aún no lo sabes.");
    const { error } = await auth.sb.from("packaging_items").update({ material_id: mat || null, unit_cost_usd: cost }).eq("id", id);
    if (error) return fail(financeError(error.message));
  }
  refresh();
  return { ok: true, message: "Costos de empaque guardados. Las ganancias ya los usan." };
}

// ---------- Empaques: tipos ----------
export async function savePackagingType(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const s = z.object({ id: uuid.or(z.literal("")), name: z.string().trim().min(2, "Ponle un nombre al tipo de empaque.").max(80), notes: z.string().trim().max(300) })
    .safeParse({ id: form.get("id") ?? "", name: form.get("name") ?? "", notes: form.get("notes") ?? "" });
  if (!s.success) return fail(s.error.issues[0]?.message ?? "Revisa el tipo de empaque.");
  const items: { item_id: string; quantity: number }[] = [];
  for (const [k, v] of form.entries()) {
    if (!k.startsWith("qty_")) continue;
    const id = k.slice(4), raw = String(v).trim().replace(",", ".");
    if (!raw || raw === "0") continue;
    if (!uuid.safeParse(id).success || !/^\d{1,3}(\.\d{1,2})?$/.test(raw) || Number(raw) <= 0 || Number(raw) > 100) return fail("Las cantidades van de 1 a 100 (ej: 1 caja, 2 stickers).");
    items.push({ item_id: id, quantity: Number(raw) });
  }
  if (!items.length) return fail("Marca al menos un insumo con su cantidad.");
  let id = s.data.id;
  if (id) {
    const { error } = await auth.sb.from("packaging_types").update({ name: s.data.name, notes: s.data.notes || null }).eq("id", id);
    if (error) return fail(financeError(error.message));
  } else {
    const { data, error } = await auth.sb.from("packaging_types").insert({ name: s.data.name, notes: s.data.notes || null }).select("id").single();
    if (error || !data) return fail(financeError(error?.message));
    id = data.id as string;
  }
  const del = await auth.sb.from("packaging_type_items").delete().eq("packaging_type_id", id);
  if (del.error) return fail(financeError(del.error.message));
  const ins = await auth.sb.from("packaging_type_items").insert(items.map((i) => ({ ...i, packaging_type_id: id })));
  if (ins.error) return fail(financeError(ins.error.message));
  refresh();
  return { ok: true, message: s.data.id ? "Tipo de empaque actualizado." : "Tipo de empaque creado. Ahora asígnalo a tus productos." };
}

export async function deletePackagingType(id: string): Promise<Res> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!uuid.safeParse(id).success) return fail("No válido.");
  const { error } = await auth.sb.from("packaging_types").delete().eq("id", id);
  if (error) return fail(financeError(error.message));
  refresh();
  return { ok: true, message: "Tipo eliminado. Los productos que lo usaban quedan sin empaque asignado." };
}

/** Asigna el tipo de empaque a varios productos a la vez (campo p_<productId> = id del tipo o vacío). */
export async function assignPackaging(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const byType = new Map<string, string[]>();
  for (const [k, v] of form.entries()) {
    if (!k.startsWith("p_")) continue;
    const pid = k.slice(2), tid = String(v);
    if (!uuid.safeParse(pid).success || (tid && !uuid.safeParse(tid).success)) return fail("Revisa la asignación.");
    byType.set(tid, [...(byType.get(tid) ?? []), pid]);
  }
  for (const [tid, pids] of byType) {
    const { error } = await auth.sb.from("products").update({ packaging_type_id: tid || null }).in("id", pids);
    if (error) return fail(financeError(error.message));
  }
  refresh();
  return { ok: true, message: "Empaques asignados. La ganancia de cada pieza ya usa su empaque." };
}

// ---------- Publicidad ----------
const PLATFORMS = ["meta", "google", "tiktok", "pinterest", "influencer", "other"] as const;

export async function saveAdCampaign(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
  const s = z.object({
    name: z.string().trim().min(2, "Escribe el nombre de la campaña.").max(120), platform: z.enum(PLATFORMS),
    starts_on: date, ends_on: date.or(z.literal("")), notes: z.string().trim().max(500),
  }).safeParse({ name: form.get("name") ?? "", platform: form.get("platform") ?? "other", starts_on: form.get("starts_on") ?? "",
    ends_on: form.get("ends_on") ?? "", notes: form.get("notes") ?? "" });
  if (!s.success) return fail(s.error.issues[0]?.message ?? "Revisa la campaña: nombre, plataforma y fecha de inicio.");
  if (s.data.ends_on && s.data.ends_on < s.data.starts_on) return fail("La fecha de fin no puede ser antes del inicio.");
  const slug = await freeSlug(auth.sb, campaignSlug(s.data.name));
  const { error } = await auth.sb.from("ad_campaigns").insert({ name: s.data.name, platform: s.data.platform, starts_on: s.data.starts_on,
    ends_on: s.data.ends_on || null, notes: s.data.notes || null, created_by: auth.user.id, utm_campaign: slug });
  if (error) return fail(financeError(error.message));
  refresh();
  return { ok: true, message: "Campaña creada. Copia su enlace para el anuncio y registra lo que pagues en Gastos › Publicidad." };
}

/** Nombre de campaña libre para el enlace: "sets-navidad", "sets-navidad-2"… */
async function freeSlug(sb: Awaited<ReturnType<typeof supabaseServer>>, base: string): Promise<string> {
  const { data } = await sb.from("ad_campaigns").select("utm_campaign").like("utm_campaign", `${base}%`);
  const used = new Set(((data ?? []) as { utm_campaign: string | null }[]).map((r) => r.utm_campaign));
  if (!used.has(base)) return base;
  for (let i = 2; i < 100; i++) { const c = `${base.slice(0, 46)}-${i}`; if (!used.has(c)) return c; }
  return `${base.slice(0, 40)}-${Date.now().toString(36)}`;
}

/** Campañas creadas antes de los enlaces: les asigna su nombre para el enlace (no se cambia después, para no romper anuncios). */
export async function createCampaignLink(id: string): Promise<Res> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!uuid.safeParse(id).success) return fail("No válida.");
  const { data: c } = await auth.sb.from("ad_campaigns").select("name,utm_campaign").eq("id", id).maybeSingle();
  if (!c) return fail("No encontramos la campaña.");
  if (c.utm_campaign) return { ok: true, message: "Esta campaña ya tiene su enlace." };
  const slug = await freeSlug(auth.sb, campaignSlug(c.name as string));
  const { error } = await auth.sb.from("ad_campaigns").update({ utm_campaign: slug }).eq("id", id).is("utm_campaign", null);
  if (error) return fail(financeError(error.message));
  refresh();
  return { ok: true, message: "Enlace creado. Cópialo y pégalo en el anuncio." };
}

export async function deleteAdCampaign(id: string): Promise<Res> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!uuid.safeParse(id).success) return fail("No válida.");
  const { error } = await auth.sb.from("ad_campaigns").delete().eq("id", id);
  if (error?.message.includes("expenses_campaign_id_fkey")) return fail("Esta campaña tiene gastos en el historial: no se puede eliminar.");
  if (error) return fail(financeError(error.message));
  refresh();
  return { ok: true, message: "Campaña eliminada (queda en la auditoría)." };
}
