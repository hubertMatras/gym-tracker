/* Logging a workout (#/active): sets table, ticking sets, finish and discard.
   The same screen edits a past workout (S.active.editing = true). */

import { TYPES, SET_TYPES } from '../config.js';
import { S, save } from '../core/store.js';
import { views, actions, fields } from '../core/registry.js';
import { render, go } from '../core/router.js';
import { uid, esc, num, plural, fmtN, fmtDur, clock } from '../core/utils.js';
import { getEx, doneSets, newSet, prevSets, setLabels, setText, workoutStats, setProgress } from '../core/workouts.js';
import { $, toast } from '../ui/dom.js';
import { ICON } from '../ui/icons.js';
import { closeSheet, ask, info, menu } from '../ui/sheets.js';
import { thumb } from '../ui/media.js';
import { updatePost } from '../core/crew.js';
import { shareSwitch, shareIfWanted } from './crew-share.js';
import { startRest, unlockAudio } from './rest-timer.js';

/** Begin logging. Asks first if another workout is already open. */
export async function startWorkout(name, exercises) {
  if (S.active && !(await ask('Workout in progress', 'You already have a workout running. Discard it and start a new one?', 'Discard & start', true))) return;
  S.active = { id: uid(), name, start: Date.now(), notes: '', exercises };
  save(true); go('#/active');
}

/* ---------- screen ---------- */
/** "i-j" of the set ticked during this render, so only that row plays the tick animation. */
let justTicked = null;

views.active = () => {
  const a = S.active;
  if (!a) { setTimeout(() => go('#/workout')); return { title: 'Workout', body: '' }; }
  const st = workoutStats(a), progress = setProgress(a);
  return {
    title: a.editing ? 'Edit workout' : 'Log workout',
    back: a.editing ? `#/w/${a.id}` : '#/workout',
    right: `<button class="btn small ${a.editing ? 'primary' : 'ok'}" data-act="finish">${a.editing ? 'Save' : 'Finish'}</button>`,
    body: `
    <input class="title-input" data-field="aw-name" value="${esc(a.name)}" placeholder="Workout name">
    <div class="aw-bar">
      <div><span>Duration</span><b class="${a.editing ? '' : 'elapsed'}">${a.editing ? fmtDur(a.end - a.start) : clock(Date.now() - a.start)}</b></div>
      <div><span>Volume</span><b id="aw-vol">${fmtN(st.vol)} kg</b></div>
      <div><span>Sets done</span><b id="aw-sets">${progress.text}</b></div>
      <div class="aw-prog"><i id="aw-prog" style="width:${progress.pct}%"></i></div>
    </div>
    ${a.exercises.length ? '' : '<div class="empty-state"><div class="big">🏋️</div><b>Empty workout</b>Add your first exercise to get started.</div><div class="mt"></div>'}
    ${a.exercises.map((x, i) => exerciseCard(x, i, a)).join('')}
    <button class="btn soft block lg" data-act="addEx" data-ctx="active">+ Add exercise</button>
    <h2>Notes</h2>
    <textarea data-field="aw-notes" placeholder="How did it feel? Sleep, energy, niggles...">${esc(a.notes)}</textarea>
    <button class="btn danger block mt" data-act="discard">${a.editing ? 'Cancel edits' : 'Discard workout'}</button>`,
    after: keepAwake,
  };
};

