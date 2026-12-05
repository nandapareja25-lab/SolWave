import "server-only";

/** Configuración pública de Supabase. Si falta, la tienda corre con datos de demostración. */
export function supabasePublicConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url: url.replace(/\/$/, ""), key } : null;
}

/** Llama una función pública (RPC) con la clave publishable: respeta RLS y los GRANT de la base. */
export async function callPublicRpc<T>(fn: string, args: Record<string, unknown>, init?: { revalidate?: number }): Promise<T> {
  const cfg = supabasePublicConfig();
  if (!cfg) throw new Error("SUPABASE_NOT_CONFIGURED");
  const res = await fetch(`${cfg.url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    next: init?.revalidate !== undefined ? { revalidate: init.revalidate } : undefined,
  });
  if (!res.ok) throw new Error(`RPC_${fn}_${res.status}`);
  return (await res.json()) as T;
}

/** Inserción con la clave SECRETA (solo servidor): formularios públicos ya validados. */
export async function insertWithSecret(table: string, row: Record<string, unknown>, opts?: { onConflict?: string; ignoreDuplicates?: boolean }): Promise<Response> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) throw new Error("SUPABASE_NOT_CONFIGURED");
  const qs = opts?.onConflict ? `?on_conflict=${encodeURIComponent(opts.onConflict)}` : "";
  return fetch(`${url.replace(/\/$/, "")}/rest/v1/${table}${qs}`, {
    method: "POST",
    headers: {
      apikey: secret,
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json",
      Prefer: `return=minimal${opts?.ignoreDuplicates ? ",resolution=ignore-duplicates" : ""}`,
    },
    body: JSON.stringify(row),
    cache: "no-store",
  });
}

/** Error de una función de la base: `code` es el mensaje de la excepción (p. ej. INSUFFICIENT_STOCK). */
export class RpcError extends Error {
  constructor(public code: string, public detail: string | null, public status: number) { super(code); }
}

/** Llama una función SOLO del servidor con la clave secreta (cobros, pedidos). Nunca desde el navegador. */
export async function callSecretRpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) throw new RpcError("SUPABASE_NOT_CONFIGURED", null, 503);
  const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: secret, Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store",
  });
  if (!res.ok) {
    let body: { message?: string; details?: string | null } = {};
    try { body = await res.json(); } catch { /* sin cuerpo */ }
    throw new RpcError(body.message ?? `RPC_${fn}_${res.status}`, body.details ?? null, res.status);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

/** Función pública (clave publishable) que devuelve el código de error de la base (p. ej. TOO_MANY) en RpcError. */
export async function callPublicRpcCoded<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const cfg = supabasePublicConfig();
  if (!cfg) throw new RpcError("SUPABASE_NOT_CONFIGURED", null, 503);
  const res = await fetch(`${cfg.url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store",
  });
  if (!res.ok) {
    let body: { message?: string; details?: string | null } = {};
    try { body = await res.json(); } catch { /* sin cuerpo */ }
    throw new RpcError(body.message ?? `RPC_${fn}_${res.status}`, body.details ?? null, res.status);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}
