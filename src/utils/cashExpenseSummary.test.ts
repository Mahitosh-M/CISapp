import { describe, it, expect } from 'vitest';
import { buildMonthlyExpenseSummary, expenseDay, expenseTotalsForRange, profitAfterCashExpenses } from './cashExpenseSummary';
const expense = (shopId: string, amount: number, category: string, createdAt = '2026-11-10T12:00:00Z') => ({ shopId, amount, category, createdAt });
describe('Cashapp monthly expense and profit contract', () => {
  it('separates both shops, purchases and EMI without double-counting purchases in profit', () => {
    const month = buildMonthlyExpenseSummary('2026-11', [expense('SHOP_A', 1000, 'salary'), expense('SHOP_A', 500, 'emi'), expense('SHOP_A', 8000, 'purchases'), expense('SHOP_S', 200, 'fuel')], 'now');
    expect(month.byShop.SHOP_A).toEqual({ operating: 1000, emi: 500, purchases: 8000, total: 9500, count: 3 });
    const combined = expenseTotalsForRange([month], '2026-11-01', '2026-11-30');
    expect(combined.operating).toBe(1200);
    expect(profitAfterCashExpenses(3000, combined, 100)).toEqual({ afterOperating: 1800, afterEmi: 1300, afterCreditCost: 1200 });
  });
  it('uses India dates at month boundaries and counts exact selected days', () => {
    expect(expenseDay('2026-10-31T18:30:00Z')).toBe('2026-11-01');
    const m = buildMonthlyExpenseSummary('2026-11', [expense('SHOP_A', 10.25, 'other', '2026-10-31T18:30:00Z'), expense('SHOP_A', 20.1, 'rent', '2026-11-15'), expense('SHOP_A', 100, 'other', '2026-11-30T18:30:00Z')], 'now');
    expect(expenseTotalsForRange([m], '2026-11-02', '2026-11-15').operating).toBe(20.1);
    expect(m.byShop.SHOP_A.operating).toBe(30.35);
  });
  it('keeps losses negative and includes legacy categories as operating expenses', () => {
    const m = buildMonthlyExpenseSummary('2026-11', [expense('SHOP_S', 500, 'unknown')], 'now');
    expect(profitAfterCashExpenses(100, m.byShop.SHOP_S).afterEmi).toBe(-400);
    expect(expenseTotalsForRange([m], '2026-11-01', '2026-11-30', 'SHOP_A').total).toBe(0);
  });
  it('does not turn invalid expense data into a zero or successful profit', () => {
    expect(() => buildMonthlyExpenseSummary('2026-13', [], 'now')).toThrow();
    expect(() => buildMonthlyExpenseSummary('2026-11', [expense('SHOP_A', NaN, 'fuel')], 'now')).toThrow();
    expect(() => buildMonthlyExpenseSummary('2026-11', [expense('unknown', 10, 'fuel')], 'now')).toThrow();
  });
});
