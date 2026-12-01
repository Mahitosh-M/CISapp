import { readFileSync } from 'node:fs';
import { assertFails, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, Timestamp, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({
  db: undefined as unknown as Firestore,
  auth: { currentUser: { uid: 'alice' } }
}));
vi.mock('../firebase', () => ({ get db() { return client.db; }, auth: client.auth }));
vi.mock('./medicalRewardService', () => ({ postMedicalReward: vi.fn(), quoteMedicalReward: vi.fn() }));
import { createPayment, updatePaymentRecord } from './firestoreService';

const address = process.env.FIRESTORE_EMULATOR_HOST;
(address ? describe : describe.skip)('Staff payment save with shared-shop custody enabled', () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    if (!/^127[.]0[.]0[.]1:[0-9]+$/.test(address!)) throw Error('Loopback emulator required');
    const [host, port] = address!.split(':');
    env = await initializeTestEnvironment({ projectId: 'demo-staff-payment-save', firestore: {
      host, port: Number(port), rules: readFileSync('firestore.rules', 'utf8')
    } });
  }, 60000);
  afterAll(async () => { await env?.cleanup(); });
  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      for (const [uid, role, shopId] of [['admin', 'Admin', 'SHOP_A'], ['alice', 'Staff', 'SHOP_A'], ['bob', 'Staff', 'SHOP_A'], ['other', 'Staff', 'SHOP_S']] as const) {
        await setDoc(doc(db, 'users', uid), { uid, role, shopId, active: true });
      }
      await setDoc(doc(db, 'staffCashSettings', 'current'), { version: 1, enabledAt: Timestamp.now() });
      for (const shopId of ['SHOP_A', 'SHOP_S']) {
        await setDoc(doc(db, 'shopCash', shopId), {
          shopId, availableBalance: -1000, totalCollections: 1000, totalExpenses: 2000,
          totalTransferredIn: 500, totalTransferredOut: 500, openingBalance: 0,
          lastCashOperationId: 'previous-entry', lastCashOperationType: 'expense',
          initializedAt: Timestamp.now(), initializedBy: 'admin', updatedAt: new Date().toISOString(),
          roundingDelta: 0, roundingAuditId: null
        });
      }
      for (const customerType of ['customer', 'medical']) {
        await setDoc(doc(db, 'customers', customerType), {
          name: customerType, customerType, previousOutstandingAmount: 0, advanceBalance: 0,
          totalOutstandingAmount: 1000, invoiceOutstandingAmount: 1000
        });
        await setDoc(doc(db, 'invoices', customerType), {
          customerId: customerType, customerName: customerType, invoiceNumber: 'TEST-1', date: '2026-12-01',
          dueDate: '2026-12-31', salesAmount: 1000, costAmount: 500, totalSales: 1000, totalCost: 500,
          transportAmount: 0, totalProfit: 500, branchSystemVersion: 1, shopId: 'SHOP_A'
        });
      }
    });
  });

  it.each([
    ['customer', 'SHOP_A', ['alice', 'bob']], ['medical', 'SHOP_A', ['alice', 'bob']],
    ['customer', 'SHOP_S', ['other']], ['medical', 'SHOP_S', ['other']]
  ] as const)('saves actual %s payment in %s with Staff custody enabled', async (customerType, shopId, uids) => {
    for (const uid of uids) {
      client.db = env.authenticatedContext(uid).firestore() as unknown as Firestore;
      client.auth.currentUser.uid = uid;
      const result = await createPayment({
        customerId: customerType, customerName: customerType, invoiceId: customerType,
        invoiceNumber: 'TEST-1', date: '2026-12-01', amount: 100, cashDiscount: 0,
        mode: 'Cash', notes: '', shopId, affectsShopCash: true
      }, { userId: uid, role: 'Staff', shopId });
      const receipt = (await getDoc(doc(client.db, 'payments', result.paymentId))).data();
      expect(receipt?.collectorUid).toBe(uid);
      expect(receipt?.collectorRole).toBe('Staff');
    }
    expect((await getDoc(doc(client.db, 'shopCash', shopId))).exists()).toBe(true);
  });

  it('keeps another shop summary private from Staff', async () => {
    const db = env.authenticatedContext('alice').firestore();
    await assertFails(getDoc(doc(db, 'shopCash', 'SHOP_S')));
  });

  it.each(['Admin', 'Staff'] as const)('saves split, discounted and edited payments as %s', async role => {
    const uid = role === 'Admin' ? 'admin' : 'alice';
    client.db = env.authenticatedContext(uid).firestore() as unknown as Firestore;
    client.auth.currentUser.uid = uid;
    const audit = { userId: uid, role, shopId: 'SHOP_A' as const };
    const base = { customerId: 'customer', customerName: 'customer', invoiceId: 'customer',
      invoiceNumber: 'TEST-1', date: '2026-12-01', amount: 100, cashDiscount: 10,
      mode: 'Cash' as const, notes: '', shopId: 'SHOP_A' as const, affectsShopCash: true };
    const first = await createPayment({ ...base, splitPaymentGroupId: 'split', splitPaymentPart: 1, splitPaymentCount: 2, splitPaymentTotalAmount: 200 }, audit);
    await createPayment({ ...base, splitPaymentGroupId: 'split', splitPaymentPart: 2, splitPaymentCount: 2, splitPaymentTotalAmount: 200 }, audit);
    await updatePaymentRecord(first.paymentId, { ...base, amount: 120 }, audit);
    expect((await getDoc(doc(client.db, 'payments', first.paymentId))).data()?.amount).toBe(120);
  });

  it.each(['Admin', 'Staff'] as const)('saves a discount-only split allocation as %s', async role => {
    const uid = role === 'Admin' ? 'admin' : 'alice';
    client.db = env.authenticatedContext(uid).firestore() as unknown as Firestore;
    client.auth.currentUser.uid = uid;
    const result = await createPayment({customerId: 'customer', customerName: 'customer', invoiceId: 'customer', invoiceNumber: 'TEST-1', date: '2026-12-01', amount: 0, amountAppliedToInvoice: 0, cashDiscount: 10, mode: 'Cash', notes: '', shopId: 'SHOP_A', affectsShopCash: true}, {userId: uid, role, shopId: 'SHOP_A'});
    expect((await getDoc(doc(client.db, 'payments', result.paymentId))).exists()).toBe(true);
  });
});
