import { useState, type ReactNode } from 'react';
import { Building2, Check, Landmark, Layers3, Package, ReceiptText, Store, Target, Clock3, TrendingUp, Wallet } from 'lucide-react';
import { profitAfterCashExpenses, type ExpenseShop, type ExpenseTotals } from '../utils/cashExpenseSummary';
import './monthEnd.css';
export function ShopCloseMap({ scope, onChange }: { scope: ExpenseShop | 'overall'; onChange?: (scope: ExpenseShop | 'overall') => void }) {
  return <div className="close-shop-map" role="group" aria-label="Shop comparison map">{(['SHOP_A', 'overall', 'SHOP_S'] as const).map(id => <button type="button" key={id} className={`shop-selector shop-${id}`} aria-pressed={scope === id} onClick={() => onChange?.(id)} disabled={!onChange && scope !== id}>
    <span className="shop-emblem">{id === 'overall' ? <Layers3 size={21} strokeWidth={1.6} /> : id === 'SHOP_A' ? <Building2 size={21} strokeWidth={1.6} /> : <Store size={21} strokeWidth={1.6} />}</span>
    {scope === id && <Check className="shop-selected-check" size={12} aria-hidden="true" />}
    <span>{id === 'SHOP_A' ? 'ASHOKA' : id === 'SHOP_S' ? 'SMPA' : 'Combined'}</span>
  </button>)}</div>;
}
export function MoneyFlowMap({ totals, gross, sales, creditImpact = 0, format, children }: { totals: ExpenseTotals; gross?: number; sales?: number; creditImpact?: number; format: (n: number) => string; children?: ReactNode }) {
  const [selected, setSelected] = useState(0);
  const profit = gross !== undefined;
  const net = profit ? profitAfterCashExpenses(gross!, totals, creditImpact).afterCreditCost : totals.total;
  const nodes = profit
    ? [...(sales !== undefined ? [{ label: 'Gross sales', value: sales, icon: TrendingUp, tone: 'gross', note: '' }] : []),
      { label: 'Gross profit', value: gross!, icon: Package, tone: 'gross', note: 'Goods cost deducted' },
      { label: 'Expenses', value: totals.operating, icon: ReceiptText, tone: 'expense', note: '' },
      { label: 'EMI', value: totals.emi, icon: Landmark, tone: 'emi', note: '' },
      { label: 'Credit impact', value: creditImpact, icon: Clock3, tone: 'credit', note: 'Estimated' },
      { label: net < 0 ? 'Final loss' : 'Final profit', value: net, icon: Wallet, tone: net < 0 ? 'loss' : 'net', note: 'After credit estimate' }]
    : [{ label: 'Operating', value: totals.operating, icon: ReceiptText, tone: 'expense', note: '' }, { label: 'EMI', value: totals.emi, icon: Landmark, tone: 'emi', note: '' }, { label: 'Purchases', value: totals.purchases, icon: Package, tone: 'gross', note: '' }, { label: 'Cash outflow', value: totals.total, icon: Wallet, tone: 'net', note: '' }];
  const slices = nodes.map((node, index) => ({ ...node, index })).filter(node => profit
    ? ['Expenses', 'EMI', 'Credit impact', 'Final profit'].includes(node.label)
    : node.index < 3);
  const total = slices.reduce((sum, slice) => sum + Math.max(0, slice.value), 0);
  const share = (value: number) => `${total > 0 ? Number((Math.max(0, value) / total * 100).toFixed(1)) : 0}%`;
  let offset = 0;
  return <div className="finance-overview">
    <div className={`finance-tiles ${profit ? 'financial-steps' : ''}`} role="group" aria-label={profit ? 'Profit breakdown' : 'Expense breakdown'}>
      {nodes.map(({label, value, icon: Icon, tone, note}, index) => <button type="button" key={label} className={`finance-tile tone-${tone}`} aria-pressed={selected === index} onClick={() => setSelected(index)}>
        <span className="finance-step">{String(index + 1).padStart(2, '0')}</span><span className="finance-tile-icon"><Icon size={17} strokeWidth={1.8} /></span><span className="finance-tile-label">{label}</span><strong>{format(value)}</strong>{note && <small className="finance-tile-note">{note}</small>}
      </button>)}
    </div>
    {children}
    <section className="finance-comparison" aria-label={profit ? 'Where gross profit goes' : 'Cash spending breakdown'}>
      <div className="finance-chart-heading"><h3>{profit ? 'Where gross profit goes' : 'Cash spending'}</h3></div>
      <div className="profit-donut-layout">
        <div className="profit-donut-wrap">
          <svg className="profit-donut" viewBox="0 0 100 100" role="img" aria-label={slices.map(slice => `${slice.label}: ${share(slice.value)}`).join('; ')}>
            <circle cx="50" cy="50" r="40" className="donut-track" />
            {slices.map(slice => {
              const length = total > 0 ? Math.max(0, slice.value) / total * 100 : 0;
              const start = offset; offset += length;
              return <circle key={slice.label} cx="50" cy="50" r="40" pathLength="100" className={`donut-segment tone-${slice.tone}`} strokeDasharray={`${length} ${100 - length}`} strokeDashoffset={-start} />;
            })}
          </svg>
          <div className="profit-donut-center"><Wallet size={20} aria-hidden="true" /><small>{total === 0 ? 'No amounts yet' : profit && net >= 0 ? 'Gross profit split' : 'Cost split'}</small></div>
        </div>
        <div className="profit-donut-legend">{slices.map(slice => <button type="button" key={slice.label} className={`tone-${slice.tone}`} aria-pressed={selected === slice.index} onClick={() => setSelected(slice.index)}><i /><span>{slice.label}</span><strong>{share(slice.value)}</strong></button>)}</div>
      </div>
      <p>{profit ? net < 0 ? 'Share of total costs. Costs exceed gross profit; credit impact is estimated.' : 'Share of gross profit. Goods cost is already deducted; credit impact is estimated.' : 'Share of total cash spending.'}</p>
    </section>
  </div>;
}

