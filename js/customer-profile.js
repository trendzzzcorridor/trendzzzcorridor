// Shared registration/profile validation. The phone is a contact number, not an OTP credential.
export function validateProfile(name, phone) {
  const cleanName=String(name ?? '').trim();
  const raw=String(phone ?? '').trim();
  const cleanPhone=raw.replace(/[\s()-]/g,'');
  if(cleanName.length<2||cleanName.length>80)throw new Error('Enter your full name (2–80 characters).');
  if(raw.length>20||!/^\+?[0-9][0-9\s()-]*$/.test(raw)||!/^\+?[0-9]{8,15}$/.test(cleanPhone))throw new Error('Enter a valid mobile number, with country code if needed.');
  return {name:cleanName,phone:cleanPhone};
}
export function profileComplete(profile,user) {
  if(!profile||!user?.email||profile.uid!==user.uid||profile.email!==user.email)return false;
  try{validateProfile(profile.name,profile.phone);return true;}catch{return false;}
}
// Prevent a return parameter from navigating away from the storefront.
export function safeAccountReturn(value){
  if(typeof value!=='string')return null;
  const path=value.split('?')[0];
  if(!['index.html','product.html','product-details.html','cart.html','tshirt.html','shirts.html','bottom-wear.html','winter-wear.html'].includes(path))return null;
  if(/[\\\u0000-\u0020\u007f#]/.test(value))return null;
  return value;
}
