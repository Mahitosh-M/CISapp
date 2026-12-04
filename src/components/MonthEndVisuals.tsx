import { useState } from 'react';
import { Building2, Check, Landmark, Layers3, Package, ReceiptText, Store, TrendingUp, Wallet } from 'lucide-react';
import type { ExpenseShop, ExpenseTotals } from '../utils/cashExpenseSummary';
import './monthEnd.css';
export function ShopCloseMap({ scope, onChange }: { scope: ExpenseShop | 'overall'; onChange?: (scope: ExpenseShop | 'overall') => void }) {
  return <div className="close-shop-map" role="group" aria-label="Shop comparison map">{(['SHOP_A', 'overall', 'SHOP_S'] as const).map(id => <button type="button" key={id} className={`shop-selector shop-${id}`} aria-pressed={scope === id} onClick={() => onChange?.(id)} disabled={!onChange && scope !== id}>
    <span className="shop-emblem">{id === 'overall' ? <Layers3 size={21} strokeWidth={1.6} /> : id === 'SHOP_A' ? <Building2 size={21} strokeWidth={1.6} /> : <Store size={21} strokeWidth={1.6} />}</span>
    {scope === id && <Check className="shop-selected-check" size={12} aria-hidden="true" />}
    <span>{id === 'SHOP_A' ? 'ASHOKA' : id === 'SHOP_S' ? 'SMPA' : 'Combined'}</span>
  </button>)}</div>;
}
export function MoneyFlowMap({ totals, gross, format }: { totals: ExpenseTotals; gross?: number; format: (n: number) => string }) {
  const [selected, setSelected] = useState(0);
  const profit = gross !== undefined;
  const net = (gross ?? totals.total) - totals.operating - totals.emi;
  const nodes = profit
    ? [{ label: 'Gross profit', value: gross!, icon: TrendingUp, tone: 'gross' }, { label: 'Expenses', value: totals.operating, icon: ReceiptText, tone: 'expense' }, { label: 'EMI', value: totals.emi, icon: Landmark, tone: 'emi' }, { label: net < 0 ? 'Loss after EMI' : 'Profit left', value: net, icon: Wallet, tone: net < 0 ? 'loss' : 'net' }]
    : [{ label: 'Operating', value: totals.operating, icon: ReceiptText, tone: 'expense' }, { label: 'EMI', value: totals.emi, icon: Landmark, tone: 'emi' }, { label: 'Purchases', value: totals.purchases, icon: Package, tone: 'gross' }, { label: 'Cash outflow', value: totals.total, icon: Wallet, tone: 'net' }];
  const current = nodes[selected];
  const max = Math.max(1, ...nodes.map(node => Math.abs(node.value)));
  return <div className="finance-overview">
    <div className="finance-tiles" role="group" aria-label={profit ? 'Profit breakdown' : 'Expense breakdown'}>
      {nodes.map(({label, value, icon: Icon, tone}, index) => <button type="button" key={label} className={`finance-tile tone-${tone}`} aria-pressed={selected === index} onClick={() => setSelected(index)}>
        <span className="finance-tile-icon"><Icon size={17} strokeWidth={1.8} /></span><span className="finance-tile-label">{label}</span><strong>{format(value)}</strong>
      </button>)}
    </div>
    <section className="finance-comparison" aria-label={profit ? 'Gross profit compared with expenses and EMI' : 'Cash spending comparison'}>
      <div className="finance-chart-heading"><h3>{profit ? 'Where gross profit goes' : 'Cash spending'}</h3><span>Same scale</span></div>
      <p>{profit ? 'Gross profit minus expenses and EMI equals profit left. Purchases are already included in gross profit.' : 'Compare operating expenses, EMI, purchases and total cash outflow.'}</p>
      {nodes.map(({label, value, tone}, index) => <button type="button" key={label} className={`finance-comparison-row tone-${tone}`} aria-pressed={selected === index} onClick={() => setSelected(index)}>
        <span>{label}</span><span className="finance-bar-track"><i style={{width: `${Math.abs(value) / max * 100}%`}} /></span><strong>{format(value)}</strong>
      </button>)}
      <div className="finance-selection" aria-live="polite">{current.label}: {format(current.value)}</div>
    </section>
  </div>;
}
