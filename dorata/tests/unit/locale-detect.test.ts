import { describe, expect, it } from "vitest";
import { detectHomeLocale, linkLocaleTarget, preferredLanguage } from "@/lib/locale-detect";

const ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0.0";
const d = (acceptLanguage: string | null, cookie?: string, userAgent: string | null = ua) => detectHomeLocale({ cookie, acceptLanguage, userAgent });

describe("detección de idioma de la portada", () => {
  it("español del navegador → español", () => { expect(d("es-US,es;q=0.9,en;q=0.8")).toBe("es"); expect(d("es-419")).toBe("es"); });
  it("inglés → inglés", () => { expect(d("en-US,en;q=0.9")).toBe("en"); });
  it("otro idioma → inglés", () => { expect(d("pt-BR,pt;q=0.9")).toBe("en"); expect(d("fr-FR")).toBe("en"); });
  it("respeta el orden de preferencia (q)", () => { expect(d("en;q=0.5,es;q=0.9")).toBe("es"); expect(d("fr;q=0.2,es-MX;q=0.1")).toBe("en"); });
  it("la elección guardada manda", () => { expect(d("en-US", "es")).toBe("es"); expect(d("es-MX", "en")).toBe("en"); });
  it("sin cabecera o robots: no se toca", () => {
    expect(d(null)).toBeNull();
    expect(d("en-US", undefined, "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)")).toBeNull();
    expect(d("en-US", undefined, "facebookexternalhit/1.1")).toBeNull();
  });
  it("cabeceras raras", () => { expect(preferredLanguage("*")).toBeNull(); expect(preferredLanguage("es;q=0")).toBeNull(); expect(preferredLanguage("")).toBeNull(); });
});

describe("idioma por enlace (?lang=)", () => {
  it("el enlace decide si la clienta no eligió", () => {
    expect(linkLocaleTarget({ pathname: "/en", lang: "es", cookie: undefined })).toEqual({ pathname: "/" });
    expect(linkLocaleTarget({ pathname: "/en/aretes/x", lang: "es", cookie: undefined })).toEqual({ pathname: "/aretes/x" });
    expect(linkLocaleTarget({ pathname: "/aretes", lang: "en", cookie: undefined })).toEqual({ pathname: "/en/aretes" });
    expect(linkLocaleTarget({ pathname: "/", lang: "en", cookie: undefined })).toEqual({ pathname: "/en" });
  });
  it("la elección manual guardada siempre gana", () => {
    expect(linkLocaleTarget({ pathname: "/aretes", lang: "en", cookie: "es" })).toEqual({ pathname: "/aretes" });
    expect(linkLocaleTarget({ pathname: "/en", lang: "es", cookie: "en" })).toEqual({ pathname: "/en" });
  });
  it("valores raros no hacen nada", () => {
    expect(linkLocaleTarget({ pathname: "/", lang: "fr", cookie: undefined })).toBeNull();
    expect(linkLocaleTarget({ pathname: "/", lang: null, cookie: undefined })).toBeNull();
  });
});
