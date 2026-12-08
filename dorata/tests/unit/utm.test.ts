import { describe, expect, it } from "vitest";
import { adLink, campaignSlug } from "@/lib/utm";
import { classifySource } from "@/lib/attribution";

describe("campaignSlug", () => {
  it("quita tildes, espacios y símbolos", () => expect(campaignSlug("Sets Navidad · Diciembre 2026!")).toBe("sets-navidad-diciembre-2026"));
  it("ñ y mayúsculas", () => expect(campaignSlug("Campaña Año Nuevo")).toBe("campana-ano-nuevo"));
  it("cumple el formato de la base", () => expect(campaignSlug("A")).toMatch(/^[a-z0-9][a-z0-9-]{1,59}$/));
  it("limita el largo", () => expect(campaignSlug("x".repeat(90)).length).toBeLessThanOrEqual(50));
});

describe("adLink", () => {
  it("arma el enlace con source, medium=paid y campaña", () => {
    expect(adLink("https://maxlojewelry.com", "meta", "sets-navidad")).toBe("https://maxlojewelry.com/?utm_source=instagram&utm_medium=paid&utm_campaign=sets-navidad");
  });
  it("la tienda lo clasifica como Instagram pagado", () => {
    const u = new URL(adLink("https://maxlojewelry.com", "meta", "x"));
    const s = classifySource({ referrer: "https://l.instagram.com/", utmSource: u.searchParams.get("utm_source"), utmMedium: u.searchParams.get("utm_medium"), ownHost: "maxlojewelry.com" });
    expect(s).toMatchObject({ source: "instagram", medium: "pago" });
  });
  it("sin UTM, el mismo clic de Instagram queda como social (orgánico)", () => {
    expect(classifySource({ referrer: "https://l.instagram.com/", ownHost: "maxlojewelry.com" }).medium).toBe("social");
  });
});
