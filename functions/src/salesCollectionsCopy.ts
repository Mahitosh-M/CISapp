import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, Timestamp, FieldValue, type Firestore } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import { buildCollectionRows } from '../../src/utils/collectionRows';
import { mapCustomerDoc, mapInvoiceDoc, mapPaymentDoc } from '../../src/utils/financialDocuments';
import { mergeWithDefaultSettings } from '../../src/utils/settings';
import { isValidBonusInvoice } from '../../src/utils/bonusPc';
import { orderFollowUpProjection } from './salesOrderFollowUp';
import { FIRST_CALL_DATE, indiaDate } from './salesCallingPolicy';

const LIMIT = 20000;
const text = (v: unknown, n: number) => String(v || '').slice(0, n);
function salesDatabase() {
  const app = getApps().find(a => a.name === 'sales-collections-copy') || initializeApp({ projectId: 'salesapp-aaa7b' }, 'sales-collections-copy');
  return getFirestore(app);
}

export async function readCollectionsExport(source: Firestore, now = new Date()) {
  return source.runTransaction(async tx => {
    const [cs, ins, ps, config] = await Promise.all([
      tx.get(source.collection('customers').where('branchId', 'in', ['MASKI', 'SINDHANUR']).limit(LIMIT + 1)),
      tx.get(source.collection('invoices').where('shopId', 'in', ['SHOP_A', 'SHOP_S']).limit(LIMIT + 1)),
      tx.get(source.collection('payments').where('shopId', 'in', ['SHOP_A', 'SHOP_S']).limit(LIMIT + 1)),
      tx.get(source.doc('settings/appSettings')),
    ]);
    if ([cs, ins, ps].some(s => s.size > LIMIT)) throw Error('Collections export limit exceeded; previous balances retained.');
    const customers = cs.docs.map(d => mapCustomerDoc(d.id, d.data()));
    const invoices = ins.docs.map(d => mapInvoiceDoc(d.id, d.data()));
    const payments = ps.docs.map(d => mapPaymentDoc(d.id, d.data()));
    const today = indiaDate(now), asOf = cs.readTime.toDate().toISOString();
    const rows = buildCollectionRows(customers, invoices, payments, mergeWithDefaultSettings(config.data()), today);
    const balances = new Map(rows.map(r => [r.customer.id, r]));
    const lastOrders = new Map<string, string>();
    for (const i of invoices) if (isValidBonusInvoice(i) && !i.invoiceNumber?.startsWith('0000-OPENING') && i.date <= today && i.date > (lastOrders.get(i.customerId) || '')) lastOrders.set(i.customerId, i.date);
    return { customers, balances, lastOrders, today, asOf, sourceRecords: cs.size + ins.size + ps.size + 1 };
  }, { readOnly: true });
}

export function copiedCallRow(customer: ReturnType<typeof mapCustomerDoc>, balance: { outstandingAmount: number; lastPaymentDate?: string } | undefined, current: Record<string, any> | undefined, asOf: string) {
  const totalPending = Math.max(0, customer.totalOutstandingAmount ?? 0);
  const overdueAmount = balance?.outstandingAmount ?? 0;
  if (!Number.isFinite(totalPending) || !Number.isFinite(overdueAmount) || overdueAmount > totalPending) throw Error('Invalid Collections balance; previous balances retained.');
  if (totalPending <= 0) return null;
  return {
    followUpStatus: 'CALL', promiseDate: '', promiseAmount: 0, nextCallDate: FIRST_CALL_DATE, promiseDueAt: null,
    lastContactBy: '', lastContactName: '', lastContactAt: null, notes: '', revision: 0, ...current,
    customerId: customer.id, name: text(customer.name || 'Unnamed customer', 180), phone: text(customer.mobile, 40), area: text(customer.area, 180), branchId: customer.branchId,
    totalPending, overdueAmount, lastPaymentDate: balance?.lastPaymentDate || null, lastPaymentSort: balance?.lastPaymentDate || FIRST_CALL_DATE,
    active: overdueAmount > 0, sourceAsOf: asOf,
  };
}

