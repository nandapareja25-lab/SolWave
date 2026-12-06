import { describe, expect, it } from "vitest";
import { canClaim, canReturn, formatDay, normalizeCertCode, orderSteps } from "@/lib/customer-service";

describe("atención a clientas", () => {
  it("línea de tiempo según el estado", () => {
    const s = orderSteps({ status: "shipped", paid_at: "2026-12-01T15:00:00Z", placed_at: "2026-12-01T15:00:00Z", shipped_at: "2026-12-03T15:00:00Z", delivered_at: null })!;
    expect(s.map((x) => x.done)).toEqual([true, true, true, false]);
    expect(s.find((x) => x.current)?.key).toBe("shipped");
    expect(orderSteps({ status: "refunded", paid_at: null, placed_at: "", shipped_at: null, delivered_at: null })).toBeNull();
  });
  it("un reclamo abierto por pieza", () => {
    const claims = [{ number: 1, status: "in_review" as const, created_at: "", order_item_id: "a", resolution: null }];
    expect(canClaim({ status: "delivered", claims }, "a")).toBe(false);
    expect(canClaim({ status: "delivered", claims }, "b")).toBe(true);
    expect(canClaim({ status: "refunded", claims: [] }, "b")).toBe(false);
  });
  it("código de certificado tolerante a como lo escriban", () => {
    expect(normalizeCertCode("mx-ab2c-9xyz")).toBe("MX-AB2C-9XYZ");
    expect(normalizeCertCode("AB2C 9XYZ")).toBe("MX-AB2C-9XYZ");
    expect(normalizeCertCode("MX-123")).toBeNull();
  });
  it("las fechas de calendario no cambian de día", () => {
    expect(formatDay("2027-03-01")).toMatch(/1 .*mar.*2027/);
  });
});

describe("canReturn (cambios y devoluciones desde Mi pedido)", () => {
  const base = { status: "shipped" as const, return_window_ends_on: "2026-12-18", returns: [] };
  it("usa la fecha de entrega, no el nombre del estado", () => {
    expect(canReturn(base, "a", "2026-12-10")).toBe(true);
  });
  it("sin entrega registrada o vencido el plazo, no aplica", () => {
    expect(canReturn({ ...base, return_window_ends_on: null }, "a", "2026-12-10")).toBe(false);
    expect(canReturn(base, "a", "2026-12-19")).toBe(false);
  });
  it("pedido cancelado o reembolsado, o con solicitud abierta para la pieza, no aplica", () => {
    expect(canReturn({ ...base, status: "refunded" as const }, "a", "2026-12-10")).toBe(false);
    const open = { ...base, returns: [{ number: 1, kind: "return" as const, status: "approved" as const, created_at: "", order_item_id: "a", ship_by: null, has_tracking: false, customer_pays_return: true }] };
    expect(canReturn(open, "a", "2026-12-10")).toBe(false);
    expect(canReturn(open, "b", "2026-12-10")).toBe(true);
  });
});
