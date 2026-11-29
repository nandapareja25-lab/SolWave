import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { verifyTurnstile } = await import("@/server/security/request-guard");

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("Turnstile (verificación anti-robots)", () => {
  it("sin clave secreta configurada no se exige (desarrollo)", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    expect(await verifyTurnstile(undefined, null)).toBe(true);
  });
  it("con clave: sin token se rechaza", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "1x0000000000000000000000000000000AA");
    expect(await verifyTurnstile(undefined, null)).toBe(false);
  });
  it("con clave: acepta solo si Cloudflare responde success", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "1x0000000000000000000000000000000AA");
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = init?.body as URLSearchParams;
      return Response.json({ success: body.get("response") === "token-bueno" });
    });
    vi.stubGlobal("fetch", fetchMock);
    expect(await verifyTurnstile("token-bueno", "203.0.113.1")).toBe(true);
    expect(await verifyTurnstile("token-malo", "203.0.113.1")).toBe(false);
    expect(fetchMock.mock.calls[0]![0]).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
  });
  it("si Cloudflare no responde, no deja pasar", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "1x0000000000000000000000000000000AA");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("red caída"); }));
    expect(await verifyTurnstile("cualquiera", null)).toBe(false);
  });
});
