import { FieldValue, Timestamp, getFirestore, type DocumentData, type Firestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';

const REGION = 'asia-south1';
const SETTINGS = 'staffCashSettings/current';
const SHOPS = ['SHOP_A', 'SHOP_S'];
export type CashSource = 'payments' | 'cashExpenses' | 'shopTransfers';
type State = { uid: string; shopId: string; amount: number; name: string; kind: 'collection' | 'expense' | 'transfer-out'; title: string; category: string };
const accountId = (shop: string, uid: string) => `${shop}_${uid}`;
const validShop = (value: unknown): value is string => typeof value === 'string' && SHOPS.includes(value);
function amount(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || Math.abs(value) > 1e12) {
    throw new HttpsError('failed-precondition', 'Cash amount requires Admin review.');
  }
  return value;
}
function activeActor(data: DocumentData | undefined, adminOnly = false) {
  if (!data || data.active !== true || !(adminOnly ? ['Admin', 'admin'] : ['Admin', 'admin', 'Staff']).includes(data.role)) {
    throw new HttpsError('permission-denied', adminOnly ? 'Only active Admin can allocate cash.' : 'Only active team members can view cash.');
  }
  return data;
}
function requestObject(input: unknown, keys: string[]) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !keys.includes(k))) {
    throw new HttpsError('invalid-argument', 'Invalid cash request.');
  }
  return input as Record<string, unknown>;
}
function identifier(value: unknown) {
  if (typeof value !== 'string' || !value || value.length > 160 || /[\/\x00-\x1f]/.test(value)) {
    throw new HttpsError('invalid-argument', 'Invalid cash identifier.');
  }
  return value;
}
const emptyAccount = (shopId: string, uid: string, name: string) => ({
  shopId, uid, name, availableBalance: 0, totalCollections: 0, totalExpenses: 0,
  totalTransferredIn: 0, totalTransferredOut: 0, openingBalance: 0,
});

/** Reconcile the CURRENT source inside a transaction, never the event payload.
 * A stored projection makes retries and out-of-order events harmless. Source
 * createTime (server metadata) defines cutover; historical records aren't rewritten.
 * Source deletion or an Admin correction reverses the original Staff owner.
 */
