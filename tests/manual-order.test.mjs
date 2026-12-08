import test from 'node:test';
import assert from 'node:assert/strict';
import {orderItems,encodeOrderItems,decodeOrderItems,removeConfirmedItems,removeBagLine,validStatus} from '../js/manual-order-core.js';
const a={id:'tshirt1',variantId:'colour-1',color:'Black',size:'L',quantity:4};
const b={id:'shirt2',variantId:'colour-2',color:'White',size:'M',quantity:1};
const catalogue=new Map([['tshirt1',{name:'Black Tee',colorVariants:[{id:'colour-1',name:'Black',stockBySize:{L:4}}]}],['shirt2',{name:'White Shirt',colorVariants:[{id:'colour-2',name:'White',stockBySize:{M:1}}]}]]);
test('manual history snapshots product names and validates the selection',()=>{
 const ordered=orderItems([a,b],catalogue);
 assert.deepEqual(decodeOrderItems(encodeOrderItems(ordered)),ordered);
 assert.throws(()=>orderItems([{...a,size:'XL'}],catalogue));
 assert.throws(()=>encodeOrderItems([]));
 assert.throws(()=>validStatus('UNKNOWN'));
});
test('confirmed quantities are removed but unrelated bag items remain',()=>{
 assert.deepEqual(removeConfirmedItems([a,b],[{...a,quantity:2}]),[{...a,quantity:2},b]);
 assert.deepEqual(removeConfirmedItems([a,b],[{...a,quantity:5}]),[b]);
 assert.deepEqual(removeConfirmedItems([a,b],[{...a,color:'Blue'}]),[a,b]);
 assert.deepEqual(removeBagLine([a,b],'tshirt1|colour-1|L'),[b]);
 assert.throws(()=>removeBagLine([a,b],'not-found'));
});
