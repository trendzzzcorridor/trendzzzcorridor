// Local UX throttle; Firebase remains the authoritative abuse protection.
export const VERIFICATION_COOLDOWN_MS=60000;
export const VERIFICATION_KEY_PREFIX='tzc-verification-cooldown-v1:';
export function createVerificationCooldown({storage=()=>globalThis.localStorage,now=()=>Date.now()}={}){
  const memory=new Map();
  const key=uid=>VERIFICATION_KEY_PREFIX+uid;
  function remaining(uid){
    if(!uid)return 0;
    let persisted=0;
    try{persisted=Number(storage().getItem(key(uid)))||0;}catch{}
    const expiry=Math.max(memory.get(uid)||0,Number.isFinite(persisted)?persisted:0);
    return Math.min(60,Math.max(0,Math.ceil((expiry-now())/1000)));
  }
  function start(uid){
    if(!uid)return;
    const expiry=now()+VERIFICATION_COOLDOWN_MS;
    memory.set(uid,expiry);
    try{storage().setItem(key(uid),String(expiry));}catch{}
  }
  return {remaining,start};
}
export const verificationCooldown=createVerificationCooldown();
export async function sendWithCooldown(user,send,cooldown=verificationCooldown){
  if(!user?.uid)throw Error('Please sign in.');
  if(cooldown.remaining(user.uid)>0){
    const error=new Error('Please wait before resending the verification email.');
    error.code='auth/too-many-requests';throw error;
  }
  // Start before sending to discourage concurrent clicks across browser tabs.
  // Extend the timer from completion on success or a Firebase throttle.
  cooldown.start(user.uid);
  try{await send(user);cooldown.start(user.uid);}
  catch(error){if(error?.code==='auth/too-many-requests')cooldown.start(user.uid);throw error;}
}
