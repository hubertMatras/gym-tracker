/* Served instead of js/core/firebase.js by the local test server (npm run dev). Never used on the live site.
   Same functions as the real file, backed by tools/local/server.mjs: live listeners, changes that show at once
   and are sent when online, and a copy kept in localStorage so a reload works offline. */

import { Sentinel, encode, decode, applyWrite, inQuery, runQuery } from '/tools/local/model.mjs';

export const BACKEND_LABEL = 'LOCAL TEST DATA';
const API = `http://${location.hostname}:${Number(location.port) + 1}`;
const fbError = (code, message) => Object.assign(new Error(message), { code });

async function call(body) {
  let res;
  try {
    res = await fetch(API + '/', { method: 'POST', headers: { 'content-type': 'application/json', 'x-local-token': auth.currentUser?.token || '' }, body: JSON.stringify(encode(body)) });
  } catch { throw fbError('unavailable', 'Offline'); }
  const reply = await res.json();
  if (!res.ok) throw fbError(reply.code, reply.message);
  return decode(reply.result);
}
const store = { get: k => JSON.parse(localStorage.getItem('local-test.' + k)), set: (k, v) => localStorage.setItem('local-test.' + k, JSON.stringify(v)), del: k => localStorage.removeItem('local-test.' + k) };

/* ---------- auth ---------- */
export const app = {};
export const auth = { currentUser: store.get('user') };
const watchers = [];
function setUser(user) { auth.currentUser = user; if (user) store.set('user', user); else store.del('user'); watchers.forEach(fn => fn(user)); return { user }; }
const authCall = body => call(body).catch(e => { throw e.code === 'unavailable' ? fbError('auth/network-request-failed', 'Offline') : e; });
export const onAuthStateChanged = (a, fn) => { watchers.push(fn); setTimeout(() => fn(auth.currentUser)); };
export const createUserWithEmailAndPassword = async (a, email, password) => setUser(await authCall({ do: 'signUp', email, password }));
export const signInWithEmailAndPassword = async (a, email, password) => setUser(await authCall({ do: 'signIn', email, password }));
export const sendPasswordResetEmail = async () => {};
export const signOut = async () => { setUser(null); };
export const EmailAuthProvider = { credential: (email, password) => ({ email, password }) };
export const reauthenticateWithCredential = async (user, c) => { const u = await authCall({ do: 'signIn', ...c }); auth.currentUser = u; store.set('user', u); };
export const deleteUser = async () => { await authCall({ do: 'deleteUser' }); setUser(null); };

/* ---------- references and queries ---------- */
export const db = {};
const refOf = path => ({ path, id: path.split('/').at(-1) });
let made = 0;
const autoId = () => Date.now().toString(36) + (made++).toString(36) + Math.random().toString(36).slice(2, 12);
export const doc = (at, ...segs) => refOf(at === db ? segs.join('/') : [at.q.path, ...(segs.length ? segs : [autoId()])].join('/'));
export const collection = (at, ...segs) => ({ q: { path: segs.join('/'), where: [], order: null, limit: 0 } });
export const collectionGroup = (at, group) => ({ q: { group, where: [], order: null, limit: 0 } });
export const where = (f, op, v) => q => ({ ...q, where: [...q.where, [f, op, v]] });
export const orderBy = (f, dir = 'asc') => q => ({ ...q, order: [f, dir] });
export const limit = n => q => ({ ...q, limit: n });
export const query = (ref, ...parts) => ({ q: parts.reduce((q, fn) => fn(q), ref.q) });
export const serverTimestamp = () => new Sentinel('now');
export const increment = n => new Sentinel('inc', n);
export const arrayUnion = (...v) => new Sentinel('union', v);
export const arrayRemove = (...v) => new Sentinel('remove', v);

/* ---------- the copy on this device, and writes waiting to be sent ---------- */
let cache = new Map(decode(store.get('cache') || [])), queue = decode(store.get('queue') || []).map(w => ({ writes: w.writes, at: w.at })), closed = false;
const persist = () => { if (closed) return; store.set('cache', encode([...cache])); store.set('queue', encode(queue.map(({ writes, at }) => ({ writes, at })))); };
/** What this device sees: the cached documents with the waiting writes on top. */
function local() {
  const docs = new Map(cache);
  for (const { writes, at } of queue) for (const w of writes) {
    try { const d = applyWrite(docs.get(w.path), w, at); if (d) docs.set(w.path, d); else docs.delete(w.path); } catch { /* updating a document this device hasn't got */ }
  }
  return docs;
}
const waiting = test => queue.some(b => b.writes.some(w => test(w.path)));

