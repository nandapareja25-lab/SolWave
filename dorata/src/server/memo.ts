import "server-only";

/**
 * Memoria corta compartida entre visitas (por instancia del servidor) para datos PÚBLICOS que cambian poco:
 * banner, políticas, extras del carrito, envíos. Solo guarda respuestas correctas; si la base falla, el error
 * sigue su camino normal. Precio, stock y pago se vuelven a verificar en el servidor al pagar.
 */
const store = new Map<string, { at: number; value: unknown }>();
const inflight = new Map<string, Promise<unknown>>();

export async function memo<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const p = fn().then((value) => { store.set(key, { at: Date.now(), value }); return value; })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
