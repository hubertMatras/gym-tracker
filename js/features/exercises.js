/* Exercises tab (#/exercises), exercise detail (#/ex/<id>), custom exercise form and the how-to sheet. */

import { TYPES, MUSCLES, EQUIPMENT } from '../config.js';
import { S, save } from '../core/store.js';
import { views, actions, fields } from '../core/registry.js';
import { render, go } from '../core/router.js';
import { uid, esc, plural, fmtN, fmtDate } from '../core/utils.js';
import { getEx, byOldest, usageCount, doneSets, workingSets, setLabels, setText, prKinds, sessionMetrics } from '../core/workouts.js';
import { $, toast } from '../ui/dom.js';
import { openSheet, closeSheet, ask } from '../ui/sheets.js';
import { howTo } from '../ui/media.js';
import { lineChart } from '../ui/charts.js';
import { filterExercises, exerciseRows, muscleChips } from './exercise-list-ui.js';
import { currentPicker, pickNewExercise } from './exercise-picker.js';

/** Search box and muscle filter on the Exercises tab (kept while the app is open). */
const filter = { q: '', m: 'All' };
/** Chosen chart metric per exercise id. */
const chartMetric = {};

const refreshList = () => { $('#exList').innerHTML = exerciseRows(filterExercises(filter.q, filter.m), usageCount()); };

/* ---------- library ---------- */
views.exercises = () => ({
  title: 'Exercises',
  right: `<button class="btn small ghost" data-act="newExercise">+ New</button>`,
  body: `
    <input class="search" type="search" data-field="exq" value="${esc(filter.q)}" placeholder="Search ${S.exercises.length} exercises">
    <div id="exChips">${muscleChips('exMuscle', filter.m)}</div>
    <div class="card" id="exList">${exerciseRows(filterExercises(filter.q, filter.m), usageCount())}</div>
    <button class="btn block" data-act="newExercise">+ Create custom exercise</button>`,
});

/* ---------- detail ---------- */
views.ex = id => {
  const ex = S.exercises.find(e => e.id === id);
  if (!ex) return { title: 'Exercise', back: '#/exercises', body: '<p class="empty">Exercise not found.</p>' };

  const sessions = [];
  for (const w of byOldest()) {
    const x = w.exercises.find(x => x.exerciseId === id);
    if (x && workingSets(x).length) sessions.push({ w, x, ds: workingSets(x) });
  }

  const metrics = sessionMetrics(ex.type);
  const metric = metrics.find(m => m[0] === chartMetric[id]) || metrics[0];
  const [metricKey, , metricValue, metricUnit] = metric;

  const records = prKinds(ex.type).map(([, label, f, unit]) => {
    let best = 0, when = 0;
    sessions.forEach(s => s.ds.forEach(set => { const v = f(set); if (v > best) { best = v; when = s.w.start; } }));
    return `<div><span>${label}</span><b>${best ? fmtN(best) + ' ' + unit : '–'}</b>${when ? `<small>${fmtDate(when)}</small>` : ''}</div>`;
  }).join('');

  const history = sessions.slice().reverse().map(s => `<a class="card link" href="#/w/${s.w.id}">
      <div class="row between"><b>${esc(s.w.name)}</b><span class="small muted">${fmtDate(s.w.start)}</span></div>
      ${doneSets(s.x).map((set, j, arr) => `<div class="wset"><span class="lbl t-${set.type}">${setLabels(arr)[j]}</span><span class="grow">${esc(setText(set, ex.type))}</span></div>`).join('')}</a>`).join('');

  const timesUsed = usageCount().get(id) || 0;
  return {
    title: ex.name, back: '#/exercises',
    right: `<button class="btn small ghost" data-act="editEx" data-id="${id}">Edit</button>`,
    body: `
    <div class="muted small" style="margin-bottom:10px">${esc(ex.muscle)} · ${esc(ex.equipment)} · ${esc(TYPES[ex.type].label)}</div>
    <div class="card">${howTo(ex, !sessions.length)}</div>
    <h2>Personal records</h2><div class="records">${records}</div>
    <h2>Progress</h2>
    <div class="card">
      <div class="chips">${metrics.map(m => `<button class="chip ${m[0] === metricKey ? 'on' : ''}" data-act="exMetric" data-id="${id}" data-k="${m[0]}">${m[1]}</button>`).join('')}</div>
      ${lineChart(sessions.map(s => ({ x: s.w.start, y: metricValue(s.ds) })), metricUnit)}
    </div>
    <h2>History · ${plural(sessions.length, 'session')}</h2>
    ${sessions.length ? history : '<p class="empty">Not logged yet.</p>'}
    ${ex.custom && !timesUsed ? `<button class="btn danger block mt" data-act="delEx" data-id="${id}">Delete exercise</button>` : ''}`,
  };
};

