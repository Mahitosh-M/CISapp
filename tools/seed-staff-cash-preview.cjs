const {createRequire}=require('node:module');
const {join}=require('node:path');
const requireBackend=createRequire(join(__dirname,'../functions/package.json'));
if(process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8196'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9196')throw Error('The local review emulators on ports 8196/9196 are required.');
const {initializeApp}=requireBackend('firebase-admin/app'),{getFirestore,Timestamp}=requireBackend('firebase-admin/firestore'),{getAuth}=requireBackend('firebase-admin/auth');
const projectId='demo-cis-staff-cash';if(!projectId.startsWith('demo-'))throw Error('Demo project required');
const app=initializeApp({projectId}),db=getFirestore(app),auth=getAuth(app);
const {enableStaffCash,reconcileStaffCash}=requireBackend('./lib/functions/src/staffCash.js');
const {executeCashExpense}=requireBackend('./lib/functions/src/cashTransfers.js');
(async()=>{
if((await db.doc('staffCashSettings/current').get()).exists||(await db.doc('shopCash/SHOP_A').get()).exists)throw Error('Use a fresh local demo emulator. Existing review balances will not be overwritten.');
for(const [uid,email,role,name,shopId] of [['demo-admin','admin@cash.local','Admin','Demo Admin','SHOP_A'],['demo-alice','staff1@cash.local','Staff','Alice Staff','SHOP_A'],['demo-bob','staff2@cash.local','Staff','Bob Staff','SHOP_A']]){
 try{await auth.createUser({uid,email,password:'DevCash1122!',displayName:name});}catch(e){if(e.code!=='auth/uid-already-exists'&&e.code!=='auth/email-already-exists')throw e;}
 await db.doc('users/'+uid).set({uid,email,role,name,shopId,active:true});
}
for(const shopId of ['SHOP_A','SHOP_S'])await db.doc('shopCash/'+shopId).set({shopId,availableBalance:1000,totalCollections:1000,totalExpenses:0,totalTransferredIn:0,totalTransferredOut:0,openingBalance:0,initializedAt:Timestamp.now(),initializedBy:'demo-admin',updatedAt:new Date().toISOString(),roundingDelta:0,roundingAuditId:null});
await db.doc('payments/legacy-demo').set({shopId:'SHOP_A',amount:1000,cashSyncedAmount:1000,affectsShopCash:true,customerName:'Existing shop cash',createdAt:new Date().toISOString()});
await enableStaffCash('demo-admin',{},db);
for(const [id,uid,cashAmount] of [['alice-collection','demo-alice',500],['bob-collection','demo-bob',300]]){
 await db.runTransaction(async tx=>{const ref=db.doc('shopCash/SHOP_A'),snap=await tx.get(ref);tx.create(db.doc('payments/'+id),{shopId:'SHOP_A',branchSystemVersion:1,amount:cashAmount,cashSyncedAmount:cashAmount,affectsShopCash:true,collectorUid:uid,collectorRole:'Staff',customerName:'Sample Medical',createdAt:new Date().toISOString()});tx.update(ref,{availableBalance:snap.data().availableBalance+cashAmount,totalCollections:snap.data().totalCollections+cashAmount,updatedAt:new Date().toISOString()});});
 await reconcileStaffCash('payments',id,db);
}
await executeCashExpense('demo-alice',{id:'alice-purchase',shopId:'SHOP_A',amount:700,category:'purchases',description:'Sample stock purchase'},db);
console.log('LOCAL_PREVIEW_SEEDED: Alice -200, Bob 300, shop 1100, unassigned 1000');
await app.delete();
})().catch(e=>{console.error(e.message);process.exit(1)});
