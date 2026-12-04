import { useEffect, useState } from 'react';
import { getMonthlyCashExpenses } from '../services/monthlyCashExpenses';
import { expenseTotalsForRange, profitAfterCashExpenses, type ExpenseCloseReport, type ExpenseShop } from '../utils/cashExpenseSummary';
import { formatMoney } from '../utils/formatters';
import { BreakevenConclusion, MoneyFlowMap, ShopCloseMap } from './MonthEndVisuals';
interface MonthProfit { month: string; monthLabel: string; sales: number; grossProfit: number; lateCreditCost: number }
export default function CashExpenseBreakeven({ months, from, to, scope, shared, onScopeChange }: { months: MonthProfit[]; from: string; to: string; scope: ExpenseShop | 'overall'; shared: boolean; onScopeChange?: (scope: ExpenseShop | 'overall') => void }) {
  const [report, setReport] = useState<ExpenseCloseReport>({ rows: [], pendingMonths: [] });
  const [loaded, setLoaded] = useState(''), [error, setError] = useState(''), [selected, setSelected] = useState('all');
  const key = JSON.stringify(months.map(row => row.month));
  useEffect(() => { let active = true; setLoaded(''); setError(''); setSelected('all');
    getMonthlyCashExpenses(JSON.parse(key)).then(data => { if (active) { setReport(data); setLoaded(key); } }).catch(e => active && setError(e instanceof Error ? e.message : 'Close unavailable.'));
    return () => { active = false; };
  }, [key]);
  const closed = months.filter(row => report.rows.some(summary => summary.month === row.month));
  const chosen = closed.filter(row => selected === 'all' || row.month === selected);
  const summaries = report.rows.filter(row => chosen.some(profit => profit.month === row.month));
  const totals = expenseTotalsForRange(summaries, from, to, scope);
  const gross = chosen.reduce((sum, row) => sum + row.grossProfit, 0), sales = chosen.reduce((sum, row) => sum + row.sales, 0), credit = chosen.reduce((sum, row) => sum + row.lateCreditCost, 0);
  const profit = profitAfterCashExpenses(gross, totals, credit);
  const breakEvenSales = gross > 0 && sales > 0 ? (totals.operating + totals.emi + credit) / (gross / sales) : null;
  const max = Math.max(1, ...closed.map(row => Math.abs(profitAfterCashExpenses(row.grossProfit, expenseTotalsForRange(report.rows.filter(s => s.month === row.month), from, to, scope), row.lateCreditCost).afterCreditCost)));
  return <section className="month-end-report" aria-label="Break-even after Cashapp expenses">
    <header className="close-heading"><h2>Breakeven Analysis</h2></header>
    <ShopCloseMap scope={scope} onChange={onScopeChange} />
    {error ? <p role="alert">Close unavailable: {error}</p> : loaded !== key ? <p role="status">Loading saved closes…</p> : <>
      <span className="close-status">{closed.length} available · {report.pendingMonths.length} not closed</span>
      {shared && <p className="close-shared">Shared shop costs · customer-type filter active</p>}
      {report.pendingMonths.length > 0 && <p className="close-shared">Results available after month-end: {report.pendingMonths.join(' · ')}</p>}
      <div className="close-months" role="group" aria-label="Closed month"><button aria-pressed={selected === 'all'} onClick={() => setSelected('all')}>All available</button>{closed.map(row => <button key={row.month} aria-pressed={selected === row.month} onClick={() => setSelected(row.month)}>{row.monthLabel}</button>)}</div>
      {chosen.length > 0 && <>
        <MoneyFlowMap totals={totals} gross={gross} sales={sales} creditImpact={credit} format={formatMoney}>
          <BreakevenConclusion sales={sales} requiredSales={breakEvenSales} net={profit.afterCreditCost} format={formatMoney} />
        </MoneyFlowMap>
        {closed.length > 1 && <section className="profit-chart" aria-label="Monthly final profit after estimated credit impact">
          <h3>Monthly final profit</h3>
          <p><span className="profit-key">Green: profit</span> | <span className="loss-key">Red: loss</span> | Longer bars mean larger amounts. Select a month to view it.</p>
          {closed.map(row => { const amount = profitAfterCashExpenses(row.grossProfit, expenseTotalsForRange(report.rows.filter(s => s.month === row.month), from, to, scope), row.lateCreditCost).afterCreditCost;
            return <button type="button" key={row.month} className="profit-chart-row" aria-pressed={selected === row.month} onClick={() => setSelected(row.month)}>
              <span>{row.monthLabel}</span><span className="profit-chart-track"><i className={amount < 0 ? 'loss' : 'profit'} style={{width: `${Math.abs(amount) / max * 100}%`}} /></span><strong className={amount < 0 ? 'loss-key' : 'profit-key'}>{amount < 0 ? 'Loss ' : 'Profit '}{formatMoney(Math.abs(amount))}</strong>
            </button>;
          })}
        </section>}
      </>}
      <details className="financial-details"><summary>Monthly details</summary><div className="close-table"><table><thead><tr>{['Month','Sales','Gross profit','Expenses','EMI','Profit after expenses','Credit estimate','Final profit (est.)'].map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{months.map(row => { const snapshot = report.rows.find(s => s.month === row.month); if (!snapshot) return <tr key={row.month}><th>{row.monthLabel}</th><td colSpan={7}>Available after month-end</td></tr>; const expense = expenseTotalsForRange([snapshot], from, to, scope), result = profitAfterCashExpenses(row.grossProfit, expense, row.lateCreditCost); return <tr key={row.month}><th>{row.monthLabel}</th>{[row.sales,row.grossProfit,expense.operating,expense.emi,result.afterEmi,row.lateCreditCost,result.afterCreditCost].map((value,i) => <td key={i}>{formatMoney(value)}</td>)}</tr>; })}</tbody></table></div></details>

    </>}
  </section>;
}
