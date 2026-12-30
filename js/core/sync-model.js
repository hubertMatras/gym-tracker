/* How the app's state (S) maps to Firestore documents, and back. Pure functions: no Firebase, no DOM,
   so they can be tested on their own (tools/test_sync_model.mjs).

   Firestore layout, all under users/{uid}/:
     workouts/{id}          one finished workout
     routines/{id}          one routine, plus `order` (its position in the list)
     bodyLogs/{id}          one body measurement entry
     customExercises/{id}   a custom exercise, or an edited built-in one (builtIn: true)
     settings/main          { rest, weeklyGoal, lastBackup, height, goal, shareToCrew?, lastSeenActivity? }
     settings/active        the workout being logged right now (absent when none)

   Documents are passed around as a Map of 'collection/id' -> plain data. */

import { SEED_EXERCISES } from '../../data/exercises.js';
import { DEFAULT_REST_SECONDS } from '../config.js';

export const COLLECTIONS = ['workouts', 'routines', 'bodyLogs', 'customExercises', 'settings'];
export const BATCH_LIMIT = 500; // Firestore's maximum operations per batched write

const SEED = new Map(SEED_EXERCISES.map(e => [e.id, e]));
const EXERCISE_FIELDS = ['name', 'muscle', 'equipment', 'type'];

/** Deep copy that also drops undefined values (Firestore rejects them). */
export const clean = o => JSON.parse(JSON.stringify(o));
const pick = (o, keys) => Object.fromEntries(keys.map(k => [k, o[k]]));
const inCollection = (docs, col) => [...docs].filter(([key]) => key.startsWith(col + '/')).map(([, data]) => clean(data));

/** S -> documents. */
export function stateToDocs(S) {
  const docs = new Map();
  const put = (col, id, data) => docs.set(`${col}/${id}`, clean(data));
  S.workouts.forEach(w => put('workouts', w.id, w));
  S.routines.forEach((r, i) => put('routines', r.id, { ...r, order: i }));
  S.body.entries.forEach(e => put('bodyLogs', e.id, e));
  S.exercises.forEach(e => {
    if (e.custom) return put('customExercises', e.id, e);
    const seed = SEED.get(e.id);
    if (seed && EXERCISE_FIELDS.some(k => e[k] !== seed[k])) put('customExercises', e.id, { id: e.id, ...pick(e, EXERCISE_FIELDS), builtIn: true });
  });
  const { rest, weeklyGoal, lastBackup, shareToCrew, lastSeenActivity } = S.settings;
  put('settings', 'main', { rest, weeklyGoal, lastBackup, shareToCrew, lastSeenActivity, height: S.body.height, goal: S.body.goal });
  if (S.active) put('settings', 'active', S.active);
  return docs;
}

/** Documents -> S. Built-in exercises come from data/exercises.js, with any saved edits applied. */
export function docsToState(docs) {
  const main = docs.get('settings/main') || {};
  const saved = inCollection(docs, 'customExercises');
  const edits = new Map(saved.filter(e => e.builtIn).map(e => [e.id, e]));
  const exercises = [
    ...SEED_EXERCISES.map(e => (edits.has(e.id) ? { ...e, ...pick(edits.get(e.id), EXERCISE_FIELDS) } : { ...e })),
    ...saved.filter(e => !e.builtIn).sort((a, b) => a.id.localeCompare(b.id)),
  ];
  const settings = { rest: main.rest ?? DEFAULT_REST_SECONDS, lastBackup: main.lastBackup ?? null };
  for (const k of ['weeklyGoal', 'shareToCrew', 'lastSeenActivity']) if (main[k] != null) settings[k] = clean(main[k]);
  return {
    version: 1,
    exercises,
    routines: inCollection(docs, 'routines').sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map(({ order, ...r }) => r),
    workouts: inCollection(docs, 'workouts').sort((a, b) => a.start - b.start),
    body: { height: main.height ?? '', goal: main.goal ?? '', entries: inCollection(docs, 'bodyLogs').sort((a, b) => a.date.localeCompare(b.date)) },
    active: docs.has('settings/active') ? clean(docs.get('settings/active')) : null,
    settings,
  };
}

/** JSON with object keys sorted, so two documents compare equal whatever order their fields are in
    (Firestore does not keep field order). */
export const canonical = o => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(x => [x, v[x]])) : v));

/** What has to be written so the cloud matches `next`: { sets: [[key, data]], deletes: [key] }. */
export function diffDocs(current, next) {
  const sets = [], deletes = [];
  for (const [key, data] of next) if (!current.has(key) || canonical(current.get(key)) !== canonical(data)) sets.push([key, data]);
  for (const key of current.keys()) if (!next.has(key)) deletes.push(key);
  return { sets, deletes };
}

/** Merge for migration: documents the cloud does not have yet, plus settings/main with any field the cloud
    has left empty filled in from this device (e.g. height). A value already in the cloud is never changed. */
export function missingDocs(cloud, local) {
  const out = [...local].filter(([key]) => !cloud.has(key));
  const theirs = cloud.get('settings/main'), ours = local.get('settings/main');
  if (theirs && ours) {
    const empty = v => v === undefined || v === null || v === '';
    const filled = { ...theirs };
    for (const [k, v] of Object.entries(ours)) if (empty(theirs[k]) && !empty(v)) filled[k] = v;
    if (canonical(filled) !== canonical(theirs)) out.push(['settings/main', filled]);
  }
  return out;
}

/** Split a list into chunks that fit in one batched write. */
export const chunks = (list, size = BATCH_LIMIT) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/** True if there is anything worth uploading (not just an untouched new install). */
export function hasData(S) {
  const docs = stateToDocs(S);
  docs.delete('settings/main');
  return docs.size > 0 || !!S.body.height || !!S.body.goal;
}

/** Counts for the migration prompt, e.g. { workouts: 3, routines: 2, bodyLogs: 1, exercises: 0 }. */
export function summarise(S) {
  const docs = stateToDocs(S), count = col => inCollection(docs, col).length;
  return { workouts: count('workouts'), routines: count('routines'), bodyLogs: count('bodyLogs'), exercises: count('customExercises'), active: !!S.active };
}
