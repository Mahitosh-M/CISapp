import { useState } from 'react';
import type { ExpenseShop, ExpenseTotals } from '../utils/cashExpenseSummary';
import './monthEnd.css';
export function ShopCloseMap({ scope, onChange }: { scope: ExpenseShop | 'overall'; onChange?: (scope: ExpenseShop | 'overall') => void }) {
  return <div className="close-shop-map" role="group" aria-label="Shop comparison map">{(['SHOP_A', 'overall', 'SHOP_S'] as const).map(id => <button type="button" key={id} aria-pressed={scope === id} onClick={() => onChange?.(id)} disabled={!onChange && scope !== id}>
    <svg viewBox="0 0 100 66" aria-hidden="true"><path d={id === 'overall' ? 'M16 50V23h28v27M56 50V23h28v27M10 23l20-13 20 13M50 23l20-13 20 13' : 'M18 55V23h64v32M12 23l12-13h52l12 13M18 31q8 9 16 0 8 9 16 0 8 9 16 0 8 9 16 0M30 55V40h16v15M57 40h13v10H57z'} /><path className="close-map-ground" d="M8 57h84" /></svg>
    <span>{id === 'SHOP_A' ? 'ASHOKA' : id === 'SHOP_S' ? 'SMPA' : 'Combined'}</span>
  </button>)}</div>;
}
export function MoneyFlowMap({ totals, gross, format }: { totals: ExpenseTotals; gross?: number; format: (n: number) => string }) {
  const [selected, setSelected] = useState(0);
  const profit = gross !== undefined;
  const net = (gross ?? totals.total) - totals.operating - totals.emi;
  const nodes = profit ? [ ['Gross profit', gross!], ['Expenses', totals.operating], ['EMI', totals.emi], ['Profit left', net] ] as const
    : [ ['Operating', totals.operating], ['EMI', totals.emi], ['Purchases', totals.purchases], ['Cash outflow', totals.total] ] as const;
  const current = nodes[Math.min(selected, nodes.length - 1)];
  const denominator = totals.total || 1;
  const operating = totals.operating / denominator * 100, emi = totals.emi / denominator * 100;
  return <div className="close-visual-grid">
    <div className="close-flow" role="group" aria-label={profit ? 'Profit flow map' : 'Expense flow map'}>{nodes.map(([label, value], index) => <button type="button" key={label} className={selected === index ? 'selected' : ''} aria-pressed={selected === index} onClick={() => setSelected(index)}><span className="close-flow-number">0{index + 1}</span><span>{label}</span><strong className={value < 0 ? 'close-loss' : ''}>{format(value)}</strong><svg viewBox="0 0 80 30" aria-hidden="true"><path d={index === 3 ? 'M12 24l14-10 14 5L64 5M53 5h11v11' : 'M10 15h54M54 5l10 10-10 10'} /></svg></button>)}</div>
    <div className="close-illustration" aria-live="polite"><h3>Cash spending breakdown</h3><div className="close-donut" style={{ background: `conic-gradient(#F6C85F 0 ${operating}%, #A78BFA ${operating}% ${operating + emi}%, #4CC9F0 ${operating + emi}% 100%)` }}><div><svg viewBox="0 0 80 80" aria-hidden="true"><path d="M22 10h36v60l-6-4-6 4-6-4-6 4-6-4-6 4zM30 25h20M30 35h20M30 45h13" /></svg></div></div><span>{current[0]}</span><strong>{format(current[1])}</strong><div className="close-legend"><span>Expenses: {format(totals.operating)}</span><span>EMI: {format(totals.emi)}</span><span>Purchases: {format(totals.purchases)}</span></div></div>
  </div>;
}
