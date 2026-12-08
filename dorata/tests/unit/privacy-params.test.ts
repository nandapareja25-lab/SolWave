import { describe, expect, it } from "vitest";
import { safeCampaign, safePath } from "@/lib/privacy-params";

describe("safeCampaign", () => {
  it("acepta nombres de campaña normales", () => {
    expect(safeCampaign("Sets-Navidad")).toBe("sets-navidad");
    expect(safeCampaign("ig_dic.2026")).toBe("ig_dic.2026");
  });
  it("descarta correos, teléfonos y texto raro", () => {
    expect(safeCampaign("ana@correo.com")).toBe("otra");
    expect(safeCampaign("3015551234")).toBe("otra");
    expect(safeCampaign("hola mundo")).toBe("otra");
    expect(safeCampaign("ana%40correo.com")).toBe("otra");
  });
  it("vacío = sin campaña", () => { expect(safeCampaign("  ")).toBeNull(); expect(safeCampaign(undefined)).toBeNull(); });
});

describe("safePath", () => {
  it("quita parámetros y fragmentos", () => { expect(safePath("/tienda?email=a@b.com#x")).toBe("/tienda"); });
  it("descarta rutas con datos personales", () => {
    expect(safePath("/ana@correo.com")).toBe("/otra");
    expect(safePath("/pedido/3015551234")).toBe("/otra");
  });
  it("deja rutas normales", () => { expect(safePath("/pulseras/balineria-4mm")).toBe("/pulseras/balineria-4mm"); });
});
