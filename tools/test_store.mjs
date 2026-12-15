// Tests for js/core/store.js (saving, sync and the one-time migration), with Firestore replaced by an
// in-memory fake (tools/fake_cloud.mjs). Run: node tools/test_store.mjs [path/to/backup.json]

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import * as fake from './fake_cloud.mjs';
import { defaultStateFor } from './test_helpers.mjs';

// store.js loads './cloud.js' once signed in: give it the fake instead
registerHooks({
  resolve: (spec, ctx, next) => (spec === './cloud.js' && ctx.parentURL.includes('/js/core/store.js')
    ? next(new URL('./fake_cloud.mjs', import.meta.url).href, ctx) : next(spec, ctx)),
});

// The few browser features store.js uses
const storage = new Map();
globalThis.localStorage = { getItem: k => (storage.has(k) ? storage.get(k) : null), setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k) };
Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });
globalThis.addEventListener = () => {};
const toasts = [];
globalThis.document = { querySelector: () => ({ classList: { add() {}, remove() {} }, set textContent(v) { toasts.push(v); } }) };

const wait = ms => new Promise(r => setTimeout(r, ms));
const user = { uid: 'u1', email: 'me@example.com' };
let n = 0;
/** A fresh copy of store.js (its state starts empty), with the fake server and local storage reset. */
async function freshStore() { fake.reset(); storage.clear(); return import(`../js/core/store.js?fresh=${++n}`); }

const backupFile = process.argv[2];
const backup = backupFile ? JSON.parse(readFileSync(backupFile, 'utf8')) : (() => {
  const s = defaultStateFor();
  s.workouts.push({ id: 'w1', name: 'Push', start: 1, end: 2, notes: '', exercises: [] });
  s.routines.push({ id: 'r1', name: 'Push', exercises: [] });
  return s;
})();
const oldLocal = JSON.stringify({ ...backup, exportedAt: undefined, appVersion: undefined });
const docCount = s => [...(s.workouts || []), ...(s.routines || []), ...(s.body?.entries || [])].length + 1; // + settings/main

let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log('ok -', name); }

await test('new user, no local data: no prompt, nothing written', async () => {
  const store = await freshStore();
  let asked = false;
  assert.equal(await store.openAccount(user, async () => { asked = true; }), 'none');
  assert.equal(asked, false);
  assert.equal(fake.log.length, 0);
  assert.equal(store.S.workouts.length, 0);
});

await test('local data + empty cloud + "upload": everything uploaded, then local archived (not deleted)', async () => {
  const store = await freshStore();
  storage.set('ironlog.v1', oldLocal);
  let info;
  assert.equal(await store.openAccount(user, async i => { info = i; return 'upload'; }), 'upload');
  assert.equal(info.cloudEmpty, true);
  assert.equal(info.summary.workouts, backup.workouts.length);
  assert.equal(fake.log.filter(l => l.op === 'upload').length, docCount(backup));
  assert.equal(storage.get('ironlog.v1'), undefined, 'old key removed after upload');
  assert.equal(storage.get('ironlog.v1.pre-cloud'), oldLocal, 'kept as a backup, byte for byte');
  assert.ok(storage.get('ironlog.migrated.u1'));
  assert.deepEqual(store.S.workouts.map(w => w.id).sort(), backup.workouts.map(w => w.id).sort());
  assert.deepEqual(store.S.routines.map(r => r.id), backup.routines.map(r => r.id));
});

await test('upload fails: local data untouched, migration not marked done', async () => {
  const store = await freshStore();
  storage.set('ironlog.v1', oldLocal);
  fake.control.failUpload = true;
  await assert.rejects(store.openAccount(user, async () => 'upload'), /Network down/);
  assert.equal(storage.get('ironlog.v1'), oldLocal);
  assert.equal(storage.get('ironlog.migrated.u1'), undefined);
  assert.equal(storage.get('ironlog.v1.pre-cloud'), undefined);
});

await test('offline at first sign-in: nothing asked or moved, data stays on the phone', async () => {
  const store = await freshStore();
  storage.set('ironlog.v1', oldLocal);
  fake.control.offline = true;
  assert.equal(await store.openAccount(user, async () => { throw new Error('should not ask'); }), 'offline');
  assert.equal(storage.get('ironlog.v1'), oldLocal);
  assert.equal(storage.get('ironlog.migrated.u1'), undefined);
});

