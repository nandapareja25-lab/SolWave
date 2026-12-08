import { json } from "@/server/security/request-guard";
import { allowRequest } from "@/server/security/rate-limit";
import { runAutomations } from "@/server/email-automations";

/**
 * Procesa la cola de correos automáticos. Lo llama el programador de la base cada pocos minutos.
 * Es seguro llamarlo de más: solo envía lo que ya toca, cada correo una vez, y nada si la dueña no lo encendió.
 */
export async function POST(req: Request) {
  if (!(await allowRequest("lookup", req))) return json(429, { error: "too_many" });
  try {
    const r = await runAutomations();
    return json(200, r);
  } catch (e) {
    console.error("automations_run_failed", e instanceof Error ? e.message.slice(0, 120) : "unknown");
    return json(500, { error: "failed" });
  }
}
