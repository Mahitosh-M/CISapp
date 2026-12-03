import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { buildDailyCollectionsSnapshot, readSavedCollectionsExport } from './collectionsSummary';

test('11:58 daily snapshot freezes source values and supplies oldest unpaid due date', {skip:!process.env.FIRESTORE_EMULATOR_HOST}, async()=>{
 const db=getFirestore(initializeApp({projectId:'demo-daily-snapshot'},'daily-snapshot'));
 for(const name of ['customers','invoices','payments','settings','collectionSummaryState','salesCollectionRuns'])await db.recursiveDelete(db.collection(name));
 await db.doc('customers/a').set({name:'Customer',branchId:'MASKI',tier:'Tier 1',totalOutstandingAmount:1000});
 await db.doc('invoices/paid').set({customerId:'a',shopId:'SHOP_A',date:'2026-10-01',dueDate:'2026-10-15',totalSales:200});
 await db.doc('invoices/due').set({customerId:'a',shopId:'SHOP_A',date:'2026-11-01',dueDate:'2026-11-15',totalSales:600});
 await db.doc('invoices/future').set({customerId:'a',shopId:'SHOP_S',date:'2026-12-01',dueDate:'2026-12-02',totalSales:500});
 await db.doc('payments/p').set({customerId:'a',invoiceId:'paid',shopId:'SHOP_A',date:'2026-11-20',amount:200});
 const before=(await db.doc('customers/a').get()).data();
 await assert.rejects(readSavedCollectionsExport(db,new Date('2026-12-02T06:30:00Z')),/not ready/);
 await buildDailyCollectionsSnapshot(db,new Date('2026-12-02T06:28:00Z'));
 let data=await readSavedCollectionsExport(db,new Date('2026-12-02T06:30:00Z'));
 assert.equal(data.balances.get('a')?.outstandingAmount,500);assert.equal(data.balances.get('a')?.oldestDueDate,'2026-11-15');assert.equal(data.balances.get('a')?.lastPaymentDate,'2026-11-20');
 assert.deepEqual((await db.doc('customers/a').get()).data(),before);
 await db.doc('customers/a').update({totalOutstandingAmount:0});
 assert.deepEqual(await buildDailyCollectionsSnapshot(db,new Date('2026-12-02T08:00:00Z')),{skipped:true});
 assert.equal((await readSavedCollectionsExport(db,new Date('2026-12-02T08:00:00Z'))).balances.get('a')?.outstandingAmount,500);
 await assert.rejects(readSavedCollectionsExport(db,new Date('2026-12-03T06:30:00Z')),/not ready/);
 await buildDailyCollectionsSnapshot(db,new Date('2026-12-03T06:28:00Z'));
 assert.equal((await readSavedCollectionsExport(db,new Date('2026-12-03T06:30:00Z'))).balances.size,0);
});
