import {initializeApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {onCall,HttpsError} from 'firebase-functions/v2/https';
import {randomUUID} from 'node:crypto';
import {profileComplete} from './customer-profile.js';
import {COL,emptyCart,cleanLines,mutateLines,quoteLine,totalPaise,lineKey,stockEffect,stockChange,whatsappNumber,whatsappMessage,whatsappUrl,cleanAddress} from './order-core.js';
initializeApp();
const db=getFirestore();
const URL='https://trendzzzcorridor-dev.trendzzzcorridor.workers.dev/data/products.json';
const opts={region:'us-central1',maxInstances:5,timeoutSeconds:60,cors:['https://trendzzzcorridor-dev.trendzzzcorridor.workers.dev']};
const now=()=>new Date().toISOString();
const doc=(col,id)=>db.collection(col).doc(id);
const data=s=>s.exists?s.data():undefined;
const fail=(message,code='failed-precondition')=>{throw new HttpsError(code,message);};
function customerAuth(r){if(!r.auth)fail('Please log in.','unauthenticated');if(r.auth.token.email_verified!==true)fail('Verify your email first.','permission-denied');return {uid:r.auth.uid,email:r.auth.token.email};}
function adminAuth(r){if(!r.auth||r.auth.token.admin!==true)fail('Administrator access required.','permission-denied');return r.auth.uid;}
async function catalogue(){
  const res=await fetch(URL+'?server='+Date.now(),{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!res.ok)fail('Catalogue unavailable. Please try again.');
  const rows=await res.json();if(!Array.isArray(rows)||!rows.length)fail('Catalogue unavailable.');
  return rows;
}
function wrap(handler){return onCall(opts,async r=>{try{return await handler(r);}catch(e){if(e instanceof HttpsError)throw e;
  // Only expose business validation errors; infrastructure errors remain private.
  if(e instanceof Error&&!e.code&&!/fetch failed|timeout|abort|network|unexpected|json/i.test(e.message))throw new HttpsError('failed-precondition',e.message);
  console.error('Order service failure',e.code||e.name);throw new HttpsError('unavailable','Order service unavailable. Please retry.');
}});}
async function getProfile(tx,user){
  const profile=data(await tx.get(doc('customers',user.uid)));
  if(!profileComplete(profile,user))fail('Complete your customer profile first.');
  return {uid:user.uid,name:profile.name,email:profile.email,phone:profile.phone};
}
async function inventory(tx,lines){
  const sets=new Map();
  for(const l of lines){
    sets.set(COL.inventory+'/'+l.id,doc(COL.inventory,l.id));
    for(const size of ['ALL',l.size]){const k=l.id+'--'+l.variantId+'--'+size;sets.set(COL.availability+'/'+k,doc(COL.availability,k));}
    const k=lineKey(l);sets.set(COL.remaining+'/'+k,doc(COL.remaining,k));
  }
  const master=new Map(),overrides=new Map(),remaining=new Map();
  const refs=[...sets.values()];
  if(refs.length)for(const snap of await tx.getAll(...refs)){
    if(!snap.exists)continue;
    const target=snap.ref.parent.id===COL.inventory?master:snap.ref.parent.id===COL.availability?overrides:remaining;
    target.set(snap.id,snap.data());
  }
  return {master,overrides,remaining};
}
function quote(rows,lines,inv,strict=true){
  return lines.map(l=>{
    try{return quoteLine(rows,l,inv.master,inv.overrides,inv.remaining,{checkStock:strict});}
    catch(e){if(strict)throw e;return {...l,name:l.name||l.id,unitPaise:0,linePaise:0,available:0,unavailable:true};}
  });
}
function cartRecord(uid,profile,items,revision,previousVersion=0){
  return {uid,customer:profile,items,revision,version:(Number.isSafeInteger(previousVersion)?previousVersion:0)+1,itemCount:items.reduce((n,l)=>n+l.quantity,0),subtotalPaise:totalPaise(items),updatedAt:now()};
}
function validRevision(value){return value==='empty'||(typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value));}
export const tzcDevMutateCart=wrap(async r=>{
  const user=customerAuth(r),input=r.data||{},rows=await catalogue(),ref=doc(COL.carts,user.uid);
  if(!validRevision(input.revision))fail('Refresh your bag.');
  const revision=randomUUID();
  return db.runTransaction(async tx=>{
    const profile=await getProfile(tx,user),current=data(await tx.get(ref))||emptyCart(user.uid);
    if(current.revision!==input.revision)fail('Your bag changed in another tab. Refresh and try again.','aborted');
    const lines=mutateLines(current.items,input.action,input.line);
    const inv=await inventory(tx,lines);
    // A stale item does not prevent removal or editing of another line.
    const items=quote(rows,lines,inv,false);
    if(input.action!=='remove'){
      const changed=items.find(l=>lineKey(l)===lineKey(input.line));
      if(!changed||changed.unavailable||changed.available<changed.quantity)fail('Not enough stock for this option. Refresh and try again.');
    }
    const next=cartRecord(user.uid,profile,items,revision,current.version);tx.set(ref,next);return next;
  });
});
export const tzcDevPlaceOrder=wrap(async r=>{
  const user=customerAuth(r),input=r.data||{};
  if(!validRevision(input.revision)||input.revision==='empty')fail('Your bag is empty. Refresh and try again.');
  const orderRef=doc(COL.orders,user.uid+'_'+input.revision),cartRef=doc(COL.carts,user.uid);
  // Recovery after a lost response must work even if the catalogue is offline.
  const existing=await orderRef.get();if(existing.exists)return existing.data();
  const address=cleanAddress(input.address),rows=await catalogue(),newRevision=randomUUID();
  return db.runTransaction(async tx=>{
    const previous=data(await tx.get(orderRef));if(previous)return previous;
    const profile=await getProfile(tx,user),current=data(await tx.get(cartRef))||emptyCart(user.uid);
    const config=data(await tx.get(doc(COL.settings,'checkout')));
    if(!config?.whatsapp)fail('Order requests are not open yet. Please check back later.');
    const number=whatsappNumber(config.whatsapp);
    if(current.revision!==input.revision)fail('Your bag has changed. Review it before submitting.','aborted');
    const lines=cleanLines(current.items);if(!lines.length)fail('Your bag is empty.');
    const inv=await inventory(tx,lines),items=quote(rows,lines,inv),subtotalPaise=totalPaise(items);
    // Verify each displayed unit price, not merely the grand total.
    if(!Array.isArray(input.prices)||input.prices.length!==items.length||items.some((l,i)=>input.prices[i]?.key!==lineKey(l)||input.prices[i]?.unitPaise!==l.unitPaise))fail('Prices changed. Review your bag before placing the order.');
    const date=now(),orderId='TZC-DEV-'+input.revision.toUpperCase();
    const order={id:orderRef.id,orderId,uid:user.uid,customer:profile,address,items:items.map(({available,...l})=>l),subtotalPaise,currency:'INR',status:'PENDING',paymentStatus:'UNPAID',stockState:'NONE',createdAt:date,updatedAt:date,events:[{status:'PENDING',at:date,actor:user.uid}],whatsapp:number};
    tx.create(orderRef,order);tx.set(cartRef,cartRecord(user.uid,profile,[],newRevision,current.version));return order;
  });
});
export const tzcDevOrderStatus=wrap(async r=>{
  const admin=adminAuth(r),{id,next,expectedStatus,expectedUpdatedAt}=r.data||{};
  if(typeof id!=='string'||id.length>180||id.includes('/')||typeof next!=='string')fail('Invalid order.');
  const ref=doc(COL.orders,id);
  const initial=data(await ref.get());if(!initial)fail('Order not found.');
  if(initial.status===next)return initial;
  if(initial.status!==expectedStatus||initial.updatedAt!==expectedUpdatedAt)fail('Order changed in another session. Refresh.','aborted');
  const plannedEffect=stockEffect(initial,next);
  const rows=plannedEffect?await catalogue():[];
  return db.runTransaction(async tx=>{
    const order=data(await tx.get(ref));if(!order)fail('Order not found.');
    if(order.status===next)return order; // Retry of an already committed transition is harmless.
    if(order.status!==expectedStatus||order.updatedAt!==expectedUpdatedAt)fail('Order changed in another session. Refresh.','aborted');
    const effect=stockEffect(order,next),date=now();
    let changes=[];
    if(effect){
      const lines=cleanLines(order.items),inv=await inventory(tx,lines);
      changes=lines.map(l=>stockChange(rows,l,inv.master,inv.overrides,inv.remaining,effect,date));
    }
    // All reads above; order state and every stock movement commit together.
    for(const c of changes)tx.set(doc(COL.remaining,c.key),c.data);
    const updated={...order,status:next,stockState:effect===-1?'DEDUCTED':effect===1?'RESTORED':order.stockState,paymentStatus:next==='PAID'?'PAID':next==='CANCELLED'&&order.paymentStatus==='PAID'?'REFUND_REQUIRED':order.paymentStatus,updatedAt:date,events:[...order.events,{status:next,at:date,actor:admin}]};
    tx.set(ref,updated);return updated;
  });
});
export const tzcDevCheckoutSettings=wrap(async r=>{
  adminAuth(r);const whatsapp=whatsappNumber(r.data?.whatsapp);
  await doc(COL.settings,'checkout').set({whatsapp,updatedAt:now()});return {whatsapp};
});
