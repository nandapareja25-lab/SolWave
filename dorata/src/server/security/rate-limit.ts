import "server-only";
import { callPublicRpc, supabasePublicConfig } from "@/server/supabase/rpc";

/**
 * Protección contra abuso compatible con Cloudflare Workers.
 *  1) Producción: limitador nativo de Workers (bindings RL_* en wrangler.jsonc), compartido entre copias.
 *  2) Si el limitador no está disponible (desarrollo, o fallo): contador en la base (rate_limit_hit).
 *  3) Si tampoco hay base: memoria del proceso (solo útil en desarrollo).
 * Las claves son huellas (SHA-256) del ámbito + IP: nunca se guarda la IP.
 */
export type Scope = "login" | "newsletter" | "consent" | "track" | "live" | "anon" | "cart" | "verify" | "checkout" | "lookup" | "contact" | "shipquote" | "coupon";

type Policy = { binding: "RL_AUTH" | "RL_FORM" | "RL_API"; limit: number; windowSeconds: 60;
  /** Segunda ventana larga, contada en la base (p. ej. login: 10 intentos cada 15 min). */
  long?: { limit: number; windowSeconds: number } };
/** Debe coincidir con los límites declarados en wrangler.jsonc (el limitador de Workers solo admite 10 o 60 s). */
export const POLICIES: Record<Scope, Policy> = {
  login: { binding: "RL_AUTH", limit: 5, windowSeconds: 60, long: { limit: 10, windowSeconds: 900 } },
  newsletter: { binding: "RL_FORM", limit: 6, windowSeconds: 60 },
  contact: { binding: "RL_FORM", limit: 6, windowSeconds: 60 },
  consent: { binding: "RL_FORM", limit: 6, windowSeconds: 60 },
  verify: { binding: "RL_FORM", limit: 6, windowSeconds: 60 },
  track: { binding: "RL_API", limit: 60, windowSeconds: 60 },
  live: { binding: "RL_API", limit: 60, windowSeconds: 60 },
  anon: { binding: "RL_API", limit: 60, windowSeconds: 60 },
  cart: { binding: "RL_API", limit: 60, windowSeconds: 60 },
  checkout: { binding: "RL_FORM", limit: 6, windowSeconds: 60 },
  lookup: { binding: "RL_FORM", limit: 6, windowSeconds: 60 },
  shipquote: { binding: "RL_FORM", limit: 6, windowSeconds: 60 },
  // Probar códigos en el carrito: pocos por minuto y tope por cuarto de hora (evita adivinar códigos).
  coupon: { binding: "RL_FORM", limit: 6, windowSeconds: 60, long: { limit: 30, windowSeconds: 900 } },
};

type RateLimitBinding = { limit: (opts: { key: string }) => Promise<{ success: boolean }> };

export function clientIp(req: Request | Headers): string {
  const h = req instanceof Headers ? req : req.headers;
  return h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

export async function hashKey(scope: Scope, ip: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`mf-rl:${scope}:${ip}`));
  return `${scope}:${[...new Uint8Array(digest)].slice(0, 16).map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

async function workersBinding(name: Policy["binding"]): Promise<RateLimitBinding | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const env = getCloudflareContext().env as unknown as Record<string, unknown>;
    const b = env?.[name] as RateLimitBinding | undefined;
    return b && typeof b.limit === "function" ? b : null;
  } catch { return null; }
}

const memory = new Map<string, { count: number; reset: number }>();
function memoryHit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const b = memory.get(key);
  if (!b || b.reset < now) {
    memory.set(key, { count: 1, reset: now + windowMs });
    if (memory.size > 5000) for (const [k, v] of memory) if (v.reset < now) memory.delete(k);
    return true;
  }
  b.count += 1;
  return b.count <= limit;
}

export type RateResult = { allowed: boolean; via: "workers" | "database" | "memory" };

/** ¿Se permite esta petición? (cuenta el intento). Inyectable para pruebas. */
export async function checkRate(scope: Scope, ip: string, deps: {
  binding?: (name: Policy["binding"]) => Promise<RateLimitBinding | null>;
  db?: (key: string, limit: number, windowSeconds: number) => Promise<boolean>;
} = {}): Promise<RateResult> {
  const policy = POLICIES[scope];
  const key = await hashKey(scope, ip);
  const getBinding = deps.binding ?? workersBinding;
  const db = deps.db ?? (supabasePublicConfig()
    ? (k: string, l: number, w: number) => callPublicRpc<boolean>("rate_limit_hit", { p_key: k, p_limit: l, p_window_seconds: w })
    : null);
  if (policy.long && db) {
    try { if ((await db(`${key}:long`, policy.long.limit, policy.long.windowSeconds)) !== true) return { allowed: false, via: "database" }; }
    catch { /* la ventana corta sigue protegiendo */ }
  }
  const binding = await getBinding(policy.binding);
  if (binding) {
    try { return { allowed: (await binding.limit({ key })).success, via: "workers" }; }
    catch { /* sigue con la base */ }
  }
  if (db) {
    try { return { allowed: (await db(key, policy.limit, policy.windowSeconds)) === true, via: "database" }; }
    catch { /* sigue con memoria */ }
  }
  return { allowed: memoryHit(key, policy.limit, policy.windowSeconds * 1000), via: "memory" };
}

/** Atajo para rutas: true si se permite. */
export async function allowRequest(scope: Scope, req: Request): Promise<boolean> {
  return (await checkRate(scope, clientIp(req))).allowed;
}
