// Test helper: the same starting state the app uses, without loading the browser-only store.js.
import { SEED_EXERCISES } from '../data/exercises.js';

/** A fresh state, or a saved/backup state brought up to date the way the app does it. */
export function defaultStateFor(saved) {
  const s = saved ? JSON.parse(JSON.stringify(saved)) : {
    version: 1, exercises: SEED_EXERCISES.map(e => ({ ...e })), routines: [], workouts: [],
    body: { height: '', goal: '', entries: [] }, active: null, settings: { rest: 90, lastBackup: null },
  };
  const ids = new Set(s.exercises.map(e => e.id));
  SEED_EXERCISES.forEach(e => { if (!ids.has(e.id)) s.exercises.push({ ...e }); });
  s.settings = Object.assign({ rest: 90, lastBackup: null }, s.settings);
  s.body = Object.assign({ height: '', goal: '', entries: [] }, s.body);
  delete s.exportedAt; delete s.appVersion;
  return s;
}
