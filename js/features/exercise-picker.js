/* "Add exercises" / "Replace exercise" sheet: search, filter by muscle, tap to select. */

import { actions, fields, onSheetClose } from '../core/registry.js';
import { esc } from '../core/utils.js';
import { usageCount } from '../core/workouts.js';
import { $, toast } from '../ui/dom.js';
import { openSheet } from '../ui/sheets.js';
import { filterExercises, exerciseRows, muscleChips } from './exercise-list-ui.js';

/** Open picker state, or null. sel = picked ids in order, q = search, m = muscle, single = replace mode (one tap picks). */
let picker = null;
export const currentPicker = () => picker;

/** Open the picker. onDone(ids) runs when exercises are chosen. single = pick exactly one. */
export function openPicker(onDone, single) {
  picker = { sel: [], q: '', m: 'All', onDone, single };
  renderPicker();
}

function renderPicker() {
  const p = picker;
  openSheet(`<div class="sheet-head"><button class="btn small" data-act="closeSheet">Cancel</button><b>${p.single ? 'Replace exercise' : 'Add exercises'}</b>
    ${p.single ? '<span class="sp"></span>' : `<button class="btn small primary" data-act="pickDone" id="pickBtn">Add${p.sel.length ? ' (' + p.sel.length + ')' : ''}</button>`}</div>
    <input class="search" type="search" data-field="pq" placeholder="Search exercises" value="${esc(p.q)}">
    <div id="pickChips">${muscleChips('pickMuscle', p.m)}</div>
    <div id="pickList">${exerciseRows(filterExercises(p.q, p.m), usageCount(), p.sel)}</div>
    <button class="btn block mt" data-act="newExercise" data-from="picker">+ Create custom exercise</button>`, 'tall');
}

/** Redraw only the list and the Add button, so the search box keeps focus. */
function refreshList() {
  $('#pickList').innerHTML = exerciseRows(filterExercises(picker.q, picker.m), usageCount(), picker.sel);
  const btn = $('#pickBtn');
  if (btn) btn.textContent = 'Add' + (picker.sel.length ? ` (${picker.sel.length})` : '');
}

/** After creating a custom exercise from the picker: select it and go back to the list. */
export function pickNewExercise(id) {
  picker.q = ''; picker.m = 'All';
  if (picker.single) return picker.onDone([id]);
  picker.sel.push(id);
  renderPicker();
}

onSheetClose(() => { picker = null; });

Object.assign(actions, {
  pickToggle: el => {
    const id = el.dataset.id;
    if (picker.single) return picker.onDone([id]);
    const k = picker.sel.indexOf(id);
    if (k >= 0) picker.sel.splice(k, 1); else picker.sel.push(id);
    refreshList();
  },
  pickMuscle: el => { picker.m = el.dataset.m; $('#pickChips').innerHTML = muscleChips('pickMuscle', picker.m); refreshList(); },
  pickDone: () => { if (!picker.sel.length) return toast('Tap exercises to select them'); picker.onDone(picker.sel); },
  backToPicker: () => renderPicker(),
});

Object.assign(fields, {
  pq: el => { picker.q = el.value; refreshList(); },
});
