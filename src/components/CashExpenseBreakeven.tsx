import { useEffect, useRef, useState } from 'react';
import { getMonthlyCashExpenses } from '../services/monthlyCashExpenses';
import { expenseTotalsForRange, profitAfterCashExpenses, type MonthlyExpenseSummary, type ExpenseShop } from '../utils/cashExpenseSummary';
import { formatMoney } from '../utils/formatters';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
interface MonthProfit { month: string; monthLabel: string; sales: number; grossProfit: number; lateCreditCost: number }
export default function CashExpenseBreakeven({ months, from, to, scope, shared }: { months: MonthProfit[]; from: string; to: string; scope: ExpenseShop | 'overall'; shared: boolean }) {
  const [summaries, setSummaries] = useState<MonthlyExpenseSummary[]>([]);
  const [loadedKey, setLoadedKey] = useState('');
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const forceNext = useRef(false);
  const refreshExpenses = () => { forceNext.current = true; setRefresh(n => n + 1); };
  const key = JSON.stringify(months.map(row => row.month));
  useEffect(() => {
    let active = true;
    setError(''); setLoadedKey('');
    const force = forceNext.current; forceNext.current = false;
    getMonthlyCashExpenses(JSON.parse(key), force).then(rows => { if (active) { setSummaries(rows); setLoadedKey(key); } })
      .catch(e => active && setError(e instanceof Error ? e.message : 'Unable to load Cashapp expenses.'));
    return () => { active = false; };
  }, [key, refresh]);
  const panel = { background: 'var(--role-card-bg, #111a38)', color: '#FFFFFF', fontFamily: 'Arial, sans-serif', border: '1px solid var(--role-card-border, #39405b)', borderRadius: 14, padding: 18, marginBottom: 18 };
  const button = { background: '#26366b', color: '#FFFFFF', border: '1px solid #a5adf0', padding: '10px 14px', borderRadius: 10 };
  if (error) return <section style={panel}><h2>Breakeven Analysis</h2><p role="alert">Cashapp expenses are unavailable. Profit after expenses cannot be calculated: {error}</p><button style={button} onClick={refreshExpenses}>Retry expense totals</button></section>;
  if (loadedKey !== key) return <section style={panel}><h2>Breakeven Analysis</h2><p role="status">Loading recorded monthly expenses and EMI…</p></section>;
  const rows = months.map(row => {
    const expenses = expenseTotalsForRange(summaries.filter(s => s.month === row.month), from, to, scope);
    return { ...row, expenses, ...profitAfterCashExpenses(row.grossProfit, expenses, row.lateCreditCost) };
  });
  const expenses = expenseTotalsForRange(summaries, from, to, scope);
  const gross = rows.reduce((sum, row) => sum + row.grossProfit, 0);
  const sales = rows.reduce((sum, row) => sum + row.sales, 0);
  const credit = rows.reduce((sum, row) => sum + row.lateCreditCost, 0);
  const result = profitAfterCashExpenses(gross, expenses, credit);
  const cost = expenses.operating + expenses.emi;
  const breakEvenSales = gross > 0 && sales > 0 ? cost / (gross / sales) : null;
  const cell = { color: '#FFFFFF', padding: '10px 12px', textAlign: 'right' as const, borderBottom: '1px solid var(--role-card-border, #39405b)', whiteSpace: 'nowrap' as const };
  return <section style={panel} aria-label="Break-even after Cashapp expenses">
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}><h2>Breakeven Analysis</h2><button style={button} onClick={refreshExpenses}>Refresh expense totals</button></div>
    <p>Invoice gross profit − Cashapp operating expenses − EMI = profit left. Purchases are shown separately because invoice gross profit already includes the cost of goods sold.</p>
    {shared && <p role="note">Customer-type filter is active: these are the full selected shop’s shared expenses. Select Both customer types for the complete business position.</p>}
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12 }}>
      {[['Gross profit', gross], ['Operating expenses', expenses.operating], ['EMI payments', expenses.emi], ['Profit left after expenses & EMI', result.afterEmi]].map(([label, amount]) => <div key={String(label)} style={{ padding: 14, border: '1px solid var(--role-card-border)', borderRadius: 10 }}><div>{label}</div><strong style={{ fontSize: 22 }}>{formatMoney(Number(amount))}</strong></div>)}
    </div>
    <p><strong>{result.afterEmi >= 0 ? 'Above' : 'Below'} break-even after expenses and EMI: {formatMoney(Math.abs(result.afterEmi))}</strong></p>
    <p>Sales needed to cover recorded expenses and EMI at this gross margin: {breakEvenSales === null ? 'Unavailable with a zero or negative gross margin' : formatMoney(breakEvenSales)}.</p>
    <p>Estimated credit cost: {formatMoney(credit)}. After that estimate: <strong>{formatMoney(result.afterCreditCost)}</strong>. Credit cost is an estimate, separate from paid Cashapp expenses.</p>
    <ResponsiveContainer width="100%" height={300}><BarChart data={rows} margin={{ top: 10, bottom: 10 }}><CartesianGrid strokeDasharray="4 6" stroke="rgba(215,222,234,0.2)" /><XAxis dataKey="monthLabel" tick={{ fill: '#D7DEEA' }} /><YAxis tick={{ fill: '#D7DEEA' }} /><Tooltip formatter={value => formatMoney(Number(value))} /><Legend verticalAlign="top" height={52} wrapperStyle={{ fontSize: 12 }} /><Bar isAnimationActive={false} dataKey="afterEmi" name="Profit after expenses & EMI" fill="#55D68A" /><Bar isAnimationActive={false} dataKey="afterCreditCost" name="After estimated credit cost" fill="#4CC9F0" /></BarChart></ResponsiveContainer>
    <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr>{['Month', 'Sales', 'Gross profit', 'Operating expenses', 'EMI', 'Profit after expenses & EMI', 'Estimated credit cost', 'After credit estimate'].map(label => <th key={label} style={cell}>{label}</th>)}</tr></thead><tbody>{rows.map(row => <tr key={row.month}><th style={cell}>{row.monthLabel}</th><td style={cell}>{formatMoney(row.sales)}</td><td style={cell}>{formatMoney(row.grossProfit)}</td><td style={cell}>{formatMoney(row.expenses.operating)}</td><td style={cell}>{formatMoney(row.expenses.emi)}</td><td style={{ ...cell, fontWeight: 900 }}>{formatMoney(row.afterEmi)}</td><td style={cell}>{formatMoney(row.lateCreditCost)}</td><td style={cell}>{formatMoney(row.afterCreditCost)}</td></tr>)}</tbody></table></div>
    <p style={{ fontSize: 12 }}>Based on recorded entries for {from} to {to}, in India time. EMI is a cash deduction, including any principal; this is the position after those payments. Month-end totals remain available and update if historical expenses are corrected. Last calculated: {summaries.map(row => row.generatedAt).sort().slice(-1)[0]?.replace('T', ' ').slice(0, 19)} UTC.</p>
  </section>;
}
