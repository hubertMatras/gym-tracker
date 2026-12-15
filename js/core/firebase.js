/* Firebase SDK, loaded straight from Google's CDN as ES modules (no npm, no bundler).

   The version is pinned in the three URLs below AND in sw.js, which caches these files so the app
   opens offline. Change all of them together (tools/check.py checks they match).

   Every other file imports Firebase functions from here, never from the CDN directly. */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { firebaseConfig } from '../../firebase-config.js';

export {
  onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, signOut,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
export {
  collection, doc, onSnapshot, writeBatch, getDocsFromServer, query, limit, terminate, clearIndexedDbPersistence,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

/* Offline persistence: data is cached in IndexedDB on the device, reads work with no signal, and writes
   queue up and sync when the connection returns. The multi-tab manager lets two open tabs share it. */
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
