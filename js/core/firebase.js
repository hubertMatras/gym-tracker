/* Firebase SDK, loaded straight from Google's CDN as ES modules (no npm, no bundler).

   The version is pinned in the three URLs below AND in sw.js, which caches these files so the app
   opens offline. Change all of them together (tools/check.py checks they match).

   Every other file imports Firebase functions from here, never from the CDN directly.

   On localhost this NEVER uses the real project: it points at the Firebase emulators, under a made-up "demo-"
   project that doesn't exist online. `npm run dev` replaces this whole file with tools/local/firebase.js, which
   needs no emulators. Keep the exports of the two files the same (tools/check.py checks). */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth, connectAuthEmulator } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { firebaseConfig } from '../../firebase-config.js';

export {
  onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut,
  EmailAuthProvider, reauthenticateWithCredential, deleteUser,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
export {
  collection, collectionGroup, doc, onSnapshot, writeBatch, setDoc, updateDoc, getDoc, getDocs, getDocsFromServer,
  query, where, orderBy, limit, serverTimestamp, increment, arrayUnion, arrayRemove,
  waitForPendingWrites, terminate, clearIndexedDbPersistence,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
/** Shown as a badge while the app is not using the real project ('' on the live site). */
export const BACKEND_LABEL = LOCAL ? 'EMULATOR' : '';

export const app = initializeApp(LOCAL ? { projectId: 'demo-ironlog', apiKey: 'demo-key', authDomain: 'localhost' } : firebaseConfig);
export const auth = getAuth(app);
if (LOCAL) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });

/* Offline persistence: data is cached in IndexedDB on the device, reads work with no signal, and writes
   queue up and sync when the connection returns. The multi-tab manager lets two open tabs share it. */
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
if (LOCAL) connectFirestoreEmulator(db, '127.0.0.1', 8080);