export async function copyCollectionsToSales(source: Firestore, sales: Firestore, now = new Date()) {
  const stateRef = sales.doc('callingSyncState/current'), runId = crypto.randomUUID();
  const requests = await sales.collection('callingCheckRequests').where('status', '==', 'PENDING').limit(100).get();
  const day = indiaDate(now), noon = now.getTime() >= Date.parse(day + 'T12:00:00+05:30');
  const acquired = await sales.runTransaction(async tx => {
    const old = (await tx.get(stateRef)).data() || {};
    if (old.lockUntil?.toMillis() > now.getTime()) return false;
    if (old.callingSchemaVersion === 3 && old.lastSuccessfulAt && !requests.size && (!noon || old.lastScheduledSlot >= day + 'T12')) return false;
    tx.set(stateRef, { ...old, status: 'RUNNING', runId, lockUntil: Timestamp.fromMillis(now.getTime() + 12 * 60000), lastAttempt: FieldValue.serverTimestamp(), error: '' });
    return true;
  });
  if (!acquired) return { skipped: true };
  try {
    const data = await readCollectionsExport(source, now);
    // Validate the whole export before publishing financial rows.
    for (const c of data.customers) copiedCallRow(c, data.balances.get(c.id), undefined, data.asOf);
    const legacy = await sales.collection('followUps').limit(LIMIT + 1).get();
    if (legacy.size > LIMIT) throw Error('Follow-up limit exceeded.');
    const legacyByCustomer = new Map<string, Record<string, any>[]>();
    for (const d of legacy.docs) { const v = d.data(); legacyByCustomer.set(v.customerId, [...(legacyByCustomer.get(v.customerId) || []), { ...v, id: d.id }]); }
    for (const c of data.customers) {
      const ref = sales.doc('callingCustomers/' + c.id), orderRef = sales.doc('callingOrderFollowUps/' + c.id);
      await sales.runTransaction(async tx => {
        const [before, order] = await Promise.all([tx.get(ref), tx.get(orderRef)]);
        const row = copiedCallRow(c, data.balances.get(c.id), before.data(), data.asOf);
        if (row) tx.set(ref, row); else if (before.exists) tx.delete(ref);
        tx.set(orderRef, { dismissed: false, dismissedBy: '', dismissedAt: null, ...order.data(), customerId: c.id, name: text(c.name || 'Unnamed customer', 180), phone: text(c.mobile, 40), area: text(c.area, 180), branchId: c.branchId, ...orderFollowUpProjection(data.lastOrders.get(c.id) || null, legacyByCustomer.get(c.id) || [], data.today), sourceAsOf: data.asOf });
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
    for (const r of requests.docs) await sales.runTransaction(async tx => {
      const latest = await tx.get(r.ref);
      if (latest.data()?.status === 'PENDING' && latest.data()?.requestedAt?.toMillis() <= Date.parse(data.asOf)) tx.update(r.ref, { status: 'COMPLETE', processedAt: FieldValue.serverTimestamp() });
    });
    await sales.runTransaction(async tx => {
      const old = (await tx.get(stateRef)).data();
      if (old?.runId !== runId) throw Error('Collections copy lock changed');
      tx.set(stateRef, { ...old, status: 'SUCCESS', runId: null, lockUntil: null, lastReadTime: data.asOf, lastSuccessfulAt: FieldValue.serverTimestamp(), fullCheckDay: day, lastScheduledSlot: noon ? day + 'T12' : old.lastScheduledSlot || '', sourceRecords: data.sourceRecords, customerCount: data.balances.size, callingSchemaVersion: 3, error: '' });
    });
    return { customerCount: data.balances.size, sourceRecords: data.sourceRecords };
  } catch (e) {
    await sales.runTransaction(async tx => {
      const state = (await tx.get(stateRef)).data();
      if (state?.runId === runId) tx.update(stateRef, { status: 'FAILED', runId: null, lockUntil: null, error: 'Collections copy failed. Retry Check.' });
    });
    throw e;
  }
}

// Other ticks inspect Salesapp only. CISapp reads occur at noon or after Check.
export const copyCisCollectionsToSales = onSchedule({ schedule: '*/5 * * * *', timeZone: 'Asia/Kolkata', region: 'asia-south1', serviceAccount: 'cis-sales-copy@cisapp-236ab.iam.gserviceaccount.com', timeoutSeconds: 540, maxInstances: 1, retryCount: 0 }, async () => {
  logger.info('Collections copy result', await copyCollectionsToSales(getFirestore(), salesDatabase()));
});