function exerciseCard(x, i, a) {
  const ex = getEx(x.exerciseId), T = TYPES[ex.type] || TYPES.weight, prev = prevSets(ex.id, a.id), labels = setLabels(x.sets);
  const emptyKgHint = ex.type === 'weight' || ex.type === 'cardio' ? '' : '0';
  return `
  <div class="card ex-card">
    <div class="row between"><button class="ex-head" data-act="howTo" data-id="${ex.id}">${thumb(ex.id, ex.name)}<span class="grow"><span class="ex-title">${esc(ex.name)}</span><span class="ex-sub">${esc(ex.muscle)} · ${esc(ex.equipment)} · tap for how-to</span></span></button>
      <button class="icon" data-act="exMenu" data-ctx="active" data-i="${i}" aria-label="Exercise options">${ICON.more}</button></div>
    <input class="note" data-field="ex-note" data-i="${i}" value="${esc(x.notes)}" placeholder="Add notes here...">
    <div class="sets">
      <div class="sh"><span>Set</span><span>Previous</span><span>${T.a}</span><span>${T.b}</span><span>${ICON.check}</span></div>
      ${x.sets.map((s, j) => { const p = prev[j]; return `
      <div class="sr ${s.done ? 'done' : ''} ${s.done && justTicked === `${i}-${j}` ? 'just' : ''}">
        <button class="setno t-${s.type}" data-act="setMenu" data-i="${i}" data-j="${j}">${labels[j]}</button>
        <button class="prev" data-act="usePrev" data-i="${i}" data-j="${j}">${p ? esc(setText(p, ex.type)) : '–'}</button>
        <input inputmode="decimal" data-field="kg" data-i="${i}" data-j="${j}" value="${esc(s.kg)}" placeholder="${p ? fmtN(num(p.kg)) : emptyKgHint}">
        <input inputmode="${ex.type === 'cardio' ? 'decimal' : 'numeric'}" data-field="reps" data-i="${i}" data-j="${j}" value="${esc(s.reps)}" placeholder="${p ? fmtN(num(p.reps)) : ''}">
        <button class="tick" data-act="tick" data-i="${i}" data-j="${j}" aria-label="Complete set">${ICON.check}</button>
      </div>`; }).join('')}
    </div>
    <button class="btn ghost block" data-act="addSet" data-i="${i}">+ Add set</button>
  </div>`;
}

/** Update volume and sets-done while typing, without re-rendering (which would close the keyboard). */
function updateLiveStats() {
  const st = workoutStats(S.active), sp = setProgress(S.active), vol = $('#aw-vol'), sets = $('#aw-sets'), bar = $('#aw-prog');
  if (vol) vol.textContent = fmtN(st.vol) + ' kg';
  if (sets) sets.textContent = sp.text;
  if (bar) bar.style.width = sp.pct + '%';
}

/** Called twice a second: keep every elapsed-time display ticking. */
export function updateElapsed() {
  if (!S.active) return;
  document.querySelectorAll('.elapsed').forEach(e => { e.textContent = clock(Date.now() - S.active.start); });
}

