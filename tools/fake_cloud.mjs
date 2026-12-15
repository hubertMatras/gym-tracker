// Stand-in for js/core/cloud.js in tests: an in-memory "server" that records every write.
export const remote = new Map();
export const server = new Map();          // what the server holds
export const log = [];                     // every write sent: { op: 'set'|'delete'|'upload', key }
export const control = { offline: false, failUpload: false, pending: false, listeners: null };

export const hasPendingWrites = () => control.pending;
export async function listen(uid, handlers) {
  control.listeners = handlers;
  remote.clear();
  for (const [k, v] of server) remote.set(k, structuredClone(v));
}
export function write(sets, deletes) {
  for (const [key, data] of sets) { remote.set(key, data); server.set(key, structuredClone(data)); log.push({ op: 'set', key }); }
  for (const key of deletes) { remote.delete(key); server.delete(key); log.push({ op: 'delete', key }); }
}
export async function upload(uid, entries) {
  if (control.failUpload) throw new Error('Network down during upload');
  for (const [key, data] of entries) { server.set(key, structuredClone(data)); log.push({ op: 'upload', key }); }
}
export async function isEmptyOnServer() { if (control.offline) throw new Error('offline'); return server.size === 0; }
export async function fetchAllFromServer() { if (control.offline) throw new Error('offline'); return new Map([...server].map(([k, v]) => [k, structuredClone(v)])); }
export function stop() { remote.clear(); }
export async function clearDeviceCache() {}

/** Simulate another device changing a document. */
export function otherDeviceSets(key, data) { server.set(key, data); remote.set(key, structuredClone(data)); control.listeners.onData(); }
export function reset() { remote.clear(); server.clear(); log.length = 0; Object.assign(control, { offline: false, failUpload: false, pending: false }); }
