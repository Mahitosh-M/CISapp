import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { allocateStaffCash, enableStaffCash, reconcileStaffCash } from './staffCash';
import { executeCashExpense, executeCashTransfer } from './cashTransfers';

const enabled = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const app = initializeApp({ projectId: 'demo-staff-cash' }, 'staff-cash-tests');
const db = getFirestore(app);
const account = (uid: string, shop = 'SHOP_A') => db.doc(`staffCashAccounts/${shop}_${uid}`);
const value = async (uid: string) => (await account(uid).get()).data()?.availableBalance ?? 0;
const setup = async () => {
  await Promise.all(['users', 'shopCash', 'staffCashSettings', 'staffCashAccounts', 'staffCashPostings', 'staffCashAllocations', 'cashExpenses', 'shopTransfers', 'cashTransferOperations', 'staffCashPending', 'payments', 'cashAdjustments'].map(name => db.recursiveDelete(db.collection(name))));
  await Promise.all([
    db.doc('users/admin').set({ role: 'Admin', active: true, name: 'Admin' }),
    db.doc('users/alice').set({ role: 'Staff', active: true, shopId: 'SHOP_A', name: 'Alice' }),
    db.doc('users/bob').set({ role: 'Staff', active: true, shopId: 'SHOP_A', name: 'Bob' }),
    db.doc('users/other').set({ role: 'Staff', active: true, shopId: 'SHOP_S', name: 'Other' }),
    ...['SHOP_A', 'SHOP_S'].map(shopId => db.doc(`shopCash/${shopId}`).set({ shopId, availableBalance: 1000, totalCollections: 0, totalExpenses: 0, totalTransferredIn: 0, totalTransferredOut: 0, initializedAt: Timestamp.now() })),
  ]);
};
beforeEach(async () => { if (enabled) await setup(); });
after(async () => { await deleteApp(app); });
const activate = () => enableStaffCash('admin', {}, db);
const expense = (id: string, uid = 'alice', amount = 700) => executeCashExpense(uid, { id, shopId: 'SHOP_A', amount, category: 'purchases', description: 'Stock purchase' }, db);
const allocation = (id: string, staffUid = 'alice', amount = 500, direction = 'allocate') => allocateStaffCash('admin', { id, shopId: 'SHOP_A', staffUid, amount, direction, note: 'Cash handover' }, db);
async function payment(id: string, uid = 'alice', amount = 500, extra = {}) {
  await db.doc(`payments/${id}`).set({ shopId: 'SHOP_A', amount, cashSyncedAmount: amount, affectsShopCash: true, collectorUid: uid, collectorRole: 'Staff', customerName: 'Akshata', ...extra });
  await reconcileStaffCash('payments', id, db);
}

