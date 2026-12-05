import { describe, expect, it } from "vitest";
import { cleanQuery, matchesSearch, normalizeSearch } from "@/lib/search";

describe("buscador", () => {
  it("ignora acentos y mayúsculas", () => {
    expect(normalizeSearch("Pulsera Balinería")).toBe("pulsera balineria");
    expect(matchesSearch("balineria", ["Pulsera de Balinería"])).toBe(true);
  });
  it("exige todas las palabras, en cualquier campo", () => {
    expect(matchesSearch("cadena oro", ["Cadena Singapur", "Oro laminado 18K"])).toBe(true);
    expect(matchesSearch("cadena plata", ["Cadena Singapur", "Oro laminado 18K"])).toBe(false);
  });
  it("encuentra singular y plural", () => {
    expect(matchesSearch("aretes", ["Arete argolla"])).toBe(true);
    expect(matchesSearch("cadenas", ["Cadena cubana"])).toBe(true);
  });
  it("limpia la consulta", () => {
    expect(cleanQuery("   ")).toBeNull();
    expect(cleanQuery("  dije   corazón ")).toBe("dije corazón");
    expect(cleanQuery("x".repeat(200))!.length).toBe(60);
  });
});