/* ---------- screen wake lock: stop the phone locking between sets ---------- */
let wakeLock = null;
export async function keepAwake() {
  try {
    if (!wakeLock && 'wakeLock' in navigator && S.active && !S.active.editing && !document.hidden) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (e) { /* not supported */ }
}
function releaseWake() {
  try { if (wakeLock) wakeLock.release(); } catch (e) { /* already released */ }
  wakeLock = null;
}

/* ---------- finishing ---------- */
/** Sets that have numbers typed in but were not ticked. */
function filledButUnticked(a) {
  return a.exercises.flatMap(x => {
    const cardio = getEx(x.exerciseId).type === 'cardio';
    return x.sets.filter(s => !s.done && (num(s.reps) > 0 || (cardio && num(s.kg) > 0)));
  });
}

async function finish() {
  const a = S.active;
  const done = a.exercises.reduce((n, x) => n + doneSets(x).length, 0);
  const undone = a.exercises.reduce((n, x) => n + x.sets.filter(s => !s.done).length, 0);
  if (!done) {
    const filled = filledButUnticked(a);
    if (!filled.length) return info('No completed sets yet', 'Tick ✓ on the sets you have done, or use Discard workout at the bottom of the page.');
    if (!(await ask('Mark filled sets as done?', `You entered ${plural(filled.length, 'set')} but didn't tick ✓. Mark them done and finish?`, 'Mark done & finish'))) return;
    filled.forEach(s => { s.done = true; if (s.kg === '') s.kg = '0'; });
    return finish();
  }
  const msg = undone ? `${plural(undone, 'set')} not ticked will be removed.` : `${plural(done, 'set')} done. Nice work.`;
  if (!(await ask(a.editing ? 'Save changes?' : 'Finish workout?', msg, a.editing ? 'Save' : 'Finish', false, a.editing ? '' : shareSwitch()))) return;
  // Only ticked sets are kept, stored as numbers
  const w = {
    id: a.id, name: a.name.trim() || 'Workout', start: a.start, end: a.editing ? a.end : Date.now(), notes: a.notes || '',
    exercises: a.exercises
      .map(x => ({ exerciseId: x.exerciseId, notes: x.notes || '', sets: doneSets(x).map(s => ({ kg: num(s.kg), reps: num(s.reps), type: s.type, done: true })) }))
      .filter(x => x.sets.length),
    ...(a.crewPost ? { crewPost: a.crewPost } : {}), // still shared after an edit
  };
  const k = S.workouts.findIndex(o => o.id === w.id);
  if (k >= 0) S.workouts[k] = w; else S.workouts.push(w);
  S.active = null; releaseWake(); save(true);
  if (a.editing) updatePost(w); else shareIfWanted(w);
  go(`#/w/${w.id}${a.editing ? '' : '/new'}`);
}

/* ---------- actions ---------- */
const setIndex = el => [+el.dataset.i, +el.dataset.j];

Object.assign(actions, {
  finish,
  discard: async () => {
    const a = S.active;
    if (!(await ask(a.editing ? 'Discard your edits?' : 'Discard workout?', a.editing ? 'The workout stays as it was.' : 'Nothing from this session will be saved.', 'Discard', true))) return;
    S.active = null; releaseWake(); save(true);
    go(a.editing ? `#/w/${a.id}` : '#/workout');
  },

  setMenu: el => {
    const [i, j] = setIndex(el), s = S.active.exercises[i].sets[j];
    menu('Set type', [...SET_TYPES.map(([k, l]) => [l, 'setType', { i, j, type: k }, s.type === k ? 'on' : '']), ['Delete set', 'delSet', { i, j }, 'danger']]);
  },
  setType: el => { const [i, j] = setIndex(el); S.active.exercises[i].sets[j].type = el.dataset.type; save(); closeSheet(); render(); },
  delSet: el => { const [i, j] = setIndex(el); S.active.exercises[i].sets.splice(j, 1); save(); closeSheet(); render(); },

  /** New set copies the last one, so you only change what's different. */
  addSet: el => {
    const x = S.active.exercises[+el.dataset.i], last = x.sets[x.sets.length - 1];
    x.sets.push(newSet(last ? { kg: last.kg, reps: last.reps, type: last.type === 'warmup' ? 'normal' : last.type } : {}));
    save(); render();
  },
  /** Tap the "Previous" value to copy it into this set. */
  usePrev: el => {
    const [i, j] = setIndex(el), x = S.active.exercises[i], p = prevSets(x.exerciseId, S.active.id)[j];
    if (!p) return;
    Object.assign(x.sets[j], { kg: String(num(p.kg)), reps: String(num(p.reps)) });
    save(); render();
  },
  /** Tick a set done (or untick it). Empty boxes take last time's numbers. */
  tick: el => {
    unlockAudio();
    const [i, j] = setIndex(el), x = S.active.exercises[i], s = x.sets[j], ex = getEx(x.exerciseId);
    if (s.done) { s.done = false; save(); render(); return; }
    const p = prevSets(x.exerciseId, S.active.id)[j];
    if (s.kg === '' && p) s.kg = String(num(p.kg));
    if (s.reps === '' && p) s.reps = String(num(p.reps));
    const hasValue = ex.type === 'cardio' ? num(s.kg) > 0 || num(s.reps) > 0 : num(s.reps) > 0;
    if (!hasValue) {
      toast(`Enter ${(TYPES[ex.type] || TYPES.weight).b.toLowerCase()} first`);
      const input = document.querySelector(`input[data-field="reps"][data-i="${i}"][data-j="${j}"]`);
      if (input) input.focus();
      return;
    }
    if (s.kg === '') s.kg = '0';
    s.done = true;
    justTicked = `${i}-${j}`;
    if (navigator.vibrate) navigator.vibrate(12);
    startRest(); save(); render();
    justTicked = null;
  },
});

Object.assign(fields, {
  'aw-name': el => { S.active.name = el.value; save(); },
  'aw-notes': el => { S.active.notes = el.value; save(); },
  'ex-note': el => { S.active.exercises[+el.dataset.i].notes = el.value; save(); },
  kg: el => { S.active.exercises[+el.dataset.i].sets[+el.dataset.j].kg = el.value; updateLiveStats(); save(); },
  reps: el => { S.active.exercises[+el.dataset.i].sets[+el.dataset.j].reps = el.value; updateLiveStats(); save(); },
});
