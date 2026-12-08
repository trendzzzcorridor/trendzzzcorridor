import {auth,waitForAuth} from './firebase.js';
import {onIdTokenChanged} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {getFirestore,doc,getDocFromServer,onSnapshot,collection,query,where,limit,runTransaction,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import {encodeItems,decodeItems,mutateItems,key} from './spark-cart-core.js';
import {variantFor,skuQuantity,pricingFor} from './inventory.js';
// Existing inventory collections stay unchanged. No old carts or orders are imported.
export const DEV_COLLECTIONS={inventory:'devInventory',availability:'devSkuAvailability',remaining:'devSkuRemaining',carts:'devSparkCarts'};
const db=getFirestore(auth.app);
let activeUid=null,cart=null,stop=null,epoch=0;
const blank=uid=>({uid,revision:'empty',version:0,items:[],itemCount:0});
const ref=uid=>doc(db,DEV_COLLECTIONS.carts,uid);
function unpack(snapshot,uid){
  if(!snapshot.exists())return blank(uid);
  const d=snapshot.data();
  if(d.uid!==uid||!Number.isSafeInteger(d.version)||d.version<1||typeof d.revision!=='string')throw Error('Invalid shopping bag.');
  const items=decodeItems(d.items);
  return {uid,revision:d.revision,version:d.version,items,itemCount:items.reduce((n,l)=>n+l.quantity,0),updatedAt:d.updatedAt};
}
function changed(){window.dispatchEvent(new CustomEvent('cart-updated'));}
function accept(record,uid){
  if(uid!==activeUid||auth.currentUser?.uid!==uid)return;
  if(cart&&record.version<cart.version)return;
  cart=record;changed();
}
onIdTokenChanged(auth,user=>{
  const uid=user?.emailVerified?user.uid:null;
  if(uid===activeUid&&stop)return;
  const token=++epoch;stop?.();stop=null;activeUid=uid;cart=null;changed();
  if(!uid)return;
  stop=onSnapshot(ref(uid),{includeMetadataChanges:true},s=>{
    if(token!==epoch||s.metadata.fromCache||s.metadata.hasPendingWrites)return;
    try{accept(unpack(s,uid),uid);}catch{cart=null;changed();}
  },()=>{if(token===epoch){stop=null;cart=null;changed();}});
});
export function accountCart(){return cart&&activeUid===auth.currentUser?.uid?cart:null;}
export function accountCartItems(){return (accountCart()?.items||[]).map(l=>({...l}));}
async function verifiedUser(){
  const user=await waitForAuth();
  if(!user)throw Error('Please log in.');
  if(!user.emailVerified)throw Error('Verify your email first.');
  const token=await user.getIdTokenResult();
  if(token.claims.email_verified!==true)await user.getIdToken(true);
  if(auth.currentUser?.uid!==user.uid)throw Error('Your account has changed. Please log in again.');
  return user;
}
export async function loadAccountCart(){
  const user=await verifiedUser(),uid=user.uid;
  const result=unpack(await getDocFromServer(ref(uid)),uid);
  if(auth.currentUser?.uid!==uid)throw Error('Your account has changed. Please log in again.');
  if(activeUid===uid)accept(result,uid);
  return accountCart()||result;
}
export async function changeAccountCart(action,line,revision){
  const user=await verifiedUser(),uid=user.uid;
  // Catalogue is a client-side availability check, not a stock reservation.
  const rows=action==='remove'?[]:await (await import('./common.js')).getProducts({refresh:true});
  const nextRevision=crypto.randomUUID();
  const result=await runTransaction(db,async tx=>{
    if(auth.currentUser?.uid!==uid)throw Error('Your account has changed.');
    const current=unpack(await tx.get(ref(uid)),uid);
    if(current.revision!==revision)throw Error('Your bag changed on another device. Refresh and try again.');
    const items=mutateItems(current.items,action,line);
    if(action!=='remove'){
      const selected=items.find(l=>key(l)===key(line)),p=rows.find(p=>p.id===selected?.id);
      const v=variantFor(p,selected?.variantId);
      if(!p?.inventoryVerified||!v||v.name!==selected.color||!pricingFor(p,v.id)||skuQuantity(p,v.id,selected.size)<selected.quantity)throw Error('Not enough stock for this option. Refresh and try again.');
    }
    const version=current.version+1;
    tx.set(ref(uid),{uid,revision:nextRevision,version,items:encodeItems(items),active:items.length>0,updatedAt:serverTimestamp()});
    return {uid,revision:nextRevision,version,items,itemCount:items.reduce((n,l)=>n+l.quantity,0)};
  });
  if(auth.currentUser?.uid!==uid)throw Error('Your account has changed. Please log in again.');
  if(activeUid===uid)accept(result,uid);
  return accountCart()||result;
}
export function watchCarts(onData,onError){
  // Active only, no historic cart or order collection access.
  const q=query(collection(db,DEV_COLLECTIONS.carts),where('active','==',true),limit(200));
  return onSnapshot(q,{includeMetadataChanges:true},s=>{
    if(s.metadata.fromCache||s.metadata.hasPendingWrites)return;
    const carts=[];let invalid=0;
    for(const d of s.docs){try{const c=unpack(d,d.id);if(c.items.length)carts.push(c);}catch{invalid++;}}
    carts.sort((a,b)=>(b.updatedAt?.toMillis?.()||0)-(a.updatedAt?.toMillis?.()||0));
    onData(carts,invalid);
  },onError);
}

// Admin reads one current bag only when its customer is expanded.
// Never treat a cached snapshot or a failed read as an empty bag.
export function watchCustomerCart(uid,onData,onError){
  return onSnapshot(ref(uid),{includeMetadataChanges:true},s=>{
    if(s.metadata.fromCache||s.metadata.hasPendingWrites)return;
    try{onData(unpack(s,uid));}catch(error){onError(error);}
  },onError);
}