export function BreakevenConclusion({ sales, requiredSales, net, format }: { sales: number; requiredSales: number | null; net: number; format: (n: number) => string }) {
  const gap = requiredSales === null ? null : requiredSales - sales;
  const reached = gap !== null && gap <= 0;
  const fraction = requiredSales === null ? null : requiredSales > 0 ? sales / requiredSales : 1;
  const status = gap === null ? 'Target unavailable' : gap > 0 ? 'More sales needed' : gap < 0 ? 'Surplus sales' : 'Break-even reached';
  return <section className={`business-position ${gap === null ? 'target-unavailable' : reached ? 'target-reached' : 'target-shortfall'}`} aria-label={`Sales performance; final profit after credit estimate: ${format(net)}`}>
    <header><h3><Target size={16} />Sales performance</h3><span>{status}</span></header>
    <div className="sales-target-caption"><span><TrendingUp size={13} />Achieved <strong>{format(sales)}</strong></span><span title="Break-even sales cover expenses, EMI and the estimated credit impact at the current gross profit margin."><Target size={13} />Required <strong>{requiredSales === null ? 'Unavailable' : format(requiredSales)}</strong></span></div>
    <div className="sales-gap-value"><Target size={17} /><div><small>{status}</small><strong>{gap === null ? 'Unavailable' : format(Math.abs(gap))}</strong></div></div>
    {fraction !== null ? <>
      <div className="sales-target-bar" role="progressbar" aria-label="Sales achieved against break-even" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1, Math.max(0, fraction)) * 100)} aria-valuetext={`${format(sales)} achieved; ${status.toLowerCase()}: ${format(Math.abs(gap!))}`}><i style={{width: `${Math.min(1, Math.max(0, fraction)) * 100}%`}} /></div>
      <div className="sales-target-legend"><span><i />Achieved {Math.round(fraction * 100)}%</span><span>{reached ? 'Target covered' : `Remaining ${format(Math.max(0, gap!))}`}</span></div>
    </> : <p className="sales-target-unavailable">A positive gross profit margin is needed to estimate required sales.</p>}
  </section>;
}

export function MonthlyProfitChart({ rows, selected, onSelect, format }: { rows: Array<{month: string; label: string; amount: number}>; selected: string; onSelect: (month: string) => void; format: (amount: number) => string }) {
  const max = Math.max(1, ...rows.map(row => Math.abs(row.amount)));
  return <section className="monthly-profit-chart" aria-label="Monthly profit against break-even">
    <h3>Monthly profit vs break-even</h3>
    <p><span className="profit-key">Green: above</span> · <span className="loss-key">Red: below</span> · Zero profit is break-even. Credit impact is estimated.</p>
    <div className="monthly-profit-scroll" tabIndex={0} role="group" aria-label="Select a month; scroll to compare more months">
      <div className="monthly-profit-columns">
        {rows.map(row => {
          const status = row.amount > 0 ? 'Above break-even' : row.amount < 0 ? 'Below break-even' : 'At break-even';
          const tone = row.amount < 0 ? 'loss-key' : row.amount > 0 ? 'profit-key' : 'neutral-key';
          return <button type="button" key={row.month} className="monthly-profit-column" aria-pressed={selected === row.month} aria-label={`${row.label}: ${format(row.amount)}, ${status}`} onClick={() => onSelect(row.month)}>
            <strong className={tone}>{format(row.amount)}</strong>
            <span className="monthly-profit-stage" aria-hidden="true"><i className={row.amount < 0 ? 'below' : 'above'} style={{height: `${Math.abs(row.amount) / max * 70}px`}} /><span className="monthly-profit-zero">0</span></span>
            <span className="monthly-profit-month">{row.label}</span><span className={`monthly-profit-status ${tone}`}>{status}</span>
          </button>;
        })}
      </div>
    </div>
  </section>;
}