await test('"not now": nothing uploaded, local untouched, asked again next time', async () => {
  const store = await freshStore();
  storage.set('ironlog.v1', oldLocal);
  assert.equal(await store.openAccount(user, async () => 'later'), 'later');
  assert.equal(fake.log.length, 0);
  assert.equal(storage.get('ironlog.v1'), oldLocal);
  assert.equal(storage.get('ironlog.migrated.u1'), undefined);
});

/** Cloud with one workout that clashes with a local id (different content) and one of its own. */
function cloudWithData() {
  const clash = backup.workouts[0];
  fake.server.set(`workouts/${clash.id}`, { ...clash, notes: 'CLOUD VERSION' });
  fake.server.set('workouts/cloud-only', { id: 'cloud-only', name: 'Cloud', start: 5, end: 6, notes: '', exercises: [] });
  fake.server.set('settings/main', { rest: 60, height: '190', goal: '' });
}

await test('both have data + "merge": only missing items added, no cloud document overwritten', async () => {
  const store = await freshStore();
  storage.set('ironlog.v1', oldLocal);
  cloudWithData();
  let info;
  await store.openAccount(user, async i => { info = i; return 'merge'; });
  assert.equal(info.cloudEmpty, false);
  const uploaded = fake.log.map(l => l.key);
  assert.ok(!uploaded.includes(`workouts/${backup.workouts[0].id}`), 'clashing workout not overwritten');
  assert.equal(fake.server.get(`workouts/${backup.workouts[0].id}`).notes, 'CLOUD VERSION');
  assert.equal(fake.server.get('settings/main').rest, 60, 'cloud value kept');
  assert.equal(fake.server.get('settings/main').height, '190', 'cloud value kept');
  assert.equal(fake.server.get('settings/main').lastBackup, backup.settings.lastBackup ?? undefined, 'empty field filled from the phone');
  assert.equal(store.S.workouts.length, backup.workouts.length + 1);
  assert.equal(storage.get('ironlog.v1.pre-cloud'), oldLocal);
});

await test('both have data + "use account only": nothing uploaded, local kept as backup', async () => {
  const store = await freshStore();
  storage.set('ironlog.v1', oldLocal);
  cloudWithData();
  await store.openAccount(user, async () => 'cloud');
  assert.equal(fake.log.length, 0);
  assert.equal(store.S.workouts.length, 2);
  assert.equal(storage.get('ironlog.v1.pre-cloud'), oldLocal);
});

await test('both have data + "cancel": nothing changed anywhere', async () => {
  const store = await freshStore();
  storage.set('ironlog.v1', oldLocal);
  cloudWithData();
  assert.equal(await store.openAccount(user, async () => 'cancel'), 'cancel');
  assert.equal(fake.log.length, 0);
  assert.equal(storage.get('ironlog.v1'), oldLocal);
  assert.equal(store.account(), null);
});

await test('"upload" but the cloud got data meanwhile (another device): refuses, nothing overwritten', async () => {
  const store = await freshStore();
  storage.set('ironlog.v1', oldLocal);
  await assert.rejects(store.openAccount(user, async () => { cloudWithData(); return 'upload'; }), /already has data/);
  assert.equal(fake.log.length, 0);
  assert.equal(storage.get('ironlog.v1'), oldLocal);
});

await test('save() writes only the changed document, once', async () => {
  const store = await freshStore();
  storage.set('ironlog.v1', oldLocal);
  await store.openAccount(user, async () => 'upload');
  fake.log.length = 0;
  store.save(true);
  assert.equal(fake.log.length, 0, 'no change, no writes');
  store.S.workouts[0].notes = 'felt strong';
  store.save(); store.save(); store.save(); // typing
  assert.equal(fake.log.length, 0, 'waits 250 ms');
  await wait(300);
  assert.deepEqual(fake.log, [{ op: 'set', key: `workouts/${store.S.workouts[0].id}` }]);
});

await test('deleting and reordering', async () => {
  const store = await freshStore();
  storage.set('ironlog.v1', oldLocal);
  await store.openAccount(user, async () => 'upload');
  fake.log.length = 0;
  const gone = store.S.workouts.pop();
  store.save(true);
  assert.deepEqual(fake.log, [{ op: 'delete', key: `workouts/${gone.id}` }]);
  if (store.S.routines.length > 1) {
    fake.log.length = 0;
    store.S.routines.reverse(); store.save(true);
    assert.equal(fake.log.length, store.S.routines.length, 'each routine gets its new order');
    assert.deepEqual(store.S.routines.map(r => r.id), [...backup.routines].reverse().map(r => r.id));
  }
});