export async function reconcileStaffCash(source: CashSource, id: string, db: Firestore = getFirestore()) {
  identifier(id);
  return db.runTransaction(async tx => {
    const sourceRef = db.doc(`${source}/${id}`);
    const projectionRef = db.doc(`staffCashPostings/${source}_${id}`);
    const pendingRefs = SHOPS.map(shop => db.doc(`staffCashPending/${shop}_${source}_${id}`));
    const [settings, current, projection, ...pending] = await Promise.all([
      tx.get(db.doc(SETTINGS)), tx.get(sourceRef), tx.get(projectionRef), ...pendingRefs.map(ref => tx.get(ref)),
    ]);
    const clearPending = () => pending.forEach((snapshot, index) => { if (snapshot.exists) tx.delete(pendingRefs[index]); });
    const enabledAt = settings.createTime;
    if (!enabledAt) { clearPending(); return { changed: false }; }
    const saved = projection.data();
    const previous = (saved?.state ?? null) as State | null;
    const sameGeneration = !current.exists || !saved?.sourceCreateTime || current.createTime!.isEqual(saved.sourceCreateTime);
    const data = current.data();
    const eligible = current.exists && (current.createTime!.seconds > enabledAt.seconds || current.createTime!.seconds === enabledAt.seconds && current.createTime!.nanoseconds >= enabledAt.nanoseconds);
    let next: State | null = null;
    // Dispatch collections/fuel remain shop cash until explicitly allocated.
    const uid = data && source === 'payments' ? data.collectorUid : data?.createdBy;
    const profile = typeof uid === 'string' && uid && eligible ? await tx.get(db.doc(`users/${identifier(uid)}`)) : null;
    const ownerIsStaff = (sameGeneration && Boolean(saved?.ownerUid) && saved?.ownerUid === uid) || (sameGeneration && previous?.uid === uid) || (source === 'payments'
      ? data?.collectorRole === 'Staff' : data?.cashStaffUid === uid || profile?.data()?.role === 'Staff');
    if (eligible && data && typeof uid === 'string' && uid && ownerIsStaff && (source !== 'cashExpenses' || data.source !== 'CIS Dispatch')) {
      const shopId = source === 'shopTransfers' ? data.fromShopId : data.shopId;
      if (validShop(shopId)) {
        const signed = source === 'payments'
          ? (data.affectsShopCash === true && data.paymentKind !== 'advance_application' ? amount(data.cashSyncedAmount) : 0)
          : -amount(data.amount);
        if (signed !== 0) next = {
          uid, shopId, amount: signed,
          name: (sameGeneration ? previous?.name : undefined) || String(profile?.data()?.name || uid).slice(0, 160),
          kind: source === 'payments' ? 'collection' : source === 'cashExpenses' ? 'expense' : 'transfer-out',
          category: source === 'cashExpenses' ? String(data.category || 'other').slice(0, 40) : '',
          title: String(source === 'payments' ? `Payment from ${data.customerName || 'customer'}`
            : source === 'cashExpenses' ? data.description || 'Expense' : `Transfer to ${data.toShopId}`).slice(0, 200),
        };
      }
    }
    // Preserve immutable original ownership even after the actor is deactivated,
    // renamed or promoted. The source's trusted UID cannot be changed by a client.
    if (next && sameGeneration && saved?.ownerUid) { next.uid = saved.ownerUid; next.name = saved.ownerName; }
    if (JSON.stringify(previous) === JSON.stringify(next)) { clearPending(); return { changed: false }; }
    const states = [previous, next].filter((s): s is State => Boolean(s));
    const refs = [...new Set(states.map(s => accountId(s.shopId, s.uid)))].map(key => db.doc(`staffCashAccounts/${key}`));
    const accounts = await Promise.all(refs.map(ref => tx.get(ref)));
    const revision = Number(saved?.revision ?? 0) + 1;
    const at = Timestamp.now();
    refs.forEach((ref, index) => {
      const oldState = previous && accountId(previous.shopId, previous.uid) === ref.id ? previous : null;
      const newState = next && accountId(next.shopId, next.uid) === ref.id ? next : null;
      const identity = newState || oldState!;
      const oldAmount = oldState?.amount ?? 0, newAmount = newState?.amount ?? 0;
      const delta = newAmount - oldAmount;
      const account = { ...emptyAccount(identity.shopId, identity.uid, identity.name), ...accounts[index].data() };
      const totals = (kind: string) => (newState?.kind === kind ? newAmount : 0) - (oldState?.kind === kind ? oldAmount : 0);
      tx.set(ref, {
        ...account, name: identity.name, availableBalance: amount(account.availableBalance + delta),
        totalCollections: amount(account.totalCollections + totals('collection')),
        totalExpenses: amount(account.totalExpenses - totals('expense')),
        totalTransferredOut: amount(account.totalTransferredOut - totals('transfer-out')), updatedAt: at,
      });
      if (delta !== 0) {
        const kind = !oldState && newState ? newState.kind : delta > 0 ? 'adjustment-in' : 'adjustment-out';
        tx.create(ref.collection('entries').doc(`${source}_${id}_${revision}`), {
          uid: identity.uid, shopId: identity.shopId, staffName: identity.name,
          sourceId: id, source, kind, sourceKind: identity.kind,
          amount: Math.abs(delta), signedAmount: delta, expenseCategory: identity.category || null,
          title: !oldState && newState ? identity.title : `Correction: ${identity.title}`,
          detail: !newState ? 'Entry reversed' : oldState ? 'Entry corrected' : '',
          createdAt: !saved && current.createTime ? current.createTime : at,
          balanceAfter: account.availableBalance + delta,
        });
      }
    });
    tx.set(projectionRef, { source, sourceId: id, state: next, revision, updatedAt: at,
      ownerUid: next?.uid || saved?.ownerUid || previous?.uid,
      ownerName: next?.name || saved?.ownerName || previous?.name,
      sourceCreateTime: current.createTime || saved?.sourceCreateTime || null,
    });
    clearPending();
    return { changed: true };
  });
}

export async function enableStaffCash(uid: string | undefined, input: unknown, db: Firestore = getFirestore()) {
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  requestObject(input, []);
  return db.runTransaction(async tx => {
    const [actor, settings] = await Promise.all([tx.get(db.doc(`users/${uid}`)), tx.get(db.doc(SETTINGS))]);
    activeActor(actor.data(), true);
    if (settings.exists) return { enabled: true };
    tx.create(db.doc(SETTINGS), { version: 1, enabledAt: FieldValue.serverTimestamp(), enabledBy: uid });
    return { enabled: true };
  });
}

