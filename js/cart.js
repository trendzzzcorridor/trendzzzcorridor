import {requireCustomer} from './auth-gate.js';
import {getProducts,formatPrice,escapeHTML,setupImages,variantFor,skuQuantity,pricingFor,productURL} from './common.js';
import {accountCart,loadAccountCart,changeAccountCart} from './order-client.js';
import {whatsappUrl} from './spark-cart-core.js';
const root=document.querySelector('#cart-content'),notice=document.querySelector('#cart-notice');
const e=escapeHTML,money=p=>formatPrice(p/100);
let cart=null,products=new Map(),busy=false,ready=false;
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
  }).join('')+'</section><aside class="cart-summary"><h2>Order summary</h2><dl class="cart-totals"><div><dt>Subtotal</dt><dd>'+money(subtotal(ls))+'</dd></div><div><dt>Delivery</dt><dd>To be confirmed</dd></div></dl><p class="cart-summary-note">No payment is taken now. Your bag is an enquiry, not a stock reservation. Confirm availability, final price and delivery on WhatsApp.</p><button type="button" id="open-checkout" class="cart-primary" '+(ls.every(l=>l.ok)?'':'disabled')+'>Place order on WhatsApp</button></aside></div>';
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
async function openCheckout(){
  if(busy||!cart)return;
  const revision=cart.revision;busy=true;root.setAttribute('aria-busy','true');
  try{
    if(!await requireCustomer())return;
    await fresh();render();
    if(cart.revision!==revision)throw Error('Your bag changed. Review it before placing the order.');
    const ls=lines();
    if(!ls.length||!ls.every(l=>l.ok))throw Error('Review the available options in your bag first.');
    const url=whatsappUrl(ls);
    // Keep the current bag so the customer and admin can still see it.
    // Opening WhatsApp is not confirmation that the customer sent the message.
    say('WhatsApp will open. Tap Send to contact our team. Your bag is unchanged.');
    location.assign(url);
  }catch(error){say(error.message||'Could not open WhatsApp.');}
  finally{busy=false;root.removeAttribute('aria-busy');render();}
}
window.addEventListener('cart-updated',()=>{
  if(!ready||busy)return;
  const next=accountCart();cart=next;
  if(!next){root.textContent='Your shopping bag is unavailable. Sign in or refresh.';return;}
  render();
});
(async()=>{
  try{if(!await requireCustomer()){root.textContent='Log in to view your shopping bag.';return;}await fresh();ready=true;render();if(new URLSearchParams(location.search).get('checkout')==='1')document.querySelector('#open-checkout')?.focus();}
  catch(error){root.textContent='Could not load your account bag. Please refresh and try again.';say(error.message||'Shopping bag unavailable.');}
})();
