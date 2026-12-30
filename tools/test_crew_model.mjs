// Tests for js/core/crew-model.js: what gets shared, the badge and the leaderboard. Run: node tools/test_crew_model.mjs

import assert from 'node:assert/strict';
globalThis.addEventListener = () => {};
const m = await import('../js/core/crew-model.js');
const { stateToDocs, docsToState } = await import('../js/core/sync-model.js');
const { defaultStateFor } = await import('./test_helpers.mjs');
const { S } = await import('../js/core/store.js');

const HOUR = 36e5, DAY = 24 * HOUR;
const set = (kg, reps, type = 'normal') => ({ kg, reps, type, done: true });
const idOf = type => S.exercises.find(e => e.type === type).id;
const getEx = id => S.exercises.find(e => e.id === id) || { name: 'Deleted exercise', type: 'weight' };
const workout = (exercises, extra = {}) => ({ id: 'w1', name: 'Push', start: 1e12, end: 1e12 + HOUR, notes: 'secret note', exercises: exercises.map(([exerciseId, sets]) => ({ exerciseId, notes: 'secret note', sets })), ...extra });
const content = (w, prs = []) => m.postContent(w, { prs, getEx, displayName: 'Ann' });

const tests = {
  'a post has the summary fields only, and no notes': () => {
    const c = content(workout([[idOf('weight'), [set(60, 10, 'warmup'), set(100, 5), set(90, 8)]]]));
    assert.deepEqual(Object.keys(c).sort(), ['displayName', 'durationMin', 'prs', 'topExercises', 'totalSets', 'totalVolumeKg', 'workoutAt', 'workoutTitle']);
    assert.ok(!JSON.stringify(c).includes('secret'));
    assert.equal(c.durationMin, 60); assert.equal(c.totalSets, 3); assert.equal(c.totalVolumeKg, 600 + 500 + 720);
    assert.equal(c.topExercises[0].best, '100 kg × 5'); // best by estimated 1RM, not the warm-up
  },
  'every exercise type gets a best set': () => {
    const c = content(workout(['weight', 'bodyweight', 'time', 'cardio'].map(t => [idOf(t), [set(5, 10), set(5, 20)]])));
    assert.equal(c.topExercises.length, 4); assert.ok(c.topExercises.every(t => t.best && t.exercise));
  },
  'lists and text fit the limits in firestore.rules': () => {
    const ids = S.exercises.filter(e => e.type === 'weight').slice(0, 8).map(e => e.id);
    const c = content(workout(ids.map(id => [id, [set(50, 5)]]), { name: '💪'.repeat(100) }), Array(12).fill({ exerciseId: ids[0], value: 100.123, label: 'Heaviest weight', unit: 'kg' }));
    assert.equal(c.topExercises.length, 5); assert.equal(c.prs.length, 5); assert.equal(c.prs[0].value, 100.1);
    assert.ok(c.workoutTitle.length <= 80 && c.workoutTitle.isWellFormed());
    assert.equal(content(workout([], { name: '   ' })).workoutTitle, 'Workout');
    assert.equal(m.prUnit('Heaviest weight'), 'kg'); assert.equal(m.prUnit('constructor'), '');
  },
  'invite codes': () => {
    for (let i = 0; i < 200; i++) assert.match(m.newCode(), /^[A-HJ-NP-Z2-9]{6}$/);
    assert.equal(m.readCode(' gym-234 '), 'GYM234'); assert.equal(m.readCode('GYM23'), ''); assert.equal(m.readCode('GYM10O'), '');
  },
  'badge counts other people only, and only what is new': () => {
    const posts = [{ id: 'a', likes: ['me', 'x', 'y'], commentCount: 2 }, { id: 'b', likes: [], commentCount: 0 }];
    assert.deepEqual([...m.newActivity(posts, undefined, 'me')], [['a', 4]]);
    const seen = m.seenNow(posts, 'me'); assert.deepEqual(seen, { a: [2, 2] });
    assert.equal(m.newActivity(posts, seen, 'me').size, 0);
    posts[0].likes = ['x']; posts[0].commentCount = 3; assert.deepEqual([...m.newActivity(posts, seen, 'me')], [['a', 1]]);
  },
  'leaderboard: this week, order and streaks': () => {
    const now = new Date(2026, 11, 30, 12).getTime(); // a Wednesday
    const p = (authorUid, days, totalVolumeKg = 1000) => ({ authorUid, workoutAt: now - days * DAY, totalVolumeKg });
    const rows = m.leaderboard([p('a', 0), p('a', 1), p('a', 7), p('a', 21), p('b', 0, 9000), p('gone', 0), p('d', 8)], ['a', 'b', 'c', 'd'], now);
    assert.deepEqual(rows, [{ uid: 'a', sessions: 2, volume: 2000, streak: 2 }, { uid: 'b', sessions: 1, volume: 9000, streak: 1 }, { uid: 'd', sessions: 0, volume: 0, streak: 1 }, { uid: 'c', sessions: 0, volume: 0, streak: 0 }]);
    assert.equal(m.leaderboard(Array.from({ length: 30 }, (_, i) => p('a', i * 7)), ['a'], now)[0].streak, 12);
    assert.ok(m.boardSince(now) <= now - 11 * 7 * DAY && m.boardSince(now) > now - 12 * 7 * DAY);
  },
  'crew settings survive the trip to Firestore, and are absent for people who never used Crew': () => {
    const s = defaultStateFor();
    assert.deepEqual(Object.keys(stateToDocs(s).get('settings/main')).sort(), ['goal', 'height', 'lastBackup', 'rest']);
    s.settings.shareToCrew = false; s.settings.lastSeenActivity = { a: [1, 2] };
    s.workouts.push(workout([[idOf('weight'), [set(1, 1)]]], { crewPost: 'g1' }));
    const back = docsToState(stateToDocs(s));
    assert.equal(back.settings.shareToCrew, false); assert.deepEqual(back.settings.lastSeenActivity, { a: [1, 2] }); assert.equal(back.workouts[0].crewPost, 'g1');
  },
};
let failed = 0;
for (const [name, fn] of Object.entries(tests)) { try { fn(); console.log('  ok  ' + name); } catch (e) { failed++; console.error(`FAIL  ${name}\n      ${e.stack}`); } }
console.log(failed ? `${failed} failed` : `${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);
