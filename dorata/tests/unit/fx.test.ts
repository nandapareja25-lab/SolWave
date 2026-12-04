import { describe, expect, it } from "vitest";
import { parseFxRate } from "@/lib/cop";

describe("parseFxRate", () => {
  it("lee el punto de miles como lo escribe una persona en Colombia", () => {
    expect(parseFxRate("3.950")).toBe(3950);
    expect(parseFxRate("3950")).toBe(3950);
    expect(parseFxRate("3.950,25")).toBe(3950.25);
    expect(parseFxRate("3950,25")).toBe(3950.25);
    expect(parseFxRate("3950.25")).toBe(3950.25);
    expect(parseFxRate("$ 4.100")).toBe(4100);
  });
  it("vacío es null y texto es NaN", () => {
    expect(parseFxRate("  ")).toBeNull();
    expect(parseFxRate("abc")).toBeNaN();
  });
});
