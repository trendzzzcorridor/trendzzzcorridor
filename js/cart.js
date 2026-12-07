import {requireCustomer} from './auth-gate.js';
import {getProducts,formatPrice,escapeHTML,setupImages,variantFor,skuQuantity,pricingFor,productURL,overrideKey} from './common.js';
import {auth,loadProfile} from './firebase.js';
import {accountCart,loadAccountCart,changeAccountCart,placeAccountOrder,orderWhatsApp} from './order-client.js';
const root=document.querySelector('#cart-content'),notice=document.querySelector('#cart-notice'),dialog=document.querySelector('#checkout-dialog'),content=document.querySelector('#checkout-content');
const e=escapeHTML,money=p=>formatPrice(p/100);
let cart=null,products=new Map(),busy=false,ready=false,checkout=null,completed=false,profile=null;
function say(message){notice.textContent=message;notice.hidden=!message;}
async function fresh(){
  const c=await loadAccountCart();
  const list=await getProducts({refresh:true});
  if(!list.length||list.some(p=>!p.inventoryVerified))throw Error('Availability could not be verified. Your bag is unchanged.');
  products=new Map(list.map(p=>[p.id,p]));cart=accountCart()||c;return cart;
}
function project(line){
  const p=products.get(line.id),v=variantFor(p,line.variantId);
  const valid=v&&v.name===line.color;
  const price=valid?pricingFor(p,v.id):null;
  const unitPaise=price?Math.round(price.price*100):0;
  const available=valid?skuQuantity(p,v.id,line.size):0;
  return {...line,name:p?.name||line.name||line.id,product:p,variant:valid?v:null,unitPaise,linePaise:unitPaise*line.quantity,available,ok:!!price&&available>=line.quantity};
}
function lines(){return (cart?.items||[]).map(project);}
function subtotal(ls){return ls.reduce((n,l)=>n+l.linePaise,0);}
function render(){
  const ls=lines();
  document.querySelector('#bag-item-count').textContent='('+ls.reduce((n,l)=>n+l.quantity,0)+')';
  if(!ls.length){root.innerHTML='<section class="cart-empty"><h2>Your bag is empty.</h2><a class="cart-primary" href="product.html">Explore the collection</a></section>';return;}
  root.innerHTML='<div class="cart-layout"><section class="cart-items" aria-label="Items in your bag">'+ls.map((l,i)=>{
    const link=l.product?productURL({...l.product,selectedVariantId:l.variantId}):'product.html';
    return '<article class="cart-item" data-index="'+i+'">'+(l.variant?'<a class="cart-item-image" href="'+e(link)+'"><img src="'+e(l.variant.image)+'" alt="'+e(l.name)+'"></a>':'')+'<div class="cart-item-detail"><h2>'+e(l.name)+'</h2><p class="cart-item-options">'+e(l.color)+' / '+e(l.size)+'</p><p>'+money(l.unitPaise)+' each</p><p>'+ (l.ok?'':'<strong>Only '+l.available+' available. Adjust or remove this item.</strong>')+'</p><div class="cart-item-bottom"><div class="cart-quantity"><button type="button" data-action="decrease" aria-label="Decrease quantity" '+(l.quantity<=1?'disabled':'')+'>−</button><input type="number" data-quantity min="1" max="'+Math.max(1,Math.min(99,l.available))+'" value="'+l.quantity+'" aria-label="Quantity"><button type="button" data-action="increase" aria-label="Increase quantity" '+(l.quantity>=Math.min(99,l.available)?'disabled':'')+'>+</button></div><button type="button" class="cart-remove" data-action="remove">Remove</button></div></div><p class="cart-line-total">'+money(l.linePaise)+'</p></article>';
  }).join('')+'</section><aside class="cart-summary"><h2>Order summary</h2><dl class="cart-totals"><div><dt>Subtotal</dt><dd>'+money(subtotal(ls))+'</dd></div><div><dt>Delivery</dt><dd>To be confirmed</dd></div></dl><p class="cart-summary-note">No payment is taken now. Confirm your order and delivery charges with us on WhatsApp.</p><button type="button" id="open-checkout" class="cart-primary" '+(ls.every(l=>l.ok)?'':'disabled')+'>Proceed to checkout</button></aside></div>';
  setupImages(root);
}
async function mutate(action,index,quantity){
  if(busy||!cart)return;
  const line=cart.items[index];if(!line)return;
  busy=true;root.setAttribute('aria-busy','true');
  try{cart=await changeAccountCart(action,{id:line.id,variantId:line.variantId,color:line.color,size:line.size,quantity:action==='remove'?line.quantity:quantity},cart.revision);say('');}
  catch(error){say(error.message||'Unable to update your bag. Refresh and try again.');try{await fresh();}catch{}}
  finally{busy=false;root.removeAttribute('aria-busy');render();}
}
root.addEventListener('click',event=>{
  if(busy)return;
  if(event.target.closest('#open-checkout')){void openCheckout();return;}
  const b=event.target.closest('[data-action]');if(!b)return;
  const i=Number(b.closest('[data-index]').dataset.index),line=cart.items[i];if(!line)return;
  void mutate(b.dataset.action==='remove'?'remove':'set',i,line.quantity+(b.dataset.action==='increase'?1:-1));
});
root.addEventListener('change',event=>{if(!event.target.matches('[data-quantity]'))return;const i=Number(event.target.closest('[data-index]').dataset.index),n=Number(event.target.value);if(!Number.isInteger(n)||n<1||n>99){render();say('Choose a whole quantity between 1 and 99.');return;}void mutate('set',i,n);});
function showCheckout(ls){
  checkout={revision:cart.revision,prices:ls.map(l=>({key:overrideKey(l.id,l.variantId,l.size),unitPaise:l.unitPaise}))};completed=false;
  content.innerHTML='<h2 id="checkout-title">Checkout</h2><p>'+e(profile.name)+'<br>'+e(profile.email)+'<br>'+e(profile.phone)+'</p><ul class="cart-dialog-list">'+ls.map(l=>'<li><span>'+e(l.name)+'<small>'+e(l.color)+' / '+e(l.size)+' · Quantity '+l.quantity+'</small></span><span>'+money(l.linePaise)+'</span></li>').join('')+'</ul><div class="cart-dialog-total"><span>Product total</span><span>'+money(subtotal(ls))+'</span></div><p>Delivery charges and payment will be confirmed with our team.</p><form id="place-order-form" class="checkout-fields"><h3>Delivery address</h3><label>House / street<input name="street" required minlength="5" maxlength="200" autocomplete="street-address"></label><label>Landmark (optional)<input name="landmark" maxlength="100"></label><label>City<input name="city" required maxlength="80" minlength="2" autocomplete="address-level2"></label><label>State<input name="state" required maxlength="80" minlength="2" autocomplete="address-level1"></label><label>PIN code<input name="pin" required pattern="[1-9][0-9]{5}" inputmode="numeric" autocomplete="postal-code"></label><p>Country: India</p><p>Your order request and contact details will be saved for our team. WhatsApp will open with your product selection. No payment is collected now.</p><button class="cart-primary" type="submit">Place order</button><p id="place-order-feedback" role="status" aria-live="polite"></p></form>';
  if(!dialog.open)dialog.showModal();
}
async function openCheckout(){
  if(busy)return;busy=true;
  try{
    if(!await requireCustomer())return;
    await fresh();render();const ls=lines();
    if(!ls.length||!ls.every(l=>l.ok))throw Error('Review the available options in your bag first.');
    profile=await loadProfile(auth.currentUser);
    if(!profile)throw Error('Complete your profile first.');
    showCheckout(ls);say('');
  }catch(error){say(error.message||'Could not open checkout.');}finally{busy=false;}
}
content.addEventListener('submit',async event=>{
  if(!event.target.matches('#place-order-form'))return;event.preventDefault();
  if(busy||completed||!checkout||!event.target.reportValidity())return;
  const form=event.target,feedback=form.querySelector('#place-order-feedback'),button=form.querySelector('button[type=submit]');
  const attempt=checkout;busy=true;button.disabled=true;feedback.textContent='Saving your order…';
  try{
    const address=Object.fromEntries(new FormData(form));
    const order=await placeAccountOrder(attempt.revision,attempt.prices,address);
    completed=true;checkout=null;
    const url=orderWhatsApp(order);
    content.innerHTML='<h2 id="checkout-title">Order request received</h2><p>'+e(order.orderId)+'</p><p>Your request is saved. Tap Send in WhatsApp to contact us. No stock is reserved until confirmation.</p><a class="cart-primary" href="'+e(url)+'" target="_blank" rel="noopener noreferrer">Continue on WhatsApp</a><p><a href="my-account.html">View order history</a></p>';
    // Persisted request first. Same-window navigation avoids popup blockers; history retains the link.
    location.assign(url);
  }catch(error){feedback.textContent=(error.message||'Could not save order.')+' If the response was interrupted, retry this same request or check My account before ordering again.';}
  finally{busy=false;button.disabled=false;if(completed){cart=accountCart()||cart;render();}}
});
dialog.querySelector('[data-close-checkout]').addEventListener('click',()=>{if(!busy)dialog.close();});
dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
window.addEventListener('cart-updated',()=>{if(!ready||busy)return;const next=accountCart();if(!next){cart=null;render();return;}cart=next;render();if(dialog.open&&!completed&&checkout&&checkout.revision!==cart.revision){dialog.close();checkout=null;say('Your bag changed. Please review it again.');}});
(async()=>{
  try{if(!await requireCustomer()){root.textContent='Log in to view your shopping bag.';return;}await fresh();ready=true;render();if(new URLSearchParams(location.search).get('checkout')==='1'&&cart.items.length)await openCheckout();}
  catch(error){root.textContent='Could not load your account bag. Please refresh and try again.';say(error.message||'Order service unavailable.');}
})();
