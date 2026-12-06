"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction } from "@/server/admin/auth";
import { done, fail, refreshStore, toCents, toInt } from "@/server/admin/result";
import { easypostConfigured } from "@/server/easypost";
import type { ActionResult } from "@/components/admin/forms";

const PAGE = "/admin/configuracion/envios";
const str = (form: FormData, k: string, max = 100) => String(form.get(k) ?? "").trim().slice(0, max);
const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim().replace(",", "."); return s === "" ? null : /^\d+(\.\d{1,2})?$/.test(s) ? Number(s) : NaN; };

/** ¿Se puede activar el envío USPS calculado? Necesita clave, origen completo y al menos una caja activa. */
async function easypostReady(sb: Extract<Awaited<ReturnType<typeof adminAction>>, { ok: true }>["sb"]): Promise<string | null> {
  if (!easypostConfigured()) return "Falta conectar EasyPost (la clave va en Cloudflare).";
  const { data: s } = await sb.from("shipping_settings").select("origin_street1,origin_city,origin_state,origin_zip").eq("id", 1).single();
  if (!s?.origin_street1 || !s.origin_city || !s.origin_state || !s.origin_zip) return "Completa la dirección de origen.";
  const { count } = await sb.from("shipping_packages").select("id", { count: "exact", head: true }).eq("is_active", true);
  if (!count) return "Activa al menos una caja con sus medidas y peso reales.";
  return null;
}

