import { describe, expect, it } from "vitest";
import { canClaim, formatDay, normalizeCertCode, orderSteps } from "@/lib/customer-service";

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
