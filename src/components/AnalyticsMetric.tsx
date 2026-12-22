import type { ReactNode } from 'react';
import { CircleDollarSign, Clock3, Landmark, Target, TrendingUp, Users, Wallet } from 'lucide-react';

type MetricTone = 'blue' | 'green' | 'red' | 'gold' | 'purple';
export default function AnalyticsMetric({ label, value, detail, tone = 'blue' }: { label: string; value: ReactNode; detail?: ReactNode; tone?: MetricTone }) {
  const Icon = /days|age/i.test(label) ? Clock3 : /customer|activity/i.test(label) ? Users : /capital|credit|cost/i.test(label) ? Landmark : /profit|margin/i.test(label) ? TrendingUp : /due|receivable/i.test(label) ? Wallet : /collect|receipt|settled/i.test(label) ? CircleDollarSign : Target;
  return <article className={`analytics-metric analytics-tone-${tone}`}>
    <span className="analytics-metric-icon"><Icon size={18} aria-hidden="true" /></span>
    <div className="analytics-metric-label">{label}</div>
    <strong className="analytics-metric-value">{value}</strong>
    {detail && <small className="analytics-metric-detail">{detail}</small>}
  </article>;
}
