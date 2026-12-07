import { describe, expect, it } from "vitest";
import { qualifiesFreeShipping } from "@/lib/free-shipping";

describe("envío gratis desde $89.99 después de descuentos", () => {
  it("$106 sin código → gratis", () => expect(qualifiesFreeShipping(10600, 0, 8999)).toBe(true));
  it("$106 − $20 = $86 → NO gratis", () => expect(qualifiesFreeShipping(10600, 2000, 8999)).toBe(false));
  it("justo $89.99 después del descuento → gratis", () => expect(qualifiesFreeShipping(9999, 1000, 8999)).toBe(true));
  it("$89.98 → no gratis", () => expect(qualifiesFreeShipping(8998, 0, 8999)).toBe(false));
  it("código con envío gratis → gratis aunque el monto sea bajo", () => expect(qualifiesFreeShipping(4200, 0, 8999, true)).toBe(true));
  it("sin umbral configurado → nunca gratis por monto", () => expect(qualifiesFreeShipping(50000, 0, null)).toBe(false));
  it("descuento mayor al subtotal no da negativo", () => expect(qualifiesFreeShipping(1000, 5000, 8999)).toBe(false));
});
