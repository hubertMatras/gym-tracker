/* Routine editor (#/routine/<id>): name, exercises and how many sets of each. */

import { S, save } from '../core/store.js';
import { views, actions, fields } from '../core/registry.js';
import { render, go } from '../core/router.js';
import { esc, plural } from '../core/utils.js';
import { getEx } from '../core/workouts.js';
import { ICON } from '../ui/icons.js';
import { ask } from '../ui/sheets.js';
import { thumb } from '../ui/media.js';

const MIN_SETS = 1, MAX_SETS = 10;
const findRoutine = id => S.routines.find(r => r.id === id);

function exerciseRow(r, x, i) {
  const ex = getEx(x.exerciseId);
  return `
      <div class="card rex">
        <div class="row">
          <button class="thumb-btn" data-act="howTo" data-id="${ex.id}" aria-label="How to do ${esc(ex.name)}">${thumb(ex.id, ex.name)}</button>
          <div class="grow"><b class="rex-name">${esc(ex.name)}</b><div class="small muted">${esc(ex.muscle)} · ${esc(ex.equipment)}</div></div>
          <button class="icon" data-act="exMenu" data-ctx="routine:${r.id}" data-i="${i}" aria-label="Options">${ICON.more}</button>
        </div>
        <div class="row between rex-foot"><span class="small muted">Sets</span>
          <div class="stepper"><button data-act="rSets" data-id="${r.id}" data-i="${i}" data-d="-1">−</button><span>${plural(x.sets, 'set')}</span><button data-act="rSets" data-id="${r.id}" data-i="${i}" data-d="1">+</button></div></div>
      </div>`;
}

views.routine = id => {
  const r = findRoutine(id);
  if (!r) return { title: 'Routine', back: '#/workout', body: '<p class="empty">Routine not found.</p>' };
  return {
    title: 'Routine', back: '#/workout',
    body: `
    <input class="title-input" data-field="r-name" data-id="${r.id}" value="${esc(r.name)}" placeholder="Routine name">
    <h2>Exercises</h2>
    ${r.exercises.length ? r.exercises.map((x, i) => exerciseRow(r, x, i)).join('') : '<p class="empty">Add the exercises you do on this day.</p>'}
    <button class="btn block" data-act="addEx" data-ctx="routine:${r.id}">+ Add exercises</button>
    <button class="btn primary block mt" data-act="startRoutine" data-id="${r.id}">Start routine</button>
    <button class="btn danger block mt" data-act="delRoutine" data-id="${r.id}">Delete routine</button>`,
  };
};

Object.assign(actions, {
  rSets: el => {
    const x = findRoutine(el.dataset.id).exercises[+el.dataset.i];
    x.sets = Math.min(MAX_SETS, Math.max(MIN_SETS, x.sets + +el.dataset.d));
    save(); render();
  },
  delRoutine: async el => {
    if (!(await ask('Delete routine?', 'Your logged workouts are not affected.', 'Delete', true))) return;
    S.routines = S.routines.filter(r => r.id !== el.dataset.id);
    save(); go('#/workout');
  },
});

Object.assign(fields, {
  'r-name': el => { findRoutine(el.dataset.id).name = el.value; save(); },
});
