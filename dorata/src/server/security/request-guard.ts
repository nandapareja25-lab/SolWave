import "server-only";

/** CSRF para rutas POST propias: el Origin debe ser el del sitio. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    const o = new URL(origin);
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    const allowed = new Set([host, process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL).host : null].filter(Boolean));
    return allowed.has(o.host);
  } catch {
    return false;
  }
}

/** Cloudflare Turnstile: obligatorio cuando TURNSTILE_SECRET_KEY está configurado (claves gratis en Cloudflare). */
export async function verifyTurnstile(token: string | undefined, ip: string | null): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true; // aún no configurado (desarrollo); en producción la variable es obligatoria
  if (!token) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false; // si no se puede verificar, no se deja pasar
  }
}

export const json = (status: number, body: Record<string, unknown> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
