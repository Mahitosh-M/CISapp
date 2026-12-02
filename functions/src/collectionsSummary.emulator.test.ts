import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { refreshCollectionSummary, readSavedCollectionsExport, buildCollectionSummary, summaryBalance, updateInvoiceCollectionSummary, updatePaymentCollectionSummary } from './collectionsSummary';
import { mapCustomerDoc, mapInvoiceDoc, mapPaymentDoc } from '../../src/utils/financialDocuments';
import { buildCollectionRows } from '../../src/utils/collectionRows';
import { mergeWithDefaultSettings } from '../../src/utils/settings';

test('date buckets match Collections across day changes without invoice reads', () => {
  const customer = mapCustomerDoc('one', { name: 'Customer', branchId: 'MASKI', tier: 'Tier 1', totalOutstandingAmount: 1000 });
  const invoices = [
    mapInvoiceDoc('i', { customerId: 'one', shopId: 'SHOP_A', date: '2026-11-20', dueDate: '2026-12-02', totalSales: 600, lateChargesTotal: 50 }),
    mapInvoiceDoc('j', { customerId: 'one', shopId: 'SHOP_S', date: '2026-12-01', totalSales: 400 }),
  ];
  const payments = [mapPaymentDoc('p', { customerId: 'one', invoiceId: 'i', amount: 100, cashDiscount: 50, date: '2026-12-01' })];
  const settings = mergeWithDefaultSettings();
  const summary = buildCollectionSummary(customer, invoices, payments, settings);
  for (const day of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-16', '2026-12-17']) {
    const expected = buildCollectionRows([customer], invoices, payments, settings, day)[0];
    assert.equal(summaryBalance(summary, day).outstandingAmount, expected?.outstandingAmount ?? 0);
  }
});

test('summary repairs legacy invoice links, handles deletions and guards policy changes', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
  const db = getFirestore(initializeApp({ projectId: 'demo-summary-events' }, 'summary-events-test'));
  for (const c of ['customers', 'invoices', 'payments', 'settings', 'salesCollectionSummaries', 'collectionSummaryState']) await db.recursiveDelete(db.collection(c));
  await db.doc('customers/one').set({ name: 'One', branchId: 'MASKI', tier: 'Tier 1', totalOutstandingAmount: 1000 });
  await db.doc('invoices/i').set({ customerId: 'one', shopId: 'SHOP_A', date: '2026-12-01', totalSales: 600 });
  await db.doc('payments/legacy').set({ customerId: 'wrong', invoiceId: 'i', shopId: 'SHOP_S', date: '2026-12-01', amount: 100 });
  await refreshCollectionSummary(db, 'one');
  await db.doc('collectionSummaryState/current').set({ initialized: true });
  let exp = await readSavedCollectionsExport(db, new Date('2026-12-02T07:00:00Z'));
  assert.equal(exp.balances.get('one')?.outstandingAmount, 500);
  assert.equal(exp.balances.get('one')?.lastPaymentDate, undefined);
  // No source update or refresh: the saved bucket becomes overdue by date alone.
  exp = await readSavedCollectionsExport(db, new Date('2026-12-17T07:00:00Z'));
  assert.equal(exp.balances.get('one')?.outstandingAmount, 1000);
  await db.doc('settings/appSettings').set({ creditDays: { 'Tier 1': 0 } });
  await assert.rejects(readSavedCollectionsExport(db), /changed credit settings/);
  await refreshCollectionSummary(db, 'one');
  exp = await readSavedCollectionsExport(db, new Date('2026-12-02T07:00:00Z'));
  assert.equal(exp.balances.get('one')?.outstandingAmount, 1000);
  await db.doc('invoices/i').delete(); await refreshCollectionSummary(db, 'one');
  assert.deepEqual((await db.doc('salesCollectionSummaries/one').get()).data()?.orderDates, []);
  await db.doc('customers/one').delete(); await refreshCollectionSummary(db, 'one');
  assert.equal((await db.doc('salesCollectionSummaries/one').get()).exists, false);
});

test('legacy amount aliases trigger updated summaries after corrections', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
  const db = getFirestore(initializeApp({ projectId: 'demo-summary-alias' }));
  for (const c of ['customers', 'invoices', 'payments', 'salesCollectionSummaries']) await db.recursiveDelete(db.collection(c));
  await db.doc('customers/one').set({ name: 'One', branchId: 'MASKI', totalOutstandingAmount: 1000 });
  const invoice = { customerId: 'one', shopId: 'SHOP_A', date: '2026-12-01', dueDate: '2099-01-01', salesAmount: 600 };
  const payment = { customerId: 'one', invoiceId: 'i', shopId: 'SHOP_A', paymentDate: '2026-12-01', amountReceived: 100 };
  await db.doc('invoices/i').set(invoice); await db.doc('payments/p').set(payment); await refreshCollectionSummary(db, 'one');
  const corrected = { ...payment, amountReceived: 200, paymentDate: '2026-12-02' };
  await db.doc('payments/p').set(corrected);
  await (updatePaymentCollectionSummary as any).run({ params: { id: 'p' }, data: { before: { data: () => payment }, after: { data: () => corrected } } });
  let saved = (await db.doc('salesCollectionSummaries/one').get()).data()!;
  assert.equal(saved.lastPaymentDate, '2026-12-02'); assert.equal(saved.dueBuckets[0].amount, 400);
  const correctedInvoice = { ...invoice, salesAmount: 800 }; await db.doc('invoices/i').set(correctedInvoice);
  await (updateInvoiceCollectionSummary as any).run({ params: { id: 'i' }, data: { before: { data: () => invoice }, after: { data: () => correctedInvoice } } });
  saved = (await db.doc('salesCollectionSummaries/one').get()).data()!;
  assert.equal(saved.dueBuckets[0].amount, 600);
});
