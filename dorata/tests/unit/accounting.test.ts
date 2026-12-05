import { describe, expect, it } from "vitest";
import { balanceSheet, incomeStatement, trialBalance, type AccountBalance } from "@/lib/accounting";

const a = (code: string, type: AccountBalance["type"], debit: number, credit: number, is_contra = false): AccountBalance => ({ code, name: code, type, is_contra, debit, credit });

// Aporte 500, compra inventario 300, venta 100 con descuento 10 (cobra 90), costo de venta 40, comisión 3, retiro 20.
const rows = [
  a("1000", "asset", 500 + 90, 300 + 3 + 20), a("1200", "asset", 300, 40), a("3000", "equity", 0, 500), a("3100", "equity", 20, 0, true),
  a("4000", "revenue", 0, 100), a("4090", "revenue", 10, 0, true), a("5000", "expense", 40, 0), a("6000", "expense", 3, 0),
];

describe("contabilidad de doble partida", () => {
  it("estado de resultados: descuentos restan, costo y gastos separados", () => {
    const r = incomeStatement(rows);
    expect(r.netRevenue).toBe(90);
    expect(r.grossProfit).toBe(50);
    expect(r.netIncome).toBe(47);
  });
  it("balance general cuadra con la utilidad acumulada y los retiros restando", () => {
    const b = balanceSheet(rows);
    expect(b.totalAssets).toBe(267 + 260);
    expect(b.retainedEarnings).toBe(47);
    expect(b.totalEquity).toBe(500 - 20 + 47);
    expect(b.balanced).toBe(true);
  });
  it("balance de comprobación: debe = haber", () => {
    expect(trialBalance(rows).balanced).toBe(true);
    expect(trialBalance([...rows, a("6100", "expense", 5, 0)]).balanced).toBe(false);
  });
});
