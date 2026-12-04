import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { copyCollectionsToSales, copiedCallRow } from './salesCollectionsCopy';
import { mapCustomerDoc } from '../../src/utils/financialDocuments';
import { buildDailyCollectionsSnapshot, readSavedCollectionsExport } from './collectionsSummary';

test('missed promises are critical until a positive receipt after the promise', () => {
  const c = mapCustomerDoc('one', { name:'Customer', branchId:'MASKI', totalOutstandingAmount:1000 });
  const promise = { followUpStatus:'PROMISED', promiseDate:'2026-12-01', nextCallDate:'2026-12-01', promiseAmount:500, promiseRecordedAt:Timestamp.fromDate(new Date('2026-11-30T10:00:00Z')) };
  const due = { outstandingAmount:900, lastReceiptAt:null };
  let row = copiedCallRow(c,due,promise,'2026-12-02T06:28:00Z','2026-12-02')!;
  assert.equal(row.critical,true);assert.equal(row.prioritySort,0);assert.equal(row.followUpStatus,'PROMISED');
  row = copiedCallRow(c,{...due,lastReceiptAt:'2026-11-29T10:00:00Z'},promise,'2026-12-02T06:28:00Z','2026-12-02')!;
  assert.equal(row.critical,true);
  row = copiedCallRow(c,{...due,lastReceiptAt:'2026-12-01T10:00:00Z'},promise,'2026-12-02T06:28:00Z','2026-12-02')!;
  assert.equal(row.critical,false);assert.equal(row.prioritySort,1);assert.equal(row.followUpStatus,'CALL');assert.equal(row.active,true);
  row = copiedCallRow(c,due,{...promise,promiseDate:'2026-12-05',nextCallDate:'2026-12-05'},'2026-12-02T06:28:00Z','2026-12-02')!;
  assert.equal(row.critical,false);assert.equal(row.nextCallDate,'2026-12-05');
});

