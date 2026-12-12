// Trendzzz Corridor dedicated Firebase project (public web configuration).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, updateProfile, signOut } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { validateProfile } from './customer-profile.js';
import { sendWithCooldown } from './verification-cooldown.js';
import { getFirestore, doc, getDoc, setDoc } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyDlNUIDvsZKy8JO6PTPB-G00OksyaJLUPY',
  authDomain: 'trendzzz-corridor.firebaseapp.com',
  projectId: 'trendzzz-corridor',
  storageBucket: 'trendzzz-corridor.firebasestorage.app',
  messagingSenderId: '903235701175',
  appId: '1:903235701175:web:cbda381e7c048864e7c032',
  measurementId: 'G-5HQ9PDL828'
};
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
const db = getFirestore(app);
export const currentUser = () => auth.currentUser;
export const waitForAuth = () => new Promise(resolve => {
  const unsubscribe = onAuthStateChanged(auth, user => { unsubscribe(); resolve(user); }, () => resolve(null));
});
export const emailLogin = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const sendCustomerVerification = user => sendWithCooldown(user,sendEmailVerification);
export async function emailRegister(name, email, password, phone) {
  // Validate everything before creating the Auth user; persist the profile
  // before sending verification, so a normal signup already has a phone.
  const clean=validateProfile(name,phone);
  const result=await createUserWithEmailAndPassword(auth,email,password);
  try {
    await saveProfile(result.user,clean.name,clean.phone);
  } catch(error) {
    const failure=new Error('Account created, but your profile could not be saved. Please complete your profile and try again.');
    failure.registrationStage='profile';throw failure;
  }
  // The customer document is the source of truth; display name is optional.
  try { await updateProfile(result.user,{displayName:clean.name}); } catch(error) { console.warn('Display name update unavailable',error.code); }
  try { await sendCustomerVerification(result.user); }
  catch(error) {
    const failure=new Error(error?.code==='auth/too-many-requests' ? 'Please wait a while before resending the verification email.' : 'Your profile is saved, but the verification email could not be sent. Please use Resend verification email.');
    failure.registrationStage='verification';throw failure;
  }
  return result;
}
export const logout = () => signOut(auth);
export async function loadProfile(user) {
  if (!user) return null;
  const snapshot = await getDoc(doc(db, 'customers', user.uid));
  return snapshot.exists() ? snapshot.data() : null;
}
export async function saveProfile(user, name, phone) {
  if (!user) throw new Error('Please sign in.');
  const {name:cleanName,phone:cleanPhone}=validateProfile(name,phone);
  await setDoc(doc(db, 'customers', user.uid), {
    uid: user.uid, name: cleanName, email: user.email || '', phone: cleanPhone,
    phoneVerified: false, updatedAt: new Date().toISOString()
  }, { merge: true });
}
export function authMessage(error, { verification = false } = {}) {
  const code = error?.code || '';
  if (code === 'auth/too-many-requests') return verification ? 'Please wait a while before resending the verification email.' : 'Too many requests. Please wait a while before trying again.';
  if (code === 'auth/email-already-in-use') return 'This email already has an account. Please log in.';
  if (code === 'auth/weak-password') return 'Please use a stronger password.';
  if (code === 'auth/invalid-credential') return 'Email or password is incorrect.';
  if (code === 'permission-denied') return 'Your profile could not be saved. Please try again later.';
  return error?.message || 'Something went wrong. Please try again.';
}
