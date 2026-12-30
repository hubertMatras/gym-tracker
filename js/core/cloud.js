/* Firestore sync for the signed-in user. Only store.js uses this file.

   - listen():  live listeners on the user's five collections. Firestore's offline cache answers straight
                away (also with no signal); changes from other devices arrive later through the same listeners.
   - write():   send changed documents. Not awaited: with no signal Firestore queues the write on the device
                and sends it when the connection returns.
   - upload():  awaited batched writes, used by the one-time migration so we know the server has the data
                before the copy on this device is archived. */

import { db, collection, doc, onSnapshot, writeBatch, getDocsFromServer, query, limit, terminate, clearIndexedDbPersistence } from './firebase.js';
import { COLLECTIONS, chunks } from './sync-model.js';

/** What Firestore holds for this user (its offline cache, including our own not-yet-sent writes): 'collection/id' -> data */
export const remote = new Map();

let uid = null, unsubscribers = [];
const pending = {}; // collection -> has writes not yet confirmed by the server

const userCollection = (userId, col) => collection(db, 'users', userId, col);
const docRef = (userId, key) => { const [col, id] = key.split('/'); return doc(db, 'users', userId, col, id); };
export const hasPendingWrites = () => Object.values(pending).some(Boolean);

/** Start listening. Resolves once every collection has delivered its first snapshot.
    onData: a later snapshot changed something. onStatus: pending writes changed. onError: a listener failed. */
export function listen(userId, { onData, onStatus, onError }) {
  uid = userId;
  return new Promise(resolve => {
    const ready = new Set();
    for (const col of COLLECTIONS) {
      const stop = onSnapshot(userCollection(userId, col), { includeMetadataChanges: true }, snap => {
        for (const key of [...remote.keys()]) if (key.startsWith(col + '/')) remote.delete(key);
        snap.docs.forEach(d => remote.set(`${col}/${d.id}`, d.data()));
        pending[col] = snap.metadata.hasPendingWrites;
        onStatus();
        if (ready.size < COLLECTIONS.length) {
          ready.add(col);
          if (ready.size === COLLECTIONS.length) resolve();
          return;
        }
        onData();
      }, err => { ready.add(col); if (ready.size === COLLECTIONS.length) resolve(); onError(err); });
      unsubscribers.push(stop);
    }
  });
}

/** Write changed documents and delete removed ones, in batches of up to 500. */
export function write(sets, deletes, onError) {
  const ops = [...sets.map(([key, data]) => ({ key, data })), ...deletes.map(key => ({ key, data: null }))];
  for (const op of ops) { if (op.data) remote.set(op.key, op.data); else remote.delete(op.key); }
  for (const part of chunks(ops)) {
    const batch = writeBatch(db);
    part.forEach(({ key, data }) => { if (data) batch.set(docRef(uid, key), data); else batch.delete(docRef(uid, key)); });
    batch.commit().catch(onError);
  }
}

/** Migration upload: [[key, data]] in batches of up to 500, waiting for the server to confirm each one. */
export async function upload(userId, entries) {
  for (const part of chunks(entries)) {
    const batch = writeBatch(db);
    part.forEach(([key, data]) => batch.set(docRef(userId, key), data));
    await batch.commit();
  }
}

/** True if the user has no documents at all on the server. Throws when offline. */
export async function isEmptyOnServer(userId) {
  for (const col of COLLECTIONS) {
    const snap = await getDocsFromServer(query(userCollection(userId, col), limit(1)));
    if (!snap.empty) return false;
  }
  return true;
}

/** Every document the user has on the server. Throws when offline. */
export async function fetchAllFromServer(userId) {
  const all = new Map();
  for (const col of COLLECTIONS) (await getDocsFromServer(userCollection(userId, col))).docs.forEach(d => all.set(`${col}/${d.id}`, d.data()));
  return all;
}

/** Delete every document the user has, waiting for the server to confirm (account deletion). */
export async function deleteAll(userId) {
  for (const part of chunks([...(await fetchAllFromServer(userId)).keys()])) {
    const batch = writeBatch(db);
    part.forEach(key => batch.delete(docRef(userId, key)));
    await batch.commit();
  }
}

/** Stop listening and forget this user's data in memory. */
export function stop() {
  unsubscribers.forEach(fn => fn());
  unsubscribers = [];
  remote.clear();
  uid = null;
}

/** After sign-out: delete this user's cached copy from the device. Firestore cannot be used again until the page reloads. */
export async function clearDeviceCache() {
  await terminate(db);
  await clearIndexedDbPersistence(db);
}
