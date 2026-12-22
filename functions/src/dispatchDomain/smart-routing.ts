import type {AppState,Trip,Stop} from './domain';
import type {WeeklyRoute,WaypointKind} from './weekly-routes';
import {validPoint,type DeliveryLocation} from './route-geo';
export interface ItineraryPoint {id:string;name:string;kind:WaypointKind|'Delivery'|'Collection'|'Sales visit';stopIds:string[];customerId?:string;location?:DeliveryLocation;instructions?:string;durationMinutes:number;lat?:number;lng?:number;}
export interface TripRouteSnapshot {template:WeeklyRoute|null;points:ItineraryPoint[];capturedAt:string;revision:number;}
export function plannedArrival(snapshot:TripRouteSnapshot){
 const route=snapshot.template;if(route?.referenceMinutes===undefined||!route.departure)return null;
 const [hours,minutes]=route.departure.split(':').map(Number),total=hours*60+minutes+route.referenceMinutes+snapshot.points.reduce((n,p)=>n+p.durationMinutes,0);
 return `${String(Math.floor(total/60)%24).padStart(2,'0')}:${String(Math.floor(total%60)).padStart(2,'0')}${total>=1440?' +'+Math.floor(total/1440)+' day':''}`;
}
export interface ArrivalReminder {id:string;tripId:string;pointId:string;revision:number;customerId:string;stopIds:string[];minutes:number;source:'Manual'|'Provider';status:'Raised'|'Acknowledged'|'Dismissed';at:string;actorId:string;}
export function stopLocation(s:AppState,stop:Stop){const job=stop.jobId?s.jobs.find(j=>j.id===stop.jobId):null;const customer=s.customers.find(c=>c.id===stop.customerId);const p=job?.location!==undefined?job.location:customer?.location;return p?.confirmed&&validPoint(p)?p:null;}
function routePoints(s:AppState,t:Trip,route?:WeeklyRoute|null):ItineraryPoint[]{
 if(route){if(route.stops.length<2)throw new Error('A route needs a starting and ending stop');return route.stops.map(p=>({id:p.id,name:p.name,kind:p.kind??'Transit',...(validPoint(p)?{lat:p.lat,lng:p.lng}:{}),stopIds:[],instructions:p.instructions,durationMinutes:p.durationMinutes??0}));}
 return [t.startShopId,t.endShopId].map((id,index)=>{const shop=s.shops.find(x=>x.id===id);return{id:`shop-${index}-${id}`,name:shop?.name??id,kind:'Shop',...(shop&&validPoint(shop)?{lat:shop.lat,lng:shop.lng}:{}),stopIds:[],durationMinutes:0};});
}
export function anchorForStop(s:AppState,stop:Stop,route:WeeklyRoute|undefined|null):number {
 if(!route)return 0;const job=stop.jobId?s.jobs.find(j=>j.id===stop.jobId):null;
 if(job?.routeStopId){const n=route.stops.findIndex(p=>p.id===job.routeStopId);if(n<0)throw new Error('Selected route waypoint changed; review the invoice route stop');return Math.min(n,route.stops.length-2);}
 return 0;
}
export function buildTripRoute(s:AppState,t:Trip,route:WeeklyRoute|null,capturedAt:string):TripRouteSnapshot {
 const fixed=routePoints(s,t,route),groups=new Map<number,ItineraryPoint[]>();let previous=-1;
 for(const stop of t.stops){const location=stopLocation(s,stop),anchor=anchorForStop(s,stop,route);previous=anchor;
  const customer=s.customers.find(c=>c.id===stop.customerId),job=s.jobs.find(j=>j.id===stop.jobId);if(!customer)throw new Error('A customer is missing from this trip stop');const bucket=groups.get(anchor)??[],key=`customer-${stop.customerId}`;let point=bucket[bucket.length-1];
  if(!point||point.customerId!==stop.customerId){const pin=location?{...location,address:job?.address||location.address,phone:job?.phone||location.phone,instructions:location.instructions||job?.instructions||customer.instructions}:undefined;point={id:key+'-'+stop.id,name:customer.name,kind:stop.kind,...(location?{lat:location.lat,lng:location.lng}:{}),stopIds:[],customerId:customer.id,location:pin?structuredClone(pin):undefined,instructions:pin?.instructions||job?.instructions||customer.instructions,durationMinutes:route?.stopMinutes??10};bucket.push(point);}point.stopIds.push(stop.id);groups.set(anchor,bucket);
 }
 const points=fixed.flatMap((p,index)=>[p,...(groups.get(index)??[])]);
 return{template:route?structuredClone(route):null,points,capturedAt,revision:(t.routeSnapshot?.revision??0)+1};
}
export function nextCustomerPoint(t:Trip){return t.routeSnapshot?.points.find(p=>!!p.customerId&&p.stopIds.some(id=>t.stops.some(st=>st.id===id&&!st.completed)));}
/** Fully delivered physical stops; failed/partial attempts are tracked separately. */
export function completedDeliveryStops(s:AppState,t:Trip){
 const groups=t.routeSnapshot?.points.filter(p=>p.customerId).map(p=>p.stopIds)??t.stops.map(st=>[st.id]);
 return groups.filter(ids=>{const deliveries=t.stops.filter(st=>ids.includes(st.id)&&st.kind==='Delivery');return deliveries.length>0&&deliveries.every(st=>st.completed&&s.jobs.find(j=>j.id===st.jobId)?.status==='Delivered');}).length;
}
export function nextItineraryPoint(t:Trip){return t.routeSnapshot?.points.find(p=>p.customerId?p.stopIds.some(id=>t.stops.some(st=>st.id===id&&!st.completed)):!t.visitedWaypoints?.includes(p.id));}
export function reminderCandidate(t:Trip,events:ArrivalReminder[],minutes:number,source:'Manual'|'Provider',at:string,actorId:string):ArrivalReminder|null {
 const point=nextCustomerPoint(t);if(t.status!=='Active'||!t.loaded||!point?.customerId||point.location?.alertsEnabled===false||!Number.isFinite(minutes)||minutes<0||minutes>(point.location?.reminderMinutes??10))return null;
 const revision=t.routeSnapshot!.revision,id=`${t.id}:${revision}:${point.id}:${actorId}`;if(events.some(e=>e.id===id))return null;
 return{id,tripId:t.id,pointId:point.id,revision,customerId:point.customerId,stopIds:point.stopIds,minutes,source,status:'Raised',at,actorId};
}
