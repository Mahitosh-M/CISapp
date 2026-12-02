import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { copyCollectionsToSales, copiedCallRow } from './salesCollectionsCopy';
import { mapCustomerDoc } from '../../src/utils/financialDocuments';
import { refreshCollectionSummary, readSavedCollectionsExport } from './collectionsSummary';

test('Collections copy preserves staff work, confirms payments, and reads CISapp only when due', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
  const source = getFirestore(initializeApp({ projectId: 'demo-copy-source' }, 'copy-source-test'));
  const sales = getFirestore(initializeApp({ projectId: 'demo-copy-sales' }, 'copy-sales-test'));
  for (const c of ['customers', 'invoices', 'payments', 'settings', 'salesCollectionSummaries', 'collectionSummaryState']) await source.recursiveDelete(source.collection(c));
  for (const c of ['callingCustomers', 'callingOrderFollowUps', 'callingSyncState', 'callingCheckRequests', 'followUps']) await sales.recursiveDelete(sales.collection(c));
  const now = new Date('2026-12-02T07:00:00Z');
  await source.doc('customers/a').set({ name: 'Ashoka customer', branchId: 'MASKI', tier: 'Tier 1', totalOutstandingAmount: 1000 });
  await source.doc('customers/b').set({ name: 'SMPA customer', branchId: 'SINDHANUR', tier: 'Tier 4', totalOutstandingAmount: 400 });
  await source.doc('invoices/old').set({ customerId: 'a', shopId: 'SHOP_A', date: '2026-11-01', dueDate: '2026-11-15', totalSales: 800, lateChargesTotal: 50 });
  await source.doc('invoices/notdue').set({ customerId: 'a', shopId: 'SHOP_S', date: '2026-12-01', dueDate: '2026-12-02', totalSales: 500 });
  await source.doc('payments/p').set({ customerId: 'a', invoiceId: 'notdue', shopId: 'SHOP_S', date: '2026-12-01', amount: 100, cashDiscount: 50 });
  await sales.doc('callingCustomers/a').set({ followUpStatus: 'PROMISED', promiseDate: '2026-12-10', promiseAmount: 500, nextCallDate: '2026-12-10', notes: 'Keep this promise', revision: 4 });
  await sales.doc('callingOrderFollowUps/a').set({ dismissed: true, dismissedBy: 'staff', dismissedAt: Timestamp.now() });
  await sales.doc('callingCustomers/removed').set({ active: true });
  const original = (await source.doc('customers/a').get()).data();
  await assert.rejects(readSavedCollectionsExport(source, now), /initialization/);
  for (const id of ['a', 'b']) await refreshCollectionSummary(source, id);
  await source.doc('collectionSummaryState/current').set({ initialized: true });
  // Fail the test if the daily push attempts to read raw source collections.
  const summariesOnly = {
    doc: source.doc.bind(source), runTransaction: source.runTransaction.bind(source),
    collection(name: string) { assert.equal(name, 'salesCollectionSummaries'); return source.collection(name); },
  } as any;
  const first = await copyCollectionsToSales(summariesOnly, sales, now);
  assert.equal(first.customerCount, 2);
  const a = (await sales.doc('callingCustomers/a').get()).data()!;
  assert.equal(a.overdueAmount, 650); // Same-day not-yet-due balance is excluded.
  assert.equal(a.lastPaymentDate, '2026-12-01');
  assert.equal(a.promiseAmount, 500); assert.equal(a.notes, 'Keep this promise'); assert.equal(a.revision, 4);
  assert.equal((await sales.doc('callingOrderFollowUps/a').get()).data()?.dismissed, true);
  assert.equal((await sales.doc('callingCustomers/removed').get()).exists, false);
  assert.deepEqual((await source.doc('customers/a').get()).data(), original);
  const forbiddenSource = { runTransaction() { throw Error('CISapp must not be read'); } } as any;
  assert.deepEqual(await copyCollectionsToSales(forbiddenSource, sales, now), { skipped: true });
  // Staff Check requests trigger a copy without depending on the noon slot.
  await sales.doc('callingCheckRequests/staff').set({ requestedBy: 'staff', status: 'PENDING', requestedAt: Timestamp.fromMillis(1), processedAt: null });
  await source.doc('customers/a').update({ totalOutstandingAmount: 0 });
  await refreshCollectionSummary(source, 'a');
  await copyCollectionsToSales(summariesOnly, sales, now);
  assert.equal((await sales.doc('callingCustomers/a').get()).exists, false);
  assert.equal((await sales.doc('callingCheckRequests/staff').get()).data()?.status, 'COMPLETE');
  assert.deepEqual(await copyCollectionsToSales(forbiddenSource, sales, new Date('2026-12-03T03:00:00Z')), { skipped: true });
  await copyCollectionsToSales(summariesOnly, sales, new Date('2026-12-03T06:30:00Z'));
  assert.equal((await sales.doc('callingSyncState/current').get()).data()?.lastScheduledSlot, '2026-12-03T12');
  assert.equal(copiedCallRow(mapCustomerDoc('paid', { totalOutstandingAmount: 0 }), undefined, undefined, ''), null);
});
