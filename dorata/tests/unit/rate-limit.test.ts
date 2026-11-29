import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/supabase/rpc", () => ({ supabasePublicConfig: () => null, callPublicRpc: vi.fn() }));

const { checkRate, hashKey, POLICIES } = await import("@/server/security/rate-limit");

describe("protección contra abuso", () => {
  it("usa el limitador de Cloudflare cuando existe (y no guarda la IP)", async () => {
    const seen: string[] = [];
    const binding = async () => ({ limit: async ({ key }: { key: string }) => { seen.push(key); return { success: seen.length <= 2 }; } });
    expect(await checkRate("cart", "203.0.113.7", { binding, db: async () => true })).toEqual({ allowed: true, via: "workers" });
    expect((await checkRate("cart", "203.0.113.7", { binding, db: async () => true })).allowed).toBe(true);
    expect((await checkRate("cart", "203.0.113.7", { binding, db: async () => true })).allowed).toBe(false);
    expect(seen[0]).not.toContain("203.0.113.7");
    expect(seen[0]).toBe(await hashKey("cart", "203.0.113.7"));
  });
  it("si Cloudflare no está, cuenta en la base; si la base falla, en memoria", async () => {
    expect(await checkRate("newsletter", "198.51.100.1", { binding: async () => null, db: async () => false })).toEqual({ allowed: false, via: "database" });
    const r = await checkRate("newsletter", "198.51.100.2", { binding: async () => null, db: async () => { throw new Error("caída"); } });
    expect(r.via).toBe("memory");
  });
  it("si el limitador de Cloudflare falla, sigue protegiendo con la base", async () => {
    const binding = async () => ({ limit: async () => { throw new Error("x"); } });
    expect(await checkRate("track", "192.0.2.9", { binding, db: async () => true })).toEqual({ allowed: true, via: "database" });
  });
  it("login: además de la ventana corta, 10 intentos cada 15 min en la base", async () => {
    expect(POLICIES.login.long).toEqual({ limit: 10, windowSeconds: 900 });
    const binding = async () => ({ limit: async () => ({ success: true }) });
    const calls: [string, number, number][] = [];
    const db = async (k: string, l: number, w: number) => { calls.push([k, l, w]); return false; };
    expect(await checkRate("login", "192.0.2.10", { binding, db })).toEqual({ allowed: false, via: "database" });
    expect(calls[0]![1]).toBe(10); expect(calls[0]![2]).toBe(900);
  });
  it("memoria (solo desarrollo) bloquea al pasar el tope", async () => {
    const deps = { binding: async () => null, db: async () => { throw new Error("sin base"); } };
    let last = true;
    for (let i = 0; i < POLICIES.consent.limit + 1; i++) last = (await checkRate("consent", "192.0.2.50", deps)).allowed;
    expect(last).toBe(false);
  });
});
