import {auth} from './firebase.js';
import {watchCarts} from './order-client.js';
import {BUSINESS_WHATSAPP} from './spark-cart-core.js';
import {escapeHTML,getProducts,formatPrice,variantFor,pricingFor} from './common.js';
import {getFirestore,doc,getDocFromServer,collection,getCountFromServer} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
const db=getFirestore(auth.app),$=id=>document.getElementById(id),e=escapeHTML;
let stop=null,epoch=0,refresh=0,customerCount=null,cartCount=null;
function metrics(){
  $('dashboard-overview').innerHTML=[['Registered customer profiles',customerCount??'—'],['Active shopping bags (up to 200)',cartCount??'—']].map(([name,n])=>'<div class="admin-metric"><p>'+e(name)+'</p><strong>'+e(n)+'</strong></div>').join('');
}
function contact(phone){
  let n=String(phone||'').replace(/[+\s()-]/g,'');if(/^[6-9]\d{9}$/.test(n))n='91'+n;
  return /^[1-9]\d{7,14}$/.test(n)?'<a class="button button-secondary" target="_blank" rel="noopener noreferrer" href="https://wa.me/'+n+'">WhatsApp customer</a>':'';
}
function itemTable(items,products){
  return '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Product</th><th>Colour</th><th>Size</th><th>Qty</th><th>Catalogue price estimate</th></tr></thead><tbody>'+items.map(l=>{
    const p=products.get(l.id),v=variantFor(p,l.variantId),price=v?.name===l.color?pricingFor(p,v.id):null;
    return '<tr><td>'+e(p?.name||l.id)+'<br><small>'+e(l.id)+'</small></td><td>'+e(l.color)+'</td><td>'+e(l.size)+'</td><td>'+e(l.quantity)+'</td><td>'+(price?e(formatPrice(price.price)):'Verify manually')+'</td></tr>';
  }).join('')+'</tbody></table></div>';
}
export function stopAdminOrders(){
  ++epoch;++refresh;stop?.();stop=null;customerCount=null;cartCount=null;
  $('admin-cart-list').textContent='Loading carts…';$('dashboard-overview').replaceChildren();
}
export function startAdminOrders(){
  stopAdminOrders();const token=epoch,uid=auth.currentUser?.uid;
  const alive=()=>token===epoch&&auth.currentUser?.uid===uid;
  $('business-whatsapp').textContent='+'+BUSINESS_WHATSAPP;
  stop=watchCarts(async(carts,invalid)=>{
    const seq=++refresh;if(!alive())return;
    cartCount=carts.length;metrics();
    try{
      const [catalogue,profiles]=await Promise.all([
        getProducts().catch(()=>[]),
        Promise.all(carts.map(c=>getDocFromServer(doc(db,'customers',c.uid)).then(s=>s.exists()?s.data():null).catch(()=>null)))
      ]);
      if(!alive()||seq!==refresh)return;
      const products=new Map(catalogue.map(p=>[p.id,p]));
      const root=$('admin-cart-list'),opened=new Set([...root.querySelectorAll('details[open]')].map(d=>d.dataset.uid));
      root.innerHTML=(invalid?'<p class="admin-muted">Some malformed shopping bags could not be displayed.</p>':'')+(carts.length?carts.map((c,i)=>{
        const p=profiles[i]||{},date=c.updatedAt?.toDate?.();
        return '<details class="admin-order-card" data-uid="'+e(c.uid)+'" '+(opened.has(c.uid)?'open':'')+'><summary>'+e(p.name||'Customer '+c.uid)+' · '+e(c.itemCount)+' pieces</summary><p>'+e(p.email||'Profile unavailable')+' · '+e(p.phone||'')+'</p><p>Last updated: '+e(date?date.toLocaleString():'—')+'</p>'+itemTable(c.items,products)+contact(p.phone)+'<p class="admin-muted">Customer request only. Verify prices and stock before confirming.</p></details>';
      }).join(''):'<p>No active shopping bags.</p>');
    }catch{if(alive()&&seq===refresh)$('admin-cart-list').textContent='Unable to display carts. Refresh and try again.';}
  },()=>{if(alive()){++refresh;cartCount=null;metrics();$('admin-cart-list').textContent='Carts unavailable. Check the Spark cart Firestore rules.';}});
  getCountFromServer(collection(db,'customers')).then(s=>{if(alive()){customerCount=s.data().count;metrics();}}).catch(()=>{});
}
