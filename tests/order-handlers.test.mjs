import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const strip=s=>s.replace(/^import[^\n]*\n/gm,'').replace(/^export\s+/gm,'');
const source=(await Promise.all(['inventory.js','customer-profile.js','order-core.js','index.js'].map(async name=>strip(await readFile(new URL('../functions/'+name,import.meta.url),'utf8'))))).join('\n');

const clone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
const p={id:'tshirt1',name:'HORSE',catalogueStatus:'ACTIVE',inventorySchemaVersion:1,pricingSchemaVersion:1,sizes:['L'],colorVariants:[{id:'colour-1',name:'BLACK',price:539,originalPrice:599,discountPercent:10,stockBySize:{L:2}}]};
const line={id:p.id,variantId:'colour-1',color:'BLACK',size:'L',quantity:2};
const address={street:'House 1 Test Street',city:'Pune',state:'Maharashtra',pin:'411001',landmark:''};
const req=(uid,data,admin=false,verified=true)=>({auth:{uid,token:{email:uid+'@example.test',email_verified:verified,admin}},data});
function fixture(){
 const store=new Map();for(const uid of ['u1','u2'])store.set('customers/'+uid,{uid,email:uid+'@example.test',name:'Test '+uid,phone:'9876543210'});
 const ref=(col,id)=>({id,parent:{id:col},path:col+'/'+id,get:async()=>snap(col,id),set:async v=>store.set(col+'/'+id,clone(v))});
 const snap=(col,id)=>({id,ref:ref(col,id),exists:store.has(col+'/'+id),data:()=>clone(store.get(col+'/'+id))});
 let chain=Promise.resolve(),sequence=0;
 const db={collection:col=>({doc:id=>ref(col,id)}),runTransaction:fn=>{const run=chain.then(async()=>{
   const writes=[];const tx={get:async r=>{assert.equal(writes.length,0);return snap(r.parent.id,r.id);},getAll:async(...rs)=>{assert.equal(writes.length,0);return rs.map(r=>snap(r.parent.id,r.id));},set:(r,v)=>writes.push([r.path,clone(v)]),create:(r,v)=>{assert.ok(!store.has(r.path));writes.push([r.path,clone(v)]);}};
   const result=await fn(tx);for(const [k,v] of writes)store.set(k,v);return clone(result);
 });chain=run.catch(()=>{});return run;}};
 class HttpsError extends Error{constructor(code,message){super(message);this.code=code;}}
 const api=new Function('initializeApp','getFirestore','onCall','HttpsError','randomUUID','fetch','AbortSignal','console',source+'\nreturn {tzcDevMutateCart,tzcDevPlaceOrder,tzcDevOrderStatus,tzcDevCheckoutSettings};')(()=>{},()=>db,(_,handler)=>handler,HttpsError,()=>String(++sequence).padStart(36,'0'),async()=>({ok:true,json:async()=>[clone(p)]}),{timeout:()=>undefined},{error:()=>{}});
 return {store,api,add:uid=>api.tzcDevMutateCart(req(uid,{action:'add',line,revision:'empty'})),place:(uid,c)=>api.tzcDevPlaceOrder(req(uid,{revision:c.revision,prices:[{key:'tshirt1--colour-1--L',unitPaise:53900}],address})),change:(o,next,uid='admin',admin=true)=>api.tzcDevOrderStatus(req(uid,{id:o.id,next,expectedStatus:o.status,expectedUpdatedAt:o.updatedAt},admin)),configure:()=>api.tzcDevCheckoutSettings(req('admin',{whatsapp:'919876543210'},true))};
}
test('authorization and stale cart revisions',async()=>{
 const x=fixture();await assert.rejects(()=>x.api.tzcDevMutateCart(req('u1',{action:'add',line,revision:'empty'},false,false)),{code:'permission-denied'});
 await assert.rejects(()=>x.api.tzcDevCheckoutSettings(req('u1',{whatsapp:'919876543210'})),{code:'permission-denied'});
 const c=await x.add('u1');assert.equal(c.version,1);await assert.rejects(()=>x.add('u1'),{code:'aborted'});assert.equal(x.store.get('devCarts/u1').itemCount,2);
});
test('idempotent order submission and atomic bag clearing',async()=>{
 const x=fixture(),c=await x.add('u1');await assert.rejects(()=>x.place('u1',c));assert.equal(x.store.get('devCarts/u1').itemCount,2);await x.configure();
 await assert.rejects(()=>x.api.tzcDevPlaceOrder(req('u1',{revision:c.revision,prices:[{key:'tshirt1--colour-1--L',unitPaise:1}],address})));
 const [a,b]=await Promise.all([x.place('u1',c),x.place('u1',c)]);assert.equal(a.id,b.id);assert.equal(a.subtotalPaise,107800);assert.equal(a.status,'PENDING');assert.equal(x.store.get('devCarts/u1').itemCount,0);assert.equal(x.store.get('devCarts/u1').version,2);assert.equal([...x.store.keys()].filter(k=>k.startsWith('devOrders/')).length,1);assert.ok(!x.store.has('devSkuRemaining/tshirt1--colour-1--L'));
});
test('competing confirmations and one-time stock restoration',async()=>{
 const x=fixture();await x.configure();const a=await x.place('u1',await x.add('u1')),b=await x.place('u2',await x.add('u2'));await assert.rejects(()=>x.change(a,'CONFIRMED','u1',false),{code:'permission-denied'});
 const results=await Promise.allSettled([x.change(a,'CONFIRMED'),x.change(b,'CONFIRMED')]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const c=results.find(r=>r.status==='fulfilled').value,key='devSkuRemaining/tshirt1--colour-1--L';assert.equal(x.store.get(key).remainingQuantity,0);await x.change(c,'CONFIRMED');assert.equal(x.store.get(key).remainingQuantity,0);const cancelled=await x.change(c,'CANCELLED');assert.equal(cancelled.stockState,'RESTORED');assert.equal(x.store.get(key).remainingQuantity,2);await x.change(cancelled,'CANCELLED');assert.equal(x.store.get(key).remainingQuantity,2);assert.ok(!x.store.has('skuRemaining/tshirt1--colour-1--L'));
});
test('shipping and delivery never deduct again',async()=>{
 const x=fixture();await x.configure();const a=await x.place('u1',await x.add('u1'));const c=await x.change(a,'CONFIRMED'),packed=await x.change(c,'PACKED'),shipped=await x.change(packed,'SHIPPED');assert.equal(x.store.get('devSkuRemaining/tshirt1--colour-1--L').remainingQuantity,0);await assert.rejects(()=>x.change(shipped,'CANCELLED'));assert.equal((await x.change(shipped,'DELIVERED')).stockState,'DEDUCTED');
});