export async function saveShippingMethod(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const id = String(form.get("id") ?? "");
  if (!z.string().uuid().safeParse(id).success) return fail("Método no válido.");
  const { data: m } = await auth.sb.from("shipping_methods").select("provider,code").eq("id", id).single();
  if (!m) return fail("Método no válido.");
  const pickup = m.code === "pickup", local = m.code === "local_delivery";
  // El envío estándar puede cobrarse con tarifa fija (provider manual) o calculada por USPS (EasyPost).
  const pricing = m.code === "standard" ? String(form.get("pricing") ?? (m.provider === "easypost" ? "easypost" : "fixed")) : null;
  if (pricing && !["fixed", "easypost"].includes(pricing)) return fail("Elige cómo se cobra el envío.");
  const calculated = pricing ? pricing === "easypost" : m.provider === "easypost";
  const name = str(form, "name", 200), nameEn = str(form, "name_en", 200);
  const description = str(form, "description", 300);
  const price = pickup || local ? 0 : toCents(form.get("price"));
  const freeOver = pickup || local ? null : toCents(form.get("free_over"));
  const etaMin = toInt(form.get("eta_min")), etaMax = toInt(form.get("eta_max"));
  const active = form.get("is_active") === "on";
  if (!name || name.length > 60) return fail("Escribe un nombre (máx. 60 caracteres).");
  if (nameEn.length > 60) return fail("El nombre en inglés es muy largo (máx. 60).");
  if (description.length > 200) return fail("La descripción es muy larga (máx. 200).");
  if ([price, freeOver].some((x) => Number.isNaN(x))) return fail("Escribe los precios en dólares, por ejemplo 7.95");
  if ([etaMin, etaMax].some((x) => Number.isNaN(x))) return fail("Los días deben ser números enteros.");
  if (etaMin !== null && etaMax !== null && etaMin > etaMax) return fail("El mínimo de días no puede ser mayor que el máximo.");
  if (active && !pickup && ((!calculated && !local && !price) || etaMin === null || etaMax === null)) return fail("Para activarlo necesita tarifa y tiempo de entrega (mín. y máx.). Así no se promete nada sin definir.");
  if (active && calculated) { const why = await easypostReady(auth.sb); if (why) return fail(`Todavía no se puede activar: ${why}`); }
  let minSubtotal: number | null = null;
  if (local) {
    // El radio recalcula solo los códigos postales de la zona (centro: Dover, NJ).
    const radius = toInt(form.get("local_radius"));
    if (radius === null || Number.isNaN(radius) || radius < 1 || radius > 30) return fail("Radio: un número entre 1 y 30 millas.");
    const days = form.getAll("local_days").map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    if (days.length === 0) return fail("Marca al menos un día disponible.");
    minSubtotal = toCents(form.get("local_min"));
    if (Number.isNaN(minSubtotal)) return fail("Escribe el mínimo en dólares, por ejemplo 40 (o déjalo vacío).");
    const { data: zips, error: ez } = await auth.sb.rpc("admin_local_zips_for_radius", { p_radius: radius });
    if (ez || !Array.isArray(zips)) return fail("No se pudo calcular la zona. Inténtalo de nuevo.");
    if (active && zips.length === 0) return fail("Con ese radio no queda ningún código postal. Prueba con más millas.");
    const { error } = await auth.sb.from("shipping_settings").update({ local_zips: zips, local_radius_miles: radius, local_days: [...new Set(days)].sort(), updated_at: new Date().toISOString(), updated_by: auth.user.id }).eq("id", 1);
    if (error) return fail("No se pudo guardar la zona.");
  }
  if (pickup) {
    // La recogida guarda su zona y notas en el mismo formulario (un solo botón).
    const area = str(form, "pickup_area", 120), es = str(form, "pickup_note_es", 300), en = str(form, "pickup_note_en", 300);
    if (active && !area) return fail("Escribe la zona de recogida (ej. Doral, Miami). No pongas la dirección exacta: se coordina por WhatsApp.");
    const { error } = await auth.sb.from("shipping_settings").update({ pickup_area: area || null, pickup_note_es: es || null, pickup_note_en: en || null, updated_at: new Date().toISOString(), updated_by: auth.user.id }).eq("id", 1);
    if (error) return fail("No se pudo guardar la zona de recogida.");
  }
  const { error: e1 } = await auth.sb.from("shipping_methods").update({
    ...(pricing ? { provider: calculated ? "easypost" : "manual" } : {}),
    price_cents: price ?? 0, free_over_cents: freeOver, ...(local ? { min_subtotal_cents: minSubtotal || null } : {}), eta_min_days: etaMin, eta_max_days: etaMax, is_active: active,
  }).eq("id", id);
  const { error: e2 } = await auth.sb.from("shipping_method_translations").upsert({ shipping_method_id: id, locale: "es", name, description: description || null });
  const { error: e3 } = nameEn ? await auth.sb.from("shipping_method_translations").upsert({ shipping_method_id: id, locale: "en", name: nameEn }) : { error: null };
  if (e1 || e2 || e3) return fail("No se pudo guardar. Inténtalo de nuevo.");
  // La política de envíos se republica sola (nueva versión en el historial) si estos datos cambiaron su texto.
  const { data: synced, error: es } = await auth.sb.rpc("sync_shipping_policy");
  refreshStore(); revalidatePath(PAGE);
  const policy = es ? " Ojo: la política de envíos no se pudo actualizar; revísala en Políticas."
    : Array.isArray(synced) && synced.length ? " La política de envíos se actualizó (nueva versión en el historial)." : "";
  return done((active ? "Guardado y visible en la tienda." : "Guardado (inactivo: no se ofrece todavía).") + policy);
}

