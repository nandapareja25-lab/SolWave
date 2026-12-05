import { describe, expect, it } from "vitest";
import { monthRange, summarize, toCsv, type LedgerRow } from "@/lib/ledger";

const rows: LedgerRow[] = [
  { date: "2026-12-02", kind: "venta", reference: "#1", description: "Tienda web", amountCents: 10000, taxCents: 600, shippingCents: 599 },
  { date: "2026-12-02", kind: "comision", reference: "#1", description: "x", amountCents: -320 },
  { date: "2026-12-03", kind: "reembolso", reference: "#1", description: "x", amountCents: -1000 },
  { date: "2026-12-04", kind: "gasto", reference: "", description: "=HYPERLINK(\"x\")", amountCents: -2500 },
  { date: "2026-12-05", kind: "compra", reference: "DLJ-1", description: "D'Lujo", amountCents: -5000 },
  { date: "2026-12-05", kind: "compra", reference: "DLJ-2", description: "D'Lujo", amountCents: 0, note: "sin_tasa" },
];

describe("libro de caja", () => {
  it("resume entradas y salidas; compras sin tasa no se suman", () => {
    const s = summarize(rows);
    expect(s).toMatchObject({ salesGross: 10000, taxCollected: 600, shippingCollected: 599, fees: 320, refunds: 1000, expenses: 2500, purchases: 5000, orders: 1, pendingFx: 1 });
    expect(s.netCash).toBe(10000 - 320 - 1000 - 2500 - 5000);
  });
  it("mes válido o mes actual; diciembre pasa a enero", () => {
    expect(monthRange("2026-12")).toEqual({ month: "2026-12", from: "2026-12-01", to: "2027-01-01" });
    expect(monthRange("nope", new Date("2026-03-10T12:00:00Z")).month).toBe("2026-03");
  });
  it("CSV: montos negativos intactos y texto con fórmula neutralizado", () => {
    const csv = toCsv(rows);
    expect(csv).toContain(",-25.00,");
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
});
