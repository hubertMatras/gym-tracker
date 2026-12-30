/* Signing in and out with Firebase Auth. Screens use these functions, never the Firebase SDK directly.

   Only email + password is switched on. To add Google later:
     1. Enable Google in Firebase console > Authentication > Sign-in method.
     2. Export GoogleAuthProvider and signInWithPopup from firebase.js.
     3. Add a 'google' case to signIn() below and a button on the sign-in screen (features/account.js). */

import { auth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut, EmailAuthProvider, reauthenticateWithCredential, deleteUser, BACKEND_LABEL } from './firebase.js';

export { BACKEND_LABEL };

/** Run fn(user) now and whenever the signed-in user changes (null = signed out). Firebase remembers the
    sign-in on this device, so it also works offline after the first sign-in. */
export const watchUser = fn => onAuthStateChanged(auth, fn);

/** Sign in. method: 'password' (credentials: { email, password }). */
export function signIn(method, credentials) {
  switch (method) {
    case 'password': return signInWithEmailAndPassword(auth, credentials.email.trim(), credentials.password);
    default: return Promise.reject(Object.assign(new Error(`Unknown sign-in method: ${method}`), { code: 'app/unknown-method' }));
  }
}

export const signUp = (email, password) => createUserWithEmailAndPassword(auth, email.trim(), password);

/** Email a password reset link. Firebase does not say whether the address has an account (so nobody can
    find out who uses the app); the screen says "if an account exists". */
export const resetPassword = email => sendPasswordResetEmail(auth, email.trim());

export const signOutUser = () => signOut(auth);

/** Check the password again. Firebase requires a recent sign-in before an account can be deleted. */
export const confirmPassword = password => reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, password));

/** Delete the login itself. Delete the account's data first: afterwards the rules no longer allow it. */
export const deleteLogin = () => deleteUser(auth.currentUser);

/** Firebase error -> message for the user. */
const MESSAGES = {
  'auth/invalid-credential': 'Email or password is incorrect.',
  'auth/invalid-login-credentials': 'Email or password is incorrect.',
  'auth/wrong-password': 'Email or password is incorrect.',
  'auth/user-not-found': 'Email or password is incorrect.',
  'auth/invalid-email': "That email address doesn't look right.",
  'auth/missing-email': 'Enter your email address.',
  'auth/missing-password': 'Enter your password.',
  'auth/weak-password': 'Choose a password of at least 6 characters.',
  'auth/email-already-in-use': 'There is already an account with this email. Sign in instead, or reset your password.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again, or reset your password.',
  'auth/network-request-failed': 'No internet connection. Connect and try again.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/operation-not-allowed': 'Email sign-in is not switched on for this app (Firebase console > Authentication).',
  'auth/unauthorized-domain': 'This website is not allowed to sign in (add it under Firebase console > Authentication > Settings > Authorised domains).',
  'auth/internal-error': 'Something went wrong on the server. Try again in a moment.',
};
export function friendlyError(err) {
  if (err && err.code === 'auth/password-does-not-meet-requirements') return 'That password is too weak. ' + (err.message.match(/\[(.*)\]/)?.[1] || '');
  return (err && MESSAGES[err.code]) || `Something went wrong${err && err.code ? ` (${err.code})` : ''}. Try again.`;
}