test('Collections copy preserves staff work, confirms payments, and reads CISapp only when due', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
  const source = getFirestore(initializeApp({ projectId: 'demo-copy-source' }, 'copy-source-test'));
  const sales = getFirestore(initializeApp({ projectId: 'demo-copy-sales' }, 'copy-sales-test'));
  for (const c of ['customers', 'invoices', 'payments', 'settings', 'salesCollectionSummaries', 'collectionSummaryState']) await source.recursiveDelete(source.collection(c));
  for (const c of ['callingCustomers', 'callingOrderFollowUps', 'callingSyncState', 'followUps']) await sales.recursiveDelete(sales.collection(c));
  const now = new Date('2026-12-02T07:00:00Z');
  await source.doc('customers/a').set({ name: 'Ashoka customer', branchId: 'MASKI', tier: 'Tier 1', totalOutstandingAmount: 1000 });
  await source.doc('customers/b').set({ name: 'SMPA customer', branchId: 'SINDHANUR', tier: 'Tier 4', totalOutstandingAmount: 400 });
  await source.doc('invoices/old').set({ customerId: 'a', shopId: 'SHOP_A', date: '2026-11-01', dueDate: '2026-11-15', totalSales: 800, lateChargesTotal: 50 });
  await source.doc('invoices/notdue').set({ customerId: 'a', shopId: 'SHOP_S', date: '2026-12-01', dueDate: '2026-12-02', totalSales: 500 });
  await source.doc('payments/p').set({ customerId: 'a', invoiceId: 'notdue', shopId: 'SHOP_S', date: '2026-12-01', amount: 100, cashDiscount: 50 });
  await sales.doc('callingCustomers/a').set({ followUpStatus: 'PROMISED', promiseDate: '2026-12-10', promiseAmount: 500, nextCallDate: '2026-12-10', notes: 'Keep this promise', revision: 4 });
  await sales.doc('callingOrderFollowUps/a').set({ dismissed: true, dismissedBy: 'staff', dismissedAt: Timestamp.now() });
  await sales.doc('callingOrderFollowUps/b').set({ dismissed: false, eligible: false, contactStatus: 'UNREACHABLE', nextCallDate: '2026-12-03', lastContactBy: 'caller' });
  await sales.doc('callingCustomers/b').set({followUpStatus:'UNREACHABLE',nextCallDate:'2026-12-03',notes:'Called today'});
  await sales.doc('callingCustomers/removed').set({ active: true });
  const original = (await source.doc('customers/a').get()).data();
  await assert.rejects(readSavedCollectionsExport(source, now), /not ready/);
  await buildDailyCollectionsSnapshot(source, new Date('2026-12-02T06:28:00Z'));
  // Fail the test if the daily push attempts to read raw source collections.
  let expectedDay = '2026-12-02';
  const summariesOnly = {
    doc: source.doc.bind(source), runTransaction: source.runTransaction.bind(source),
    collection(name: string) { assert.equal(name, 'salesCollectionRuns/' + expectedDay + '/customers'); return source.collection(name); },
  } as any;
  const first = await copyCollectionsToSales(summariesOnly, sales, now);
  assert.equal(first.customerCount, 2);
  const a = (await sales.doc('callingCustomers/a').get()).data()!;
  assert.equal(a.overdueAmount, 650); // Same-day not-yet-due balance is excluded.
  assert.equal(a.lastPaymentDate, '2026-12-01');
  assert.equal(a.promiseAmount, 500); assert.equal(a.notes, 'Keep this promise'); assert.equal(a.revision, 4);
  assert.equal((await sales.doc('callingOrderFollowUps/a').get()).data()?.dismissed, true);
  const heldOrder = (await sales.doc('callingOrderFollowUps/b').get()).data()!;
  assert.equal(heldOrder.contactStatus, 'UNREACHABLE');
  assert.equal(heldOrder.eligible, false);
  assert.equal((await sales.doc('callingCustomers/removed').get()).exists, false);
  assert.deepEqual((await source.doc('customers/a').get()).data(), original);
  const forbiddenSource = { runTransaction() { throw Error('CISapp must not be read'); } } as any;
  assert.deepEqual(await copyCollectionsToSales(forbiddenSource, sales, now), { skipped: true });
  // Payment updates the saved summary today, but Salesapp changes at noon tomorrow.
  await source.doc('customers/a').update({ totalOutstandingAmount: 0 });

  assert.deepEqual(await copyCollectionsToSales(forbiddenSource, sales, now), { skipped: true });
  assert.equal((await sales.doc('callingCustomers/a').get()).exists, true);
  assert.deepEqual(await copyCollectionsToSales(forbiddenSource, sales, new Date('2026-12-03T03:00:00Z')), { skipped: true });
  await buildDailyCollectionsSnapshot(source, new Date('2026-12-03T06:28:00Z'));
  expectedDay = '2026-12-03';
  await copyCollectionsToSales(summariesOnly, sales, new Date('2026-12-03T06:30:00Z'));
  assert.equal((await sales.doc('callingCustomers/a').get()).exists, false);
  assert.equal((await sales.doc('callingCustomers/b').get()).data()?.followUpStatus, 'CALL');
  assert.equal((await sales.doc('callingCustomers/b').get()).data()?.nextCallDate, '0001-01-01');
  const returnedOrder = (await sales.doc('callingOrderFollowUps/b').get()).data()!;
  assert.equal(returnedOrder.contactStatus, 'CALL');
  assert.equal(returnedOrder.eligible, true);
  assert.equal(returnedOrder.lastContactBy, 'caller');
  assert.equal((await sales.doc('callingSyncState/current').get()).data()?.lastScheduledSlot, '2026-12-03T12');
  assert.equal(copiedCallRow(mapCustomerDoc('paid', { totalOutstandingAmount: 0 }), undefined, undefined, now.toISOString()), null);
});
