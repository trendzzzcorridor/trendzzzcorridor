import {auth} from './firebase.js';
import {encodeItems,decodeItems} from './spark-cart-core.js';
import {encodeOrderItems,decodeOrderItems,removeConfirmedItems,removeBagLine,validStatus} from './manual-order-core.js';
import {getFirestore,doc,collection,query,orderBy,limit,onSnapshot,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
const db=getFirestore(auth.app);
const orders=uid=>collection(db,'devManualOrders',uid,'orders');
const bagRef=uid=>doc(db,'devSparkCarts',uid);
const uuid=()=>crypto.randomUUID();
function unpackBag(s,uid){
  if(!s.exists())return {uid,revision:'empty',version:0,items:[]};
  const d=s.data();
  if(d.uid!==uid||!Number.isSafeInteger(d.version)||d.version<1||typeof d.revision!=='string')throw Error('Invalid shopping bag.');
  return {uid,revision:d.revision,version:d.version,items:decodeItems(d.items)};
}
function writeBag(tx,ref,bag,items,revision){
  tx.update(ref,{revision,version:bag.version+1,items:encodeItems(items),active:items.length>0,updatedAt:serverTimestamp()});
}
async function admin(){
  const user=auth.currentUser;
  if(!user||!(await user.getIdTokenResult()).claims.admin||auth.currentUser?.uid!==user.uid)throw Error('Administrator access required.');
  return user.uid;
}
export function newManualOrderId(){return 'manual-'+uuid();}
export function watchManualOrders(uid,onData,onError){
  return onSnapshot(query(orders(uid),orderBy('createdAt','desc'),limit(100)),{includeMetadataChanges:true},snapshot=>{
    if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return;
    try{onData(snapshot.docs.map(d=>{
      const data=d.data();
      if(data.uid!==uid)throw Error('Invalid order owner.');
      return {...data,id:d.id,items:decodeOrderItems(data.items),status:validStatus(data.status)};
    }));}catch(error){onError(error);}
  },onError);
}
// Admin-only. One deterministic order per confirmed bag revision. All writes commit together.
export async function saveManualOrder({uid,source,items,status,remove,revision,id}){
  const actor=await admin();validStatus(status);
  if(!['BAG','MANUAL'].includes(source)||!uid||!id)throw Error('Invalid order request.');
  if(source==='BAG'&&(!revision||revision==='empty'||id!=='bag-'+revision))throw Error('Refresh the shopping bag.');
  if(source==='MANUAL'&&!/^manual-[0-9a-f-]{36}$/.test(id))throw Error('Invalid order reference.');
  const encoded=encodeOrderItems(items),target=doc(orders(uid),id),bag=bagRef(uid),nextRevision=uuid();
  return runTransaction(db,async tx=>{
    if(auth.currentUser?.uid!==actor)throw Error('Administrator account changed.');
    const previous=await tx.get(target);
    if(previous.exists()){
      const d=previous.data();
      if(d.uid===uid&&d.source===source&&d.bagRevision===(source==='BAG'?revision:'')&&d.items.length===encoded.length&&d.items.every((x,i)=>x===encoded[i])&&d.removedFromBag===!!remove)return {id,existing:true};
      throw Error('This order reference already exists. Review order history.');
    }
    const mustRead=source==='BAG'||remove;
    const current=mustRead?unpackBag(await tx.get(bag),uid):null;
    if(mustRead&&current.revision!==revision)throw Error('The customer bag changed. Review the latest bag and try again.');
    if(source==='BAG'&&JSON.stringify(encodeItems(current.items))!==JSON.stringify(encodeItems(items)))throw Error('Bag contents changed.');
    const remaining=remove?removeConfirmedItems(current.items,items):null;
    tx.set(target,{uid,source,bagRevision:source==='BAG'?revision:'',items:encoded,status,removedFromBag:!!remove,createdBy:actor,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
    if(remove&&current.version>0&&JSON.stringify(encodeItems(remaining))!==JSON.stringify(encodeItems(current.items)))writeBag(tx,bag,current,remaining,nextRevision);
    return {id,existing:false};
  });
}
export async function removeCustomerBagLine(uid,lineKey,revision){
  const actor=await admin(),ref=bagRef(uid),next=uuid();
  return runTransaction(db,async tx=>{
    if(auth.currentUser?.uid!==actor)throw Error('Administrator account changed.');
    const bag=unpackBag(await tx.get(ref),uid);
    if(bag.revision!==revision)throw Error('The customer bag changed. Review the latest bag.');
    writeBag(tx,ref,bag,removeBagLine(bag.items,lineKey),next);
  });
}
export async function updateManualOrderStatus(uid,id,expected,next){
  const actor=await admin();validStatus(next);
  return runTransaction(db,async tx=>{
    if(auth.currentUser?.uid!==actor)throw Error('Administrator account changed.');
    const ref=doc(orders(uid),id),snapshot=await tx.get(ref);
    if(!snapshot.exists()||snapshot.data().uid!==uid)throw Error('Order not found.');
    if(snapshot.data().status!==expected)throw Error('Order status changed. Review the latest status.');
    if(expected!==next)tx.update(ref,{status:next,updatedAt:serverTimestamp()});
  });
}