export async function saveOrigin(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const v = {
    origin_name: str(form, "origin_name", 60) || null, origin_company: str(form, "origin_company", 60) || null,
    origin_street1: str(form, "origin_street1"), origin_street2: str(form, "origin_street2") || null,
    origin_city: str(form, "origin_city", 60), origin_state: str(form, "origin_state", 2).toUpperCase(),
    origin_zip: str(form, "origin_zip", 5), origin_phone: str(form, "origin_phone", 20).replace(/[^\d+]/g, "") || null,
  };
  if (!v.origin_street1 || !v.origin_city) return fail("Escribe la dirección y la ciudad.");
  if (!/^[A-Z]{2}$/.test(v.origin_state)) return fail("El estado son 2 letras, por ejemplo FL.", );
  if (!/^\d{5}$/.test(v.origin_zip)) return fail("El código postal son 5 números.");
  if (!v.origin_name && !v.origin_company) return fail("Escribe el nombre o la empresa que aparecerá como remitente.");
  const { data: prev } = await auth.sb.from("shipping_settings").select("origin_zip").eq("id", 1).single();
  const { error } = await auth.sb.from("shipping_settings").update({ ...v, updated_at: new Date().toISOString(), updated_by: auth.user.id }).eq("id", 1);
  if (error) return fail("No se pudo guardar. Revisa los datos.");
  revalidatePath(PAGE);
  return done(prev?.origin_zip && prev.origin_zip !== v.origin_zip ? "Guardado. Cambió el código postal de origen: las tarifas guardadas se recalculan solas." : "Dirección de origen guardada.");
}

export async function saveQuoteRules(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const item = num(form.get("default_item_weight_oz"));
  const ttl = toInt(form.get("quote_ttl_hours")), cap = toInt(form.get("max_quote_calls_month"));
  if (item === null || Number.isNaN(item) || item <= 0 || item > 80) return fail("Peso por joya: un número entre 0.1 y 80 oz.");
  if (ttl === null || Number.isNaN(ttl) || ttl < 1 || ttl > 720) return fail("Validez de las tarifas: entre 1 y 720 horas.");
  if (cap === null || Number.isNaN(cap) || cap > 100000) return fail("Tope mensual: un número entero.");
  const { error } = await auth.sb.from("shipping_settings").update({ default_item_weight_oz: item, quote_ttl_hours: ttl, max_quote_calls_month: cap, updated_at: new Date().toISOString(), updated_by: auth.user.id }).eq("id", 1);
  if (error) return fail("No se pudo guardar.");
  revalidatePath(PAGE);
  return done("Reglas de cotización guardadas.");
}

export async function invalidateRates(): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const { error } = await auth.sb.from("shipping_settings").update({ rates_valid_from: new Date().toISOString(), updated_by: auth.user.id }).eq("id", 1);
  if (error) return fail("No se pudo renovar.");
  revalidatePath(PAGE);
  return done("Listo: las tarifas guardadas dejan de usarse y cada destino se vuelve a cotizar la próxima vez.");
}

export async function savePackage(_p: ActionResult, form: FormData): Promise<ActionResult> {
  const auth = await adminAction("admin"); if (!auth.ok) return fail(auth.error);
  const id = String(form.get("id") ?? "");
  const isNew = id === "new";
  if (!isNew && !z.string().uuid().safeParse(id).success) return fail("Caja no válida.");
  const name = str(form, "name", 60);
  const l = num(form.get("length_in")), w = num(form.get("width_in")), h = num(form.get("height_in")), wt = num(form.get("empty_weight_oz"));
  const max = toInt(form.get("max_items"));
  const active = form.get("is_active") === "on";
  if (!name) return fail("Escribe un nombre para la caja.");
  if ([l, w, h].some((x) => x === null || Number.isNaN(x) || x <= 0 || x > 30)) return fail("Medidas en pulgadas: números mayores que 0 (máx. 30).");
  if (wt === null || Number.isNaN(wt) || wt > 160) return fail("Peso de la caja vacía con relleno, en onzas (ej. 3.5).");
  if (max === null || Number.isNaN(max) || max < 1 || max > 100) return fail("Máximo de joyas: un número entero desde 1.");
  const row = { name, length_in: l, width_in: w, height_in: h, empty_weight_oz: wt, max_items: max, is_active: active, updated_at: new Date().toISOString() };
  const { error } = isNew ? await auth.sb.from("shipping_packages").insert(row) : await auth.sb.from("shipping_packages").update(row).eq("id", id);
  if (error) return fail("No se pudo guardar la caja.");
  revalidatePath(PAGE);
  return done(isNew ? "Caja agregada." : "Caja guardada. Las cotizaciones con otras medidas o pesos se recalculan solas.");
}
