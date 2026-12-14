/* Add, reorder, replace and remove exercises. Shared by the routine editor and the live workout.
   Buttons say which list they act on with data-ctx: "active" or "routine:<id>". */

import { S, save } from '../core/store.js';
import { actions } from '../core/registry.js';
import { render } from '../core/router.js';
import { getEx, newSet, prevSets } from '../core/workouts.js';
import { closeSheet, menu } from '../ui/sheets.js';
import { openPicker } from './exercise-picker.js';

const ROUTINE_DEFAULT_SETS = 3;

/** The exercise list a data-ctx refers to. */
function listFor(ctx) {
  if (!ctx || ctx === 'active') return S.active ? S.active.exercises : [];
  const r = S.routines.find(r => r.id === ctx.split(':')[1]);
  return r ? r.exercises : [];
}

/** New exercise in a live workout: as many empty sets as working sets last time (1 to 6). */
function newWorkoutExercise(id) {
  const lastTime = prevSets(id, S.active.id).filter(s => s.type !== 'warmup').length;
  return { exerciseId: id, notes: '', sets: Array.from({ length: Math.min(6, Math.max(1, lastTime)) }, () => newSet()) };
}

const changed = () => { save(); closeSheet(); render(); };

Object.assign(actions, {
  addEx: el => {
    const ctx = el.dataset.ctx;
    openPicker(ids => {
      const list = listFor(ctx);
      ids.forEach(id => list.push(ctx === 'active' ? newWorkoutExercise(id) : { exerciseId: id, sets: ROUTINE_DEFAULT_SETS }));
      changed();
      if (ctx === 'active') setTimeout(() => scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 50);
    });
  },
  exMenu: el => {
    const ctx = el.dataset.ctx, i = +el.dataset.i, list = listFor(ctx), ex = getEx(list[i].exerciseId), d = { ctx, i };
    menu(ex.name, [
      ['View history & records', 'openEx', { id: ex.id }],
      ...(i > 0 ? [['Move up', 'exMove', { ...d, d: -1 }]] : []),
      ...(i < list.length - 1 ? [['Move down', 'exMove', { ...d, d: 1 }]] : []),
      ['Replace exercise', 'exReplace', d],
      ['Remove exercise', 'exRemove', d, 'danger'],
    ]);
  },
  exMove: el => {
    const list = listFor(el.dataset.ctx), i = +el.dataset.i, j = i + +el.dataset.d;
    [list[i], list[j]] = [list[j], list[i]];
    changed();
  },
  exRemove: el => { listFor(el.dataset.ctx).splice(+el.dataset.i, 1); changed(); },
  exReplace: el => {
    const list = listFor(el.dataset.ctx), i = +el.dataset.i;
    openPicker(ids => { list[i].exerciseId = ids[0]; changed(); }, true);
  },
});
