import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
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
  lastReceiptAt: string | null;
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
  const receiptTimes = payments.filter(p=>p.customerId===customer.id && p.amount>0 && p.paymentKind!=='advance_application').map(p=>Date.parse(p.createdAt || p.date+'T00:00:00+05:30')).filter(Number.isFinite);
  const lastReceiptAt = receiptTimes.length ? new Date(Math.max(...receiptTimes)).toISOString() : null;
  const orderDates = [...new Set(invoices.filter(i => isValidBonusInvoice(i) && !i.invoiceNumber?.startsWith('0000-OPENING')).map(i => i.date))].sort();
  const total = Math.max(0, customer.totalOutstandingAmount ?? 0);
  if (!Number.isFinite(total) || [...buckets.values()].some(v => !Number.isFinite(v))) throw Error('Invalid Collections financial value');
  return { version: 1, customer: { id: customer.id, name: customer.name, mobile: customer.mobile, area: customer.area, branchId: customer.branchId, totalOutstandingAmount: total }, dueBuckets: [...buckets].map(([date, amount]) => ({ date, amount })), lastPaymentDate: paymentDates.at(-1) || null, lastReceiptAt, orderDates, policyKey: collectionPolicyKey(settings), updatedAt: now.toISOString() };
}

export function summaryBalance(summary: CollectionSummary, today: string) {
  const notDue = summary.dueBuckets.filter(b => b.date >= today).reduce((sum, b) => sum + b.amount, 0);
  return { lastReceiptAt: summary.lastReceiptAt || null, outstandingAmount: Math.max(0, summary.customer.totalOutstandingAmount - notDue), lastPaymentDate: summary.lastPaymentDate || undefined, oldestDueDate: summary.dueBuckets.filter(b => b.amount > 0 && b.date < today).map(b => b.date).sort()[0] || null };
}

export async function buildDailyCollectionsSnapshot(db: Firestore, now = new Date()) {
 const day = indiaDate(now), runRef = db.doc('salesCollectionRuns/' + day);
 if ((await runRef.get()).data()?.ready === true) return { skipped: true };
 const source = await db.runTransaction(async tx => {
  const [cs, ins, ps, cfg] = await Promise.all([
   tx.get(db.collection('customers').where('branchId','in',['MASKI','SINDHANUR']).limit(LIMIT+1)),
   tx.get(db.collection('invoices').where('shopId','in',['SHOP_A','SHOP_S']).limit(LIMIT+1)),
   tx.get(db.collection('payments').where('shopId','in',['SHOP_A','SHOP_S']).limit(LIMIT+1)),
   tx.get(db.doc('settings/appSettings')),
  ]);
  if ([cs,ins,ps].some(s=>s.size>LIMIT)) throw Error('Daily Collections source limit exceeded');
  return {customers:cs.docs.map(d=>mapCustomerDoc(d.id,d.data())), invoices:ins.docs.map(d=>mapInvoiceDoc(d.id,d.data())),payments:ps.docs.map(d=>mapPaymentDoc(d.id,d.data())),settings:mergeWithDefaultSettings(cfg.data()),readTime:cs.readTime.toDate().toISOString()};
 },{readOnly:true});
 const path = 'salesCollectionRuns/' + day + '/customers';
 const summaries = source.customers.map(customer=>buildCollectionSummary(customer,source.invoices.filter(i=>i.customerId===customer.id),source.payments,source.settings,now));
 for(let i=0;i<summaries.length;i+=400){const batch=db.batch();for(const s of summaries.slice(i,i+400))batch.set(db.doc(path+'/'+s.customer.id),s);await batch.commit();}
 const meta={ready:true,initialized:true,snapshotDay:day,collectionPath:path,sourceReadTime:source.readTime,customerCount:summaries.length,generatedAt:new Date().toISOString()};
 const batch=db.batch();batch.set(runRef,meta);batch.set(db.doc('collectionSummaryState/current'),meta);await batch.commit();
 return {customerCount:summaries.length};
}

export async function readSavedCollectionsExport(db: Firestore, now = new Date()) {
 return db.runTransaction(async tx=>{
  const ready=(await tx.get(db.doc('collectionSummaryState/current'))).data();
  const today=indiaDate(now);
  if(ready?.ready!==true||ready.snapshotDay!==today||ready.collectionPath!=='salesCollectionRuns/'+today+'/customers')throw Error('Today’s 11:58 AM snapshot is not ready');
  const snapshots=await tx.get(db.collection(ready.collectionPath).limit(LIMIT+1));
  if(snapshots.size>LIMIT||snapshots.size!==ready.customerCount)throw Error('Daily Collections snapshot is incomplete');
  const summaries=snapshots.docs.map(d=>d.data() as CollectionSummary);
  const balances=new Map<string,ReturnType<typeof summaryBalance>>();
  for(const s of summaries){if(s.version!==1)throw Error('Invalid snapshot version');const b=summaryBalance(s,today);if(b.outstandingAmount>0)balances.set(s.customer.id,b);}
  return {customers:summaries.map(s=>mapCustomerDoc(s.customer.id,s.customer)),balances,lastOrders:new Map(summaries.map(s=>[s.customer.id,s.orderDates.filter(d=>d<=today).at(-1)||''])),today,asOf:ready.sourceReadTime as string,sourceRecords:snapshots.size+1};
 },{readOnly:true});
}

export const createDailyCollectionsSnapshot=onSchedule({schedule:'58 11 * * *',timeZone:'Asia/Kolkata',region:'asia-south1',timeoutSeconds:540,maxInstances:1,retryCount:3},async event=>{await buildDailyCollectionsSnapshot(getFirestore(),new Date(event.scheduleTime||Date.now()));});
