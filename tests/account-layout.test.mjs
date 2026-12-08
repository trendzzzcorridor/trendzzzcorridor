import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const html=await readFile(new URL('../my-account.html',import.meta.url),'utf8');
const js=await readFile(new URL('../js/account.js',import.meta.url),'utf8');
test('account order history precedes the profile and links directly to the bag with the shared cart style',()=>{
 assert.ok(html.indexOf('id="orders-heading"')<html.indexOf('id="profile-greeting"'));
 assert.match(html,/href="css\/cart\.css"/);
 assert.match(html,/<a class="cart-primary account-bag-link" href="cart\.html">Your Bag<\/a>/);
 assert.match(html,/id="customer-orders"><p>No past orders\.<\/p>/);
 assert.doesNotMatch(js,/Online order history is not enabled yet|Orders are confirmed on WhatsApp/);
 assert.equal((js.match(/customer-orders'\)\.textContent='No past orders\.'/g)||[]).length,2);
});
test('verification recovery stays available before the profile editor',()=>{
 assert.ok(html.indexOf('id="account-verification"')<html.indexOf('id="edit-profile"'));
 assert.ok(html.indexOf('id="profile-greeting"')<html.indexOf('id="edit-profile"'));
 assert.match(html,/id="send-verification"/);
 assert.match(html,/id="continue-shopping"/);
});
