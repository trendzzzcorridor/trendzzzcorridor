import test from 'node:test';
import assert from 'node:assert/strict';
import {createVerificationCooldown,sendWithCooldown} from '../js/verification-cooldown.js';
const fixture=()=>{
 let t=100000;const map=new Map();
 const storage=()=>({getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value)});
 const create=()=>createVerificationCooldown({storage,now:()=>t});
 return {cooldown:create(),create,advance:ms=>{t+=ms}};
};
test('countdown is 60s then 59s, and expires at 60 seconds',()=>{
 const {cooldown,advance}=fixture();cooldown.start('u1');
 assert.equal(cooldown.remaining('u1'),60);advance(1000);assert.equal(cooldown.remaining('u1'),59);
 advance(58999);assert.equal(cooldown.remaining('u1'),1);advance(1);assert.equal(cooldown.remaining('u1'),0);
});
test('same account retains cooldown on reload and across tabs; different account unaffected',()=>{
 const {cooldown,create,advance}=fixture();cooldown.start('u1');advance(10000);
 assert.equal(create().remaining('u1'),50);assert.equal(create().remaining('u2'),0);
});
test('storage denied still protects current page',()=>{
 const c=createVerificationCooldown({storage:()=>{throw Error('blocked')},now:()=>100000});
 c.start('u1');assert.equal(c.remaining('u1'),60);
});
test('initial send and resend share cooldown, repeated requests do not call Firebase',async()=>{
 const {cooldown,advance}=fixture();let calls=0;const send=async()=>{calls++};
 await sendWithCooldown({uid:'u1'},send,cooldown);
 await assert.rejects(()=>sendWithCooldown({uid:'u1'},send,cooldown),{code:'auth/too-many-requests'});
 assert.equal(calls,1);advance(60000);await sendWithCooldown({uid:'u1'},send,cooldown);assert.equal(calls,2);
});
test('Firebase rate limit restarts countdown from response',async()=>{
 const {cooldown,advance}=fixture();
 await assert.rejects(()=>sendWithCooldown({uid:'u1'},async()=>{advance(3000);throw Object.assign(Error('limited'),{code:'auth/too-many-requests'})},cooldown),{code:'auth/too-many-requests'});
 assert.equal(cooldown.remaining('u1'),60);
});
test('slow successful send restarts timer from completion',async()=>{
 const {cooldown,advance}=fixture();await sendWithCooldown({uid:'u1'},async()=>advance(5000),cooldown);
 assert.equal(cooldown.remaining('u1'),60);
});