/** Internal custody allocation never changes aggregate shopCash. */
export async function allocateStaffCash(uid: string | undefined, input: unknown, db: Firestore = getFirestore()) {
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const data = requestObject(input, ['id', 'shopId', 'staffUid', 'direction', 'amount', 'note']);
  const id = identifier(data.id), staffUid = identifier(data.staffUid);
  if (!validShop(data.shopId) || !['allocate', 'return', 'deficit'].includes(String(data.direction))) throw new HttpsError('invalid-argument', 'Select a shop and cash direction.');
  const cashAmount = amount(data.amount);
  if (cashAmount <= 0 || cashAmount > 1e8 || typeof data.note !== 'string' || data.note.length > 160) throw new HttpsError('invalid-argument', 'Enter a positive whole rupee amount and note up to 160 characters.');
  const shopId = data.shopId, direction = data.direction, note = data.note.trim();
  if (direction === 'deficit' && !note) throw new HttpsError('invalid-argument', 'Add a note explaining the Staff-paid amount.');
  return db.runTransaction(async tx => {
    const operationRef = db.doc(`staffCashAllocations/${id}`);
    const accountRef = db.doc(`staffCashAccounts/${accountId(shopId, staffUid)}`);
    const [actorSnap, targetSnap, settings, summary, operation, accountSnap, allAccounts, pending] = await Promise.all([
      tx.get(db.doc(`users/${uid}`)), tx.get(db.doc(`users/${staffUid}`)), tx.get(db.doc(SETTINGS)),
      tx.get(db.doc(`shopCash/${shopId}`)), tx.get(operationRef), tx.get(accountRef),
      tx.get(db.collection('staffCashAccounts').where('shopId', '==', shopId)),
      tx.get(db.collection('staffCashPending').where('shopId', '==', shopId).limit(1)),
    ]);
    const actor = activeActor(actorSnap.data(), true), target = targetSnap.data();
    if (operation.exists) {
      const old = operation.data()!;
      if (old.shopId !== shopId || old.staffUid !== staffUid || old.amount !== cashAmount || old.direction !== direction || old.note !== note || old.createdBy !== uid) throw new HttpsError('already-exists', 'This cash operation ID was already used.');
      return { alreadyApplied: true };
    }
    if (!pending.empty) throw new HttpsError('failed-precondition', 'Cash entries are updating. Wait for balances to finish updating, then retry.');
    if (!settings.exists || !summary.data()?.initializedAt) throw new HttpsError('failed-precondition', 'Enable Staff balances and initialize shop cash first.');
    const returningExisting = direction === 'return' && accountSnap.exists;
    if (!returningExisting && (!target || target.role !== 'Staff' || target.shopId !== shopId || target.active !== true)) throw new HttpsError('failed-precondition', 'Select an active Staff member assigned to this shop.');
    const name = String(accountSnap.data()?.name || target?.name || staffUid).slice(0, 160);
    const account = { ...emptyAccount(shopId, staffUid, name), ...accountSnap.data() };
    const unassigned = amount(summary.data()!.availableBalance) - allAccounts.docs.reduce((sum, row) => sum + amount(row.data().availableBalance), 0);
    if (direction === 'allocate' && cashAmount > unassigned) throw new HttpsError('failed-precondition', 'Insufficient unassigned shop cash.');
    if (direction === 'return' && cashAmount > account.availableBalance) throw new HttpsError('failed-precondition', 'Staff does not have that much cash to return.');
    if (direction === 'deficit' && (unassigned >= 0 || cashAmount > -unassigned)) throw new HttpsError('failed-precondition', 'Amount exceeds the negative unassigned balance.');
    const delta = direction === 'allocate' ? cashAmount : -cashAmount;
    tx.set(accountRef, { ...account, availableBalance: amount(account.availableBalance + delta),
      totalTransferredIn: amount(account.totalTransferredIn + (delta > 0 ? cashAmount : 0)),
      totalTransferredOut: amount(account.totalTransferredOut + (delta < 0 && direction !== 'deficit' ? cashAmount : 0)), updatedAt: FieldValue.serverTimestamp(),
    });
    tx.create(operationRef, { shopId, staffUid, staffName: name, amount: cashAmount, direction, note,
      createdBy: uid, createdByName: String(actor.name || uid).slice(0, 160), createdAt: FieldValue.serverTimestamp(),
    });
    tx.create(accountRef.collection('entries').doc(`allocation_${id}`), {
      uid: staffUid, shopId, staffName: name, sourceId: id, source: 'staffCashAllocations',
      kind: direction === 'deficit' ? 'adjustment-out' : delta > 0 ? 'transfer-in' : 'transfer-out', sourceKind: direction === 'deficit' ? 'adjustment-out' : delta > 0 ? 'transfer-in' : 'transfer-out',
      amount: cashAmount, signedAmount: delta, title: direction === 'deficit' ? 'Staff-paid balance assigned by Admin' : delta > 0 ? 'Cash allocated by Admin' : 'Cash returned to shop',
      detail: note, expenseCategory: null, balanceAfter: account.availableBalance + delta, createdAt: FieldValue.serverTimestamp(),
    });
    return { alreadyApplied: false };
  });
}

export const activateStaffCash = onCall({ region: REGION }, r => enableStaffCash(r.auth?.uid, r.data));
export const manageStaffCashAllocation = onCall({ region: REGION }, r => allocateStaffCash(r.auth?.uid, r.data));
const watch = (source: CashSource) => onDocumentWritten({ document: `${source}/{sourceId}`, region: REGION, retry: true }, event => reconcileStaffCash(source, event.params.sourceId));
export const syncStaffPaymentCash = watch('payments');
export const syncStaffExpenseCash = watch('cashExpenses');
export const syncStaffTransferCash = watch('shopTransfers');
