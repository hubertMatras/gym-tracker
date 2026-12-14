/* The app's saved data. Everything lives in one object, S, stored in localStorage on this device.

   Data shape (keep old saved data readable when changing it: add fields, never rename or remove):
   S = {
     version: 1,
     exercises: [{ id, name, muscle, equipment, type, custom }],
     routines:  [{ id, name, exercises: [{ exerciseId, sets }] }],
     workouts:  [{ id, name, start, end, notes, exercises: [{ exerciseId, notes, sets: [{ kg, reps, type, done }] }] }],
     body:      { height, goal, entries: [{ id, date: 'YYYY-MM-DD', notes, weight?, waist?, ... }] },
     active:    the workout being logged or edited (same shape as a workout, plus restEnd/restTotal/editing), or null
     settings:  { rest, weeklyGoal, lastBackup }
   } */

import { STORAGE_KEY, DEFAULT_REST_SECONDS } from '../config.js';
import { SEED_EXERCISES } from '../../data/exercises.js';
import { toast } from '../ui/dom.js';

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

/** Bring older saved data up to date: add new built-in exercises and fill in missing settings. Never deletes anything. */
export function upgrade(s) {
  const ids = new Set(s.exercises.map(e => e.id));
  SEED_EXERCISES.forEach(e => { if (!ids.has(e.id)) s.exercises.push({ ...e }); });
  s.settings = Object.assign({ rest: DEFAULT_REST_SECONDS, lastBackup: null }, s.settings);
  s.routines = s.routines || [];
  s.workouts = s.workouts || [];
  s.body = Object.assign({ height: '', goal: '', entries: [] }, s.body);
  return s;
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (s && s.version) return upgrade(s);
  } catch (e) { console.error(e); }
  return defaultState();
}

/** The app state. Other modules read and change its contents; only replaceState() swaps the whole object. */
export let S = load();

/** Swap in a whole new state (restore from backup, delete all data) and save it straight away. */
export function replaceState(next) {
  S = next;
  save(true);
}

/** Save to localStorage. Normally waits 250 ms so fast typing doesn't save on every key; now = save immediately. */
let saveTimer;
export function save(now) {
  clearTimeout(saveTimer);
  const write = () => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(S)); } catch (e) { toast('Could not save data: ' + e.message); }
  };
  if (now) write(); else saveTimer = setTimeout(write, 250);
}

/** Size of the saved data in characters (roughly bytes). */
export const storedSize = () => (localStorage.getItem(STORAGE_KEY) || '').length;
