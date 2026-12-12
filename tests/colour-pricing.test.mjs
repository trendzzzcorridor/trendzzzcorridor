import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeInventoryProduct,displayProducts,pricingFor,skuLineAmount,maxDiscount} from '../js/inventory.js';
const p={id:'tshirt1',inventorySchemaVersion:1,pricingSchemaVersion:1,price:539,originalPrice:599,discountPercent:10,sizes:['M'],colorVariants:[
{id:'colour-1',name:'RED',image:'images/red.jpeg',stockBySize:{M:2},price:539,originalPrice:599,discountPercent:10},
{id:'colour-2',name:'BLACK',image:'images/black.jpeg',stockBySize:{M:3},price:649,originalPrice:799,discountPercent:15},
{id:'colour-3',name:'OFFWHITE',image:'images/offwhite.jpeg',stockBySize:{M:1},price:599,originalPrice:null,discountPercent:0}]};
const normal=product=>normalizeInventoryProduct(product,'AVAILABLE',new Map(),true);
const copy=product=>JSON.parse(JSON.stringify(product));
test('colour cards and product selection use independent prices and manual discount',()=>{
 const n=normal(p);const c=displayProducts([n],'COLOUR_VARIANTS');
 assert.deepEqual(c.map(v=>[v.price,v.originalPrice,v.discountPercent]),[[539,599,10],[649,799,15],[599,null,0]]);
 assert.deepEqual(pricingFor(n,'BLACK'),{price:649,originalPrice:799,discountPercent:15});
 assert.equal(pricingFor(n,'colour-3').originalPrice,null);
 assert.equal(displayProducts([n],'GROUPED_PRODUCTS')[0].price,539);
});
test('cart totals use selected colour, not master price or badge',()=>{
 const n=normal(p);assert.equal(skuLineAmount(n,{variantId:'colour-2',color:'BLACK',quantity:2}),1298);
 assert.equal(skuLineAmount(n,{variantId:'colour-1',color:'RED',quantity:1}),539);
});
test('overstated, missing or invalid V6 price fails closed',()=>{
 for(const patch of [{discountPercent:20},{price:undefined},{originalPrice:500},{discountPercent:1.5}]){const x=copy(p);Object.assign(x.colorVariants[1],patch);assert.equal(normal(x),null);}
});
test('legacy catalogues continue to load before sheet publish',()=>{
 const x=copy(p);delete x.pricingSchemaVersion;for(const v of x.colorVariants){delete v.price;delete v.originalPrice;delete v.discountPercent;}
 assert.equal(pricingFor(normal(x),'BLACK').price,539);assert.equal(maxDiscount(539,599),10);
});
