import {auth} from './firebase.js';
import {watchOrders,watchCarts,changeOrderStatus,saveCheckoutNumber,loadCheckoutNumber,statusLabel,availableActions,contactWhatsApp} from './order-client.js';
import {escapeHTML,formatPrice,getProducts} from './common.js';
import {getFirestore,collection,getCountFromServer} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
const $=id=>document.getElementById(id),e=escapeHTML,money=n=>formatPrice(n/100);
let stops=[],orders=[],carts=[],active=false,epoch=0,customerCount=null,inventoryRefresh=()=>{},working=new Set(),ordersLoaded=false,cartsLoaded=false;
const contact=(phone,id)=>{const url=contactWhatsApp(phone,id);return url?'<a class="button button-secondary" target="_blank" rel="noopener noreferrer" href="'+e(url)+'">WhatsApp customer</a>':'';};
function itemTable(items){return '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Product</th><th>Colour</th><th>Size</th><th>Qty</th><th>Unit price</th><th>Total</th></tr></thead><tbody>'+items.map(l=>'<tr><td>'+e(l.name)+'</td><td>'+e(l.color)+'</td><td>'+e(l.size)+'</td><td>'+l.quantity+'</td><td>'+money(l.unitPaise)+'</td><td>'+money(l.linePaise)+'</td></tr>').join('')+'</tbody></table></div>';}
function metrics(){
 const counts=[['Registered customer profiles',customerCount??'—'],['Active bags (recent 200)',cartsLoaded?carts.length:'—'],['New requests',ordersLoaded?orders.filter(o=>o.status==='PENDING').length:'—'],['Confirmed / packing',ordersLoaded?orders.filter(o=>['CONFIRMED','PAID','PACKED'].includes(o.status)).length:'—'],['Pending payment',ordersLoaded?orders.filter(o=>o.stockState==='DEDUCTED'&&o.paymentStatus==='UNPAID'&&!['DELIVERED','CANCELLED'].includes(o.status)).length:'—'],['Delivered',ordersLoaded?orders.filter(o=>o.status==='DELIVERED').length:'—']];
 $('dashboard-overview').innerHTML=counts.map(([name,n])=>'<div class="admin-metric"><p>'+e(name)+'</p><strong>'+n+'</strong></div>').join('')+'<p class="admin-muted">Order counts use the latest 200 requests. Registered profiles are shared with the current Firebase project.</p>';
}
function renderCarts(){
 if(!cartsLoaded)return;
 $('admin-cart-list').innerHTML=carts.length?carts.map(c=>'<details class="admin-order-card"><summary>'+e(c.customer.name)+' · '+c.itemCount+' pieces · '+money(c.subtotalPaise)+'</summary><p>'+e(c.customer.email)+' · '+e(c.customer.phone)+'</p><p>Last saved: '+e(c.updatedAt)+'</p>'+itemTable(c.items)+'<p class="admin-muted">Prices are last saved cart estimates, not a confirmed order.</p></details>').join(''):'No active shopping bags.';
 metrics();
}
function renderOrders(){
 if(!ordersLoaded)return;
 const root=$('admin-order-list'),opened=new Set([...root.querySelectorAll('details[open]')].map(d=>d.dataset.id)),filter=$('admin-order-filter').value;
 const rows=orders.filter(o=>filter==='ALL'||o.status===filter);
 root.innerHTML=rows.length?rows.map(o=>'<details class="admin-order-card" data-id="'+e(o.id)+'" '+(opened.has(o.id)?'open':'')+'><summary>'+e(o.orderId)+' · '+e(o.customer.name)+' · '+e(statusLabel(o.status))+' · '+money(o.subtotalPaise)+'</summary><p>'+e(o.customer.email)+' · '+e(o.customer.phone)+'</p><p>'+e([o.address.street,o.address.landmark,o.address.city,o.address.state,o.address.pin,o.address.country].filter(Boolean).join(', '))+'</p>'+itemTable(o.items)+'<p>Product total: '+money(o.subtotalPaise)+' · Payment: '+e(o.paymentStatus)+' · Stock: '+e(o.stockState)+'</p><p>Created: '+e(o.createdAt)+'</p>'+contact(o.customer.phone,o.orderId)+'<div class="admin-order-actions">'+availableActions(o).map(action=>'<button class="button button-secondary" data-next="'+action+'" '+(working.has(o.id)?'disabled':'')+'>'+e(action==='CONFIRMED'?'Confirm & deduct stock':action==='CANCELLED'?'Cancel order':statusLabel(action))+'</button>').join('')+'</div><p class="admin-order-feedback" role="status"></p><details><summary>Order activity</summary>'+o.events.map(x=>'<p>'+e(statusLabel(x.status))+' · '+e(x.at)+'</p>').join('')+'</details></details>').join(''):'No orders for this filter.';
 metrics();
}
$('admin-order-filter').addEventListener('change',renderOrders);
$('admin-order-list').addEventListener('click',async event=>{
 const button=event.target.closest('[data-next]');if(!button||!active)return;
 const panel=button.closest('[data-id]'),order=orders.find(o=>o.id===panel.dataset.id),next=button.dataset.next;if(!order||working.has(order.id))return;
 const prompt=next==='CONFIRMED'?'Confirm this request and deduct the listed stock?':next==='CANCELLED'?'Cancel this request? Confirmed stock will be restored once. Any received payment requires a manual refund.':'Change order to '+statusLabel(next)+'?';
 if(!window.confirm(prompt))return;
 working.add(order.id);panel.querySelectorAll('button').forEach(b=>b.disabled=true);const token=epoch;
 try{await changeOrderStatus(order,next);if(active&&epoch===token)await inventoryRefresh();}
 catch(error){if(active&&epoch===token){const message=panel.querySelector('.admin-order-feedback');if(message?.isConnected)message.textContent=error.message;else window.alert(error.message);}}
 finally{working.delete(order.id);if(panel.isConnected)panel.querySelectorAll('button').forEach(b=>b.disabled=false);}
});
$('checkout-settings').addEventListener('submit',async event=>{
 event.preventDefault();if(!active)return;
 const form=event.currentTarget,b=form.querySelector('button'),msg=$('checkout-settings-feedback');b.disabled=true;
 try{const r=await saveCheckoutNumber(form.elements.whatsapp.value);form.elements.whatsapp.value='+'+r.whatsapp;msg.textContent='WhatsApp number saved.';}
 catch(error){msg.textContent=error.message||'Could not save number.';}finally{b.disabled=false;}
});
export function stopAdminOrders(){++epoch;active=false;stops.forEach(fn=>fn());stops=[];orders=[];carts=[];ordersLoaded=false;cartsLoaded=false;customerCount=null;working.clear();$('admin-order-list').textContent='Loading orders…';$('admin-cart-list').textContent='Loading carts…';$('dashboard-overview').replaceChildren();$('checkout-settings').reset();$('checkout-settings-feedback').textContent='';}
export function startAdminOrders(refreshInventory){
 stopAdminOrders();active=true;inventoryRefresh=refreshInventory;const token=epoch;
 const alive=()=>active&&token===epoch;
 stops.push(watchOrders(null,list=>{if(alive()){orders=list;ordersLoaded=true;renderOrders();}},()=>{if(alive())$('admin-order-list').textContent='Orders unavailable. Check deployment and Firestore rules.';}));
 stops.push(watchCarts(list=>{if(alive()){carts=list;cartsLoaded=true;renderCarts();}},()=>{if(alive())$('admin-cart-list').textContent='Carts unavailable. Check Firestore rules.';}));
 loadCheckoutNumber().then(n=>{if(alive())$('checkout-settings').elements.whatsapp.value=n?'+'+n:'';}).catch(()=>{if(alive())$('checkout-settings-feedback').textContent='Settings unavailable. Check rules.';});
 getCountFromServer(collection(getFirestore(auth.app),'customers')).then(s=>{if(alive()){customerCount=s.data().count;metrics();}}).catch(()=>{});
}
