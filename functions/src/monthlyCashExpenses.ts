import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { buildMonthlyExpenseSummary, expenseDay, validExpenseMonth, type MonthlyExpenseSummary } from '../../src/utils/cashExpenseSummary';

const REGION = 'asia-south1';
const MAX_ROWS = 10000;
export async function requireExpenseReportAdmin(db: Firestore, uid?: string) {
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in to view expense reports.');
  const profile = (await db.doc('users/' + uid).get()).data();
  if (profile?.active !== true || profile.role !== 'Admin') throw new HttpsError('permission-denied', 'Expense reports are Admin-only.');
}
export async function closeExpenseMonth(db: Firestore, month: string, now = new Date()): Promise<MonthlyExpenseSummary> {
  if (month >= expenseDay(now).slice(0, 7)) throw new HttpsError('failed-precondition', 'This month has not ended.');
  if (!validExpenseMonth(month)) throw new HttpsError('invalid-argument', 'Invalid expense month.');
  const [year, number] = month.split('-').map(Number);
  const start = new Date(`${month}-01T00:00:00+05:30`);
  const next = `${number === 12 ? year + 1 : year}-${String(number === 12 ? 1 : number + 1).padStart(2, '0')}`;
  const end = new Date(`${next}-01T00:00:00+05:30`);
  return db.runTransaction(async tx => {
    const ref = db.doc('cashExpenseClosings/' + month);
    const existing = await tx.get(ref);
    if (existing.exists) return existing.data() as MonthlyExpenseSummary;
    const expenses = db.collection('cashExpenses');
    const [timestamps, strings] = await Promise.all([
      tx.get(expenses.where('createdAt', '>=', Timestamp.fromDate(start)).where('createdAt', '<', Timestamp.fromDate(end)).limit(MAX_ROWS + 1)),
      // Legacy ISO strings can contain a timezone offset. Widen this query,
      // then apply the exact India calendar date in the shared calculation.
      tx.get(expenses.where('createdAt', '>=', new Date(start.getTime() - 86400000).toISOString().slice(0, 10)).where('createdAt', '<', new Date(end.getTime() + 86400000).toISOString().slice(0, 10)).limit(MAX_ROWS + 1)),
    ]);
    if (timestamps.size > MAX_ROWS || strings.size > MAX_ROWS || timestamps.size + strings.size > MAX_ROWS)
      throw new HttpsError('resource-exhausted', 'Expense month exceeds the report limit; totals were not published.');
    const rows = [...timestamps.docs, ...strings.docs].map(row => row.data());
    const summary: MonthlyExpenseSummary = { ...buildMonthlyExpenseSummary(month, rows, now.toISOString()), closedAt: now.toISOString(), closeVersion: 1, basis: 'month-end' };
    tx.create(ref, summary);
    return summary;
  });
}
export async function loadExpenseMonths(db: Firestore, months: string[], now = new Date()) {
  const rows: MonthlyExpenseSummary[] = [], pendingMonths: string[] = [];
  const currentMonth = expenseDay(now).slice(0, 7);
  for (const month of months) {
    if (month >= currentMonth) { pendingMonths.push(month); continue; }
    const closed = (await db.doc('cashExpenseClosings/' + month).get()).data();
    if (closed?.closeVersion === 1) { rows.push(closed as MonthlyExpenseSummary); continue; }
    // Preserve already-published historical data without querying expenses or
    // creating a new close on app open. The replaced write trigger is removed.
    const legacy = (await db.doc('cashExpenseMonths/' + month).get()).data();
    if (legacy?.version === 1) rows.push({ ...legacy, closedAt: legacy.generatedAt, closeVersion: 1, basis: 'legacy-snapshot' } as MonthlyExpenseSummary);
    else pendingMonths.push(month);
  }
  return { rows, pendingMonths };
}
export const getMonthlyCashExpenses = onCall({ region: REGION, timeoutSeconds: 30, maxInstances: 3 }, async request => {
  const db = getFirestore();
  await requireExpenseReportAdmin(db, request.auth?.uid);
  const data = request.data;
  if (!data || Object.keys(data).some(key => !['months', 'refresh'].includes(key)) || !Array.isArray(data.months) || data.months.length < 1 || data.months.length > 24 || data.months.some((m: unknown) => typeof m !== 'string' || !validExpenseMonth(m)) || (data.refresh !== undefined && typeof data.refresh !== 'boolean'))
    throw new HttpsError('invalid-argument', 'Choose between one and 24 valid months.');
  // refresh is accepted for older clients but cannot rebuild a financial close.
  return loadExpenseMonths(db, [...new Set(data.months as string[])].sort());
});
export function previousExpenseMonth(now: Date) {
  const [year, month] = expenseDay(now).slice(0, 7).split('-').map(Number);
  const previous = new Date(Date.UTC(year, month - 2, 1));
  return previous.toISOString().slice(0, 7);
}
export const closeMonthlyCashExpenses = onSchedule({ schedule: '10 0 1 * *', timeZone: 'Asia/Kolkata', region: REGION, timeoutSeconds: 120, maxInstances: 1, retryCount: 3 }, async event => {
  const scheduled = new Date(event.scheduleTime || Date.now());
  await closeExpenseMonth(getFirestore(), previousExpenseMonth(scheduled), scheduled);
});
