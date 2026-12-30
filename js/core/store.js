/* The app's data layer. Everything lives in one in-memory object, S, which the screens read and change
   directly; after a change they call save(). While signed in, store.js keeps S in step with the user's
   Firestore data (see sync-model.js for the document layout):

     screens --save()--> diff against Firestore --> write only changed documents (queued when offline)
     Firestore listeners (other devices) --> update S --> onRemoteChange handlers redraw the screen

   Data shape (keep old data readable when changing it: add fields, never rename or remove):
   S = {
     version: 1,
     exercises: [{ id, name, muscle, equipment, type, custom }],
     routines:  [{ id, name, exercises: [{ exerciseId, sets }] }],
     workouts:  [{ id, name, start, end, notes, exercises: [{ exerciseId, notes, sets: [{ kg, reps, type, done }] }],
                  crewPost? (id of the crew it was shared with) }],
     body:      { height, goal, entries: [{ id, date: 'YYYY-MM-DD', notes, weight?, waist?, ... }] },
     active:    the workout being logged or edited (same shape as a workout, plus restEnd/restTotal/editing), or null
     settings:  { rest, weeklyGoal, lastBackup, shareToCrew?, lastSeenActivity? { postId: [likes, comments] } }
   }

   Before cloud sync, S was saved in localStorage under STORAGE_KEY. That copy is now only read once, to move
   it into the user's account (migration), then archived under PRE_CLOUD_KEY and never deleted automatically. */

import { STORAGE_KEY, DEFAULT_REST_SECONDS } from '../config.js';
import { SEED_EXERCISES } from '../../data/exercises.js';
import { toast } from '../ui/dom.js';
import { stateToDocs, docsToState, diffDocs, missingDocs, hasData, summarise, canonical } from './sync-model.js';

const PRE_CLOUD_KEY = STORAGE_KEY + '.pre-cloud';
const migratedKey = uid => `ironlog.migrated.${uid}`;
/** The workout being logged changes on every keystroke; send it to the cloud at most this often. */
const ACTIVE_WRITE_INTERVAL_MS = 5000;

export function defaultState() {
  return {
    version: 1,
    exercises: SEED_EXERCISES.map(e => ({ ...e })),
    routines: [],
    workouts: [],
    body: { height: '', goal: '', entries: [] },
    active: null,
    settings: { rest: DEFAULT_REST_SECONDS, lastBackup: null },
  };
}

/** Bring older data up to date: add new built-in exercises and fill in missing settings. Never deletes anything. */
export function upgrade(s) {
  const ids = new Set(s.exercises.map(e => e.id));
  SEED_EXERCISES.forEach(e => { if (!ids.has(e.id)) s.exercises.push({ ...e }); });
  s.settings = Object.assign({ rest: DEFAULT_REST_SECONDS, lastBackup: null }, s.settings);
  s.routines = s.routines || [];
  s.workouts = s.workouts || [];
  s.body = Object.assign({ height: '', goal: '', entries: [] }, s.body);
  return s;
}

/** The app state. Screens read and change its contents; only this file swaps the whole object. */
export let S = defaultState();

let cloud = null;   // js/core/cloud.js, loaded once signed in
let user = null;    // the signed-in Firebase user
/** The documents as they were when S and Firestore last agreed. Comparing S with this tells us what changed
    HERE (and only that is written), so a change made meanwhile on another device is never overwritten or
    deleted just because this device hasn't received it yet. */
let base = new Map();

/** { uid, email } of the signed-in user, or null. */
export const account = () => (user ? { uid: user.uid, email: user.email } : null);

/* ---------- change and status notifications ---------- */
const remoteChangeHandlers = [], statusHandlers = [];
/** Run fn when data changed on another device (so the screen can redraw). */
export const onRemoteChange = fn => { remoteChangeHandlers.push(fn); };
/** Run fn when the sync status changes. */
export const onSyncStatus = fn => { statusHandlers.push(fn); };
const notifyStatus = () => statusHandlers.forEach(fn => fn(syncStatus()));
/** 'offline' (no connection, changes kept on this device), 'syncing' (sending changes) or 'synced'. */
export function syncStatus() {
  if (!navigator.onLine) return 'offline';
  return cloud && (saveTimer || activeTimer || cloud.hasPendingWrites()) ? 'syncing' : 'synced';
}
addEventListener('online', notifyStatus);
addEventListener('offline', notifyStatus);

/* ---------- saving ---------- */
let saveTimer = null, activeTimer = null, lastActiveWrite = 0;

/** Save after a change. Normally waits 250 ms so fast typing doesn't save on every key; now = save immediately. */
export function save(now) {
  if (!cloud) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  if (now) flush(true);
  else saveTimer = setTimeout(() => { saveTimer = null; flush(false); }, 250);
  notifyStatus();
}

/** Write what changed on this device since S and Firestore last agreed. */
function flush(now) {
  let { sets, deletes } = diffDocs(base, stateToDocs(S));
  const activeChanged = sets.some(([key]) => key === 'settings/active');
  const wait = lastActiveWrite + ACTIVE_WRITE_INTERVAL_MS - Date.now();
  if (activeChanged && !now && wait > 0) {
    sets = sets.filter(([key]) => key !== 'settings/active');
    if (!activeTimer) activeTimer = setTimeout(() => { activeTimer = null; flush(true); }, wait);
  } else if (activeChanged || deletes.includes('settings/active')) {
    lastActiveWrite = Date.now();
    clearTimeout(activeTimer);
    activeTimer = null;
  }
  if (sets.length || deletes.length) cloud.write(sets, deletes, syncError);
  sets.forEach(([key, data]) => base.set(key, data));
  deletes.forEach(key => base.delete(key));
  applyRemote();
  notifyStatus();
}