test('cutover leaves legacy sources and shop cash untouched, including later edits', { skip: !enabled }, async () => {
  await payment('old');
  const before = (await db.doc('payments/old').get()).data();
  await activate();
  await reconcileStaffCash('payments', 'old', db);
  assert.equal(await value('alice'), 0);
  assert.deepEqual((await db.doc('payments/old').get()).data(), before);
  await db.doc('payments/old').update({ amount: 900, cashSyncedAmount: 900 });
  await reconcileStaffCash('payments', 'old', db);
  assert.equal(await value('alice'), 0);
  assert.equal((await db.doc('shopCash/SHOP_A').get()).data()!.availableBalance, 1000);
});
test('collecting Staff receives cash and another Staff balance remains independent', { skip: !enabled }, async () => {
  await activate(); await payment('new');
  assert.equal(await value('alice'), 500); assert.equal(await value('bob'), 0);
  await payment('bob-payment', 'bob', 200);
  assert.equal(await value('alice'), 500); assert.equal(await value('bob'), 200);
  await payment('untrusted-source-label', 'alice', 20, { source: 'CIS Dispatch' });
  assert.equal(await value('alice'), 520, 'An untrusted source label must not bypass collector ownership');
});
test('Staff may overspend: 500 minus 700 is minus 200; retries do not debit twice', { skip: !enabled }, async () => {
  await activate(); await allocation('seed');
  await Promise.all([expense('purchase'), expense('purchase')]);
  assert.equal(await value('alice'), -200);
  assert.equal((await db.doc('shopCash/SHOP_A').get()).data()!.availableBalance, 300);
  assert.equal((await account('alice').collection('entries').get()).size, 2);
});
test('concurrent expenses from multiple Staff preserve separate balances and shop total', { skip: !enabled }, async () => {
  await activate();
  await Promise.all([expense('alice-expense', 'alice', 80), expense('bob-expense', 'bob', 120)]);
  assert.equal(await value('alice'), -80); assert.equal(await value('bob'), -120);
  assert.equal((await db.doc('shopCash/SHOP_A').get()).data()!.availableBalance, 800);
});
test('Admin corrections and deletions reverse the original collecting Staff', { skip: !enabled }, async () => {
  await activate(); await payment('collection');
  await db.doc('payments/collection').update({ amount: 350, cashSyncedAmount: 350, updatedBy: 'admin' });
  await Promise.all(Array.from({ length: 4 }, () => reconcileStaffCash('payments', 'collection', db)));
  assert.equal(await value('alice'), 350); assert.equal(await value('admin'), 0);
  await db.doc('payments/collection').delete();
  await reconcileStaffCash('payments', 'collection', db); await reconcileStaffCash('payments', 'collection', db);
  assert.equal(await value('alice'), 0);
  assert.equal((await account('alice').collection('entries').get()).size, 3);
});
test('Admin expense corrections, zeroing and reinstatement keep the original owner after promotion', { skip: !enabled }, async () => {
  await activate(); await expense('outflow', 'alice', 100);
  await db.doc('cashExpenses/outflow').update({ amount: 200, updatedBy: 'admin' });
  await db.doc('users/alice').update({ role: 'Admin', active: false });
  await reconcileStaffCash('cashExpenses', 'outflow', db);
  assert.equal(await value('alice'), -200);
  await db.doc('cashExpenses/outflow').delete(); await reconcileStaffCash('cashExpenses', 'outflow', db);
  assert.equal(await value('alice'), 0);
});
test('late/repeated events reconcile current source, and advance/noncash postings credit no new money', { skip: !enabled }, async () => {
  await activate(); await payment('advance', 'alice', 300, { paymentKind: 'advance_application', cashSyncedAmount: 0 });
  await payment('bank', 'alice', 200, { affectsShopCash: false, cashSyncedAmount: 0 });
  assert.equal(await value('alice'), 0);
  await payment('latest'); await db.doc('payments/latest').update({ cashSyncedAmount: 100, amount: 100 });
  await Promise.all([reconcileStaffCash('payments', 'latest', db), reconcileStaffCash('payments', 'latest', db)]);
  assert.equal(await value('alice'), 100);
});
test('allocations and returns keep shop total unchanged and reject replay conflicts/over-allocation', { skip: !enabled }, async () => {
  await activate(); await Promise.all([allocation('a'), allocation('a')]);
  assert.equal(await value('alice'), 500);
  await allocation('return', 'alice', 200, 'return'); assert.equal(await value('alice'), 300);
  assert.equal((await db.doc('shopCash/SHOP_A').get()).data()!.availableBalance, 1000);
  await assert.rejects(allocation('a', 'alice', 600));
  await assert.rejects(allocation('over', 'bob', 701));
  await assert.rejects(allocation('return-over', 'alice', 301, 'return'));
});
test('concurrent allocations cannot spend the same unassigned cash twice', { skip: !enabled }, async () => {
  await activate();
  const outcomes = await Promise.allSettled([allocation('a', 'alice', 800), allocation('b', 'bob', 800)]);
  assert.equal(outcomes.filter(o => o.status === 'fulfilled').length, 1);
  assert.equal(await value('alice') + await value('bob'), 800);
});
test('only active Admin enables/allocates and cannot forge fields or allocate to another shop', { skip: !enabled }, async () => {
  await assert.rejects(enableStaffCash(undefined, {}, db));
  await assert.rejects(enableStaffCash('alice', {}, db));
  await assert.rejects(enableStaffCash('admin', { enabledAt: 0 }, db));
  await activate();
  await assert.rejects(allocateStaffCash('alice', { id: 'a', shopId: 'SHOP_A', staffUid: 'alice', amount: 100, direction: 'allocate', note: '' }, db));
  await assert.rejects(allocation('wrong-shop', 'other'));
});
test('inter-shop transfers debit original sending Staff; receiving shop stays unassigned', { skip: !enabled }, async () => {
  await activate(); await allocation('seed');
  await executeCashTransfer('alice', { action: 'create', id: 'transfer', fromShopId: 'SHOP_A', toShopId: 'SHOP_S', amount: 200, note: '' }, db);
  assert.equal(await value('alice'), 300); assert.equal((await account('other', 'SHOP_S').get()).exists, false);
  await executeCashTransfer('admin', { action: 'update', id: 'transfer', amount: 300, note: '' }, db);
  assert.equal(await value('alice'), 200);
  await executeCashTransfer('admin', { action: 'delete', id: 'transfer' }, db);
  assert.equal(await value('alice'), 500);
});
test('Admin and Dispatch shop-funded outflows remain unassigned', { skip: !enabled }, async () => {
  await activate(); await expense('admin-outflow', 'admin', 100);
  await db.doc('cashExpenses/dispatch').set({ shopId: 'SHOP_A', amount: 200, createdBy: 'alice', source: 'CIS Dispatch', description: 'Diesel' });
  await reconcileStaffCash('cashExpenses', 'dispatch', db);
  assert.equal(await value('admin'), 0); assert.equal(await value('alice'), 0);
});

