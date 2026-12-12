import {getProducts,escapeHTML,variantFor} from './common.js';
import {key,mutateItems} from './spark-cart-core.js';
import {ORDER_STATUSES,statusLabel,orderItems} from './manual-order-core.js';
import {watchManualOrders,saveManualOrder,newManualOrderId,removeCustomerBagLine,updateManualOrderStatus} from './manual-order-client.js';
const e=escapeHTML;
const statusOptions=selected=>ORDER_STATUSES.map(s=>'<option value="'+s+'" '+(s===selected?'selected':'')+'>'+e(statusLabel(s))+'</option>').join('');
const label=l=>l.name+' / '+l.color+' / '+l.size+' × '+l.quantity;
const options=(items,value,title)=>items.map(x=>'<option value="'+e(value(x))+'">'+e(title(x))+'</option>').join('');
export function mountManualOrders(root,uid,isActive){
  let closed=false,bag=null,products=null,draft=[],saving=false,attempt=null,mode=null,seq=0,orderRecords=[];
  const active=()=>!closed&&isActive();
  root.innerHTML='<div class="admin-manual-actions"><button type="button" class="button button-secondary" data-action="confirm" disabled>Confirm bag as order</button><button type="button" class="button" data-action="manual">Add order manually</button></div><p class="admin-manual-feedback" role="status"></p><div class="admin-manual-editor" hidden></div><h3>Order history</h3><p class="admin-manual-history-status" role="status">Loading orders…</p><div class="admin-manual-history"></div>';
  const $=s=>root.querySelector(s),editor=$('.admin-manual-editor'),feedback=$('.admin-manual-feedback'),history=$('.admin-manual-history'),historyStatus=$('.admin-manual-history-status');
  const say=(s,error=false)=>{if(active()){feedback.textContent=s;feedback.dataset.error=String(error);}};
  const busyState=()=>{if(!active())return;root.querySelectorAll('button,input,select').forEach(x=>x.disabled=saving);$('[data-action="confirm"]').disabled=saving||!bag?.items.length;};
  const stop=watchManualOrders(uid,records=>{
    if(!active())return;orderRecords=records;historyStatus.textContent=records.length?'Latest '+records.length+' orders':'No past orders.';
    history.innerHTML=records.map(o=>'<article class="admin-manual-record"><div><strong>'+e(statusLabel(o.status))+'</strong><small>'+e(o.createdAt?.toDate?.().toLocaleString()||'')+'</small><small>'+e(o.id)+'</small></div><ul>'+o.items.map(l=>'<li>'+e(label(l))+'</li>').join('')+'</ul><label class="field">Order status<select data-order="'+e(o.id)+'">'+statusOptions(o.status)+'</select></label><button class="button button-secondary" type="button" data-action="status" data-order="'+e(o.id)+'">Save status</button></article>').join('');
    busyState();
  },error=>{if(active()){history.replaceChildren();historyStatus.textContent='Order history unavailable ('+(error?.code||'invalid data')+'). Check Firestore rules.';}});
  function setBag(next){bag=next;busyState();}
  function clearEditor(){++seq;mode=null;draft=[];attempt=null;editor.hidden=true;editor.replaceChildren();}
  function renderDraft(){
    const target=$('[data-draft]');if(!target)return;
    target.innerHTML=draft.length?'<ul>'+draft.map((l,i)=>'<li>'+e(label(l))+(mode==='MANUAL'?' <button type="button" class="admin-text-button" data-action="draft-remove" data-index="'+i+'">Remove</button>':'')+'</li>').join('')+'</ul>':'<p>No products selected yet.</p>';
  }
  function fillVariants(){
    const p=products.get($('[name="product"]').value);
    $('[name="variant"]').innerHTML=options(p?.colorVariants||[],v=>v.id,v=>v.name);fillSizes();
  }
  function fillSizes(){
    const p=products.get($('[name="product"]').value),v=variantFor(p,$('[name="variant"]').value);
    $('[name="size"]').innerHTML=options(Object.keys(v?.stockBySize||{}),x=>x,x=>x);
  }
  async function open(kind){
    clearEditor();const generation=++seq;mode=kind;editor.hidden=false;editor.textContent='Loading catalogue…';say('');
    try{
      const list=await getProducts({refresh:true});
      if(!active()||generation!==seq)return;
      products=new Map(list.map(p=>[p.id,p]));if(!products.size)throw Error('Catalogue unavailable.');
      const selectedBag=bag;
      if(kind==='BAG'){
        if(!selectedBag?.items.length)throw Error('The customer bag is empty.');
        draft=orderItems(selectedBag.items,products);
        attempt={id:'bag-'+selectedBag.revision,revision:selectedBag.revision};
      }else attempt={id:newManualOrderId(),revision:null};
      editor.innerHTML='<h4>'+ (kind==='BAG'?'Confirm current bag':'Add order manually')+'</h4>'+
        (kind==='MANUAL'?'<div class="admin-order-fields"><label class="field">Product<select name="product">'+options(list.slice().sort((a,b)=>a.name.localeCompare(b.name)),p=>p.id,p=>p.name+' ('+p.id+')')+'</select></label><label class="field">Colour<select name="variant"></select></label><label class="field">Size<select name="size"></select></label><label class="field">Quantity<input name="quantity" type="number" min="1" max="99" step="1" value="1"></label><button type="button" class="button button-secondary" data-action="draft-add">Add product</button></div>':'<p>Review all products before confirming.</p>')+
        '<div data-draft></div><label class="field">Order status<select name="status">'+statusOptions('CONFIRMED')+'</select></label><label class="admin-order-checkbox"><input type="checkbox" name="remove" '+(kind==='BAG'?'checked':'')+'> Remove matching ordered quantities from customer bag</label><p class="admin-muted">Stock is not changed automatically. Verify stock and payment separately.</p><div class="admin-manual-actions"><button type="button" class="button" data-action="save">Save order</button><button type="button" class="button button-secondary" data-action="cancel">Cancel</button></div>';
      if(kind==='MANUAL')fillVariants();renderDraft();busyState();
    }catch(error){if(active()&&generation===seq){clearEditor();say(error.message||'Could not prepare order.',true);}}
  }
  async function perform(task){
    if(saving||!active())return;
    saving=true;busyState();say('Saving…');
    try{await task();}catch(error){say(error?.message||'Action failed.',true);}
    finally{saving=false;busyState();}
  }
  async function removeLine(lineKey){
    if(!bag||!active()||saving)return;
    const revision=bag.revision;
    if(!window.confirm('Remove this product option from the customer’s bag? Stock and past orders will not change.'))return;
    await perform(async()=>{await removeCustomerBagLine(uid,lineKey,revision);say('Product removed from customer bag.');});
  }
  function onClick(event){
    const button=event.target.closest('[data-action]');if(!button||!root.contains(button)||saving||!active())return;
    const action=button.dataset.action;
    if(action==='confirm'||action==='manual'){void open(action==='confirm'?'BAG':'MANUAL');return;}
    if(action==='cancel'){clearEditor();return;}
    if(action==='draft-remove'&&mode==='MANUAL'){draft.splice(Number(button.dataset.index),1);renderDraft();return;}
    if(action==='draft-remove')return;
    if(action==='draft-add'){
      try{
        const p=products.get($('[name="product"]').value),v=variantFor(p,$('[name="variant"]').value);
        const line={id:p?.id,variantId:v?.id,color:v?.name,size:$('[name="size"]').value,quantity:Number($('[name="quantity"]').value)};
        draft=orderItems(mutateItems(draft,'add',line),products);renderDraft();say('');
      }catch(error){say(error.message,true);}return;
    }
    if(action==='save'){
      if(!draft.length){say('Add at least one product.',true);return;}
      const remove=$('[name="remove"]').checked,status=$('[name="status"]').value;
      if(remove&&!bag){say('Wait for the live bag to load before removing products.',true);return;}
      const revision=mode==='BAG'?attempt.revision:(remove?bag.revision:null);
      const input={uid,source:mode,items:draft.map(l=>({...l})),status,remove,revision,id:attempt.id};
      if(!window.confirm('Save this confirmed order'+(remove?' and remove matching quantities from the bag':' without changing the bag')+'? Stock remains manual.'))return;
      void perform(async()=>{const result=await saveManualOrder(input);if(!active())return;clearEditor();say(result.existing?'This order was already saved.':'Order saved. Customer order history updated.');});return;
    }
    if(action==='status'){
      const order=orderRecords.find(o=>o.id===button.dataset.order);
      const select=button.parentElement.querySelector('select'),next=select?.value;
      if(!order||!next||next===order.status)return;
      if(!window.confirm('Update this order status? Stock will not change.'))return;
      void perform(async()=>{await updateManualOrderStatus(uid,order.id,order.status,next);say('Order status updated.');});
    }
  }
  function onChange(event){
    if(event.target.name==='product')fillVariants();
    if(event.target.name==='variant')fillSizes();
  }
  root.addEventListener('click',onClick);root.addEventListener('change',onChange);
  return {setBag,removeLine,dispose(){closed=true;++seq;stop();root.removeEventListener('click',onClick);root.removeEventListener('change',onChange);root.replaceChildren();}};
}
