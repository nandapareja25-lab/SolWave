import { json } from "@/server/security/request-guard";
import { allowRequest } from "@/server/security/rate-limit";
import { callPublicRpcCoded } from "@/server/supabase/rpc";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Baja en un clic desde el lector de correo (List-Unsubscribe-Post, RFC 8058). Solo POST: abrir el enlace no da de baja. */
export async function POST(req: Request) {
  if (!(await allowRequest("consent", req))) return json(429, { error: "too_many" });
  const t = new URL(req.url).searchParams.get("t") ?? "";
  if (!UUID.test(t)) return json(400, { error: "invalid" });
  try {
    const ok = await callPublicRpcCoded<boolean>("public_automation_optout", { p_token: t, p_one_click: true });
    return json(ok ? 200 : 404, { ok });
  } catch {
    return json(500, { error: "failed" });
  }
}
