import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanLines,mutateLines,quoteLine,totalPaise,stockEffect,stockChange,lineKey,whatsappMessage,whatsappNumber,cleanAddress} from '../functions/order-core.js';
const p={id:'tshirt1',name:'HORSE',catalogueStatus:'ACTIVE',inventorySchemaVersion:1,pricingSchemaVersion:1,sizes:['L'],colorVariants:[{id:'colour-1',name:'BLACK',price:539,originalPrice:599,discountPercent:10,stockBySize:{L:3}}]};
const l={id:p.id,variantId:'colour-1',color:'BLACK',size:'L',quantity:2};
const m=()=>new Map();
test('cart adds, edits, removes, rejects duplicates and invalid quantities',()=>{
 assert.equal(mutateLines([],'add',l).length,1);
 assert.equal(mutateLines([l],'add',{...l,quantity:1})[0].quantity,3);
 assert.equal(mutateLines([l],'set',{...l,quantity:1})[0].quantity,1);
 assert.deepEqual(mutateLines([l],'remove',l),[]);
 assert.throws(()=>cleanLines([l,l]));assert.throws(()=>cleanLines([{...l,quantity:-1}]));
});
test('server quote ignores client amount, validates colour and stock',()=>{
 const q=quoteLine([p],{...l,unitPaise:1},m(),m(),m());assert.equal(q.unitPaise,53900);assert.equal(totalPaise([q]),107800);
 assert.throws(()=>quoteLine([p],{...l,color:'RED'},m(),m(),m()));
 assert.throws(()=>quoteLine([p],{...l,quantity:4},m(),m(),m()));
 assert.throws(()=>quoteLine([p],l,new Map([[p.id,{status:'SOLD_OUT'}]]),m(),m()));
});
test('confirm deducts once, cancel restores once, shipment does not deduct',()=>{
 const pending={status:'PENDING',stockState:'NONE'},confirmed={status:'CONFIRMED',stockState:'DEDUCTED'};
 assert.equal(stockEffect(pending,'CONFIRMED'),-1);assert.equal(stockEffect(pending,'CANCELLED'),0);
 const deducted=stockChange([p],l,m(),m(),m(),-1,'a');assert.equal(deducted.data.remainingQuantity,1);
 const records=new Map([[lineKey(l),deducted.data]]);
 assert.throws(()=>stockChange([p],l,m(),m(),records,-1,'b'));
 assert.equal(stockEffect(confirmed,'CANCELLED'),1);assert.equal(stockChange([p],l,m(),m(),records,1,'b').data.remainingQuantity,3);
 assert.throws(()=>stockEffect(confirmed,'CONFIRMED'));assert.throws(()=>stockEffect({status:'CANCELLED',stockState:'RESTORED'},'CANCELLED'));
 assert.equal(stockEffect({status:'PACKED',stockState:'DEDUCTED'},'SHIPPED'),0);
 assert.throws(()=>stockEffect({status:'SHIPPED',stockState:'DEDUCTED'},'CANCELLED'));
});
test('restoration fails closed for missing or stale stock records',()=>{
 assert.throws(()=>stockChange([p],l,m(),m(),m(),1,'b'));
 const d=stockChange([p],l,m(),m(),m(),-1,'a');
 assert.throws(()=>stockChange([{...p,colorVariants:[{...p.colorVariants[0],stockBySize:{L:2}}]}],l,m(),m(),new Map([[lineKey(l),d.data]]),1,'b'));
});
test('WhatsApp has product, colour, size, quantity and no amounts',()=>{
 const msg=whatsappMessage({orderId:'TZC-DEV-123',customer:{name:'Test'},items:[{...l,name:'HORSE',unitPaise:53900,linePaise:107800}],subtotalPaise:107800});
 for(const term of ['HORSE','BLACK','Size: L','Quantity: 2','TZC-DEV-123','Total pieces: 2'])assert.ok(msg.includes(term));
 assert.ok(!/539|1078|₹|Amount:|Product total/i.test(msg));
 assert.equal(whatsappNumber('+91 98765 43210'),'919876543210');
 assert.throws(()=>whatsappNumber(''));
});
test('India address validation',()=>{
 const a={street:'House 1 Test Street',city:'Pune',state:'Maharashtra',landmark:'',pin:'411001'};
 assert.equal(cleanAddress(a).country,'India');assert.throws(()=>cleanAddress({...a,pin:'000000'}));
});
