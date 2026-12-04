import { readSavedCollectionsExport } from './collectionsSummary';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, Timestamp, FieldValue, type Firestore } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import { mapCustomerDoc } from '../../src/utils/financialDocuments';
import { orderFollowUpProjection } from './salesOrderFollowUp';
import { FIRST_CALL_DATE, indiaDate } from './salesCallingPolicy';

const LIMIT = 20000;
const text = (v: unknown, n: number) => String(v || '').slice(0, n);
function salesDatabase() {
  const app = getApps().find(a => a.name === 'sales-collections-copy') || initializeApp({ projectId: 'salesapp-aaa7b' }, 'sales-collections-copy');
  return getFirestore(app);
}

export { readSavedCollectionsExport as readCollectionsExport } from './collectionsSummary';

export function copiedCallRow(customer: ReturnType<typeof mapCustomerDoc>, balance: { outstandingAmount: number; lastPaymentDate?: string; oldestDueDate?: string | null; lastReceiptAt?: string | null } | undefined, current: Record<string, any> | undefined, asOf: string, queueDay = indiaDate(new Date(asOf))) {
  const totalPending = Math.max(0, customer.totalOutstandingAmount ?? 0);
  const overdueAmount = balance?.outstandingAmount ?? 0;
  if (!Number.isFinite(totalPending) || !Number.isFinite(overdueAmount) || overdueAmount > totalPending) throw Error('Invalid Collections balance; previous balances retained.');
  if (totalPending <= 0) return null;
  const promised = current?.followUpStatus === 'PROMISED' && Boolean(current?.promiseDate);
  const recorded = current?.promiseRecordedAt?.toMillis?.() ?? current?.lastContactAt?.toMillis?.();
  const received = Date.parse(balance?.lastReceiptAt || '');
  const promisePaid = promised && Number.isFinite(recorded) && Number.isFinite(received) && received > recorded;
  const openPromise = promised && !promisePaid;
  const critical = Boolean(openPromise && current?.promiseDate < queueDay);
  const unreachableHold = current?.followUpStatus === 'UNREACHABLE' && current?.nextCallDate > queueDay;
  return {
    promiseDate: '', promiseAmount: 0, promiseDueAt: null, promiseRecordedAt: null,
    lastContactBy: '', lastContactName: '', lastContactAt: null, notes: '', revision: 0, ...current,
    followUpStatus: openPromise ? 'PROMISED' : unreachableHold ? 'UNREACHABLE' : 'CALL',
    nextCallDate: openPromise && current?.nextCallDate > queueDay ? current?.nextCallDate : unreachableHold ? current?.nextCallDate : FIRST_CALL_DATE,
    critical, prioritySort: critical ? 0 : 1, lastReceiptAt: balance?.lastReceiptAt || null,
    customerId: customer.id, name: text(customer.name || 'Unnamed customer', 180), phone: text(customer.mobile, 40), area: text(customer.area, 180), branchId: customer.branchId,
    oldestDueDate: balance?.oldestDueDate || null,
    totalPending, overdueAmount, lastPaymentDate: balance?.lastPaymentDate || null, lastPaymentSort: balance?.lastPaymentDate || FIRST_CALL_DATE,
    active: overdueAmount > 0, sourceAsOf: asOf,
  };
}

