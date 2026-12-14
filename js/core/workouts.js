/* Workout maths and lookups: sets, volume, personal records, streaks. No HTML in here. */

import { DAY_MS } from '../config.js';
import { S } from './store.js';
import { num, fmtN, e1rm, weekStart } from './utils.js';

/* ---------- lookups ---------- */
/** Exercise by id. Returns a placeholder if it was deleted, so old workouts still display. */
export const getEx = id => S.exercises.find(e => e.id === id) || { id, name: 'Deleted exercise', muscle: '', equipment: '', type: 'weight' };

export const byNewest = () => [...S.workouts].sort((a, b) => b.start - a.start);
export const byOldest = () => [...S.workouts].sort((a, b) => a.start - b.start);

/** How many workouts each exercise appears in: Map(exerciseId -> count). */
export function usageCount() {
  const m = new Map();
  S.workouts.forEach(w => w.exercises.forEach(x => m.set(x.exerciseId, (m.get(x.exerciseId) || 0) + 1)));
  return m;
}

/* ---------- sets ---------- */
export const newSet = (o = {}) => ({ kg: '', reps: '', type: 'normal', done: false, ...o });
export const doneSets = x => x.sets.filter(s => s.done);
/** Ticked sets excluding warm-ups: what counts for records and muscle volume. */
export const workingSets = x => x.sets.filter(s => s.done && s.type !== 'warmup');
/** Exercise types where kg × reps counts towards volume. */
export const countsVolume = type => type === 'weight' || type === 'bodyweight';

/** Set numbers as shown in the app: warm-up "W", drop "D", failure "F", others 1, 2, 3... */
export function setLabels(sets) {
  let n = 0;
  return sets.map(s => s.type === 'warmup' ? 'W' : s.type === 'drop' ? 'D' : s.type === 'failure' ? 'F' : String(++n));
}

/** One set as text, e.g. "80 kg × 8", "+10 kg × 12", "5 km · 25 min". */
export function setText(s, type) {
  const kg = num(s.kg), reps = num(s.reps);
  if (type === 'cardio') return `${fmtN(kg)} km · ${fmtN(reps)} min`;
  if (type === 'time') return kg ? `+${fmtN(kg)} kg × ${fmtN(reps)}s` : `${fmtN(reps)}s`;
  if (type === 'bodyweight') return kg ? `+${fmtN(kg)} kg × ${fmtN(reps)}` : `${fmtN(reps)} reps`;
  return `${fmtN(kg)} kg × ${fmtN(reps)}`;
}

/** Done sets from the most recent other workout that included this exercise (the "Previous" column). */
export function prevSets(exId, excludeWorkoutId) {
  for (const w of byNewest()) {
    if (w.id === excludeWorkoutId) continue;
    const x = w.exercises.find(x => x.exerciseId === exId);
    if (x && doneSets(x).length) return doneSets(x);
  }
  return [];
}

/** Turn a routine (or a past workout) into exercises ready to log. */
export function fromTemplate(list) {
  return list.map(x => ({
    exerciseId: x.exerciseId,
    notes: '',
    sets: x.setTypes ? x.setTypes.map(t => newSet({ type: t })) : Array.from({ length: x.sets || 3 }, () => newSet()),
  }));
}

/* ---------- workout totals ---------- */
export function workoutStats(w) {
  let vol = 0, sets = 0;
  for (const x of w.exercises) {
    const type = getEx(x.exerciseId).type;
    for (const s of doneSets(x)) { sets++; if (countsVolume(type)) vol += num(s.kg) * num(s.reps); }
  }
  return { vol, sets, dur: (w.end || Date.now()) - w.start };
}

/** Ticked vs total sets in a workout, for the progress bar while logging. */
export function setProgress(w) {
  let done = 0, total = 0;
  w.exercises.forEach(x => x.sets.forEach(s => { total++; if (s.done) done++; }));
  return { text: `${done}/${total}`, pct: total ? Math.round(done / total * 100) : 0 };
}

/** Consecutive weeks with at least one workout, counting back from this week (or last week if none yet this week). */
export function weekStreak() {
  const weeks = new Set(S.workouts.map(w => weekStart(w.start))), thisWeek = weekStart(Date.now());
  let n = 0, cur = weeks.has(thisWeek) ? thisWeek : weekStart(thisWeek - DAY_MS);
  while (weeks.has(cur)) { n++; cur = weekStart(cur - DAY_MS); }
  return n;
}

/* ---------- personal records ---------- */
/** Record kinds per exercise type: [key, label, value of one set, unit]. */
export function prKinds(type) {
  if (type === 'cardio') return [['dist', 'Longest distance', s => num(s.kg), 'km'], ['dur', 'Longest session', s => num(s.reps), 'min']];
  if (type === 'time') return [['time', 'Longest hold', s => num(s.reps), 's']];
  if (type === 'bodyweight') return [['reps', 'Most reps', s => num(s.reps), 'reps'], ['kg', 'Heaviest added', s => num(s.kg), 'kg']];
  return [['kg', 'Heaviest weight', s => num(s.kg), 'kg'], ['e1rm', 'Best est. 1RM', s => e1rm(s.kg, s.reps), 'kg'], ['vol', 'Best set volume', s => num(s.kg) * num(s.reps), 'kg']];
}

/** Walk all workouts oldest first. byW: records broken in each workout. best: current best per exercise and kind. */
export function computePRs() {
  const best = new Map(), byW = new Map();
  for (const w of byOldest()) {
    const list = [];
    for (const x of w.exercises) {
      const ex = getEx(x.exerciseId), b = best.get(ex.id) || {}, ds = workingSets(x);
      if (!ds.length) continue;
      for (const [k, label, f, unit] of prKinds(ex.type)) {
        const v = Math.max(...ds.map(f));
        if (v > 0 && (!b[k] || v > b[k].value + 1e-9)) {
          if (b[k]) list.push({ exerciseId: ex.id, label, value: v, unit }); // the first ever value is not a "new" record
          b[k] = { value: v, ts: w.start, label, unit };
        }
      }
      best.set(ex.id, b);
    }
    byW.set(w.id, list);
  }
  return { byW, best };
}

/** Chart options per exercise type: [key, label, value of one session's sets, unit]. */
export function sessionMetrics(type) {
  const sum = f => ds => ds.reduce((a, s) => a + f(s), 0), max = f => ds => Math.max(...ds.map(f));
  if (type === 'cardio') return [['dist', 'Distance', sum(s => num(s.kg)), 'km'], ['dur', 'Duration', sum(s => num(s.reps)), 'min']];
  if (type === 'time') return [['time', 'Longest hold', max(s => num(s.reps)), 's'], ['tot', 'Total time', sum(s => num(s.reps)), 's']];
  if (type === 'bodyweight') return [['reps', 'Most reps', max(s => num(s.reps)), 'reps'], ['tot', 'Total reps', sum(s => num(s.reps)), 'reps'], ['kg', 'Added weight', max(s => num(s.kg)), 'kg']];
  return [['e1rm', 'Est. 1RM', max(s => e1rm(s.kg, s.reps)), 'kg'], ['kg', 'Heaviest', max(s => num(s.kg)), 'kg'], ['vol', 'Volume', sum(s => num(s.kg) * num(s.reps)), 'kg']];
}
