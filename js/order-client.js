import {auth,waitForAuth} from './firebase.js';
import {onIdTokenChanged} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {getFirestore,doc,getDocFromServer,onSnapshot,collection,query,where,limit,orderBy} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import {getFunctions,httpsCallable} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js';
export const DEV_COLLECTIONS={inventory:'devInventory',availability:'devSkuAvailability',remaining:'devSkuRemaining',carts:'devCarts',orders:'devOrders',settings:'devStoreConfig'};
const db=getFirestore(auth.app),functions=getFunctions(auth.app,'us-central1');
let activeUid=null,cart=null,stop=null,epoch=0;
const blank=uid=>({uid,revision:'empty',version:0,items:[],itemCount:0,subtotalPaise:0});
function changed(){window.dispatchEvent(new CustomEvent('cart-updated'));}
function accept(record,uid){if(uid!==activeUid||auth.currentUser?.uid!==uid)return;const next=record||blank(uid);if(cart&&Number(next.version||0)<Number(cart.version||0))return;cart=next;changed();}
onIdTokenChanged(auth,user=>{
  if(user?.uid===activeUid&&user?.emailVerified)return;
  const token=++epoch;stop?.();stop=null;activeUid=user?.emailVerified?user.uid:null;cart=null;changed();
  if(!activeUid)return;const uid=activeUid;
  stop=onSnapshot(doc(db,DEV_COLLECTIONS.carts,uid),{includeMetadataChanges:true},s=>{
    if(token===epoch&&!s.metadata.fromCache)accept(s.exists()?s.data():blank(uid),uid);
  },()=>{if(token===epoch){cart=null;changed();}});
});
export function accountCart(){return cart&&activeUid===auth.currentUser?.uid?cart:null;}
export function accountCartItems(){return (accountCart()?.items||[]).map(l=>({...l}));}
export async function loadAccountCart(){
  const user=await waitForAuth();if(!user)throw Error('Please log in.');
  if(!user.emailVerified)throw Error('Verify your email first.');
  await user.getIdToken(true);
  const s=await getDocFromServer(doc(db,DEV_COLLECTIONS.carts,user.uid));
  if(auth.currentUser?.uid!==user.uid)throw Error('Your account has changed. Please log in again.');
  const result=s.exists()?s.data():blank(user.uid);
  // Auth listener normally ran already; server read is authoritative.
  if(activeUid===user.uid)accept(result,user.uid);
  return accountCart()||result;
}
async function call(name,payload){
  const user=auth.currentUser;if(!user)throw Error('Please log in.');
  const uid=user.uid;await user.getIdToken(true);
  const result=(await httpsCallable(functions,name)(payload)).data;
  if(auth.currentUser?.uid!==uid)throw Error('Your account has changed. Please log in again.');
  return result;
}
export async function changeAccountCart(action,line,revision){
  const uid=auth.currentUser?.uid;
  const result=await call('tzcDevMutateCart',{action,line,revision});
  if(uid)accept(result,uid);
  return accountCart()||result;
}
export async function placeAccountOrder(revision,prices,address){
  return call('tzcDevPlaceOrder',{revision,prices,address});
}
export const changeOrderStatus=(order,next)=>call('tzcDevOrderStatus',{id:order.id,next,expectedStatus:order.status,expectedUpdatedAt:order.updatedAt});
export const saveCheckoutNumber=whatsapp=>call('tzcDevCheckoutSettings',{whatsapp});
export function watchOrders(uid,onData,onError){
  const q=uid?query(collection(db,DEV_COLLECTIONS.orders),where('uid','==',uid)):query(collection(db,DEV_COLLECTIONS.orders),orderBy('createdAt','desc'),limit(200));
  return onSnapshot(q,{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)onData(s.docs.map(d=>d.data()).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)));},onError);
}
export function watchCarts(onData,onError){
  return onSnapshot(query(collection(db,DEV_COLLECTIONS.carts),orderBy('updatedAt','desc'),limit(200)),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)onData(s.docs.map(d=>d.data()).filter(c=>c.itemCount>0));},onError);
}
export async function loadCheckoutNumber(){const s=await getDocFromServer(doc(db,DEV_COLLECTIONS.settings,'checkout'));return s.exists()?s.data().whatsapp:'';}
export function orderWhatsApp(order){
  if(!/^[1-9]\d{7,14}$/.test(order.whatsapp||''))throw Error('Business WhatsApp is not configured.');
  const message=['Hello Trendzzz Corridor,','I would like to confirm my order.','Order ID: '+order.orderId,...order.items.map((l,i)=>['Product '+(i+1)+': '+l.name,'Colour: '+l.color,'Size: '+l.size,'Quantity: '+l.quantity].join('\n')),'Total pieces: '+order.items.reduce((n,l)=>n+l.quantity,0),'Name: '+order.customer.name,'Please confirm my order and delivery charges.'].join('\n\n');
  return 'https://wa.me/'+order.whatsapp+'?text='+encodeURIComponent(message);
}
export function contactWhatsApp(phone,orderId){
  let n=String(phone||'').replace(/[+\s()-]/g,'');if(/^[6-9]\d{9}$/.test(n))n='91'+n;
  return /^[1-9]\d{7,14}$/.test(n)?'https://wa.me/'+n+'?text='+encodeURIComponent(orderId?'Hello, this is Trendzzz Corridor regarding order '+orderId+'.':'Hello, this is Trendzzz Corridor.'):null;
}
export const statusLabel=status=>({PENDING:'Pending confirmation',CONFIRMED:'Confirmed',AWAITING_PAYMENT:'Awaiting payment',PAID:'Payment received',PACKED:'Packed',SHIPPED:'Shipped',DELIVERED:'Delivered',CANCELLED:'Cancelled'})[status]||status;
export function availableActions(order){return ({PENDING:['CONFIRMED','CANCELLED'],CONFIRMED:['AWAITING_PAYMENT','PAID','PACKED','CANCELLED'],AWAITING_PAYMENT:['PAID','PACKED','CANCELLED'],PAID:['PACKED','CANCELLED'],PACKED:['SHIPPED','CANCELLED'],SHIPPED:['DELIVERED'],DELIVERED:[],CANCELLED:[]})[order.status]||[];}