const docSnap = (path, data, pending = false, fromCache = false) => ({ id: path.split('/').at(-1), ref: refOf(path), exists: () => !!data, data: () => (data ? decode(encode(data)) : undefined), metadata: { hasPendingWrites: pending, fromCache } });
const querySnap = (rows, pending, fromCache) => { const docs = rows.map(([path, d]) => docSnap(path, d, pending)); return { docs, empty: !docs.length, size: docs.length, metadata: { hasPendingWrites: pending, fromCache } }; };
const snapOf = (target, fromCache = false) => (target.q
  ? querySnap(runQuery(local(), target.q), waiting(p => inQuery(target.q, p)), fromCache)
  : docSnap(target.path, local().get(target.path), waiting(p => p === target.path), fromCache));

/** Refresh the cached copy from the server. */
async function fetchInto(target) {
  if (target.q) {
    const rows = await call({ do: 'query', q: target.q }), got = new Set(rows.map(([p]) => p));
    for (const [p] of runQuery(cache, target.q)) if (!got.has(p)) cache.delete(p);
    rows.forEach(([p, d]) => cache.set(p, d));
  } else {
    const d = await call({ do: 'get', path: target.path });
    if (d) cache.set(target.path, d); else cache.delete(target.path);
  }
  persist();
}
const isOffline = e => e.code === 'unavailable';

export const getDocsFromServer = async target => { await fetchInto(target); return snapOf(target); };
export const getDocs = async target => { try { await fetchInto(target); } catch (e) { if (!isOffline(e)) throw e; } return snapOf(target); };
export const getDoc = async ref => {
  try { await fetchInto(ref); } catch (e) { if (!isOffline(e)) throw e; if (!local().has(ref.path)) throw e; }
  return snapOf(ref);
};

const listeners = new Set();
function emit(l) {
  if (!listeners.has(l)) return;
  const snap = snapOf(l.target, !l.fresh);
  const key = JSON.stringify([l.meta && snap.metadata, snap.docs ? snap.docs.map(d => [d.ref.path, encode(d.data())]) : encode(snap.data() ?? null)]);
  if (key !== l.last) { l.last = key; l.next(snap); }
}
async function refresh(l) {
  try { await fetchInto(l.target); l.fresh = true; } catch (e) { if (!isOffline(e)) { if (listeners.delete(l) && l.error) l.error(e); return; } }
  emit(l);
}
export function onSnapshot(target, ...rest) {
  const opts = typeof rest[0] === 'function' ? {} : rest.shift(), [next, error] = rest;
  const l = { target, next, error, meta: !!opts.includeMetadataChanges };
  listeners.add(l);
  refresh(l);
  return () => listeners.delete(l);
}
const emitAll = () => [...listeners].forEach(emit);

/* ---------- writes ---------- */
let sending = false;
async function send() {
  if (sending || closed || !auth.currentUser) return;
  sending = true;
  try {
    while (queue.length) {
      const b = queue[0];
      try {
        const saved = await call({ do: 'commit', writes: b.writes });
        saved.forEach(([p, d]) => (d ? cache.set(p, d) : cache.delete(p)));
        queue.shift(); persist(); emitAll(); b.done?.();
      } catch (e) {
        if (isOffline(e)) break;
        queue.shift(); persist(); emitAll(); b.failed?.(e);
      }
    }
  } finally { sending = false; }
}
function commit(writes) {
  encode(writes); // throws on undefined values, as Firestore does
  return new Promise((done, failed) => { queue.push({ writes, at: Date.now(), done, failed }); persist(); emitAll(); send(); });
}
export const writeBatch = () => {
  const writes = [];
  return {
    set: (ref, data) => writes.push({ type: 'set', path: ref.path, data }), update: (ref, data) => writes.push({ type: 'update', path: ref.path, data }),
    delete: ref => writes.push({ type: 'delete', path: ref.path }), commit: () => commit(writes),
  };
};
export const setDoc = (ref, data) => commit([{ type: 'set', path: ref.path, data }]);
export const updateDoc = (ref, data) => commit([{ type: 'update', path: ref.path, data }]);
export const deleteDoc = ref => commit([{ type: 'delete', path: ref.path }]);
export const waitForPendingWrites = async () => { while (queue.length) await new Promise(r => setTimeout(r, 50)); };
export const terminate = async () => { closed = true; listeners.clear(); };
export const clearIndexedDbPersistence = async () => { store.del('cache'); store.del('queue'); cache = new Map(); queue = []; };

const wake = () => { if (closed) return; send(); [...listeners].forEach(refresh); };
new EventSource(API + '/listen').onmessage = wake;
addEventListener('online', wake);
setTimeout(send);
