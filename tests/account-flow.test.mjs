import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../js/account.js',import.meta.url),'utf8');
test('successful registration returns to login with credentials held only in form fields',()=>{
 const start=source.indexOf('await emailRegister(name,email,password,phone);');
 const end=source.indexOf('}catch(error)',start);
 const flow=source.slice(start,end);
 assert.match(flow,/await logout\(\);await renderUser\(null\);registerForm\.reset\(\);selectTab\(0\)/);
 assert.match(flow,/loginForm\.elements\.email\.value=email/);
 assert.match(flow,/loginForm\.elements\.password\.value=password/);
 assert.match(flow,/Account successfully created!/);
 assert.doesNotMatch(flow,/localStorage|sessionStorage|clipboard|emailLogin\(/);
});
test('explicit login redirects only a verified customer with a complete profile to home',()=>{
 assert.match(source,/renderUser\(result\.user,\{redirectHome:true,complete:true\}\)/);
 assert.match(source,/if\(redirectHome&&user\.emailVerified&&profileComplete\(profile,user\)\)\{\s*location\.replace\('index\.html'\);return;/);
 assert.match(source,/onAuthStateChanged\(auth,user=>\{if\(!busy\)void renderUser\(user,\{redirect:true\}\);\}\)/);
});
