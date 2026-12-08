"use server";

import { redirect } from "next/navigation";
import { callPublicRpcCoded } from "@/server/supabase/rpc";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Baja con confirmación (un botón): así los antivirus de correo que abren enlaces no dan de baja por error. */
export async function unsubscribe(form: FormData) {
  const t = String(form.get("t") ?? "");
  if (!UUID.test(t)) redirect("/correos/baja");
  let ok = false;
  try { ok = await callPublicRpcCoded<boolean>("public_unsubscribe", { p_token: t }); } catch { ok = false; }
  redirect(ok ? `/correos/baja?t=${t}&listo=1` : `/correos/baja?t=${t}`);
}

/** Baja de los avisos automáticos (recordatorio de carrito / reseña). Misma confirmación con un botón. */
export async function unsubscribeAutomation(form: FormData) {
  const a = String(form.get("a") ?? "");
  const prefix = form.get("locale") === "en" ? "/en" : "";
  if (!UUID.test(a)) redirect(`${prefix}/correos/baja`);
  let ok = false;
  try { ok = await callPublicRpcCoded<boolean>("public_automation_optout", { p_token: a, p_one_click: false }); } catch { ok = false; }
  redirect(ok ? `${prefix}/correos/baja?a=${a}&listo=1` : `${prefix}/correos/baja?a=${a}`);
}
