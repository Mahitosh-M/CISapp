export type ExpenseShop = 'SHOP_A' | 'SHOP_S';
export interface ExpenseTotals { operating: number; emi: number; purchases: number; total: number; count: number }
export interface MonthlyExpenseSummary {
  version: 1; month: string; generatedAt: string;
  closedAt?: string; closeVersion?: 1; basis?: 'month-end' | 'legacy-snapshot';
  byShop: Record<ExpenseShop, ExpenseTotals>;
  days: Record<string, Record<ExpenseShop, ExpenseTotals>>;
}
export interface ExpenseCloseReport { rows: MonthlyExpenseSummary[]; pendingMonths: string[] }
export const emptyExpenseTotals = (): ExpenseTotals => ({ operating: 0, emi: 0, purchases: 0, total: 0, count: 0 });
const shops = (): Record<ExpenseShop, ExpenseTotals> => ({ SHOP_A: emptyExpenseTotals(), SHOP_S: emptyExpenseTotals() });
const money = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export function expenseDay(value: unknown): string {
  const raw = value as { toDate?: () => Date } | null;
  const date = value instanceof Date ? value : raw?.toDate ? raw.toDate() :
    typeof value === 'string' ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value + 'T00:00:00+05:30' : value) : undefined;
  if (!date || !Number.isFinite(date.getTime())) throw new Error('Expense date requires review.');
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
export function validExpenseMonth(month: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && Number(month.slice(0, 4)) >= 2000 && Number(month.slice(0, 4)) <= 2100;
}
export function buildMonthlyExpenseSummary(month: string, rows: Array<Record<string, unknown>>, generatedAt: string): MonthlyExpenseSummary {
  if (!validExpenseMonth(month)) throw new Error('Invalid expense month.');
  const summary: MonthlyExpenseSummary = { version: 1, month, generatedAt, byShop: shops(), days: {} };
  for (const row of rows) {
    const day = expenseDay(row.createdAt);
    if (!day.startsWith(month + '-')) continue;
    if (row.shopId !== 'SHOP_A' && row.shopId !== 'SHOP_S') throw new Error('Expense shop requires review.');
    if (typeof row.amount !== 'number' || !Number.isFinite(row.amount) || row.amount < 0 || !Number.isSafeInteger(Math.round(row.amount * 100))) throw new Error('Expense amount requires review.');
    const amount = money(row.amount);
    summary.days[day] ||= shops();
    for (const target of [summary.byShop[row.shopId], summary.days[day][row.shopId]]) {
      const category = row.category === 'purchases' ? 'purchases' : row.category === 'emi' ? 'emi' : 'operating';
      target[category] = money(target[category] + amount);
      target.total = money(target.total + amount);
      target.count++;
    }
  }
  return summary;
}
export function expenseTotalsForRange(rows: MonthlyExpenseSummary[], from: string, to: string, scope: ExpenseShop | 'overall' = 'overall'): ExpenseTotals {
  const result = emptyExpenseTotals();
  for (const row of rows) {
    if (row.version !== 1) throw new Error('Expense summary needs refresh.');
    for (const [day, byShop] of Object.entries(row.days)) {
      if (day < from || day > to) continue;
      for (const shop of scope === 'overall' ? ['SHOP_A', 'SHOP_S'] as const : [scope]) {
        const entry = byShop[shop];
        for (const key of ['operating', 'emi', 'purchases', 'total', 'count'] as const) result[key] = money(result[key] + entry[key]);
      }
    }
  }
  return result;
}
export function profitAfterCashExpenses(grossProfit: number, expenses: ExpenseTotals, estimatedCreditCost = 0) {
  const afterOperating = money(grossProfit - expenses.operating);
  const afterEmi = money(afterOperating - expenses.emi);
  return { afterOperating, afterEmi, afterCreditCost: money(afterEmi - estimatedCreditCost) };
}
