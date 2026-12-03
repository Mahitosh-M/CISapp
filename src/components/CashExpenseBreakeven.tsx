import { useEffect, useState } from 'react';
import { getMonthlyCashExpenses } from '../services/monthlyCashExpenses';
import { expenseTotalsForRange, profitAfterCashExpenses, type ExpenseCloseReport, type ExpenseShop } from '../utils/cashExpenseSummary';
import { formatMoney } from '../utils/formatters';
import { MoneyFlowMap, ShopCloseMap } from './MonthEndVisuals';
interface MonthProfit { month: string; monthLabel: string; sales: number; grossProfit: number; lateCreditCost: number }
export default function CashExpenseBreakeven({ months, from, to, scope, shared, onScopeChange }: { months: MonthProfit[]; from: string; to: string; scope: ExpenseShop | 'overall'; shared: boolean; onScopeChange?: (scope: ExpenseShop | 'overall') => void }) {
  const [report, setReport] = useState<ExpenseCloseReport>({ rows: [], pendingMonths: [] });
  const [loaded, setLoaded] = useState(''), [error, setError] = useState(''), [reload, setReload] = useState(0), [selected, setSelected] = useState('all');
  const key = JSON.stringify(months.map(row => row.month));
  useEffect(() => { let active = true; setLoaded(''); setError(''); setSelected('all');
    getMonthlyCashExpenses(JSON.parse(key)).then(data => { if (active) { setReport(data); setLoaded(key); } }).catch(e => active && setError(e instanceof Error ? e.message : 'Close unavailable.'));
    return () => { active = false; };
  }, [key, reload]);
  const closed = months.filter(row => report.rows.some(summary => summary.month === row.month));
  const chosen = closed.filter(row => selected === 'all' || row.month === selected);
  const summaries = report.rows.filter(row => chosen.some(profit => profit.month === row.month));
  const totals = expenseTotalsForRange(summaries, from, to, scope);
  const gross = chosen.reduce((sum, row) => sum + row.grossProfit, 0), sales = chosen.reduce((sum, row) => sum + row.sales, 0), credit = chosen.reduce((sum, row) => sum + row.lateCreditCost, 0);
  const profit = profitAfterCashExpenses(gross, totals, credit);
  const max = Math.max(1, ...closed.map(row => Math.abs(profitAfterCashExpenses(row.grossProfit, expenseTotalsForRange(report.rows.filter(s => s.month === row.month), from, to, scope)).afterEmi)));
  return <section className="month-end-report" aria-label="Break-even after Cashapp expenses">
    <header className="close-heading"><div><div className="close-kicker">Monthly close</div><h2>Breakeven Analysis</h2><small>Expense link · 1st, 12:10 AM IST</small></div><button className="close-reload" onClick={() => setReload(n => n + 1)} aria-label="Reload saved close">↻ Reload</button></header>
    <ShopCloseMap scope={scope} onChange={onScopeChange} />
    {error ? <p role="alert">Close unavailable: {error}</p> : loaded !== key ? <p role="status">Loading saved closes…</p> : <>
      <span className="close-status">{closed.length} available · {report.pendingMonths.length} not closed</span>
      {shared && <p className="close-shared">Shared shop costs · customer-type filter active</p>}
      {report.pendingMonths.length > 0 && <div className="close-pending"><svg viewBox="0 0 64 64" aria-hidden="true"><rect x="10" y="14" width="44" height="40" rx="7"/><path d="M10 26h44M21 8v12M43 8v12M23 39l6 6 13-14"/></svg><div><strong>Month-end close pending</strong><div>{report.pendingMonths.join(' · ')}</div></div></div>}
      <div className="close-months" role="group" aria-label="Closed month"><button aria-pressed={selected === 'all'} onClick={() => setSelected('all')}>All available</button>{closed.map(row => <button key={row.month} aria-pressed={selected === row.month} onClick={() => setSelected(row.month)}>{row.monthLabel}</button>)}</div>
      {chosen.length > 0 && <>
        <MoneyFlowMap totals={totals} gross={gross} format={formatMoney} />
        <div className="close-metrics"><div><small>Profit after expenses</small><strong className={profit.afterEmi < 0 ? 'close-loss' : ''}>{formatMoney(profit.afterEmi)}</strong></div><div><small>Estimated credit cost</small><strong>{formatMoney(credit)}</strong></div><div><small>After credit estimate</small><strong>{formatMoney(profit.afterCreditCost)}</strong></div><div><small>Break-even sales</small><strong>{gross > 0 && sales > 0 ? formatMoney((totals.operating + totals.emi) / (gross / sales)) : '—'}</strong></div></div>
        <div className="close-trend" role="group" aria-label="Monthly profit map">{closed.map(row => { const amount = profitAfterCashExpenses(row.grossProfit, expenseTotalsForRange(report.rows.filter(s => s.month === row.month), from, to, scope)).afterEmi; return <button key={row.month} aria-pressed={selected === row.month} aria-label={row.monthLabel + ': ' + formatMoney(amount)} onClick={() => setSelected(row.month)}><i style={{ height: Math.max(3, Math.abs(amount) / max * 100) + '%', background: amount < 0 ? '#F291A4' : undefined }} /><span>{row.monthLabel}</span></button>; })}</div>
      </>}
      <div className="close-table"><table><thead><tr>{['Month','Sales','Gross profit','Expenses','EMI','Profit after expenses','Credit estimate','After credit cost','Close'].map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{months.map(row => { const snapshot = report.rows.find(s => s.month === row.month); if (!snapshot) return <tr key={row.month}><th>{row.monthLabel}</th><td colSpan={8}>Not closed</td></tr>; const expense = expenseTotalsForRange([snapshot], from, to, scope), result = profitAfterCashExpenses(row.grossProfit, expense, row.lateCreditCost); return <tr key={row.month}><th>{row.monthLabel}</th>{[row.sales,row.grossProfit,expense.operating,expense.emi,result.afterEmi,row.lateCreditCost,result.afterCreditCost].map((value,i) => <td key={i}>{formatMoney(value)}</td>)}<td>{snapshot.basis === 'legacy-snapshot' ? 'Earlier snapshot' : 'Month-end'}</td></tr>; })}</tbody></table></div>
      <footer className="close-foot"><span>Purchases separate · {from} — {to}</span><span>Saved expense close · no live recalculation</span></footer>
    </>}
  </section>;
}
