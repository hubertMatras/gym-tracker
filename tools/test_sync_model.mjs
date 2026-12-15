// Tests for js/core/sync-model.js. Run: node tools/test_sync_model.mjs [path/to/backup.json]
// With a backup file it also checks that real data survives the round trip to Firestore documents and back.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stateToDocs, docsToState, diffDocs, missingDocs, chunks, hasData, summarise } from '../js/core/sync-model.js';
import { defaultStateFor } from './test_helpers.mjs';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok -', name); };

// A state with one of everything, including an edited built-in exercise and a workout in progress
const sample = () => {
  const s = defaultStateFor();
  s.workouts.push({ id: 'w1', name: 'Push', start: 2, end: 3, notes: '', exercises: [{ exerciseId: 'bench-press', notes: '', sets: [{ kg: 80, reps: 8, type: 'normal', done: true }] }] });
  s.workouts.push({ id: 'w0', name: 'Pull', start: 1, end: 2, notes: 'x', exercises: [] });
  s.routines.push({ id: 'rB', name: 'B', exercises: [{ exerciseId: 'pull-up', sets: 3 }] }, { id: 'rA', name: 'A', exercises: [] });
  s.body = { height: '184', goal: '80', entries: [{ id: 'b1', date: '2026-12-02', notes: '', weight: 75 }] };
  s.exercises.push({ id: 'c-abc', name: 'My Press', muscle: 'Chest', equipment: 'Machine', type: 'weight', custom: true });
  s.exercises.find(e => e.id === 'plank').name = 'Front Plank';
  s.settings = { rest: 120, lastBackup: 5, weeklyGoal: 4 };
  s.active = { id: 'act', name: 'Now', start: 9, notes: '', exercises: [{ exerciseId: 'plank', notes: '', sets: [{ kg: '', reps: '30', type: 'normal', done: false }] }], restEnd: null };
  return s;
};

test('every part of the state becomes the right document', () => {
  const docs = stateToDocs(sample());
  assert.deepEqual([...docs.keys()].sort(), ['bodyLogs/b1', 'customExercises/c-abc', 'customExercises/plank', 'routines/rA', 'routines/rB',
    'settings/active', 'settings/main', 'workouts/w0', 'workouts/w1'].sort());
  assert.equal(docs.get('routines/rB').order, 0);
  assert.equal(docs.get('routines/rA').order, 1);
  assert.deepEqual(docs.get('customExercises/plank'), { id: 'plank', name: 'Front Plank', muscle: 'Core', equipment: 'Bodyweight', type: 'time', builtIn: true });
  assert.deepEqual(docs.get('settings/main'), { rest: 120, weeklyGoal: 4, lastBackup: 5, height: '184', goal: '80' });
});

test('unedited built-in exercises are not stored', () => {
  const docs = stateToDocs(defaultStateFor());
  assert.deepEqual([...docs.keys()], ['settings/main']);
});

test('round trip keeps everything (routine order, edits, active workout)', () => {
  const s = sample(), back = docsToState(stateToDocs(s));
  assert.deepEqual(back.routines.map(r => r.id), ['rB', 'rA']);
  assert.equal(back.routines[0].order, undefined);
  assert.equal(back.exercises.find(e => e.id === 'plank').name, 'Front Plank');
  assert.equal(back.exercises.length, s.exercises.length);
  assert.deepEqual(back.active, s.active);
  assert.deepEqual(back.settings, s.settings);
  assert.deepEqual(back.body, s.body);
  // documents -> state -> documents is stable
  assert.deepEqual([...stateToDocs(back)], [...stateToDocs(docsToState(stateToDocs(back)))]);
});

test('undefined values are dropped (Firestore rejects them)', () => {
  const s = defaultStateFor(); s.settings.weeklyGoal = undefined;
  assert.equal('weeklyGoal' in stateToDocs(s).get('settings/main'), false);
});

test('diff writes only what changed and deletes what was removed', () => {
  const before = stateToDocs(sample()), s = sample();
  s.workouts[0].notes = 'changed'; s.routines.splice(1, 1); s.active = null;
  const { sets, deletes } = diffDocs(before, stateToDocs(s));
  assert.deepEqual(sets.map(([k]) => k), ['workouts/w1']);
  assert.deepEqual(deletes.sort(), ['routines/rA', 'settings/active']);
  assert.deepEqual(diffDocs(before, stateToDocs(sample())), { sets: [], deletes: [] });
});

test('field order does not count as a change (Firestore returns fields sorted)', () => {
  const docs = stateToDocs(sample());
  const reordered = new Map([...docs].map(([k, v]) => [k, JSON.parse(JSON.stringify(v, (key, val) => (val && typeof val === 'object' && !Array.isArray(val) ? Object.fromEntries(Object.entries(val).reverse()) : val)))]));
  assert.notEqual(JSON.stringify(reordered.get('workouts/w1')), JSON.stringify(docs.get('workouts/w1')));
  assert.deepEqual(diffDocs(reordered, docs), { sets: [], deletes: [] });
});

test('migration merge never touches documents the cloud already has', () => {
  const cloud = new Map([['workouts/w1', { id: 'w1', name: 'Cloud version' }], ['settings/main', { rest: 60 }]]);
  const merged = missingDocs(cloud, stateToDocs(sample()));
  const keys = merged.map(([k]) => k);
  assert.ok(!keys.includes('workouts/w1'));
  assert.equal(new Map(merged).get('settings/main').rest, 60, 'existing cloud setting kept');
  assert.ok(keys.includes('workouts/w0'));
});

test('migration merge fills settings the cloud left empty, keeps the ones it has', () => {
  const cloud = new Map([['settings/main', { rest: 60, height: '', goal: '', lastBackup: null }]]);
  const merged = new Map(missingDocs(cloud, stateToDocs(sample())));
  assert.deepEqual(merged.get('settings/main'), { rest: 60, height: '184', goal: '80', lastBackup: 5, weeklyGoal: 4 });
  const full = new Map([['settings/main', { rest: 60, height: '170', goal: '70', lastBackup: 1, weeklyGoal: 2 }]]);
  assert.equal(new Map(missingDocs(full, stateToDocs(sample()))).has('settings/main'), false, 'nothing to fill: not written');
});

test('batches never exceed 500 operations', () => {
  const parts = chunks(Array.from({ length: 1234 }, (_, i) => i));
  assert.deepEqual(parts.map(p => p.length), [500, 500, 234]);
  assert.deepEqual(chunks([]), []);
});

test('hasData ignores a fresh install, sees real data', () => {
  assert.equal(hasData(defaultStateFor()), false);
  assert.equal(hasData(sample()), true);
  const s = defaultStateFor(); s.body.height = '180';
  assert.equal(hasData(s), true);
});

const file = process.argv[2];
if (file) test(`real backup ${file} survives the round trip`, () => {
  const backup = JSON.parse(readFileSync(file, 'utf8'));
  const s = defaultStateFor(backup);
  const back = docsToState(stateToDocs(s));
  const sortById = list => [...list].sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(sortById(back.workouts), sortById(s.workouts));
  assert.deepEqual(back.routines, s.routines);
  assert.deepEqual(sortById(back.body.entries), sortById(s.body.entries));
  assert.deepEqual(back.exercises.map(e => e.name).sort(), s.exercises.map(e => e.name).sort());
  assert.equal(back.body.height, s.body.height);
  assert.deepEqual(back.settings, s.settings);
  console.log('   ', JSON.stringify(summarise(s)), `${stateToDocs(s).size} documents`);
});

console.log(`\n${passed} passed`);
