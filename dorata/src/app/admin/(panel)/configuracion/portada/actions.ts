"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import type { ActionResult } from "@/components/admin/forms";

const fail = (message: string, field?: string): ActionResult => ({ ok: false, message, field });
const refresh = () => { revalidatePath("/admin/configuracion/portada", "layout"); revalidatePath("/", "layout"); };
const uuid = z.string().uuid();

export async function createBanner(): Promise<void> {
  const auth = await adminAction("admin"); if (!auth.ok) redirect("/admin/configuracion/portada");
  const { data: last } = await auth.sb.from("home_banners").select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await auth.sb.from("home_banners").insert({ sort_order: (last?.sort_order ?? 0) + 10, updated_by: auth.user.id }).select("id").single();
  if (error || !data) redirect("/admin/configuracion/portada?error=1");
  redirect(`/admin/configuracion/portada/${data.id}`);
}

/** Textos (español e inglés), enlace, color del texto, orden, fechas y si se muestra. */
export async function saveBanner(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const g = (k: string) => String(form.get(k) ?? "").trim();
  const s = z.object({
    id: uuid, href: z.string().regex(/^\/[a-z0-9/_?=&#-]*$/).max(200), text_tone: z.enum(["dark", "light"]),
    text_position: z.enum(["left", "center", "right"]), text_position_mobile: z.enum(["top", "bottom"]),
    sort_order: z.coerce.number().int().min(0).max(10000),
    title_es: z.string().max(70), title_en: z.string().max(70), subtitle_es: z.string().max(140), subtitle_en: z.string().max(140),
    cta_es: z.string().max(30), cta_en: z.string().max(30),
    starts_at: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/), ends_at: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/),
  }).safeParse({ id: g("id"), href: g("href") || "/tienda", text_tone: g("text_tone") || "dark", text_position: g("text_position") || "left", text_position_mobile: g("text_position_mobile") || "bottom", sort_order: g("sort_order") || "0",
    title_es: g("title_es"), title_en: g("title_en"), subtitle_es: g("subtitle_es"), subtitle_en: g("subtitle_en"), cta_es: g("cta_es"), cta_en: g("cta_en"),
    starts_at: g("starts_at"), ends_at: g("ends_at") });
  if (!s.success) {
    const f = s.error.issues[0]?.path[0] as string | undefined;
    return fail(f === "href" ? "El enlace debe ser una página de tu tienda, por ejemplo /pulseras." : f?.startsWith("title") ? "El título puede tener hasta 70 letras." : f?.startsWith("subtitle") ? "El texto puede tener hasta 140 letras." : f?.startsWith("cta") ? "El botón puede tener hasta 30 letras." : "Revisa los datos del banner.", f);
  }
  const d = s.data;
  if (d.starts_at && d.ends_at && d.ends_at <= d.starts_at) return fail("La fecha de fin debe ser posterior a la de inicio.", "ends_at");
  const active = form.get("is_active") === "on";
  const { data: cur } = await auth.sb.from("home_banners").select("image_desktop,image_mobile").eq("id", d.id).maybeSingle();
  if (!cur) return fail("Ese banner ya no existe. Recarga la página.");
  if (active && !cur.image_desktop && !cur.image_mobile) return fail("Sube al menos una foto antes de mostrar el banner.", "is_active");
  const pair = (es: string, en: string) => ({ es, ...(en ? { en } : {}) });
  const { error } = await auth.sb.from("home_banners").update({
    href: d.href, text_tone: d.text_tone, text_position: d.text_position, text_position_mobile: d.text_position_mobile, show_text: form.get("show_text") !== "off", sort_order: d.sort_order, is_active: active,
    title: pair(d.title_es, d.title_en), subtitle: pair(d.subtitle_es, d.subtitle_en), cta_label: pair(d.cta_es, d.cta_en),
    starts_at: d.starts_at ? `${d.starts_at}T05:00:00Z` : null, ends_at: d.ends_at ? `${d.ends_at}T05:00:00Z` : null,
    updated_by: auth.user.id, updated_at: new Date().toISOString(),
  }).eq("id", d.id);
  if (error) return fail("No se pudo guardar. Intenta de nuevo.");
  refresh();
  return { ok: true, message: active ? "Guardado. El banner ya se ve en la portada." : "Guardado. El banner está oculto." };
}

/** Foto ya subida (banners/<id>/…) para computadora o celular. */
export async function saveBannerImage(id: string, which: "desktop" | "mobile", path: string): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  if (!uuid.safeParse(id).success || !path.startsWith(`banners/${id}/`) || path.length > 300) return fail("Foto no válida.");
  const col = which === "desktop" ? "image_desktop" : "image_mobile";
  const { data: cur } = await auth.sb.from("home_banners").select("image_desktop,image_mobile").eq("id", id).maybeSingle();
  if (!cur) return fail("Ese banner ya no existe. Recarga la página.");
  const { error } = await auth.sb.from("home_banners").update({ [col]: path, updated_by: auth.user.id, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return fail("No se pudo guardar la foto. Intenta de nuevo.");
  const old = (cur as Record<string, string | null>)[col];
  if (old && old !== path) await auth.sb.storage.from("category-media").remove([old]);
  refresh();
  return { ok: true, message: "Foto guardada." };
}

export async function deleteBanner(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const id = uuid.safeParse(form.get("id")); if (!id.success) return fail("Recarga la página.");
  const { data: files } = await auth.sb.storage.from("category-media").list(`banners/${id.data}`);
  if (files?.length) await auth.sb.storage.from("category-media").remove(files.map((f) => `banners/${id.data}/${f.name}`));
  const { error } = await auth.sb.from("home_banners").delete().eq("id", id.data);
  if (error) return fail("No se pudo eliminar. Intenta de nuevo.");
  refresh();
  redirect("/admin/configuracion/portada");
}
