import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const account=await readFile(new URL('../js/account.js',import.meta.url),'utf8');
const common=await readFile(new URL('../js/common.js',import.meta.url),'utf8');
test('order history uses the existing product URL helper for each stored product and colour',()=>{
 assert.match(account,/import \{productURL\} from '\.\/common\.js'/);
 assert.match(account,/link\.href=productURL\(\{id:l\.id,selectedVariantId:l\.variantId\}\)/);
 const helper=common.match(/export const productURL = (.+);/)[1];
 const productURL=new Function('return ('+helper+')')();
 assert.equal(productURL({id:'tshirt1',selectedVariantId:'colour-2'}),'product-details.html?id=tshirt1&colour=colour-2');
 assert.equal(productURL({id:'shirt2',selectedVariantId:'colour-1'}),'product-details.html?id=shirt2&colour=colour-1');
 assert.match(account,/item\.append\(link\);list\.append\(item\)/);
});
