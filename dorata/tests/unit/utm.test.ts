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

describe("Google Ads vs orgánico vs Merchant Center", () => {
  it("gclid sin utm = Google Ads (pagado)", async () => {
    const { classifySource } = await import("@/lib/attribution");
    expect(classifySource({ referrer: "https://www.google.com/", googleAdClick: true })).toMatchObject({ source: "google", medium: "pago" });
  });
  it("Google sin marcas = orgánico", async () => {
    const { classifySource } = await import("@/lib/attribution");
    expect(classifySource({ referrer: "https://www.google.com/" })).toMatchObject({ source: "google", medium: "organico" });
  });
  it("srsltid = ficha gratuita de Merchant Center", async () => {
    const { classifySource } = await import("@/lib/attribution");
    expect(classifySource({ referrer: "https://www.google.com/", merchantListing: true })).toMatchObject({ source: "google", medium: "shopping" });
  });
  it("enlace de Google Ads con utm_medium=cpc = pagado", async () => {
    const { classifySource } = await import("@/lib/attribution");
    expect(classifySource({ utmSource: "google", utmMedium: "cpc", googleAdClick: true })).toMatchObject({ source: "google", medium: "pago" });
  });
  it("enlace UTM de Google usa cpc; Instagram usa paid", async () => {
    const { adLink } = await import("@/lib/utm");
    expect(adLink("https://maxlojewelry.com", "google", "ofertas")).toContain("utm_medium=cpc");
    expect(adLink("https://maxlojewelry.com", "meta", "ofertas")).toContain("utm_source=instagram&utm_medium=paid");
  });
});

describe("nombres de canal", () => {
  it("separa Google Ads, orgánico y Shopping gratis", async () => {
    const { channelLabel, channelRows } = await import("@/lib/channels");
    expect(channelLabel("google", "pago")).toBe("Google Ads");
    expect(channelLabel("google", "organico")).toBe("Google (búsqueda orgánica)");
    expect(channelLabel("google", "shopping")).toBe("Google Shopping (fichas gratis)");
    expect(channelLabel("instagram", "pago")).toBe("Instagram (anuncios)");
    expect(channelRows([{ source: "instagram", medium: "social", count: 2 }, { source: "instagram", medium: "", count: 1 }])[0]).toMatchObject({ name: "Instagram", value: 3 });
  });
});
