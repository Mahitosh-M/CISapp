import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, deleteDoc, where, Timestamp, writeBatch, increment, serverTimestamp } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
const address = process.env.FIRESTORE_EMULATOR_HOST;
(address ? describe : describe.skip)('Staff cash custody permissions', () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    if (!/^127[.]0[.]0[.]1:[0-9]+$/.test(address!)) throw Error('Loopback emulator required');
    const [host, port] = address!.split(':');
    env = await initializeTestEnvironment({ projectId: 'demo-staff-cash-rules', firestore: { host, port: Number(port), rules: readFileSync('firestore.rules', 'utf8') } });
  }, 60000);
  afterAll(async () => { await env?.cleanup(); });
  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      for (const [uid, role, shopId, active] of [['admin', 'Admin', 'SHOP_A', true], ['alice', 'Staff', 'SHOP_A', true], ['bob', 'Staff', 'SHOP_A', true], ['other', 'Staff', 'SHOP_S', true], ['inactive', 'Staff', 'SHOP_A', false], ['customer', 'customer', 'SHOP_A', true]] as const) {
        await setDoc(doc(db, 'users', uid), { uid, role, shopId, active });
        await setDoc(doc(db, 'staffCashAccounts', `SHOP_A_${uid}`), { uid, shopId: 'SHOP_A', availableBalance: -200 });
        await setDoc(doc(db, 'staffCashAccounts', `SHOP_A_${uid}`, 'entries', 'entry'), { uid, shopId: 'SHOP_A', amount: 700, kind: 'expense', createdAt: Timestamp.now() });
      }
      await setDoc(doc(db, 'staffCashSettings', 'current'), { version: 1, enabledAt: Timestamp.now() });
      await setDoc(doc(db, 'shopCash', 'SHOP_A'), { shopId: 'SHOP_A', initializedAt: Timestamp.now(), initializedBy: 'admin', openingBalance: 0, totalExpenses: 0, totalTransferredIn: 0, totalTransferredOut: 0, availableBalance: 1000, totalCollections: 1000, updatedAt: new Date().toISOString() });
      await setDoc(doc(db, 'payments', 'existing'), { shopId: 'SHOP_A', branchSystemVersion: 1, amount: 500, cashSyncedAmount: 500, affectsShopCash: true, collectorUid: 'alice', collectorRole: 'Staff' });
    });
  });
  it('Staff reads only their own account and entries, including an empty own account', async () => {
    const db = env.authenticatedContext('alice').firestore();
    await assertSucceeds(getDoc(doc(db, 'staffCashAccounts', 'SHOP_A_alice')));
    await assertSucceeds(getDocs(query(collection(db, 'staffCashAccounts', 'SHOP_A_alice', 'entries'), where('amount', '>', 0))));
    await assertFails(getDoc(doc(db, 'staffCashAccounts', 'SHOP_A_bob')));
    await assertFails(getDocs(collection(db, 'staffCashAccounts', 'SHOP_A_bob', 'entries')));
    await assertFails(getDoc(doc(db, 'staffCashAccounts', 'SHOP_S_alice')));
    await assertFails(getDocs(collection(db, 'staffCashAccounts')));
  });
  it.each(['inactive', 'customer', 'other'])('denies %s another Staff account and forged Admin claims', async uid => {
    const db = env.authenticatedContext(uid, { admin: true }).firestore();
    await assertFails(getDoc(doc(db, 'staffCashAccounts', 'SHOP_A_alice')));
  });
  it('active Admin reads all shop accounts and personal ledgers', async () => {
    const db = env.authenticatedContext('admin').firestore();
    await assertSucceeds(getDocs(query(collection(db, 'staffCashAccounts'), where('shopId', '==', 'SHOP_A'))));
    await assertSucceeds(getDocs(collection(db, 'staffCashAccounts', 'SHOP_A_alice', 'entries')));
  });
  it.each(['admin', 'alice'])('denies all client %s custody creates, updates and deletes', async uid => {
    const db = env.authenticatedContext(uid).firestore();
    for (const path of [['staffCashSettings', 'current'], ['staffCashAccounts', 'SHOP_A_alice'], ['staffCashAccounts', 'SHOP_A_alice', 'entries', 'entry'], ['staffCashAllocations', 'new'], ['staffCashPostings', 'new']]) {
      const ref = doc(db, path[0], ...path.slice(1));
      await assertFails(setDoc(ref, { availableBalance: 100000, uid }));
      await assertFails(updateDoc(ref, { availableBalance: 100000 }));
      await assertFails(deleteDoc(ref));
    }
  });
  it('requires new cash collectors to match the trusted actor and preserves owner on all edits', async () => {
    const db = env.authenticatedContext('alice').firestore();
    const receipt = { shopId: 'SHOP_A', branchSystemVersion: 1, amount: 100, cashSyncedAmount: 100, affectsShopCash: true, collectorUid: 'alice', collectorRole: 'Staff' };
    const create = async (id: string, fields: Record<string, unknown>) => {
      const batch = writeBatch(db);
      batch.set(doc(db, 'payments', id), fields);
      batch.set(doc(db, 'staffCashPending', `SHOP_A_payments_${id}`), { shopId: 'SHOP_A', source: 'payments', sourceId: id, updatedAt: serverTimestamp() });
      batch.update(doc(db, 'shopCash', 'SHOP_A'), { availableBalance: increment(100), totalCollections: increment(100), roundingDelta: 0, roundingAuditId: null, lastCashOperationId: id, lastCashOperationType: 'payment', updatedAt: new Date().toISOString() });
      return batch.commit();
    };
    await assertSucceeds(create('valid', receipt));
    await assertFails(create('spoofed', { ...receipt, collectorUid: 'bob' }));
    await assertFails(create('role-spoof', { ...receipt, collectorRole: 'Admin' }));
    const { collectorUid, collectorRole, ...legacy } = receipt;
    await assertFails(create('missing', legacy));
    await assertSucceeds(updateDoc(doc(db, 'payments', 'existing'), { notes: 'A correction', collectorUid: 'alice' }));
    await assertFails(updateDoc(doc(db, 'payments', 'existing'), { collectorUid: 'bob' }));
    await assertFails(updateDoc(doc(env.authenticatedContext('admin').firestore(), 'payments', 'existing'), { collectorUid: 'admin', collectorRole: 'Admin' }));
  });
  it('keeps zero-cash advance applications usable without inventing a collector', async () => {
    const db = env.authenticatedContext('alice').firestore();
    await assertSucceeds(setDoc(doc(db, 'payments', 'advance'), { shopId: 'SHOP_A', branchSystemVersion: 1, amount: 0, cashSyncedAmount: 0, affectsShopCash: false, paymentKind: 'advance_application' }));
  });
  it('denies forged pending markers and cash receipts without an atomic barrier after activation', async () => {
    const db = env.authenticatedContext('alice').firestore();
    await assertFails(setDoc(doc(db, 'staffCashPending', 'SHOP_A_payments_existing'), { shopId: 'SHOP_A', source: 'payments', sourceId: 'existing', updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(db, 'staffCashPending', 'SHOP_A_payments_missing'), { shopId: 'SHOP_A', source: 'payments', sourceId: 'missing', updatedAt: serverTimestamp() }));
    const batch = writeBatch(db);
    batch.set(doc(db, 'payments', 'unpaired'), { shopId: 'SHOP_A', branchSystemVersion: 1, amount: 100, cashSyncedAmount: 100, affectsShopCash: true, collectorUid: 'alice', collectorRole: 'Staff' });
    batch.update(doc(db, 'shopCash', 'SHOP_A'), { availableBalance: increment(100), totalCollections: increment(100), roundingDelta: 0, roundingAuditId: null, lastCashOperationId: 'unpaired', lastCashOperationType: 'payment', updatedAt: new Date().toISOString() });
    await assertFails(batch.commit());
  });

});