export async function copyCollectionsToSales(source: Firestore, sales: Firestore, now = new Date()) {
  const stateRef = sales.doc('callingSyncState/current'), runId = crypto.randomUUID();
  const day = indiaDate(now), noon = now.getTime() >= Date.parse(day + 'T12:00:00+05:30');
  const acquired = await sales.runTransaction(async tx => {
    const old = (await tx.get(stateRef)).data() || {};
    if (old.lockUntil?.toMillis() > now.getTime()) return false;
    if (!noon || old.lastScheduledSlot >= day + 'T12') return false;
    tx.set(stateRef, { ...old, status: 'RUNNING', runId, lockUntil: Timestamp.fromMillis(now.getTime() + 12 * 60000), lastAttempt: FieldValue.serverTimestamp(), error: '' });
    return true;
  });
  if (!acquired) return { skipped: true };
  try {
    const data = await readSavedCollectionsExport(source, now);
    // Validate the whole export before publishing financial rows.
    for (const c of data.customers) copiedCallRow(c, data.balances.get(c.id), undefined, data.asOf, data.today);
    const legacy = await sales.collection('followUps').limit(LIMIT + 1).get();
    if (legacy.size > LIMIT) throw Error('Follow-up limit exceeded.');
    const legacyByCustomer = new Map<string, Record<string, any>[]>();
    for (const d of legacy.docs) { const v = d.data(); legacyByCustomer.set(v.customerId, [...(legacyByCustomer.get(v.customerId) || []), { ...v, id: d.id }]); }
    for (const c of data.customers) {
      const ref = sales.doc('callingCustomers/' + c.id), orderRef = sales.doc('callingOrderFollowUps/' + c.id);
      await sales.runTransaction(async tx => {
        const [before, order] = await Promise.all([tx.get(ref), tx.get(orderRef)]);
        const row = copiedCallRow(c, data.balances.get(c.id), before.data(), data.asOf, data.today);
        if (row) tx.set(ref, row); else if (before.exists) tx.delete(ref);
        const previousOrder = order.data();
        const orderProjection = orderFollowUpProjection(data.lastOrders.get(c.id) || null, legacyByCustomer.get(c.id) || [], data.today);
        const retryHeld = previousOrder?.contactStatus === 'UNREACHABLE' && previousOrder?.nextCallDate > data.today;
        tx.set(orderRef, { dismissed: false, dismissedBy: '', dismissedAt: null, ...previousOrder, customerId: c.id, name: text(c.name || 'Unnamed customer', 180), phone: text(c.mobile, 40), area: text(c.area, 180), branchId: c.branchId, ...orderProjection, eligible: orderProjection.eligible && !retryHeld, contactStatus: retryHeld ? 'UNREACHABLE' : 'CALL', nextCallDate: retryHeld ? previousOrder.nextCallDate : FIRST_CALL_DATE, sourceAsOf: data.asOf });
      });
    }
    const ids = new Set(data.customers.map(c => c.id));
    for (const name of ['callingCustomers', 'callingOrderFollowUps']) {
      const existing = await sales.collection(name).limit(LIMIT + 1).get();
      if (existing.size > LIMIT) throw Error('Calling queue exceeds export limit.');
      for (const d of existing.docs) if (!ids.has(d.id)) {
        if (name === 'callingCustomers') await d.ref.delete(); else await d.ref.update({ eligible: false, dismissed: true, sourceAsOf: data.asOf });
      }
    }
    await sales.runTransaction(async tx => {
      const old = (await tx.get(stateRef)).data();
      if (old?.runId !== runId) throw Error('Collections copy lock changed');
      tx.set(stateRef, { ...old, status: 'SUCCESS', runId: null, lockUntil: null, lastReadTime: data.asOf, lastSuccessfulAt: FieldValue.serverTimestamp(), fullCheckDay: day, lastScheduledSlot: noon ? day + 'T12' : old.lastScheduledSlot || '', sourceRecords: data.sourceRecords, customerCount: data.balances.size, callingSchemaVersion: 6, error: '' });
    });
    return { customerCount: data.balances.size, sourceRecords: data.sourceRecords };
  } catch (e) {
    await sales.runTransaction(async tx => {
      const state = (await tx.get(stateRef)).data();
      if (state?.runId === runId) tx.update(stateRef, { status: 'FAILED', runId: null, lockUntil: null, error: 'Daily update failed.' });
    });
    throw e;
  }
}

// One daily saved-summary copy at noon IST. No manual request queue.
export const copyCisCollectionsToSales = onSchedule({ schedule: '0 12 * * *', timeZone: 'Asia/Kolkata', region: 'asia-south1', serviceAccount: 'cis-sales-copy@cisapp-236ab.iam.gserviceaccount.com', timeoutSeconds: 540, maxInstances: 1, retryCount: 5, minBackoffSeconds: 60, maxBackoffSeconds: 300, maxRetrySeconds: 1800 }, async () => {
  logger.info('Collections copy result', await copyCollectionsToSales(getFirestore(), salesDatabase()));
});
