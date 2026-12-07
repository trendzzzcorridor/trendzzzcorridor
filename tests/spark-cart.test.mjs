import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeItems,decodeItems,mutateItems,whatsappUrl,BUSINESS_WHATSAPP} from '../js/spark-cart-core.js';
const a={id:'tshirt1',variantId:'colour-1',size:'L',quantity:2,color:'Black'};
const b={id:'shirt2',variantId:'colour-2',size:'M',quantity:1,color:'Blue'};
test('new active cart round-trip stores no price or personal data',()=>{
 const encoded=encodeItems([{...a,price:500,email:'test@example.com'},b]);
 assert.deepEqual(decodeItems(encoded),[a,b]);
 assert.ok(!JSON.stringify(encoded).includes('test@example.com'));
});
test('quantity changes merge, remove and reject invalid or duplicate options',()=>{
 assert.deepEqual(mutateItems([a],'add',{...a,quantity:1}),[{...a,quantity:3}]);
 assert.deepEqual(mutateItems([a,b],'set',{...b,quantity:4}),[a,{...b,quantity:4}]);
 assert.deepEqual(mutateItems([a,b],'remove',a),[b]);
 assert.throws(()=>mutateItems([a],'add',{...a,quantity:99}));
 assert.throws(()=>encodeItems([a,{...a,quantity:3}]));
 assert.throws(()=>encodeItems([{...a,quantity:0}]));
 assert.throws(()=>encodeItems([{...a,color:'Bad|Colour'}]));
});
test('WhatsApp uses business number and product details but no monetary values',()=>{
 const url=new URL(whatsappUrl([{...a,name:'Oversized Tee',unitPaise:98765,linePaise:197530},{...b,name:'Blue Shirt'}]));
 assert.equal(url.hostname,'wa.me');
 assert.equal(url.pathname,'/'+BUSINESS_WHATSAPP);
 assert.equal(BUSINESS_WHATSAPP,'919657866233');
 const message=url.searchParams.get('text');
 for(const part of ['Oversized Tee','tshirt1','Colour: Black','Size: L','Quantity: 2','Blue Shirt','Total pieces: 3'])assert.ok(message.includes(part));
 assert.ok(!/98765|197530|₹|Subtotal|Unit price|Product total/.test(message));
 assert.throws(()=>whatsappUrl([]));
});
