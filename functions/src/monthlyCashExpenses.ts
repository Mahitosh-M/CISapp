import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { buildMonthlyExpenseSummary, expenseDay, validExpenseMonth, type MonthlyExpenseSummary } from '../../src/utils/cashExpenseSummary';

const REGION = 'asia-south1';
const MAX_ROWS = 10000;
export async function requireExpenseReportAdmin(db: Firestore, uid?: string) {
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in to view expense reports.');
  const profile = (await db.doc('users/' + uid).get()).data();
  if (profile?.active !== true || profile.role !== 'Admin') throw new HttpsError('permission-denied', 'Expense reports are Admin-only.');
}
export async function rebuildExpenseMonth(db: Firestore, month: string): Promise<MonthlyExpenseSummary> {
  if (!validExpenseMonth(month)) throw new HttpsError('invalid-argument', 'Invalid expense month.');
  const [year, number] = month.split('-').map(Number);
  const start = new Date(`${month}-01T00:00:00+05:30`);
  const next = `${number === 12 ? year + 1 : year}-${String(number === 12 ? 1 : number + 1).padStart(2, '0')}`;
  const end = new Date(`${next}-01T00:00:00+05:30`);
  return db.runTransaction(async tx => {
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
    const summary = buildMonthlyExpenseSummary(month, rows, new Date().toISOString());
    tx.set(db.doc('cashExpenseMonths/' + month), summary);
    return summary;
  });
}
export async function loadExpenseMonths(db: Firestore, months: string[], refresh: boolean) {
  const rows: MonthlyExpenseSummary[] = [];
  for (const month of months) {
    const cached = refresh ? undefined : (await db.doc('cashExpenseMonths/' + month).get()).data();
    rows.push(cached?.version === 1 ? cached as MonthlyExpenseSummary : await rebuildExpenseMonth(db, month));
  }
  return rows;
}
export const getMonthlyCashExpenses = onCall({ region: REGION, timeoutSeconds: 120, maxInstances: 3 }, async request => {
  const db = getFirestore();
  await requireExpenseReportAdmin(db, request.auth?.uid);
  const data = request.data;
  if (!data || Object.keys(data).some(key => !['months', 'refresh'].includes(key)) || !Array.isArray(data.months) || data.months.length < 1 || data.months.length > 24 || data.months.some((m: unknown) => typeof m !== 'string' || !validExpenseMonth(m)) || (data.refresh !== undefined && typeof data.refresh !== 'boolean'))
    throw new HttpsError('invalid-argument', 'Choose between one and 24 valid months.');
  return { rows: await loadExpenseMonths(db, [...new Set(data.months as string[])].sort(), data.refresh === true) };
});
export const syncMonthlyCashExpenses = onDocumentWritten({ document: 'cashExpenses/{expenseId}', region: REGION, timeoutSeconds: 120, maxInstances: 3, retry: true }, async event => {
  const before = event.data?.before, after = event.data?.after;
  if (before?.exists && after?.exists && ['shopId', 'amount', 'category'].every(key => before.data()?.[key] === after.data()?.[key]) && expenseDay(before.data()?.createdAt) === expenseDay(after.data()?.createdAt)) return;
  const months = new Set<string>();
  for (const snapshot of [event.data?.before, event.data?.after]) {
    if (snapshot?.exists) months.add(expenseDay(snapshot.data()?.createdAt).slice(0, 7));
  }
  // Re-read current source rows in a transaction. Retries/out-of-order events
  // recompute the same totals rather than incrementing expenses twice.
  for (const month of months) await rebuildExpenseMonth(getFirestore(), month);
});