test('late deletion followed by a recreated source attributes the new generation to its new Staff owner', { skip: !enabled }, async () => {
  await activate(); await payment('recreated', 'alice', 500);
  await db.doc('payments/recreated').delete();
  await db.doc('payments/recreated').set({ shopId: 'SHOP_A', amount: 700, cashSyncedAmount: 700, affectsShopCash: true, collectorUid: 'bob', collectorRole: 'Staff', customerName: 'New receipt' });
  await reconcileStaffCash('payments', 'recreated', db);
  assert.equal(await value('alice'), 0); assert.equal(await value('bob'), 700);
  assert.equal((await account('bob').get()).data()!.name, 'Bob');
});
test('Admin can recover remaining cash from inactive or reassigned Staff without allowing new allocation', { skip: !enabled }, async () => {
  await activate(); await allocation('seed');
  await db.doc('users/alice').update({ active: false, shopId: 'SHOP_S' });
  await allocation('recover', 'alice', 200, 'return');
  assert.equal(await value('alice'), 300);
  await assert.rejects(allocation('forbidden', 'alice', 100));
});

test('pending source barriers block allocation until latest custody is posted, preventing double allocation', { skip: !enabled }, async () => {
  await activate();
  const id = 'pending-receipt';
  await db.runTransaction(async tx => {
    const ref = db.doc('shopCash/SHOP_A'), summary = await tx.get(ref);
    tx.create(db.doc(`payments/${id}`), { shopId: 'SHOP_A', amount: 500, cashSyncedAmount: 500, affectsShopCash: true, collectorUid: 'alice', collectorRole: 'Staff' });
    tx.update(ref, { availableBalance: summary.data()!.availableBalance + 500 });
    tx.create(db.doc(`staffCashPending/SHOP_A_payments_${id}`), { shopId: 'SHOP_A', source: 'payments', sourceId: id, updatedAt: Timestamp.now() });
  });
  await assert.rejects(allocation('too-early', 'bob', 1500));
  await reconcileStaffCash('payments', id, db);
  assert.equal((await db.doc(`staffCashPending/SHOP_A_payments_${id}`).get()).exists, false);
  assert.equal(await value('alice'), 500);
  await assert.rejects(allocation('too-much', 'bob', 1500));
  await allocation('safe', 'bob', 1000);
  assert.equal(await value('bob'), 1000);
});
test('pre-cutover and unchanged source barriers are cleared without changing historical ownership', { skip: !enabled }, async () => {
  await db.doc('payments/old-pending').set({ shopId: 'SHOP_A', cashSyncedAmount: 500, affectsShopCash: true, collectorUid: 'alice', collectorRole: 'Staff' });
  const marker = db.doc('staffCashPending/SHOP_A_payments_old-pending');
  await marker.set({ shopId: 'SHOP_A', source: 'payments', sourceId: 'old-pending' });
  await reconcileStaffCash('payments', 'old-pending', db); assert.equal((await marker.get()).exists, false);
  await activate(); await marker.set({ shopId: 'SHOP_A', source: 'payments', sourceId: 'old-pending' });
  await reconcileStaffCash('payments', 'old-pending', db); assert.equal((await marker.get()).exists, false);
  assert.equal(await value('alice'), 0);
});

test('negative unassigned custody can be assigned once without another expense or shop transfer', { skip: !enabled }, async () => {
 await activate(); await db.doc('shopCash/SHOP_A').update({availableBalance:-500});
 const before=(await db.doc('shopCash/SHOP_A').get()).data();
 await Promise.all([allocation('deficit','alice',300,'deficit'),allocation('deficit','alice',300,'deficit')]);
 assert.equal(await value('alice'),-300);
 assert.deepEqual((await db.doc('shopCash/SHOP_A').get()).data(),before);
 assert.equal((await account('alice').collection('entries').get()).size,1);
 assert.equal((await db.collection('staffCashAllocations').get()).size,1);
 assert.equal((await db.collection('cashExpenses').get()).size,0);
 assert.equal((await db.collection('shopTransfers').get()).size,0);
 assert.equal((await account('alice').get()).data()?.totalTransferredOut,0);
 await assert.rejects(allocation('too-much','bob',201,'deficit'));
 await allocation('remaining','bob',200,'deficit');
 assert.equal(await value('alice')+await value('bob'),-500);
 await assert.rejects(allocation('no-deficit','bob',1,'deficit'));
 await assert.rejects(allocation('deficit','alice',301,'deficit'));
});
test('concurrent negative assignments cannot allocate the same deficit twice', {skip:!enabled}, async()=>{
 await activate(); await db.doc('shopCash/SHOP_A').update({availableBalance:-500});
 const results=await Promise.allSettled([allocation('one','alice',400,'deficit'),allocation('two','bob',400,'deficit')]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(await value('alice')+await value('bob'),-400);
 await assert.rejects(allocateStaffCash('admin',{id:'blank',shopId:'SHOP_A',staffUid:'alice',amount:100,direction:'deficit',note:''},db));
 await assert.rejects(allocation('wrong-shop','other',100,'deficit'));
});
