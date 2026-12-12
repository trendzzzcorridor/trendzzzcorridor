import {auth} from './firebase.js';
import {watchCustomerCart,DEV_COLLECTIONS} from './order-client.js';
import {BUSINESS_WHATSAPP,key} from './spark-cart-core.js';
import {mountManualOrders} from './admin-manual-orders.js';
import {escapeHTML,getProducts,variantFor,imageURL} from './common.js';
import {getFirestore,collection,getDocsFromServer,getCountFromServer,query,where} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
const db=getFirestore(auth.app),$=id=>document.getElementById(id),e=escapeHTML;
let epoch=0,adminUid=null,profiles=[],customerCount=null,cartCount=null,loadSeq=0,cataloguePromise=null;
const listeners=new Map();
const alive=(token=epoch)=>token===epoch&&!!adminUid&&auth.currentUser?.uid===adminUid;
function metrics(){
  $('dashboard-overview').innerHTML=[['Registered customer profiles',customerCount??'—'],['Active bags at last refresh',cartCount??'—']].map(([name,n])=>'<div class="admin-metric"><p>'+e(name)+'</p><strong>'+e(n)+'</strong></div>').join('');
}
function stopOne(uid){
  const entry=listeners.get(uid);if(entry){listeners.delete(uid);entry.stop?.();entry.manual?.dispose();}
}
function stopAll(){for(const uid of [...listeners.keys()])stopOne(uid);}
function contact(phone){
  let n=String(phone||'').replace(/[+\s()-]/g,'');if(/^[6-9]\d{9}$/.test(n))n='91'+n;
  return /^[1-9]\d{7,14}$/.test(n)?'<a class="button button-secondary" target="_blank" rel="noopener noreferrer" href="https://wa.me/'+n+'">WhatsApp customer</a>':'';
}
function itemTable(items,products){
  return '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Product</th><th>Colour</th><th>Size</th><th>Qty</th><th>Action</th></tr></thead><tbody>'+items.map(l=>{
    const p=products.get(l.id),v=variantFor(p,l.variantId),img=imageURL(v?.image);
    return '<tr><td><div class="admin-bag-product">'+(img?'<img loading="lazy" alt="" src="'+e(img)+'">':'')+'<div><strong>'+e(p?.name||l.id)+'</strong><small>'+e(l.id)+'</small></div></div></td><td>'+e(l.color)+'</td><td>'+e(l.size)+'</td><td>'+e(l.quantity)+'</td><td><button type="button" class="admin-text-button" data-remove-line="'+e(key(l))+'">Remove</button></td></tr>';
  }).join('')+'</tbody></table></div>';
}
function startOne(card,profile){
  const uid=profile.uid,token=epoch;
  if(!alive(token)||!card.isConnected||!card.open||listeners.has(uid))return;
  const status=card.querySelector('.admin-bag-status'),items=card.querySelector('.admin-bag-items');
  const entry={stop:null,sequence:0};listeners.set(uid,entry);
  const current=()=>alive(token)&&listeners.get(uid)===entry&&card.open&&card.isConnected;
  entry.manual=mountManualOrders(card.querySelector('.admin-manual-orders'),uid,current);
  items.onclick=event=>{const button=event.target.closest('[data-remove-line]');if(button&&current())void entry.manual.removeLine(button.dataset.removeLine);};
  status.dataset.error='false';status.textContent='Connecting to live bag…';items.replaceChildren();
  const fail=error=>{
    if(!current())return;
    ++entry.sequence;entry.manual.setBag(null);items.replaceChildren();status.dataset.error='true';
    const code=error?.code||'invalid-data';
    status.textContent=code==='permission-denied'?'Bag access denied. Check the published devSparkCarts rules and administrator sign-in.':'Bag unavailable ('+code+'). Close and reopen this customer to retry.';
    console.warn('Customer bag listener failed:',code);
  };
  try{
    entry.stop=watchCustomerCart(uid,async bag=>{
      if(!current())return;const seq=++entry.sequence;entry.manual.setBag(bag);
      status.dataset.error='false';
      const date=bag.updatedAt?.toDate?.();
      status.textContent=bag.items.length?bag.itemCount+' pieces · '+bag.items.length+' options'+(date?' · Updated '+date.toLocaleString():''):'Bag is empty — no current items.';
      if(!bag.items.length){items.replaceChildren();return;}
      // Fetch catalogue once per admin refresh. Product IDs remain visible if unavailable.
      cataloguePromise ||= getProducts().then(list=>new Map(list.map(p=>[p.id,p]))).catch(()=>new Map());
      const products=await cataloguePromise;
      if(current()&&seq===entry.sequence)items.innerHTML=itemTable(bag.items,products);
    },fail);
  }catch(error){fail(error);}
}
function renderCustomers(){
  if(!alive())return;
  const root=$('admin-customers-list'),term=$('customer-search').value.trim().toLowerCase();
  const opened=new Set([...root.querySelectorAll('details[open]')].map(d=>d.dataset.uid));
  stopAll();root.replaceChildren();
  const matching=profiles.filter(p=>[p.name,p.email,p.phone].some(v=>String(v||'').toLowerCase().includes(term)));
  $('customer-list-status').textContent=matching.length+' of '+profiles.length+' customers';
  if(!matching.length){root.textContent=profiles.length?'No matching customers.':'No customer profiles yet.';return;}
  for(const p of matching){
    const card=document.createElement('details');card.className='admin-customer-card';card.dataset.uid=p.uid;
    card.innerHTML='<summary><span class="admin-customer-identity"><strong>'+e(p.name||'Unnamed customer')+'</strong><small>'+e(p.email||'—')+'</small></span><span class="admin-customer-phone">'+e(p.phone||'—')+'</span></summary><div class="admin-customer-body"><div class="admin-bag-heading"><h3>Current shopping bag</h3></div><p class="admin-bag-status" role="status">Open to load bag.</p><div class="admin-bag-items"></div>'+contact(p.phone)+'<div class="admin-manual-orders"></div></div>';
    card.open=opened.has(p.uid);root.append(card);
    card.addEventListener('toggle',()=>{if(!card.isConnected||!alive())return;if(card.open)startOne(card,p);else{stopOne(p.uid);card.querySelector('.admin-bag-items').replaceChildren();}});
    if(card.open)startOne(card,p);
  }
}
async function refreshCustomers(){
  if(!alive())return;
  const token=epoch,seq=++loadSeq,button=$('customer-refresh');
  button.disabled=true;$('customer-list-status').textContent='Loading customer profiles…';
  cataloguePromise=null;
  try{
    const snapshot=await getDocsFromServer(collection(db,'customers'));
    if(!alive(token)||seq!==loadSeq)return;
    profiles=snapshot.docs.map(d=>{const p=d.data();return {uid:d.id,name:p.name,email:p.email,phone:p.phone};}).sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
    customerCount=profiles.length;renderCustomers();metrics();
  }catch(error){
    if(alive(token)&&seq===loadSeq){stopAll();profiles=[];customerCount=null;$('admin-customers-list').textContent='Customer directory unavailable. Refresh or sign in again.';$('customer-list-status').textContent=error?.code||'Unable to load';metrics();}
  }finally{if(alive(token)&&seq===loadSeq)button.disabled=false;}
  // Aggregate only, no 200-cart cap, no download of all cart documents.
  try{
    const result=await getCountFromServer(query(collection(db,DEV_COLLECTIONS.carts),where('active','==',true)));
    if(alive(token)&&seq===loadSeq){cartCount=result.data().count;metrics();}
  }catch{if(alive(token)&&seq===loadSeq){cartCount=null;metrics();}}
}
export function stopAdminOrders(){
  ++epoch;++loadSeq;adminUid=null;stopAll();profiles=[];customerCount=null;cartCount=null;cataloguePromise=null;
  $('admin-customers-list').textContent='Loading customer profiles…';$('customer-list-status').textContent='';
  $('customer-search').value='';$('customer-refresh').disabled=false;$('dashboard-overview').replaceChildren();
}
export function startAdminOrders(){
  stopAdminOrders();adminUid=auth.currentUser?.uid||null;
  if(!alive())return;
  $('business-whatsapp').textContent='+'+BUSINESS_WHATSAPP;metrics();void refreshCustomers();
}
$('customer-search').addEventListener('input',()=>renderCustomers());
$('customer-refresh').addEventListener('click',()=>void refreshCustomers());
