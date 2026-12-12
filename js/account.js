import { auth, emailLogin, emailRegister, logout, loadProfile, saveProfile, authMessage, sendCustomerVerification } from './firebase.js';
import { validateProfile, profileComplete, safeAccountReturn } from './customer-profile.js';
import {watchManualOrders} from './manual-order-client.js';
import {statusLabel} from './manual-order-core.js';
import {productURL} from './common.js';
import { verificationCooldown, VERIFICATION_KEY_PREFIX } from './verification-cooldown.js';
import { onAuthStateChanged, reload } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';

const $=id=>document.getElementById(id);
const profileForm=$('profile-form'),loginForm=$('login-form'),registerForm=$('register-form');
const tabs=[...document.querySelectorAll('[data-account-tab]')];
const params=new URLSearchParams(location.search);
const returnTo=safeAccountReturn(params.get('return'));
let activeUser=null,customerProfile=null,busy=false,renderEpoch=0,loaded=false,stopHistory=null,historyEpoch=0;
const say=(id,message='',error=false)=>{const node=$(id);node.textContent=message;node.dataset.error=String(error);};
function syncResendButton(){
  const button=$('send-verification');
  const seconds=activeUser&&!activeUser.emailVerified?verificationCooldown.remaining(activeUser.uid):0;
  const label=seconds>0?'Resend verification email in '+seconds+'s':'Resend verification email';
  if(button.textContent!==label)button.textContent=label;
  button.disabled=busy||!loaded||!activeUser||activeUser.emailVerified||seconds>0;
}
const syncProfileActions=()=>{
  ['edit-profile','check-verification'].forEach(id=>$(id).disabled=busy||!loaded);
  syncResendButton();
};
// Derive countdown from the stored expiry, not a decrementing counter.
let verificationTimer;
function startVerificationClock(){
  if(!verificationTimer)verificationTimer=setInterval(syncResendButton,250);
  syncResendButton();
}
window.addEventListener('storage',event=>{if(event.key===null||event.key.startsWith(VERIFICATION_KEY_PREFIX))syncResendButton();});
document.addEventListener('visibilitychange',syncResendButton);
window.addEventListener('pagehide',()=>{clearInterval(verificationTimer);verificationTimer=undefined;});
window.addEventListener('pageshow',startVerificationClock);
startVerificationClock();
const clearProfileFeedback=()=>['profile-view-feedback','profile-feedback','verification-feedback','check-verification-feedback','sign-out-feedback'].forEach(id=>say(id));
function selectTab(index){
  tabs.forEach((tab,i)=>{
    const selected=i===index;tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;
    $(tab.getAttribute('aria-controls')).hidden=!selected;
  });
}
tabs.forEach((tab,index)=>{
  tab.addEventListener('click',()=>{if(!busy)selectTab(index);});
  tab.addEventListener('keydown',event=>{
    if(busy||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();
    const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
    selectTab(next);tabs[next].focus();
  });
});
if(params.get('mode')==='register')selectTab(1);
function updateView(){
  $('profile-name').textContent=customerProfile?.name||activeUser?.displayName||'Not entered';
  $('profile-email').textContent=activeUser?.email||'Not entered';
  $('profile-phone').textContent=customerProfile?.phone||'Not entered';
  $('profile-greeting').textContent=customerProfile?.name?'Hello, '+customerProfile.name.split(' ')[0]+'.':'Your profile';
  $('account-verification').hidden=Boolean(activeUser?.emailVerified);
  $('continue-shopping').hidden=!(returnTo&&loaded&&profileComplete(customerProfile,activeUser)&&activeUser.emailVerified);
  if(returnTo)$('continue-shopping').href=returnTo;
  syncResendButton();
}
function editProfile(prefill){
  if(!activeUser||!loaded)return;
  profileForm.elements.email.value=activeUser.email||'';
  profileForm.elements.name.value=prefill?.name||customerProfile?.name||activeUser.displayName||'';
  profileForm.elements.phone.value=prefill?.phone||customerProfile?.phone||'';
  $('profile-view').hidden=true;profileForm.hidden=false;say('profile-feedback');say('profile-view-feedback');
}
function viewProfile(){
  profileForm.hidden=true;$('profile-view').hidden=false;profileForm.reset();say('profile-feedback');updateView();
}
async function renderUser(user,{redirect=false,redirectHome=false,complete=false}={}){
  const token=++renderEpoch;
  ++historyEpoch;stopHistory?.();stopHistory=null;$('customer-orders').textContent='No past orders.';
  activeUser=user;customerProfile=null;loaded=false;clearProfileFeedback();
  profileForm.hidden=true;$('profile-view').hidden=false;profileForm.reset();
  // During an explicit login, keep the login panel visible until verification and profile checks finish.
  $('account-auth').hidden=Boolean(user)&&!redirectHome;$('account-profile').hidden=!user||redirectHome;
  $('continue-shopping').hidden=true;
  syncProfileActions();
  if(!user)return;
  $('profile-name').textContent='Loading…';$('profile-email').textContent=user.email||'Not entered';$('profile-phone').textContent='Loading…';
  $('profile-greeting').textContent='Your profile';$('account-verification').hidden=Boolean(user.emailVerified);
  try{
    if(!user.emailVerified)await reload(user);
    const profile=await loadProfile(user);
    if(token!==renderEpoch||auth.currentUser?.uid!==user.uid)return;
    customerProfile=profile;loaded=true;
    if(redirectHome&&user.emailVerified&&profileComplete(profile,user)){
      location.replace('index.html');return;
    }
    // Legacy incomplete profiles and unverified accounts retain the recovery tools.
    $('account-auth').hidden=true;$('account-profile').hidden=false;updateView();
    if(user.emailVerified)startHistory(user);
    if(!profileComplete(profile,user)){
      if(complete||params.has('complete')){editProfile();say('profile-feedback','Please enter your full name and mobile number.');}
      else say('profile-view-feedback','Select Edit profile to complete your details.');
    }else if(!user.emailVerified&&redirectHome){
      say('check-verification-feedback','Please verify your email before shopping. Check your inbox or resend the verification email.');
    }else if(redirect&&returnTo&&user.emailVerified){location.replace(returnTo);}
  }catch(error){
    if(token!==renderEpoch||auth.currentUser?.uid!==user.uid)return;
    $('account-auth').hidden=true;$('account-profile').hidden=false;
    $('profile-name').textContent='Unavailable';$('profile-phone').textContent='Unavailable';
    say('profile-view-feedback','Could not load your profile. Please refresh and try again.',true);
  }finally{if(token===renderEpoch)syncProfileActions();}
}
onAuthStateChanged(auth,user=>{if(!busy)void renderUser(user,{redirect:true});});
function validForm(form,id){
  const invalid=[...form.elements].find(field=>field.willValidate&&!field.validity.valid);
  if(!invalid)return true;
  const label=invalid.closest('label')?.textContent?.trim()||'Field';
  say(id,label+': '+invalid.validationMessage,true);invalid.focus();return false;
}
async function run(id,task){
  if(busy)return;
  busy=true;++renderEpoch;
  // Disable submit and action buttons while a request is in flight.
  const buttons=[...document.querySelectorAll('.account-panel button')],before=buttons.map(b=>b.disabled);
  buttons.forEach(b=>b.disabled=true);say(id,'Please wait…');
  try{await task();}catch(error){say(id,authMessage(error,{verification:id==='verification-feedback'}),true);}
  finally{
    busy=false;buttons.forEach((b,i)=>b.disabled=before[i]);
    syncProfileActions();
    // Reconcile an unexpected sign-out or account switch during the request.
    if((auth.currentUser?.uid||null)!==(activeUser?.uid||null))void renderUser(auth.currentUser);
  }
}
loginForm.addEventListener('submit',event=>{
  event.preventDefault();if(busy||!validForm(loginForm,'login-feedback'))return;
  run('login-feedback',async()=>{
    const result=await emailLogin(loginForm.elements.email.value.trim(),loginForm.elements.password.value);
    loginForm.reset();say('login-feedback','Checking your account…');
    await renderUser(result.user,{redirectHome:true,complete:true});
    say('login-feedback');
  });
});
registerForm.addEventListener('submit',event=>{
  event.preventDefault();if(busy||!validForm(registerForm,'register-feedback'))return;
  run('register-feedback',async()=>{
    const name=registerForm.elements.name.value,phone=registerForm.elements.phone.value;
    validateProfile(name,phone);
    const email=registerForm.elements.email.value.trim(),password=registerForm.elements.password.value;
    try{
      await emailRegister(name,email,password,phone);
      // Transfer credentials into the login fields in this same document only.
      // No password persistence, clipboard access or automatic login.
      await logout();await renderUser(null);registerForm.reset();selectTab(0);
      loginForm.elements.email.value=email;
      loginForm.elements.password.value=password;
      say('register-feedback');
      say('login-feedback','Account successfully created! Check your email (including spam) for the verification link. After verifying, return to this tab and click Log in.');
    }catch(error){
      if(!auth.currentUser)throw error;
      // Auth and Firestore are not atomic. Keep the new account recoverable
      // instead of trying to create a duplicate if a later step fails.
      registerForm.elements.password.value='';say('register-feedback');
      await renderUser(auth.currentUser,{complete:error.registrationStage==='profile'});
      if(error.registrationStage==='profile'&&loaded){
        editProfile({name,phone});say('profile-feedback',error.message,true);
      }else if(error.registrationStage==='verification'){
        say('verification-feedback',error.message,true);
      }else{
        say('profile-view-feedback',error.registrationStage?error.message:'Your account was created. Please verify your email before shopping.',true);
      }
    }
  });
});
$('edit-profile').addEventListener('click',()=>{if(!busy)editProfile();});
$('cancel-profile').addEventListener('click',()=>{if(!busy)viewProfile();});
profileForm.addEventListener('submit',event=>{
  event.preventDefault();if(busy||!activeUser||!loaded||!validForm(profileForm,'profile-feedback'))return;
  run('profile-feedback',async()=>{
    const user=activeUser,clean=validateProfile(profileForm.elements.name.value,profileForm.elements.phone.value);
    await saveProfile(user,clean.name,clean.phone);
    if(auth.currentUser?.uid!==user.uid)return;
    customerProfile={...customerProfile,uid:user.uid,email:user.email,...clean};
    updateView();
    say('profile-feedback','Profile saved successfully.');
  });
});
$('check-verification').addEventListener('click',()=>run('check-verification-feedback',async()=>{
  if(!activeUser)return;
  await reload(activeUser);
  if(activeUser.emailVerified){
    if(profileComplete(customerProfile,activeUser)){location.replace('index.html');return;}
    $('account-verification').hidden=true;updateView();startHistory(activeUser);
    say('profile-view-feedback','Email verified successfully.');
    if(!profileForm.hidden)say('profile-feedback','Email verified successfully.');
  }else say('check-verification-feedback','Your email is not verified yet. Open the link in your inbox and try again.',true);
}));
$('send-verification').addEventListener('click',()=>{
  if(busy||!loaded||!activeUser||activeUser.emailVerified)return;
  if(verificationCooldown.remaining(activeUser.uid)>0){syncResendButton();return;}
  return run('verification-feedback',async()=>{
  if(!activeUser)return;
  if(!profileComplete(customerProfile,activeUser)){
    say('verification-feedback','Save your profile before requesting a verification email.',true);return;
  }
  try{
    await reload(activeUser);
    if(activeUser.emailVerified){updateView();say('profile-view-feedback','Email verified successfully.');return;}
    await sendCustomerVerification(activeUser);say('verification-feedback','Verification email sent. Please check your inbox.');
  }catch(error){
    // Reload itself can also be throttled. Keep the same friendly feedback.
    if(error?.code==='auth/too-many-requests'&&!verificationCooldown.remaining(activeUser.uid))verificationCooldown.start(activeUser.uid);
    throw error;
  }finally{syncResendButton();}
  });
});
$('sign-out').addEventListener('click',()=>run('sign-out-feedback',async()=>{
  await logout();await renderUser(null);loginForm.reset();registerForm.reset();selectTab(0);say('login-feedback','Signed out.');
}));

async function startHistory(user){
  ++historyEpoch;stopHistory?.();stopHistory=null;
  const token=historyEpoch,uid=user.uid,root=$('customer-orders');
  if(auth.currentUser?.uid!==uid)return;
  root.textContent='Loading order history…';
  try{await user.getIdToken();}catch{if(token===historyEpoch)root.textContent='Order history unavailable. Refresh to try again.';return;}
  if(token!==historyEpoch||auth.currentUser?.uid!==uid)return;
  stopHistory=watchManualOrders(uid,records=>{
    if(token!==historyEpoch||auth.currentUser?.uid!==uid)return;
    root.replaceChildren();
    if(!records.length){root.textContent='No past orders.';return;}
    for(const order of records){
      const card=document.createElement('article');card.className='account-manual-order';
      const heading=document.createElement('strong');heading.textContent=statusLabel(order.status);card.append(heading);
      const date=document.createElement('p');date.textContent=order.createdAt?.toDate?.().toLocaleDateString()||'';card.append(date);
      const list=document.createElement('ul');
      for(const l of order.items){
        const item=document.createElement('li'),link=document.createElement('a');
        link.className='account-order-product-link';
        link.href=productURL({id:l.id,selectedVariantId:l.variantId});
        link.textContent=l.name+' / '+l.color+' / '+l.size+' × '+l.quantity;
        item.append(link);list.append(item);
      }
      card.append(list);root.append(card);
    }
  },()=>{if(token===historyEpoch&&auth.currentUser?.uid===uid)root.textContent='Order history unavailable. Refresh to try again.';});
}
