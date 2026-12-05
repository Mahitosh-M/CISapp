import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BreakevenConclusion, MoneyFlowMap, MonthlyProfitChart } from './MonthEndVisuals';

const format = (amount: number) => amount.toFixed(0);

describe('Profit conclusion and circular breakdown', () => {
  it('keeps purchases out of a second profit deduction and renders a circular breakdown', () => {
    const html = renderToStaticMarkup(<MoneyFlowMap gross={3000} totals={{operating: 1200, emi: 500, purchases: 8000, total: 9700, count: 3}} format={format} />);
    expect(html).toContain('>1300</strong>');
    const chart = html.slice(html.indexOf('<section class="finance-comparison"'));
    expect(chart).not.toContain('1300');
    expect(chart).toContain('Final profit: 43.3%');
    expect(chart).toContain('Expenses: 40%');
    expect(chart).toContain('Goods cost is already deducted');
    expect(html).toContain('stroke-dasharray');
    expect(html).not.toContain('finance-bar-track');
  });

  it('shows the financial steps in order and deducts estimated credit once', () => {
    const html = renderToStaticMarkup(<MoneyFlowMap sales={10000} gross={3000} creditImpact={100} totals={{operating: 1200, emi: 500, purchases: 8000, total: 9700, count: 3}} format={format} />);
    const labels = ['Gross sales', 'Gross profit', 'Expenses', 'EMI', 'Credit impact', 'Final profit'];
    const positions = labels.map(label => html.indexOf(`finance-tile-label">${label}`));
    expect(positions.every(position => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(html).toContain('>1200</strong>');
    expect(html.indexOf('finance-tile-label')).toBeLessThan(html.indexOf('profit-donut'));
  });

  it('shows a sales shortfall and its achieved percentage', () => {
    const html = renderToStaticMarkup(<BreakevenConclusion sales={6000} requiredSales={10000} net={-400} format={format} />);
    expect(html).toContain('final profit after credit estimate: -400');
    expect(html).toContain('-400');
    expect(html).toContain('More sales needed');
    expect(html).toContain('4000');
    expect(html).toContain('aria-valuenow="60"');
  });

  it('shows surplus sales without letting the progress graphic exceed its bounds', () => {
    const html = renderToStaticMarkup(<BreakevenConclusion sales={15000} requiredSales={10000} net={500} format={format} />);
    expect(html).toContain('final profit after credit estimate: 500');
    expect(html).toContain('Surplus sales');
    expect(html).toContain('5000');
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain('Achieved 150%');
  });

  it('does not invent a target when gross margin is unavailable', () => {
    const html = renderToStaticMarkup(<BreakevenConclusion sales={1000} requiredSales={null} net={-100} format={format} />);
    expect(html).toContain('Target unavailable');
    expect(html).not.toContain('role="progressbar"');
    expect(html).not.toContain('NaN');
  });

  it('shows losses without negative circular segments', () => {
    const html = renderToStaticMarkup(<MoneyFlowMap gross={100} totals={{operating: 300, emi: 100, purchases: 900, total: 1300, count: 3}} format={format} />);
    expect(html).toContain('Final loss');
    expect(html).toContain('-300');
    expect(html).not.toContain('stroke-dasharray="-');
  });
  it('labels positive, negative and zero months around the break-even line', () => {
    const html = renderToStaticMarkup(<MonthlyProfitChart rows={[
      {month: '2026-09', label: 'Sep 2026', amount: 1000},
      {month: '2026-10', label: 'Oct 2026', amount: -500},
      {month: '2026-11', label: 'Nov 2026', amount: 0}
    ]} selected="2026-10" onSelect={() => {}} format={format} />);
    expect(html).toContain('Above break-even');
    expect(html).toContain('Below break-even');
    expect(html).toContain('At break-even');
    expect(html).toContain('height:70px');
    expect(html).toContain('height:35px');
    expect(html).toContain('height:0px');
    expect(html).toContain('aria-pressed="true"');
    expect(html).not.toContain('height:-');
  });

});
