/* History tab (#/history) and a finished workout (#/w/<id>, or #/w/<id>/new straight after finishing). */

import { S, save } from '../core/store.js';
import { views, actions } from '../core/registry.js';
import { go } from '../core/router.js';
import { uid, esc, num, plural, fmtN, fmtDate, fmtTime, fmtDur, e1rm, relDay } from '../core/utils.js';
import { getEx, byNewest, byOldest, workingSets, setLabels, setText, workoutStats, computePRs, weekStreak, fromTemplate } from '../core/workouts.js';
import { toast } from '../ui/dom.js';
import { MINI } from '../ui/icons.js';
import { ask, askText } from '../ui/sheets.js';
import { thumb, thumbStrip } from '../ui/media.js';
import { startWorkout } from './active-workout.js';
import { deletePost } from '../core/crew.js';
import { shareCard } from './crew-share.js';

const monthOf = ts => new Date(ts).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const findWorkout = id => S.workouts.find(w => w.id === id);

/* ---------- list ---------- */
function workoutCard(w, prCount) {
  const st = workoutStats(w), names = w.exercises.map(x => getEx(x.exerciseId).name);
  return `<a class="card link" href="#/w/${w.id}">
      <div class="row between"><div class="grow"><div class="card-title">${esc(w.name)}</div><div class="small muted">${relDay(w.start)} · ${fmtTime(w.start)}</div></div>${prCount ? `<span class="pr">🏆 ${prCount} PR${prCount > 1 ? 's' : ''}</span>` : ''}</div>
      <div class="meta"><span>${MINI.time}${fmtDur(st.dur)}</span><span>${MINI.weight}${fmtN(st.vol)} kg</span><span>${MINI.sets}${plural(st.sets, 'set')}</span></div>
      ${thumbStrip(w.exercises.map(x => x.exerciseId))}
      <div class="small muted mt">${esc(names.slice(0, 3).join(' · '))}${names.length > 3 ? ` · +${names.length - 3} more` : ''}</div>
    </a>`;
}

views.history = () => {
  const ws = byNewest();
  if (!ws.length) return { title: 'History', body: '<div class="empty-state"><div class="big">🗓️</div><b>No workouts yet</b>Finish your first session and it will appear here.</div>' };
  const prs = computePRs().byW;
  let month = '', out = '';
  for (const w of ws) {
    const m = monthOf(w.start);
    if (m !== month) {
      month = m;
      const n = ws.filter(x => monthOf(x.start) === m).length;
      out += `<div class="section-head"><h2>${m}</h2><span class="small muted">${plural(n, 'workout')}</span></div>`;
    }
    out += workoutCard(w, (prs.get(w.id) || []).length);
  }
  return { title: 'History', body: out };
};

/* ---------- one workout ---------- */
function celebration(w, prCount) {
  const number = byOldest().findIndex(x => x.id === w.id) + 1, streak = weekStreak();
  return `<div class="celebrate"><div class="big">${prCount ? '🏆' : '🎉'}</div><b>Workout complete!</b>
      <div class="small muted">That's workout #${number}${streak > 1 ? ` · 🔥 ${streak}-week streak` : ''}${prCount ? ` · ${plural(prCount, 'new PR')}` : ''}</div></div>`;
}

function exerciseSummary(x) {
  const ex = getEx(x.exerciseId), labels = setLabels(x.sets);
  return `
      <div class="card"><a class="ex-head" href="#/ex/${ex.id}">${thumb(ex.id, ex.name)}<span class="grow"><span class="ex-title">${esc(ex.name)}</span><span class="ex-sub">${esc(ex.muscle)} · ${esc(ex.equipment)}</span></span><span class="chev">›</span></a>
        ${x.notes ? `<div class="small muted mt">${esc(x.notes)}</div>` : ''}
        <div class="mt">${x.sets.map((s, j) => `<div class="wset"><span class="lbl t-${s.type}">${labels[j]}</span><span class="grow">${esc(setText(s, ex.type))}</span>${ex.type === 'weight' && num(s.reps) > 1 ? `<span class="small muted">1RM ≈ ${fmtN(e1rm(s.kg, s.reps))}</span>` : ''}</div>`).join('')}</div>
      </div>`;
}

views.w = (id, extra) => {
  const w = findWorkout(id);
  if (!w) return { title: 'Workout', back: '#/history', body: '<p class="empty">Workout not found.</p>' };
  const st = workoutStats(w), prs = computePRs().byW.get(w.id) || [];
  return {
    title: 'Workout', back: '#/history',
    body: `
    ${extra === 'new' ? celebration(w, prs.length) : ''}
    <div class="title-input" style="border:0">${esc(w.name)}</div>
    <div class="muted small">${fmtDate(w.start)} · ${fmtTime(w.start)}</div>
    <div class="stats"><div><span>Duration</span><b>${fmtDur(st.dur)}</b></div><div><span>Volume</span><b>${fmtN(st.vol)} kg</b></div><div><span>Sets</span><b>${st.sets}</b></div></div>
    ${prs.length ? `<div class="card" style="border-color:rgba(255,181,71,.3);background:var(--warn-bg)"><b style="color:var(--warn)">🏆 Personal records</b>${prs.map(p => `<div class="small mt">${esc(getEx(p.exerciseId).name)}: ${p.label} <b>${fmtN(p.value)} ${p.unit}</b></div>`).join('')}</div>` : ''}
    ${w.notes ? `<div class="card small">${esc(w.notes).replace(/\n/g, '<br>')}</div>` : ''}
    ${w.exercises.map(exerciseSummary).join('')}
    ${shareCard(w)}
    <div class="btns">
      <button class="btn" data-act="editW" data-id="${w.id}">Edit</button>
      <button class="btn" data-act="repeatW" data-id="${w.id}">Repeat</button>
      <button class="btn" data-act="saveRoutineFromW" data-id="${w.id}">Save as routine</button>
      <button class="btn danger" data-act="delW" data-id="${w.id}">Delete</button>
    </div>`,
  };
};

Object.assign(actions, {
  /** Edit a past workout on the logging screen. Changes only apply when you tap Save. */
  editW: async el => {
    if (S.active && !(await ask('Workout in progress', 'Discard it to edit this one?', 'Discard & edit', true))) return;
    const w = findWorkout(el.dataset.id);
    S.active = { ...JSON.parse(JSON.stringify(w)), editing: true };
    save(true); go('#/active');
  },
  repeatW: el => {
    const w = findWorkout(el.dataset.id);
    startWorkout(w.name, fromTemplate(w.exercises.map(x => ({ exerciseId: x.exerciseId, setTypes: x.sets.map(s => s.type) }))));
  },
  saveRoutineFromW: async el => {
    const w = findWorkout(el.dataset.id), name = await askText('Save as routine', 'Routine name', w.name, 'Save');
    if (!name) return;
    const r = { id: uid(), name, exercises: w.exercises.map(x => ({ exerciseId: x.exerciseId, sets: workingSets(x).length || x.sets.length })) };
    S.routines.push(r); save();
    toast('Routine saved');
    go('#/routine/' + r.id);
  },
  delW: async el => {
    if (!(await ask('Delete workout?', 'It will be removed from your history and charts. This cannot be undone.', 'Delete', true))) return;
    const w = findWorkout(el.dataset.id);
    if (w) deletePost(w);
    S.workouts = S.workouts.filter(w => w.id !== el.dataset.id);
    save(true); go('#/history');
  },
});
