/* Searchable exercise list pieces, shared by the Exercises tab and the exercise picker. */

import { MUSCLES } from '../config.js';
import { S } from '../core/store.js';
import { esc } from '../core/utils.js';
import { thumb } from '../ui/media.js';

/** Exercises matching every search word (in name, equipment or muscle) and the muscle filter, A to Z. */
export function filterExercises(query, muscle) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return S.exercises
    .filter(e => (muscle === 'All' || e.muscle === muscle) && words.every(w => (e.name + ' ' + e.equipment + ' ' + e.muscle).toLowerCase().includes(w)))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** List rows. use = usage counts. selected = ids picked so far (picker mode: rows toggle and show their pick order). */
export function exerciseRows(list, use, selected) {
  if (!list.length) return '<p class="empty">No exercises match. Create a custom one below.</p>';
  return list.map(e => {
    const k = selected ? selected.indexOf(e.id) : -1;
    return `
    <div class="list-item ${k >= 0 ? 'sel' : ''}" data-act="${selected ? 'pickToggle' : 'openEx'}" data-id="${e.id}">
      ${thumb(e.id, e.name, k >= 0 ? k + 1 : '')}
      <div class="grow"><b>${esc(e.name)}</b><div class="small muted">${esc(e.muscle)} · ${esc(e.equipment)}${e.custom ? ' · custom' : ''}</div></div>
      ${use.get(e.id) ? `<span class="small muted">${use.get(e.id)}×</span>` : ''}
    </div>`;
  }).join('');
}

/** Muscle filter chips. act = action run on tap, on = selected muscle. */
export function muscleChips(act, on) {
  return `<div class="chips">${['All', ...MUSCLES].map(m => `<button class="chip ${m === on ? 'on' : ''}" data-act="${act}" data-m="${m}">${m}</button>`).join('')}</div>`;
}
