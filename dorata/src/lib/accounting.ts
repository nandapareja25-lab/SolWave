/** Contabilidad de doble partida de MAFER STUDIO LLC (montos en centavos de dólar). Los saldos vienen de admin_account_balances. */
export type AccountType = "asset" | "liability" | "equity" | "revenue" | "expense";
export type AccountBalance = { code: string; name: string; type: AccountType; is_contra: boolean; debit: number; credit: number };
export type JournalLine = { date: string; source: string; ref: string; description: string; account: string; debit: number; credit: number };

export type Line = { code: string; name: string; amount: number };
export type IncomeStatement = { revenue: Line[]; netRevenue: number; costs: Line[]; grossProfit: number; expenses: Line[]; netIncome: number };
export type BalanceSheet = { assets: Line[]; totalAssets: number; liabilities: Line[]; totalLiabilities: number;
  equity: Line[]; retainedEarnings: number; totalEquity: number; balanced: boolean };

const line = (a: AccountBalance, amount: number): Line => ({ code: a.code, name: a.name, amount });
const sum = (xs: Line[]) => xs.reduce((s, x) => s + x.amount, 0);
const isCost = (code: string) => code.startsWith("5");

/** Saldo con signo de su sección: una contra-cuenta (descuentos, reembolsos, retiros) aparece en negativo. */
function signed(a: AccountBalance): number {
  const debitSide = a.type === "asset" || a.type === "expense";
  return debitSide ? a.debit - a.credit : a.credit - a.debit;
}

/** Estado de resultados del período. */
export function incomeStatement(rows: AccountBalance[]): IncomeStatement {
  const revenue = rows.filter((a) => a.type === "revenue" && (a.debit || a.credit)).map((a) => line(a, signed(a)));
  const costs = rows.filter((a) => a.type === "expense" && isCost(a.code) && (a.debit || a.credit)).map((a) => line(a, signed(a)));
  const expenses = rows.filter((a) => a.type === "expense" && !isCost(a.code) && (a.debit || a.credit)).map((a) => line(a, signed(a)));
  const netRevenue = sum(revenue), grossProfit = netRevenue - sum(costs);
  return { revenue, netRevenue, costs, grossProfit, expenses, netIncome: grossProfit - sum(expenses) };
}

/** Balance general acumulado hasta la fecha: la utilidad acumulada cierra el patrimonio; activos = pasivos + patrimonio. */
export function balanceSheet(cumulative: AccountBalance[]): BalanceSheet {
  const pick = (t: AccountType) => cumulative.filter((a) => a.type === t && (a.debit || a.credit)).map((a) => line(a, signed(a)));
  const assets = pick("asset"), liabilities = pick("liability"), equity = pick("equity");
  const retainedEarnings = incomeStatement(cumulative).netIncome;
  const totalAssets = sum(assets), totalLiabilities = sum(liabilities), totalEquity = sum(equity) + retainedEarnings;
  return { assets, totalAssets, liabilities, totalLiabilities, equity, retainedEarnings, totalEquity, balanced: totalAssets === totalLiabilities + totalEquity };
}

/** Balance de comprobación: total debe = total haber. */
export function trialBalance(rows: AccountBalance[]) {
  const used = rows.filter((a) => a.debit || a.credit);
  const debit = used.reduce((s, a) => s + a.debit, 0), credit = used.reduce((s, a) => s + a.credit, 0);
  return { rows: used, debit, credit, balanced: debit === credit };
}

/** Asientos manuales frecuentes: qué cuenta va al debe y cuál al haber (la dueña solo escribe fecha, monto y descripción). */
export const ENTRY_TEMPLATES = {
  owner_contribution: { label: "Aporte de la propietaria", hint: "Pusiste dinero tuyo en el negocio.", debit: "1000", credit: "3000" },
  owner_draw: { label: "Retiro de la propietaria", hint: "Sacaste dinero del negocio para ti.", debit: "3100", credit: "1000" },
  llc_formation: { label: "Constitución de la LLC", hint: "Registro, agente registrado o trámites de la LLC.", debit: "6700", credit: "3000" },
  stripe_payout: { label: "Depósito de Stripe al banco", hint: "Stripe transfirió tu saldo a la cuenta del negocio.", debit: "1000", credit: "1010" },
  tax_payment: { label: "Pago de impuesto sobre ventas", hint: "Pagaste al estado el impuesto que cobraste.", debit: "2100", credit: "1000" },
  opening: { label: "Saldo inicial", hint: "Saldos con los que arrancó el negocio.", debit: "1000", credit: "3000" },
  adjustment: { label: "Ajuste", hint: "Corrección acordada con tu contadora.", debit: "6900", credit: "1000" },
  other: { label: "Otro", hint: "Elige tú las dos cuentas.", debit: "1000", credit: "3000" },
} as const;
export type EntryKind = keyof typeof ENTRY_TEMPLATES;
export const ENTRY_KINDS = Object.keys(ENTRY_TEMPLATES) as EntryKind[];

/** De dónde salió el dinero de una compra o gasto (cuenta del haber). */
export const PAID_FROM = { owner: "Dinero personal de la propietaria", bank: "Banco del negocio", card: "Tarjeta de crédito" } as const;
export type PaidFrom = keyof typeof PAID_FROM;

/** Origen de cada línea del diario derivado, en lenguaje simple. */
export const SOURCE_LABEL: Record<string, string> = {
  compra: "Compra", venta: "Venta", costo_venta: "Costo de venta", comision: "Comisión", reembolso: "Reembolso", inventario: "Inventario",
  regalo: "Regalo", material: "Materiales", envio: "Envío", gasto: "Gasto", manual: "Asiento manual",
};
