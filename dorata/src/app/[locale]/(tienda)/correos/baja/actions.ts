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