/* ---------- create / edit form ---------- */
/** from = 'picker' when opened from the exercise picker, so Cancel goes back to it. */
function exerciseForm(ex, from) {
  const options = (list, selected) => list.map(o => {
    const [value, label] = Array.isArray(o) ? o : [o, o];
    return `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(label)}</option>`;
  }).join('');
  const picker = currentPicker();
  const defaultMuscle = picker && picker.m !== 'All' ? picker.m : 'Chest';
  openSheet(`<h3>${ex ? 'Edit exercise' : 'New exercise'}</h3>
    <label>Name<input id="f-name" value="${esc(ex ? ex.name : (picker && picker.q) || '')}" placeholder="e.g. Incline Smith Press"></label>
    <label>Muscle group<select id="f-muscle">${options(MUSCLES, ex ? ex.muscle : defaultMuscle)}</select></label>
    <label>Equipment<select id="f-equip">${options(EQUIPMENT, ex ? ex.equipment : 'Machine')}</select></label>
    <label>What to track<select id="f-type">${options(Object.entries(TYPES).map(([k, t]) => [k, t.label]), ex ? ex.type : 'weight')}</select></label>
    <div class="btns"><button class="btn" data-act="${from === 'picker' ? 'backToPicker' : 'closeSheet'}">Cancel</button>
    <button class="btn primary" data-act="saveEx" data-id="${ex ? ex.id : ''}" data-from="${from || ''}">Save</button></div>`);
}

function saveExercise(el) {
  const name = $('#f-name').value.trim(), id = el.dataset.id;
  if (!name) return toast('Give the exercise a name');
  if (S.exercises.some(e => e.id !== id && e.name.toLowerCase() === name.toLowerCase())) return toast('An exercise with that name already exists');
  const data = { name, muscle: $('#f-muscle').value, equipment: $('#f-equip').value, type: $('#f-type').value };
  let savedId = id;
  if (id) Object.assign(getEx(id), data);
  else { savedId = 'c-' + uid(); S.exercises.push({ id: savedId, ...data, custom: true }); }
  save();
  const picker = currentPicker();
  if (el.dataset.from === 'picker' && picker) {
    const single = picker.single;
    pickNewExercise(savedId);
    if (single) return; // the picker has already closed and used it
  } else { closeSheet(); render(); }
  toast(id ? 'Exercise updated' : 'Exercise created');
}

/* ---------- actions ---------- */
Object.assign(actions, {
  openEx: el => go('#/ex/' + el.dataset.id),
  howTo: el => {
    const ex = getEx(el.dataset.id);
    openSheet(`<div class="sheet-head"><h3 style="margin:0">${esc(ex.name)}</h3><button class="btn small" data-act="closeSheet">Close</button></div>
      ${howTo(ex)}<a class="btn ghost block mt" href="#/ex/${ex.id}">History &amp; records ›</a>`);
  },
  exMuscle: el => { filter.m = el.dataset.m; $('#exChips').innerHTML = muscleChips('exMuscle', filter.m); refreshList(); },
  exMetric: el => { chartMetric[el.dataset.id] = el.dataset.k; render(); },
  newExercise: el => exerciseForm(null, el.dataset.from),
  editEx: el => exerciseForm(getEx(el.dataset.id)),
  saveEx: saveExercise,
  delEx: async el => {
    if (!(await ask('Delete exercise?', 'This custom exercise will be removed from the library and your routines.', 'Delete', true))) return;
    const id = el.dataset.id;
    S.exercises = S.exercises.filter(e => e.id !== id);
    S.routines.forEach(r => { r.exercises = r.exercises.filter(x => x.exerciseId !== id); });
    save(); go('#/exercises');
  },
});

Object.assign(fields, {
  exq: el => { filter.q = el.value; refreshList(); },
});