function syncError(err) {
  console.error(err);
  toast(err.code === 'permission-denied' ? 'Sync refused: please sign out and in again' : 'Could not sync: ' + (err.message || err));
}

/** Swap in a whole new state (restore from backup, delete all data) and save it straight away. */
export function replaceState(next) {
  S = next;
  save(true);
}

/** Size of the data in characters (roughly bytes). */
export const storedSize = () => JSON.stringify(S).length;

/** True if some changes have not reached the server yet (e.g. made offline). */
export const hasUnsyncedChanges = () => !!cloud && (!!saveTimer || !!activeTimer || cloud.hasPendingWrites());

/* ---------- changes from other devices ---------- */
/** Bring S up to date with Firestore. Local edits still waiting to be saved are written first (by flush), so
    they are already in cloud.remote by the time this runs. */
function applyRemote() {
  if (!cloud || saveTimer) return;
  const local = stateToDocs(S), theirs = new Map(cloud.remote);
  base = new Map(cloud.remote);
  // The workout being logged here and not sent yet (see ACTIVE_WRITE_INTERVAL_MS) is newer than the cloud's copy
  if (activeTimer) { theirs.delete('settings/active'); if (local.has('settings/active')) theirs.set('settings/active', local.get('settings/active')); }
  const { sets, deletes } = diffDocs(local, theirs);
  if (!sets.length && !deletes.length) return;
  const next = upgrade(docsToState(theirs));
  for (const part of ['exercises', 'routines', 'workouts', 'body', 'settings', 'active']) {
    if (canonical(next[part]) !== canonical(S[part])) S[part] = next[part];
  }
  remoteChangeHandlers.forEach(fn => fn());
}

/* ---------- signing in and out ---------- */
/** After sign-in: move this device's old data into the account if needed, then load and follow the account's data.
    decide(info) asks the user about migration and resolves 'upload' | 'merge' | 'cloud' | 'later' | 'cancel'.
    Resolves the migration outcome: 'none' | 'offline' | one of decide's answers. */
export async function openAccount(firebaseUser, decide) {
  const c = await import('./cloud.js');
  const outcome = await migrateLocalData(c, firebaseUser, decide);
  if (outcome === 'cancel') return outcome;
  await c.listen(firebaseUser.uid, { onData: applyRemote, onStatus: notifyStatus, onError: syncError });
  S = upgrade(docsToState(c.remote));
  base = new Map(c.remote);
  user = firebaseUser;
  cloud = c;
  notifyStatus();
  return outcome;
}

/** Before sign-out: stop syncing and delete this account's cached data from the device. Reload the page afterwards. */
export async function closeAccount() {
  if (!cloud) return;
  clearTimeout(saveTimer); clearTimeout(activeTimer);
  saveTimer = activeTimer = null;
  const c = cloud;
  cloud = null; user = null;
  c.stop();
  base = new Map();
  await c.clearDeviceCache();
  S = defaultState();
}

/** Account deletion: stop syncing and delete everything under users/{uid}. Needs a connection. Resolves to a
    function that clears this device's cached copy; call it once the login is deleted, then reload the page. */
export async function deleteAccountData() {
  clearTimeout(saveTimer); clearTimeout(activeTimer);
  saveTimer = activeTimer = null;
  const c = cloud, { uid } = user;
  cloud = null; // from here on save() does nothing, so nothing is written back
  c.stop();
  await c.deleteAll(uid);
  return async () => { localStorage.removeItem(migratedKey(uid)); await c.clearDeviceCache(); };
}

/* ---------- one-time migration of this device's old local data ---------- */
function readLocalData() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (s && s.version) return upgrade(s);
  } catch (e) { console.error(e); }
  return null;
}

/** Keep the old local copy as a backup under another name, and remember that this account has been handled. */
function archiveLocalData(uid) {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    localStorage.setItem(localStorage.getItem(PRE_CLOUD_KEY) ? `${PRE_CLOUD_KEY}.${Date.now()}` : PRE_CLOUD_KEY, raw);
    localStorage.removeItem(STORAGE_KEY);
  }
  localStorage.setItem(migratedKey(uid), String(Date.now()));
}

async function migrateLocalData(c, firebaseUser, decide) {
  const uid = firebaseUser.uid, local = readLocalData();
  if (!local || !hasData(local) || localStorage.getItem(migratedKey(uid))) return 'none';
  let cloudEmpty;
  try { cloudEmpty = await c.isEmptyOnServer(uid); } catch (e) { console.error(e); return 'offline'; }
  const choice = await decide({ cloudEmpty, summary: summarise(local), email: firebaseUser.email });
  if (choice === 'cancel' || choice === 'later') return choice;
  if (choice === 'upload') {
    if (!(await c.isEmptyOnServer(uid))) throw new Error('Your account already has data, so nothing was uploaded. Sign in again to choose what to do.');
    await c.upload(uid, [...stateToDocs(local)]);
  }
  if (choice === 'merge') await c.upload(uid, missingDocs(await c.fetchAllFromServer(uid), stateToDocs(local)));
  // Only now, with the upload confirmed by the server (or the user choosing the cloud copy), is the local copy archived
  archiveLocalData(uid);
  return choice;
}