await test('workout in progress: first change sent at once, typing batched to one write per 5 s, sent at once on pagehide', async () => {
  const store = await freshStore();
  await store.openAccount(user, async () => 'none');
  store.S.active = { id: 'a1', name: 'Push', start: Date.now(), notes: '', exercises: [{ exerciseId: 'bench-press', notes: '', sets: [{ kg: '', reps: '', type: 'normal', done: false }] }] };
  store.save(true);
  assert.deepEqual(fake.log.map(l => l.key).sort(), ['settings/active', 'settings/main'], 'a new account also gets its settings document, once');
  fake.log.length = 0;
  for (const kg of ['6', '60', '60.5']) { store.S.active.exercises[0].sets[0].kg = kg; store.save(); await wait(300); }
  assert.equal(fake.log.length, 0, 'held back');
  assert.equal(store.syncStatus(), 'syncing');
  store.save(true); // app hidden / closed
  assert.equal(fake.log.length, 1);
  assert.equal(fake.server.get('settings/active').exercises[0].sets[0].kg, '60.5');
  // finishing: workout saved, active removed, in one go
  const w = { ...store.S.active, end: Date.now() };
  store.S.workouts.push(w); store.S.active = null; store.save(true);
  assert.deepEqual(fake.log.slice(1).map(l => `${l.op} ${l.key}`).sort(), ['delete settings/active', 'set workouts/a1']);
});

await test('held-back workout edits are sent after 5 s without another save', async () => {
  const store = await freshStore();
  await store.openAccount(user, async () => 'none');
  store.S.active = { id: 'a2', name: 'x', start: 1, notes: '', exercises: [] };
  store.save(true);
  fake.log.length = 0;
  store.S.active.name = 'Legs'; store.save();
  await wait(300);
  assert.equal(fake.log.length, 0);
  await wait(5000);
  assert.equal(fake.log.length, 1);
  assert.equal(fake.server.get('settings/active').name, 'Legs');
  assert.equal(store.syncStatus(), 'synced');
});

await test('change from another device updates S and asks for a redraw; own edits in progress win', async () => {
  const store = await freshStore();
  storage.set('ironlog.v1', oldLocal);
  await store.openAccount(user, async () => 'upload');
  let redraws = 0;
  store.onRemoteChange(() => redraws++);
  fake.otherDeviceSets('workouts/from-phone', { id: 'from-phone', name: 'Legs', start: 9e12, end: 9e12 + 1, notes: '', exercises: [] });
  assert.equal(redraws, 1);
  assert.ok(store.S.workouts.some(w => w.id === 'from-phone'));
  // nothing changed: no redraw
  fake.control.listeners.onData();
  assert.equal(redraws, 1);
  // a local edit not saved yet is not thrown away by an incoming snapshot, and is sent afterwards
  store.S.settings.rest = 150; store.save();
  fake.otherDeviceSets('workouts/from-laptop', { id: 'from-laptop', name: 'Arms', start: 9e12 + 5, end: 9e12 + 6, notes: '', exercises: [] });
  assert.equal(store.S.settings.rest, 150);
  await wait(300);
  assert.equal(fake.server.get('settings/main').rest, 150);
  assert.ok(fake.server.has('workouts/from-laptop'), "the other device's workout is not deleted by this device's save");
  assert.ok(store.S.workouts.some(w => w.id === 'from-laptop'), 'arrives once the local save is done');
});

await test('restore backup / delete all data replace the account data', async () => {
  const store = await freshStore();
  storage.set('ironlog.v1', oldLocal);
  await store.openAccount(user, async () => 'upload');
  fake.log.length = 0;
  store.replaceState(store.defaultState());
  assert.equal(fake.log.filter(l => l.op === 'delete').length, docCount(backup) - 1);
  assert.deepEqual([...fake.server.keys()], ['settings/main']);
  store.replaceState(store.upgrade(JSON.parse(oldLocal)));
  assert.equal(fake.server.size, docCount(backup));
});

await test('sign out clears this account from memory', async () => {
  const store = await freshStore();
  storage.set('ironlog.v1', oldLocal);
  await store.openAccount(user, async () => 'upload');
  await store.closeAccount();
  assert.equal(store.account(), null);
  assert.equal(store.S.workouts.length, 0);
  store.S.workouts.push({ id: 'x' }); store.save(true);
  assert.equal(fake.server.has('workouts/x'), false, 'signed out: nothing is written');
});

console.log(`\n${passed} passed`);
