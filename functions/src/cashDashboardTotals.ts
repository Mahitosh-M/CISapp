import {AggregateField,Timestamp,getFirestore,type Firestore} from 'firebase-admin/firestore';
import {HttpsError,onCall} from 'firebase-functions/v2/https';
import {expenseDay} from '../../src/utils/cashExpenseSummary';
export async function readCashDashboardMonth(uid:string|undefined,shopId:unknown,db:Firestore=getFirestore(),now=new Date()) {
 if(!uid)throw new HttpsError('unauthenticated','Sign in first.');
 if(shopId!=='SHOP_A'&&shopId!=='SHOP_S')throw new HttpsError('invalid-argument','Choose a shop.');
 const month=expenseDay(now).slice(0,7),[year,number]=month.split('-').map(Number);
 const start=new Date(month+'-01T00:00:00+05:30'),end=new Date((number===12?year+1:year)+'-'+String(number===12?1:number+1).padStart(2,'0')+'-01T00:00:00+05:30');
 return db.runTransaction(async tx=>{
  const actor=(await tx.get(db.doc('users/'+uid))).data();
  if(actor?.active!==true||!['Admin','admin'].includes(actor.role))throw new HttpsError('permission-denied','Only Admin can view shop totals.');
  const sum=async(collection:string,field:string,shopField:string,payment=false)=>{
   let query=db.collection(collection).where(shopField,'==',shopId);
   if(payment)query=query.where('affectsShopCash','==',true);
   const values=await Promise.all(['timestamp','string'].map(async type=>{
    const from=type==='timestamp'?Timestamp.fromDate(start):start.toISOString(),to=type==='timestamp'?Timestamp.fromDate(end):end.toISOString();
    const result=await tx.get(query.where('createdAt','>=',from).where('createdAt','<',to).aggregate({total:AggregateField.sum(field)}));
    return result.data().total;
   }));
   const value=values.reduce((a,b)=>a+b,0);if(!Number.isFinite(value)||value<0)throw new HttpsError('failed-precondition','Cash totals require review.');return Math.round((value+Number.EPSILON)*100)/100;
  };
  const [totalCollections,totalExpenses,totalTransferredIn,totalTransferredOut]=await Promise.all([sum('payments','cashSyncedAmount','shopId',true),sum('cashExpenses','amount','shopId'),sum('shopTransfers','amount','toShopId'),sum('shopTransfers','amount','fromShopId')]);
  return {month,shopId,totalCollections,totalExpenses,totalTransferredIn,totalTransferredOut};
 },{readOnly:true});
}
export const getCashDashboardMonth=onCall({region:'asia-south1',timeoutSeconds:60,maxInstances:3},request=>{
 if(!request.data||Object.keys(request.data).some(k=>k!=='shopId'))throw new HttpsError('invalid-argument','Choose a shop.');
 return readCashDashboardMonth(request.auth?.uid,request.data.shopId);
});
