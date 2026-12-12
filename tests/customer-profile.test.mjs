import test from 'node:test';
import assert from 'node:assert/strict';
import { validateProfile,profileComplete,safeAccountReturn } from '../js/customer-profile.js';
test('registration requires a valid name and mobile number',()=>{
 assert.deepEqual(validateProfile(' Asha Sharma ','+91 98765 43210'),{name:'Asha Sharma',phone:'+919876543210'});
 assert.throws(()=>validateProfile('Asha',''));
 assert.throws(()=>validateProfile('Asha','123-----'));
 assert.throws(()=>validateProfile('Asha','1234567890123456'));
 assert.throws(()=>validateProfile(' ','9876543210'));
});
test('legacy profile without mobile cannot pass shopping gate',()=>{
 const u={uid:'u1',email:'customer@example.com'};
 const p={uid:u.uid,email:u.email,name:'Asha',phone:'9876543210'};
 assert.equal(profileComplete(p,u),true);
 assert.equal(profileComplete({...p,phone:''},u),false);
 assert.equal(profileComplete({...p,email:'other@example.com'},u),false);
 assert.equal(profileComplete({...p,uid:'other'},u),false);
});
test('return links are limited to storefront pages',()=>{
 assert.equal(safeAccountReturn('product-details.html?id=tshirt1&colour=colour-2'),'product-details.html?id=tshirt1&colour=colour-2');
 assert.equal(safeAccountReturn('cart.html?checkout=1'),'cart.html?checkout=1');
 for(const v of ['//example.com','https://example.com','admin-dashboard.html','javascript:alert(1)','../cart.html','cart.html\\@evil.com',null])assert.equal(safeAccountReturn(v),null);
});
