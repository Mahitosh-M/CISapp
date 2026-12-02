import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { mapCustomerDoc, mapInvoiceDoc, mapPaymentDoc } from '../../src/utils/financialDocuments';
import { getEffectiveInvoiceDueDate, mergeWithDefaultSettings } from '../../src/utils/settings';
import { getInvoicePaymentEffect, getPendingAmount } from '../../src/utils/paymentUtils';
import { invoiceReceivableAmount } from '../../src/utils/invoiceCharges';
import { isValidBonusInvoice } from '../../src/utils/bonusPc';
import type { Customer, Invoice, Payment, AppSettings } from '../../src/types';
import { indiaDate } from './salesCallingPolicy';

const LIMIT = 20000;
export const COLLECTION_SUMMARIES = 'salesCollectionSummaries';
export const collectionPolicyKey = (settings?: Partial<AppSettings>) => JSON.stringify(mergeWithDefaultSettings(settings).creditDays);
export interface CollectionSummary {
  version: 1;
  customer: { id: string; name: string; mobile: string; area: string; branchId: 'MASKI' | 'SINDHANUR'; totalOutstandingAmount: number };
  dueBuckets: Array<{ date: string; amount: number }>;
  lastPaymentDate: string | null;
  orderDates: string[];
  policyKey: string;
  updatedAt: string;
}

// Store only compact financial facts, not invoice/payment history. Date buckets
// let debt become overdue without rereading or rewriting the original invoices.
export function buildCollectionSummary(customer: Customer, invoices: Invoice[], payments: Payment[], settings: AppSettings, now = new Date()): CollectionSummary {
  if (customer.branchId !== 'MASKI' && customer.branchId !== 'SINDHANUR') throw Error('Unsupported Collections branch');
  const paid = new Map<string, number>();
  for (const p of payments) paid.set(p.invoiceId, (paid.get(p.invoiceId) || 0) + getInvoicePaymentEffect(p));
  const buckets = new Map<string, number>();
  for (const i of invoices) {
    const pending = getPendingAmount(invoiceReceivableAmount(i), paid.get(i.id) || 0);
    const date = getEffectiveInvoiceDueDate(i.date, i.dueDate, customer.tier, settings);
    if (pending > 0) buckets.set(date, (buckets.get(date) || 0) + pending);
  }
  const paymentDates = payments.filter(p => p.customerId === customer.id && Boolean(p.date)).map(p => p.date).sort();
  const orderDates = [...new Set(invoices.filter(i => isValidBonusInvoice(i) && !i.invoiceNumber?.startsWith('0000-OPENING')).map(i => i.date))].sort();
  const total = Math.max(0, customer.totalOutstandingAmount ?? 0);
  if (!Number.isFinite(total) || [...buckets.values()].some(v => !Number.isFinite(v))) throw Error('Invalid Collections financial value');
  return { version: 1, customer: { id: customer.id, name: customer.name, mobile: customer.mobile, area: customer.area, branchId: customer.branchId, totalOutstandingAmount: total }, dueBuckets: [...buckets].map(([date, amount]) => ({ date, amount })), lastPaymentDate: paymentDates.at(-1) || null, orderDates, policyKey: collectionPolicyKey(settings), updatedAt: now.toISOString() };
}

export function summaryBalance(summary: CollectionSummary, today: string) {
  const notDue = summary.dueBuckets.filter(b => b.date >= today).reduce((sum, b) => sum + b.amount, 0);
  return { outstandingAmount: Math.max(0, summary.customer.totalOutstandingAmount - notDue), lastPaymentDate: summary.lastPaymentDate || undefined };
}

export async function refreshCollectionSummary(db: Firestore, customerId: string) {
  if (!customerId || customerId.includes('/')) return;
  await db.runTransaction(async tx => {
    const target = db.doc(COLLECTION_SUMMARIES + '/' + customerId);
    const customerDoc = await tx.get(db.doc('customers/' + customerId));
    if (!customerDoc.exists || !['MASKI', 'SINDHANUR'].includes(customerDoc.data()?.branchId)) { tx.delete(target); return; }
    const [rawInvoices, customerPayments, settingsDoc] = await Promise.all([
      tx.get(db.collection('invoices').where('customerId', '==', customerId).limit(LIMIT + 1)),
      tx.get(db.collection('payments').where('customerId', '==', customerId).limit(LIMIT + 1)),
      tx.get(db.doc('settings/appSettings')),
    ]);
    if (rawInvoices.size > LIMIT || customerPayments.size > LIMIT) throw Error('Customer Collections summary limit exceeded');
    const invoices = rawInvoices.docs.map(d => mapInvoiceDoc(d.id, d.data())).filter(i => i.shopId === 'SHOP_A' || i.shopId === 'SHOP_S');
    // Collections applies payments by invoice ID even to a legacy payment whose
    // customerId was incorrect. Preserve that exact behavior in the summary.
    const payments = new Map(customerPayments.docs.filter(d => ['SHOP_A', 'SHOP_S'].includes(d.data().shopId)).map(d => [d.id, mapPaymentDoc(d.id, d.data())]));
    for (let i = 0; i < invoices.length; i += 30) {
      const linked = await tx.get(db.collection('payments').where('invoiceId', 'in', invoices.slice(i, i + 30).map(v => v.id)).limit(LIMIT + 1));
      if (linked.size > LIMIT) throw Error('Linked payment summary limit exceeded');
      for (const d of linked.docs) if (['SHOP_A', 'SHOP_S'].includes(d.data().shopId)) payments.set(d.id, mapPaymentDoc(d.id, d.data()));
    }
    const summary = buildCollectionSummary(mapCustomerDoc(customerDoc.id, customerDoc.data()!), invoices, [...payments.values()], mergeWithDefaultSettings(settingsDoc.data()));
    tx.set(target, summary);
  });
}

const changed = (before: Record<string, any> | undefined, after: Record<string, any> | undefined, keys: string[]) => JSON.stringify(keys.map(k => before?.[k] ?? null)) !== JSON.stringify(keys.map(k => after?.[k] ?? null));
const options = { region: 'asia-south1', retry: true, timeoutSeconds: 540, maxInstances: 3 };
export const updateCustomerCollectionSummary = onDocumentWritten({ ...options, document: 'customers/{id}' }, async event => {
  const before = event.data?.before.data(), after = event.data?.after.data();
  if (!changed(before, after, ['name', 'mobile', 'area', 'branchId', 'tier', 'totalOutstandingAmount'])) return;
  await refreshCollectionSummary(getFirestore(), event.params.id);
});
export const updateInvoiceCollectionSummary = onDocumentWritten({ ...options, document: 'invoices/{id}' }, async event => {
  const before = event.data?.before.data(), after = event.data?.after.data();
  if (!changed(before, after, ['customerId', 'shopId', 'date', 'invoiceDate', 'dueDate', 'totalSales', 'salesAmount', 'lateChargesTotal', 'invoiceType', 'status', 'isOpeningBalance', 'invoiceNumber'])) return;
  for (const id of new Set([before?.customerId, after?.customerId])) if (typeof id === 'string') await refreshCollectionSummary(getFirestore(), id);
});
export const updatePaymentCollectionSummary = onDocumentWritten({ ...options, document: 'payments/{id}' }, async event => {
  const before = event.data?.before.data(), after = event.data?.after.data();
  if (!changed(before, after, ['customerId', 'invoiceId', 'shopId', 'date', 'paymentDate', 'amount', 'amountReceived', 'amountAppliedToInvoice', 'cashDiscount'])) return;
  const db = getFirestore(), ids = new Set([before?.customerId, after?.customerId]);
  for (const invoiceId of new Set([before?.invoiceId, after?.invoiceId])) if (typeof invoiceId === 'string' && invoiceId && !invoiceId.includes('/')) ids.add((await db.doc('invoices/' + invoiceId).get()).data()?.customerId);
  for (const id of ids) if (typeof id === 'string') await refreshCollectionSummary(db, id);
});
export const updateCollectionSummaryPolicy = onDocumentWritten({ ...options, document: 'settings/appSettings' }, async event => {
  if (collectionPolicyKey(event.data?.before.data()) === collectionPolicyKey(event.data?.after.data())) return;
  const db = getFirestore(), customers = await db.collection('customers').where('branchId', 'in', ['MASKI', 'SINDHANUR']).limit(LIMIT + 1).get();
  if (customers.size > LIMIT) throw Error('Collections policy rebuild limit exceeded');
  for (const customer of customers.docs) await refreshCollectionSummary(db, customer.id);
});

export async function readSavedCollectionsExport(db: Firestore, now = new Date()) {
  return db.runTransaction(async tx => {
    const [ready, snapshots, policy] = await Promise.all([
      tx.get(db.doc('collectionSummaryState/current')),
      tx.get(db.collection(COLLECTION_SUMMARIES).limit(LIMIT + 1)),
      tx.get(db.doc('settings/appSettings')),
    ]);
    if (ready.data()?.initialized !== true) throw Error('Collections summary initialization is not complete');
    if (snapshots.size > LIMIT) throw Error('Collections summary export limit exceeded');
    const today = indiaDate(now), asOf = snapshots.readTime.toDate().toISOString();
    const summaries = snapshots.docs.map(d => d.data() as CollectionSummary);
    const key = collectionPolicyKey(policy.data());
    if (summaries.some(s => s.version !== 1 || s.policyKey !== key)) throw Error('Collections summaries are updating for changed credit settings; retry shortly');
    const balances = new Map(summaries.map(s => [s.customer.id, summaryBalance(s, today)]).filter(([, b]) => (b as ReturnType<typeof summaryBalance>).outstandingAmount > 0) as Array<[string, ReturnType<typeof summaryBalance>]>);
    return { customers: summaries.map(s => mapCustomerDoc(s.customer.id, s.customer)), balances, lastOrders: new Map(summaries.map(s => [s.customer.id, s.orderDates.filter(d => d <= today).at(-1) || ''])), today, asOf, sourceRecords: snapshots.size + 2 };
  }, { readOnly: true });
}
