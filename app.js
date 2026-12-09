'use strict';
/* IronLog: personal gym tracker. All data is stored on this device (localStorage).
   Use Settings > Export backup regularly. */

const APP_VERSION = '1.0.0';
const KEY = 'ironlog.v1';
const TYPES = {
  weight: { a: 'kg', b: 'Reps', label: 'Weight & reps' },
  bodyweight: { a: '+kg', b: 'Reps', label: 'Bodyweight reps (+ optional weight)' },
  time: { a: '+kg', b: 'Sec', label: 'Duration (seconds)' },
  cardio: { a: 'km', b: 'Min', label: 'Distance & time' },
};
const MUSCLES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Quads', 'Hamstrings', 'Glutes', 'Adductors', 'Calves', 'Core', 'Full body', 'Cardio'];
const EQUIP = ['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Smith machine', 'EZ bar', 'Kettlebell', 'Bodyweight', 'Band', 'Other'];
const SET_TYPES = [['normal', 'Normal set'], ['warmup', 'Warm-up'], ['drop', 'Drop set'], ['failure', 'Failure']];

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : 0; };
const r1 = n => Math.round(n * 10) / 10;
const fmtN = n => r1(n).toLocaleString('en-GB');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fmtDate = ts => new Date(ts).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const fmtShort = ts => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const fmtTime = ts => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
function fmtDur(ms) { const m = Math.max(0, Math.round(ms / 60000)), h = Math.floor(m / 60); return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`; }
function clock(ms) { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0'); }
const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
function weekStart(ts) { const d = new Date(ts); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); }
function e1rm(kg, reps) { kg = num(kg); reps = num(reps); if (kg <= 0 || reps <= 0) return 0; return reps === 1 ? kg : kg * (1 + reps / 30); }
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200); }
const initials = name => name.split(/[\s-]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';

/* ---------- exercise photos & instructions (exercise-info.js, from free-exercise-db) ---------- */
const media = id => (typeof EXERCISE_INFO !== 'undefined' && EXERCISE_INFO[id]) || null;
function thumb(id, name, badge) {
  const m = media(id);
  return `<div class="avatar ${m ? 'has-img' : ''}">${m ? `<img src="${m.images[0]}" loading="lazy" alt="">` : esc(initials(name))}${badge ? `<span class="badge">${badge}</span>` : ''}</div>`;
}
function demo(id) {
  const m = media(id);
  if (!m) return '<div class="demo empty">No demo photo for this exercise yet</div>';
  return `<div class="demo"><img src="${m.images[0]}" alt="Start position"><img class="end" src="${m.images[1] || m.images[0]}" alt="End position"></div>`;
}
function howTo(ex, open = true) {
  const m = media(ex.id), yt = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(ex.name + ' exercise proper form');
  const meta = m ? [m.level && cap(m.level), m.primary.length && 'Targets: ' + m.primary.join(', '), m.secondary.length && 'Also works: ' + m.secondary.join(', ')].filter(Boolean).join(' · ') : '';
  return `${demo(ex.id)}
    ${meta ? `<div class="small muted mt">${esc(meta)}</div>` : ''}
    ${m && m.steps.length ? `<details class="mt" ${open ? 'open' : ''}><summary>How to do it</summary><ol class="steps">${m.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></details>` : ''}
    <a class="btn block mt" href="${yt}" target="_blank" rel="noopener">▶ Watch form videos on YouTube</a>`;
}

/* ---------- state ---------- */
function defaultState() {
  return { version: 1, exercises: SEED_EXERCISES.map(e => ({ ...e })), routines: [], workouts: [], body: { height: '', goal: '', entries: [] }, active: null, settings: { rest: 90, lastBackup: null } };
}
function mergeSeed(s) {
  const ids = new Set(s.exercises.map(e => e.id));
  SEED_EXERCISES.forEach(e => { if (!ids.has(e.id)) s.exercises.push({ ...e }); });
  s.settings = Object.assign({ rest: 90, lastBackup: null }, s.settings);
  s.routines = s.routines || []; s.workouts = s.workouts || [];
  s.body = Object.assign({ height: '', goal: '', entries: [] }, s.body);
  return s;
}
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.version) return mergeSeed(s); } catch (e) { console.error(e); }
  return defaultState();
}
let S = load();
let saveTimer;
function save(now) {
  clearTimeout(saveTimer);
  const write = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save data: ' + e.message); } };
  if (now) write(); else saveTimer = setTimeout(write, 250);
}
addEventListener('pagehide', () => save(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) save(true); });

const getEx = id => S.exercises.find(e => e.id === id) || { id, name: 'Deleted exercise', muscle: '', equipment: '', type: 'weight' };
const doneSets = x => x.sets.filter(s => s.done);
const workingSets = x => x.sets.filter(s => s.done && s.type !== 'warmup');
const byNewest = () => [...S.workouts].sort((a, b) => b.start - a.start);
const byOldest = () => [...S.workouts].sort((a, b) => a.start - b.start);
const newSet = (o = {}) => ({ kg: '', reps: '', type: 'normal', done: false, ...o });
const isLoad = t => t === 'weight' || t === 'bodyweight';

function wStats(w) {
  let vol = 0, sets = 0;
  for (const x of w.exercises) {
    const t = getEx(x.exerciseId).type;
    for (const s of doneSets(x)) { sets++; if (isLoad(t)) vol += num(s.kg) * num(s.reps); }
  }
  return { vol, sets, dur: (w.end || Date.now()) - w.start };
}
function setLabels(sets) { let n = 0; return sets.map(s => s.type === 'warmup' ? 'W' : s.type === 'drop' ? 'D' : s.type === 'failure' ? 'F' : String(++n)); }
function setText(s, type) {
  const kg = num(s.kg), reps = num(s.reps);
  if (type === 'cardio') return `${fmtN(kg)} km · ${fmtN(reps)} min`;
  if (type === 'time') return kg ? `+${fmtN(kg)} kg × ${fmtN(reps)}s` : `${fmtN(reps)}s`;
  if (type === 'bodyweight') return kg ? `+${fmtN(kg)} kg × ${fmtN(reps)}` : `${fmtN(reps)} reps`;
  return `${fmtN(kg)} kg × ${fmtN(reps)}`;
}
function prevSets(exId, excludeId) {
  for (const w of byNewest()) {
    if (w.id === excludeId) continue;
    const x = w.exercises.find(x => x.exerciseId === exId);
    if (x && doneSets(x).length) return doneSets(x);
  }
  return [];
}
function usageCount() { const m = new Map(); S.workouts.forEach(w => w.exercises.forEach(x => m.set(x.exerciseId, (m.get(x.exerciseId) || 0) + 1))); return m; }

/* Records: kinds per tracking type */
function prKinds(type) {
  if (type === 'cardio') return [['dist', 'Longest distance', s => num(s.kg), 'km'], ['dur', 'Longest session', s => num(s.reps), 'min']];
  if (type === 'time') return [['time', 'Longest hold', s => num(s.reps), 's']];
  if (type === 'bodyweight') return [['reps', 'Most reps', s => num(s.reps), 'reps'], ['kg', 'Heaviest added', s => num(s.kg), 'kg']];
  return [['kg', 'Heaviest weight', s => num(s.kg), 'kg'], ['e1rm', 'Best est. 1RM', s => e1rm(s.kg, s.reps), 'kg'], ['vol', 'Best set volume', s => num(s.kg) * num(s.reps), 'kg']];
}
function computePRs() {
  const best = new Map(), byW = new Map();
  for (const w of byOldest()) {
    const list = [];
    for (const x of w.exercises) {
      const ex = getEx(x.exerciseId), b = best.get(ex.id) || {}, ds = workingSets(x);
      if (!ds.length) continue;
      for (const [k, label, f, unit] of prKinds(ex.type)) {
        const v = Math.max(...ds.map(f));
        if (v > 0 && (!b[k] || v > b[k].value + 1e-9)) {
          if (b[k]) list.push({ exerciseId: ex.id, label, value: v, unit });
          b[k] = { value: v, ts: w.start, label, unit };
        }
      }
      best.set(ex.id, b);
    }
    byW.set(w.id, list);
  }
  return { byW, best };
}
function sessionMetrics(type) {
  if (type === 'cardio') return [['dist', 'Distance', ds => ds.reduce((a, s) => a + num(s.kg), 0), 'km'], ['dur', 'Duration', ds => ds.reduce((a, s) => a + num(s.reps), 0), 'min']];
  if (type === 'time') return [['time', 'Longest hold', ds => Math.max(...ds.map(s => num(s.reps))), 's'], ['tot', 'Total time', ds => ds.reduce((a, s) => a + num(s.reps), 0), 's']];
  if (type === 'bodyweight') return [['reps', 'Most reps', ds => Math.max(...ds.map(s => num(s.reps))), 'reps'], ['tot', 'Total reps', ds => ds.reduce((a, s) => a + num(s.reps), 0), 'reps'], ['kg', 'Added weight', ds => Math.max(...ds.map(s => num(s.kg))), 'kg']];
  return [['e1rm', 'Est. 1RM', ds => Math.max(...ds.map(s => e1rm(s.kg, s.reps))), 'kg'], ['kg', 'Heaviest', ds => Math.max(...ds.map(s => num(s.kg))), 'kg'], ['vol', 'Volume', ds => ds.reduce((a, s) => a + num(s.kg) * num(s.reps), 0), 'kg']];
}

/* ---------- icons ---------- */
const ICON = {
  workout: '<svg viewBox="0 0 24 24"><path d="M2.5 10v4M5.5 7v10M18.5 7v10M21.5 10v4M5.5 12h13"/></svg>',
  history: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  progress: '<svg viewBox="0 0 24 24"><path d="M4 4v16h16"/><path d="M8 15l4-4 3 3 5-6"/></svg>',
  body: '<svg viewBox="0 0 24 24"><circle cx="12" cy="4.5" r="2.2"/><path d="M5 9h14M12 9v6M8.5 21.5L12 15l3.5 6.5"/></svg>',
  exercises: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><circle class="fill" cx="4.5" cy="6" r="1.3"/><circle class="fill" cx="4.5" cy="12" r="1.3"/><circle class="fill" cx="4.5" cy="18" r="1.3"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle class="fill" cx="5" cy="12" r="1.8"/><circle class="fill" cx="12" cy="12" r="1.8"/><circle class="fill" cx="19" cy="12" r="1.8"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
};

/* ---------- routing & rendering ---------- */
function route() { const p = (location.hash || '#/workout').slice(2).split('/').map(decodeURIComponent); return [p[0] || 'workout', p[1] || null, p[2] || null]; }
const go = h => { if (location.hash === h) render(); else location.hash = h; };
const TAB_OF = { workout: 'workout', routine: 'workout', active: 'workout', history: 'history', w: 'history', progress: 'progress', exercises: 'exercises', ex: 'exercises', settings: 'settings', body: 'body', bm: 'body' };
const V = {};
let curBack = null, lastHash = null;

function render() {
  const [r, id, extra] = route();
  const v = (V[r] || V.workout)(id, extra);
  curBack = v.back || null;
  const top = $('#top');
  top.className = v.back ? '' : 'root';
  top.innerHTML = v.back
    ? `<button class="icon" data-act="back" aria-label="Back">${ICON.back}</button><h1>${esc(v.title)}</h1><div class="right">${v.right || '<span class="sp"></span>'}</div>`
    : `<h1>${esc(v.title)}</h1><div class="right">${v.right || ''}${r === 'settings' ? '' : `<a class="icon" href="#/settings" aria-label="Settings">${ICON.gear}</a>`}</div>`;
  const banner = S.active && r !== 'active'
    ? `<a class="banner" href="#/active"><span class="pulse"></span><div class="grow"><b>${S.active.editing ? 'Editing a workout' : 'Workout in progress'}</b><div class="small">${esc(S.active.name)}</div></div>${S.active.editing ? '' : `<b class="elapsed num">${clock(Date.now() - S.active.start)}</b>`}<span style="font-size:22px">›</span></a>` : '';
  $('#app').innerHTML = banner + v.body;
  const tab = TAB_OF[r] || 'workout';
  $('#tabs').innerHTML = [['workout', 'Workout'], ['history', 'History'], ['progress', 'Progress'], ['body', 'Body'], ['exercises', 'Exercises']]
    .map(([k, l]) => `<a href="#/${k}" class="${tab === k ? 'on' : ''}">${ICON[k]}<span>${l}</span></a>`).join('');
  if (location.hash !== lastHash) { scrollTo(0, 0); lastHash = location.hash; }
  if (v.after) v.after();
  renderRest();
}
addEventListener('hashchange', () => { closeSheet(); render(); });

/* ---------- Workout tab ---------- */
function weekStreak() {
  const weeks = new Set(S.workouts.map(w => weekStart(w.start))), wk0 = weekStart(Date.now());
  let n = 0, cur = weeks.has(wk0) ? wk0 : weekStart(wk0 - 864e5);
  while (weeks.has(cur)) { n++; cur = weekStart(cur - 864e5); }
  return n;
}
function relDay(ts, lower) {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const d = new Date(ts); d.setHours(0, 0, 0, 0);
  const n = Math.round((d0 - d) / 864e5);
  const s = n === 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 7 ? `${n} days ago` : fmtShort(ts);
  return lower && n < 7 ? s.toLowerCase() : s;
}
function ring(done, goal) {
  const r = 34, c = 2 * Math.PI * r, p = Math.min(1, goal ? done / goal : 0);
  return `<svg class="ring ${done >= goal ? 'done' : ''}" viewBox="0 0 84 84"><circle cx="42" cy="42" r="${r}" class="track"/>
    <circle cx="42" cy="42" r="${r}" class="val" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - p)).toFixed(1)}"/>
    <text x="42" y="44" text-anchor="middle" class="big">${done}</text><text x="42" y="59" text-anchor="middle" class="sm">of ${goal}</text></svg>`;
}
function thumbStrip(ids) {
  const u = [...new Set(ids)];
  return u.length ? `<div class="strip">${u.slice(0, 6).map(id => thumb(id, getEx(id).name)).join('')}${u.length > 6 ? `<div class="avatar more">+${u.length - 6}</div>` : ''}</div>` : '';
}
const MINI = {
  time: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  weight: '<svg viewBox="0 0 24 24"><path d="M2.5 10v4M5.5 7v10M18.5 7v10M21.5 10v4M5.5 12h13"/></svg>',
  sets: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
};

V.workout = () => {
  const due = S.workouts.length >= 3 && (!S.settings.lastBackup || Date.now() - S.settings.lastBackup > 30 * 864e5);
  const goal = S.settings.weeklyGoal || 3, week = S.workouts.filter(w => w.start >= weekStart(Date.now())).length;
  const streak = weekStreak(), last = byNewest()[0], h = new Date().getHours();
  const greet = h < 5 ? 'Late session?' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const lastOf = name => S.workouts.filter(w => w.name === name).sort((a, b) => b.start - a.start)[0];
  return {
    title: 'Workout',
    body: `
    ${due ? `<a class="card warn link" href="#/settings"><b>Back up your data</b><div class="small muted">It lives only on this phone. Last backup: ${S.settings.lastBackup ? fmtDate(S.settings.lastBackup) : 'never'}. Tap to export.</div></a>` : ''}
    <div class="hero">
      <div class="row">
        <button class="ring-btn" data-act="goalSheet" aria-label="Weekly goal">${ring(week, goal)}</button>
        <div class="grow">
          <div class="eyebrow">${greet}</div>
          <div class="hero-title">${week >= goal ? 'Weekly goal hit 💪' : week ? `${goal - week} more this week` : `Let's get ${goal} in this week`}</div>
          <div class="small muted">${streak ? `🔥 ${plural(streak, 'week')} streak` : 'Train this week to start a streak'}${last ? `<br>Last: ${esc(last.name)} · ${relDay(last.start, true)}` : ''}</div>
        </div>
      </div>
      <button class="btn primary block lg mt" data-act="startEmpty">Start empty workout</button>
    </div>
    <div class="section-head"><h2>Routines</h2><button class="btn small soft" data-act="newRoutine">+ New</button></div>
    ${S.routines.length ? S.routines.map(r => { const l = lastOf(r.name); return `
      <div class="card">
        <a class="row between" href="#/routine/${r.id}" style="color:inherit">
          <div class="grow"><div class="card-title">${esc(r.name)}</div>
            <div class="small muted">${plural(r.exercises.length, 'exercise')} · ${l ? 'last done ' + relDay(l.start, true) : 'not done yet'}</div></div>
          <span class="chev">›</span>
        </a>
        ${thumbStrip(r.exercises.map(x => x.exerciseId))}
        <button class="btn primary block mt" data-act="startRoutine" data-id="${r.id}">Start ${esc(r.name)}</button>
      </div>`; }).join('')
      : `<div class="empty-state"><div class="big">📋</div><b>No routines yet</b>Create one per training day (e.g. Push, Pull, Legs) so starting a session takes one tap.<br><button class="btn primary mt" data-act="newRoutine">Create a routine</button></div>`}`,
  };
};

function defaultName() { const h = new Date().getHours(); return h < 12 ? 'Morning workout' : h < 17 ? 'Afternoon workout' : 'Evening workout'; }
async function startWorkout(name, exercises) {
  if (S.active && !(await ask('Workout in progress', 'You already have a workout running. Discard it and start a new one?', 'Discard & start', true))) return;
  S.active = { id: uid(), name, start: Date.now(), notes: '', exercises };
  save(true); go('#/active');
}
function fromTemplate(list) {
  return list.map(x => ({ exerciseId: x.exerciseId, notes: '', sets: x.setTypes ? x.setTypes.map(t => newSet({ type: t })) : Array.from({ length: x.sets || 3 }, () => newSet()) }));
}

/* ---------- Routine editor ---------- */
V.routine = id => {
  const r = S.routines.find(r => r.id === id);
  if (!r) return { title: 'Routine', back: '#/workout', body: '<p class="empty">Routine not found.</p>' };
  return {
    title: 'Routine', back: '#/workout',
    body: `
    <input class="title-input" data-field="r-name" data-id="${r.id}" value="${esc(r.name)}" placeholder="Routine name">
    <h2>Exercises</h2>
    ${r.exercises.length ? r.exercises.map((x, i) => { const ex = getEx(x.exerciseId); return `
      <div class="card rex">
        <div class="row">
          <button class="thumb-btn" data-act="howTo" data-id="${ex.id}" aria-label="How to do ${esc(ex.name)}">${thumb(ex.id, ex.name)}</button>
          <div class="grow"><b class="rex-name">${esc(ex.name)}</b><div class="small muted">${esc(ex.muscle)} · ${esc(ex.equipment)}</div></div>
          <button class="icon" data-act="exMenu" data-ctx="routine:${r.id}" data-i="${i}" aria-label="Options">${ICON.more}</button>
        </div>
        <div class="row between rex-foot"><span class="small muted">Sets</span>
          <div class="stepper"><button data-act="rSets" data-id="${r.id}" data-i="${i}" data-d="-1">−</button><span>${plural(x.sets, 'set')}</span><button data-act="rSets" data-id="${r.id}" data-i="${i}" data-d="1">+</button></div></div>
      </div>`; }).join('') : '<p class="empty">Add the exercises you do on this day.</p>'}
    <button class="btn block" data-act="addEx" data-ctx="routine:${r.id}">+ Add exercises</button>
    <button class="btn primary block mt" data-act="startRoutine" data-id="${r.id}">Start routine</button>
    <button class="btn danger block mt" data-act="delRoutine" data-id="${r.id}">Delete routine</button>`,
  };
};

/* ---------- Active workout ---------- */
V.active = () => {
  const a = S.active;
  if (!a) { setTimeout(() => go('#/workout')); return { title: 'Workout', body: '' }; }
  const st = wStats(a);
  return {
    title: a.editing ? 'Edit workout' : 'Log workout',
    back: a.editing ? `#/w/${a.id}` : '#/workout',
    right: `<button class="btn small ${a.editing ? 'primary' : 'ok'}" data-act="finish">${a.editing ? 'Save' : 'Finish'}</button>`,
    body: `
    <input class="title-input" data-field="aw-name" value="${esc(a.name)}" placeholder="Workout name">
    <div class="aw-bar">
      <div><span>Duration</span><b class="${a.editing ? '' : 'elapsed'}">${a.editing ? fmtDur(a.end - a.start) : clock(Date.now() - a.start)}</b></div>
      <div><span>Volume</span><b id="aw-vol">${fmtN(st.vol)} kg</b></div>
      <div><span>Sets done</span><b id="aw-sets">${setProgress(a).text}</b></div>
      <div class="aw-prog"><i id="aw-prog" style="width:${setProgress(a).pct}%"></i></div>
    </div>
    ${a.exercises.length ? '' : '<div class="empty-state"><div class="big">🏋️</div><b>Empty workout</b>Add your first exercise to get started.</div><div class="mt"></div>'}
    ${a.exercises.map((x, i) => exBlock(x, i, a)).join('')}
    <button class="btn soft block lg" data-act="addEx" data-ctx="active">+ Add exercise</button>
    <h2>Notes</h2>
    <textarea data-field="aw-notes" placeholder="How did it feel? Sleep, energy, niggles...">${esc(a.notes)}</textarea>
    <button class="btn danger block mt" data-act="discard">${a.editing ? 'Cancel edits' : 'Discard workout'}</button>`,
    after: keepAwake,
  };
};

function exBlock(x, i, a) {
  const ex = getEx(x.exerciseId), T = TYPES[ex.type] || TYPES.weight, prev = prevSets(ex.id, a.id), labels = setLabels(x.sets);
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
        <input inputmode="decimal" data-field="kg" data-i="${i}" data-j="${j}" value="${esc(s.kg)}" placeholder="${p ? fmtN(num(p.kg)) : (ex.type === 'weight' || ex.type === 'cardio' ? '' : '0')}">
        <input inputmode="${ex.type === 'cardio' ? 'decimal' : 'numeric'}" data-field="reps" data-i="${i}" data-j="${j}" value="${esc(s.reps)}" placeholder="${p ? fmtN(num(p.reps)) : ''}">
        <button class="tick" data-act="tick" data-i="${i}" data-j="${j}" aria-label="Complete set">${ICON.check}</button>
      </div>`; }).join('')}
    </div>
    <button class="btn ghost block" data-act="addSet" data-i="${i}">+ Add set</button>
  </div>`;
}
let justTicked = null;
function setProgress(a) {
  let done = 0, total = 0; a.exercises.forEach(x => x.sets.forEach(s => { total++; if (s.done) done++; }));
  return { text: `${done}/${total}`, pct: total ? Math.round(done / total * 100) : 0 };
}
function updateActiveStats() {
  const st = wStats(S.active), sp = setProgress(S.active), v = $('#aw-vol'), s = $('#aw-sets'), p = $('#aw-prog');
  if (v) v.textContent = fmtN(st.vol) + ' kg'; if (s) s.textContent = sp.text; if (p) p.style.width = sp.pct + '%';
}

/* Screen wake lock while logging, so the phone doesn't lock between sets */
let wake = null;
async function keepAwake() {
  try { if (!wake && 'wakeLock' in navigator && S.active && !S.active.editing && !document.hidden) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch (e) { /* not supported */ }
}
function releaseWake() { try { wake && wake.release(); } catch (e) { } wake = null; }
document.addEventListener('visibilitychange', () => { if (!document.hidden && route()[0] === 'active') keepAwake(); });

/* Rest timer */
let audio;
function unlockAudio() { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (e) { } }
function beep() {
  try { if (audio) { [0, .25].forEach(d => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
    const t = audio.currentTime + d; g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + .2); o.start(t); o.stop(t + .2); }); } } catch (e) { }
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
}
function startRest() { const sec = +S.settings.rest; if (!sec || !S.active || S.active.editing) return; S.active.restEnd = Date.now() + sec * 1000; S.active.restTotal = sec; }
function renderRest() {
  const a = S.active, el = $('#rest');
  if (!a || !a.restEnd || a.restEnd <= Date.now()) { el.className = ''; el.innerHTML = ''; return; }
  const left = a.restEnd - Date.now();
  el.className = 'on';
  el.innerHTML = `<div class="bar"><i id="rest-bar" style="width:${Math.min(100, left / (a.restTotal * 1000) * 100)}%"></i></div>
    <div class="row between"><div><span class="small muted" style="display:block;font-weight:600">Rest</span><b id="rest-left">${clock(left)}</b></div>
    <div class="row" style="gap:6px"><button class="btn small" data-act="restAdj" data-d="-15">−15</button><button class="btn small" data-act="restAdj" data-d="15">+15</button><button class="btn small primary" data-act="restSkip">Skip</button></div></div>`;
}
setInterval(() => {
  if (!S.active) return;
  document.querySelectorAll('.elapsed').forEach(e => { e.textContent = clock(Date.now() - S.active.start); });
  const a = S.active;
  if (a.restEnd) {
    const left = a.restEnd - Date.now();
    if (left <= 0) { a.restEnd = null; save(); beep(); toast('Rest over. Next set!'); renderRest(); }
    else { const l = $('#rest-left'), b = $('#rest-bar'); if (l) l.textContent = clock(left); else renderRest(); if (b) b.style.width = Math.min(100, left / (a.restTotal * 1000) * 100) + '%'; }
  }
}, 500);

/* ---------- History ---------- */
V.history = () => {
  const ws = byNewest();
  if (!ws.length) return { title: 'History', body: '<div class="empty-state"><div class="big">🗓️</div><b>No workouts yet</b>Finish your first session and it will appear here.</div>' };
  const prs = computePRs().byW;
  let month = '', out = '';
  for (const w of ws) {
    const m = new Date(w.start).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    if (m !== month) { month = m; const n = ws.filter(x => new Date(x.start).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) === m).length; out += `<div class="section-head"><h2>${m}</h2><span class="small muted">${plural(n, 'workout')}</span></div>`; }
    const st = wStats(w), p = (prs.get(w.id) || []).length;
    out += `<a class="card link" href="#/w/${w.id}">
      <div class="row between"><div class="grow"><div class="card-title">${esc(w.name)}</div><div class="small muted">${relDay(w.start)} · ${fmtTime(w.start)}</div></div>${p ? `<span class="pr">🏆 ${p} PR${p > 1 ? 's' : ''}</span>` : ''}</div>
      <div class="meta"><span>${MINI.time}${fmtDur(st.dur)}</span><span>${MINI.weight}${fmtN(st.vol)} kg</span><span>${MINI.sets}${plural(st.sets, 'set')}</span></div>
      ${thumbStrip(w.exercises.map(x => x.exerciseId))}
      <div class="small muted mt">${esc(w.exercises.slice(0, 3).map(x => getEx(x.exerciseId).name).join(' · '))}${w.exercises.length > 3 ? ` · +${w.exercises.length - 3} more` : ''}</div>
    </a>`;
  }
  return { title: 'History', body: out };
};

V.w = (id, extra) => {
  const w = S.workouts.find(w => w.id === id);
  if (!w) return { title: 'Workout', back: '#/history', body: '<p class="empty">Workout not found.</p>' };
  const st = wStats(w), prs = computePRs().byW.get(w.id) || [];
  return {
    title: 'Workout', back: '#/history',
    body: `
    ${extra === 'new' ? `<div class="celebrate"><div class="big">${prs.length ? '🏆' : '🎉'}</div><b>Workout complete!</b>
      <div class="small muted">That's workout #${byOldest().findIndex(x => x.id === w.id) + 1}${weekStreak() > 1 ? ` · 🔥 ${weekStreak()}-week streak` : ''}${prs.length ? ` · ${plural(prs.length, 'new PR')}` : ''}</div></div>` : ''}
    <div class="title-input" style="border:0">${esc(w.name)}</div>
    <div class="muted small">${fmtDate(w.start)} · ${fmtTime(w.start)}</div>
    <div class="stats"><div><span>Duration</span><b>${fmtDur(st.dur)}</b></div><div><span>Volume</span><b>${fmtN(st.vol)} kg</b></div><div><span>Sets</span><b>${st.sets}</b></div></div>
    ${prs.length ? `<div class="card" style="border-color:rgba(255,181,71,.3);background:var(--warn-bg)"><b style="color:var(--warn)">🏆 Personal records</b>${prs.map(p => `<div class="small mt">${esc(getEx(p.exerciseId).name)}: ${p.label} <b>${fmtN(p.value)} ${p.unit}</b></div>`).join('')}</div>` : ''}
    ${w.notes ? `<div class="card small">${esc(w.notes).replace(/\n/g, '<br>')}</div>` : ''}
    ${w.exercises.map(x => { const ex = getEx(x.exerciseId), labels = setLabels(x.sets); return `
      <div class="card"><a class="ex-head" href="#/ex/${ex.id}">${thumb(ex.id, ex.name)}<span class="grow"><span class="ex-title">${esc(ex.name)}</span><span class="ex-sub">${esc(ex.muscle)} · ${esc(ex.equipment)}</span></span><span class="chev">›</span></a>
        ${x.notes ? `<div class="small muted mt">${esc(x.notes)}</div>` : ''}
        <div class="mt">${x.sets.map((s, j) => `<div class="wset"><span class="lbl t-${s.type}">${labels[j]}</span><span class="grow">${esc(setText(s, ex.type))}</span>${ex.type === 'weight' && num(s.reps) > 1 ? `<span class="small muted">1RM ≈ ${fmtN(e1rm(s.kg, s.reps))}</span>` : ''}</div>`).join('')}</div>
      </div>`; }).join('')}
    <div class="btns">
      <button class="btn" data-act="editW" data-id="${w.id}">Edit</button>
      <button class="btn" data-act="repeatW" data-id="${w.id}">Repeat</button>
      <button class="btn" data-act="saveRoutineFromW" data-id="${w.id}">Save as routine</button>
      <button class="btn danger" data-act="delW" data-id="${w.id}">Delete</button>
    </div>`,
  };
};

/* ---------- Progress ---------- */
V.progress = () => {
  const ws = byOldest();
  if (!ws.length) return { title: 'Progress', body: '<p class="empty">Your charts, records and training calendar will build up here as you log workouts.</p>' };
  const now = Date.now(), wk0 = weekStart(now), d = new Date(), m0 = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), y0 = new Date(d.getFullYear(), 0, 1).getTime();
  const count = from => ws.filter(w => w.start >= from).length;
  // weekly streak: consecutive weeks with at least one workout, counting back from this week (or last week if none yet this week)
  const weeks = new Set(ws.map(w => weekStart(w.start)));
  let streak = 0, cur = weeks.has(wk0) ? wk0 : weekStart(wk0 - 864e5);
  while (weeks.has(cur)) { streak++; cur = weekStart(cur - 864e5); }
  // last 12 weeks
  const wkLabels = [], wkCount = [], wkVol = [];
  for (let k = 11; k >= 0; k--) {
    const s = weekStart(wk0 - k * 7 * 864e5 + 3600e3), e = s + 7 * 864e5, inW = ws.filter(w => w.start >= s && w.start < e);
    wkLabels.push(fmtShort(s)); wkCount.push(inW.length); wkVol.push(inW.reduce((a, w) => a + wStats(w).vol, 0));
  }
  // sets per muscle, last 30 days
  const mus = new Map();
  ws.filter(w => w.start >= now - 30 * 864e5).forEach(w => w.exercises.forEach(x => { const m = getEx(x.exerciseId).muscle || 'Other'; mus.set(m, (mus.get(m) || 0) + workingSets(x).length); }));
  const musArr = [...mus].filter(([, n]) => n).sort((a, b) => b[1] - a[1]), musMax = Math.max(1, ...musArr.map(m => m[1]));
  // top exercises by sessions
  const use = usageCount(), best = computePRs().best;
  const top = [...use].sort((a, b) => b[1] - a[1]).slice(0, 12);
  return {
    title: 'Progress',
    body: `
    <div class="stats hl"><div><span>This week</span><b>${count(wk0)}</b></div><div><span>This month</span><b>${count(m0)}</b></div><div><span>This year</span><b>${count(y0)}</b></div></div>
    <div class="stats"><div><span>All workouts</span><b>${ws.length}</b></div><div><span>Week streak</span><b>${streak} 🔥</b></div><div><span>Total volume</span><b>${fmtN(ws.reduce((a, w) => a + wStats(w).vol, 0) / 1000)} t</b></div></div>
    ${fieldSeries('weight').length ? `<div class="row between"><h2>Body weight</h2><a class="small" href="#/body">Body ›</a></div><div class="card">${lineChart(fieldSeries('weight'), 'kg', true)}</div>` : ''}
    <h2>Last 12 months</h2><div class="card">${heatmap(ws)}</div>
    <h2>Workouts per week</h2><div class="card">${barChart(wkCount, wkLabels, '')}</div>
    <h2>Volume per week (kg)</h2><div class="card">${barChart(wkVol, wkLabels, 'kg')}</div>
    <h2>Working sets per muscle · 30 days</h2>
    <div class="card">${musArr.length ? musArr.map(([m, n]) => `<div class="hbar"><span>${esc(m)}</span><div class="track"><i style="width:${n / musMax * 100}%"></i></div><b>${n}</b></div>`).join('') : '<p class="empty small">No sets in the last 30 days.</p>'}</div>
    <h2>Your main lifts</h2>
    <div class="card">${top.map(([id, n]) => { const ex = getEx(id), b = best.get(id) || {}, k = prKinds(ex.type)[ex.type === 'weight' ? 1 : 0][0], rec = b[k]; return `
      <a class="list-item" href="#/ex/${id}">${thumb(id, ex.name)}
      <div class="grow"><b>${esc(ex.name)}</b><div class="small muted">${plural(n, 'session')}${rec ? ` · ${rec.label}: ${fmtN(rec.value)} ${rec.unit}` : ''}</div></div><span class="muted">›</span></a>`; }).join('')}</div>`,
  };
};

/* ---------- Body: profile & measurements ---------- */
const BODY_FIELDS = [
  ['weight', 'Body weight', 'kg', 'General'], ['bodyFat', 'Body fat', '%', 'General'],
  ['neck', 'Neck', 'cm', 'Upper body'], ['shoulders', 'Shoulders', 'cm', 'Upper body'], ['chest', 'Chest', 'cm', 'Upper body'],
  ['waist', 'Waist', 'cm', 'Upper body'], ['hips', 'Hips', 'cm', 'Upper body'],
  ['armL', 'Left arm (biceps)', 'cm', 'Arms'], ['armR', 'Right arm (biceps)', 'cm', 'Arms'],
  ['forearmL', 'Left forearm', 'cm', 'Arms'], ['forearmR', 'Right forearm', 'cm', 'Arms'],
  ['thighL', 'Left thigh', 'cm', 'Legs'], ['thighR', 'Right thigh', 'cm', 'Legs'],
  ['calfL', 'Left calf', 'cm', 'Legs'], ['calfR', 'Right calf', 'cm', 'Legs'],
];
const BF = Object.fromEntries(BODY_FIELDS.map(f => [f[0], f]));
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dateTs = s => new Date(s + 'T12:00:00').getTime();
const bodyEntries = () => [...S.body.entries].sort((a, b) => b.date.localeCompare(a.date)); // newest first
const fieldSeries = k => bodyEntries().filter(e => e[k] != null && e[k] !== '').reverse().map(e => ({ x: dateTs(e.date), y: num(e[k]) }));
const signed = (n, u) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${fmtN(Math.abs(n))} ${u}`;

V.body = () => {
  const b = S.body, w = fieldSeries('weight'), lw = w.length ? w[w.length - 1].y : null, h = num(b.height);
  const bmi = lw && h ? lw / ((h / 100) ** 2) : null, goal = num(b.goal);
  const rows = BODY_FIELDS.map(([k, label, u]) => {
    const s = fieldSeries(k); if (!s.length) return '';
    const last = s[s.length - 1], prev = s[s.length - 2];
    return `<a class="list-item" href="#/bm/${k}"><div class="grow"><b>${label}</b><div class="small muted">${fmtDate(last.x)}${prev ? ` · ${signed(last.y - prev.y, u)} vs previous` : ''}</div></div><b>${fmtN(last.y)} ${u}</b><span class="muted">›</span></a>`;
  }).join('');
  const es = bodyEntries();
  return {
    title: 'Body',
    body: `
    <div class="stats">
      <div data-act="bodyProfile"><span>Height</span><b>${h ? fmtN(h) + ' cm' : '–'}</b></div>
      <div data-act="quickWeight"><span>Weight</span><b>${lw != null ? fmtN(lw) + ' kg' : '–'}</b></div>
      <div data-act="bodyProfile"><span>BMI</span><b>${bmi ? bmi.toFixed(1) : '–'}</b></div>
    </div>
    ${goal && lw != null ? `<div class="card small"><b>Goal weight: ${fmtN(goal)} kg</b> · ${Math.abs(lw - goal) < 0.05 ? 'reached 🎯' : `${fmtN(Math.abs(lw - goal))} kg to ${lw > goal ? 'lose' : 'gain'}`}</div>` : ''}
    <button class="btn primary block" data-act="bodyLog">+ Log measurements</button>
    <button class="btn block mt" data-act="bodyProfile">Edit height &amp; goal weight</button>
    ${w.length ? `<h2>Body weight</h2><div class="card">${lineChart(w, 'kg', true)}</div>` : ''}
    <h2>Latest measurements</h2>
    ${rows ? `<div class="card">${rows}</div>` : '<p class="empty">Nothing logged yet. Tap "Log measurements" and fill in whatever you measured: weight only is fine.</p>'}
    ${es.length ? `<h2>Log history</h2>${es.map(e => {
      const parts = BODY_FIELDS.filter(([k]) => e[k] != null).map(([k, l, u]) => `${l} ${fmtN(e[k])} ${u}`);
      return `<div class="card link" data-act="bodyEdit" data-id="${e.id}"><div class="row between"><b>${fmtDate(dateTs(e.date))}</b><span class="small muted">Edit</span></div>
        <div class="small muted">${esc(parts.slice(0, 3).join(' · '))}${parts.length > 3 ? ` · +${parts.length - 3} more` : ''}</div>${e.notes ? `<div class="small mt">${esc(e.notes)}</div>` : ''}</div>`;
    }).join('')}` : ''}
    <details class="card small mt"><summary>How to measure consistently</summary><ul class="steps">
      <li>Same time each time: morning, after the toilet, before food or drink.</li>
      <li>Weigh weekly (or daily and look at the trend). Measure body parts every 2 to 4 weeks.</li>
      <li>Tape flat on the skin, snug but not compressing. Relaxed muscles unless you always flex.</li>
      <li>Chest: at nipple line. Waist: at the navel. Hips: widest point of the glutes. Arms, thighs, calves: widest point.</li>
      <li>BMI ignores muscle, so it reads high for lifters. Use waist and weight trends instead.</li></ul></details>`,
  };
};

V.bm = k => {
  const f = BF[k]; if (!f) return { title: 'Body', back: '#/body', body: '<p class="empty">Not found.</p>' };
  const [, label, u] = f, s = fieldSeries(k);
  if (!s.length) return { title: label, back: '#/body', body: '<p class="empty">Nothing logged yet.</p>' };
  const ys = s.map(p => p.y), first = s[0], last = s[s.length - 1];
  return {
    title: label, back: '#/body',
    body: `
    <div class="stats"><div><span>Latest</span><b>${fmtN(last.y)} ${u}</b></div><div><span>Change</span><b>${signed(last.y - first.y, u)}</b></div><div><span>Entries</span><b>${s.length}</b></div></div>
    <div class="stats"><div><span>Start</span><b>${fmtN(first.y)} ${u}</b></div><div><span>Lowest</span><b>${fmtN(Math.min(...ys))} ${u}</b></div><div><span>Highest</span><b>${fmtN(Math.max(...ys))} ${u}</b></div></div>
    <div class="card">${lineChart(s, u, true)}</div>
    <h2>History</h2><div class="card">${s.slice().reverse().map((p, i, arr) => `<div class="wset"><span class="grow">${fmtDate(p.x)}</span><b>${fmtN(p.y)} ${u}</b><span class="small muted" style="width:76px;text-align:right">${arr[i + 1] ? signed(p.y - arr[i + 1].y, u) : ''}</span></div>`).join('')}</div>`,
  };
};

function bodyForm(entry) {
  const last = {}; BODY_FIELDS.forEach(([k]) => { const s = fieldSeries(k); if (s.length) last[k] = s[s.length - 1].y; });
  let group = '', fields = '';
  for (const [k, l, u, g] of BODY_FIELDS) {
    if (g !== group) { fields += `${group ? '</div>' : ''}<h2>${g}</h2><div class="bgrid">`; group = g; }
    fields += `<label>${l} (${u})<input inputmode="decimal" data-b="${k}" value="${entry && entry[k] != null ? entry[k] : ''}" placeholder="${last[k] != null ? fmtN(last[k]) : ''}"></label>`;
  }
  openSheet(`<div class="sheet-head"><button class="btn small" data-act="closeSheet">Cancel</button><b>${entry ? 'Edit entry' : 'Log measurements'}</b>
      <button class="btn small primary" data-act="bodySave" data-id="${entry ? entry.id : ''}">Save</button></div>
    <label>Date<input type="date" id="b-date" value="${entry ? entry.date : todayStr()}" max="${todayStr()}"></label>
    <p class="small muted" style="margin:0">Fill in only what you measured. Grey numbers are your last values.</p>
    ${fields}</div>
    <label class="mt">Notes<input id="b-notes" value="${esc(entry && entry.notes || '')}" placeholder="e.g. morning, before breakfast"></label>
    <button class="btn primary block lg" data-act="bodySave" data-id="${entry ? entry.id : ''}">Save measurements</button>
    ${entry ? `<button class="btn danger block mt" data-act="bodyDel" data-id="${entry.id}">Delete entry</button>` : ''}`, 'tall');
}
function bodyCsv() {
  const rows = [['date', ...BODY_FIELDS.map(([k, l, u]) => `${l} (${u})`), 'notes']];
  bodyEntries().reverse().forEach(e => rows.push([e.date, ...BODY_FIELDS.map(([k]) => e[k] ?? ''), e.notes || '']));
  return rows.map(r => r.map(v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(',')).join('\n');
}

/* ---------- Exercises ---------- */
const EXF = { q: '', m: 'All' };
const EXM = {}; // chosen chart metric per exercise
function filterEx(q, m) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return S.exercises.filter(e => (m === 'All' || e.muscle === m) && words.every(w => (e.name + ' ' + e.equipment + ' ' + e.muscle).toLowerCase().includes(w)))
    .sort((a, b) => a.name.localeCompare(b.name));
}
function exRows(list, use, selected) {
  if (!list.length) return '<p class="empty">No exercises match. Create a custom one below.</p>';
  return list.map(e => { const k = selected ? selected.indexOf(e.id) : -1; return `
    <div class="list-item ${k >= 0 ? 'sel' : ''}" data-act="${selected ? 'pickToggle' : 'openEx'}" data-id="${e.id}">
      ${thumb(e.id, e.name, k >= 0 ? k + 1 : '')}
      <div class="grow"><b>${esc(e.name)}</b><div class="small muted">${esc(e.muscle)} · ${esc(e.equipment)}${e.custom ? ' · custom' : ''}</div></div>
      ${use.get(e.id) ? `<span class="small muted">${use.get(e.id)}×</span>` : ''}
    </div>`; }).join('');
}
function chips(act, on) { return `<div class="chips">${['All', ...MUSCLES].map(m => `<button class="chip ${m === on ? 'on' : ''}" data-act="${act}" data-m="${m}">${m}</button>`).join('')}</div>`; }

V.exercises = () => ({
  title: 'Exercises',
  right: `<button class="btn small ghost" data-act="newExercise">+ New</button>`,
  body: `
    <input class="search" type="search" data-field="exq" value="${esc(EXF.q)}" placeholder="Search ${S.exercises.length} exercises">
    <div id="exChips">${chips('exMuscle', EXF.m)}</div>
    <div class="card" id="exList">${exRows(filterEx(EXF.q, EXF.m), usageCount())}</div>
    <button class="btn block" data-act="newExercise">+ Create custom exercise</button>`,
});

V.ex = id => {
  const ex = S.exercises.find(e => e.id === id);
  if (!ex) return { title: 'Exercise', back: '#/exercises', body: '<p class="empty">Exercise not found.</p>' };
  const sessions = [];
  for (const w of byOldest()) { const x = w.exercises.find(x => x.exerciseId === id); if (x && workingSets(x).length) sessions.push({ w, x, ds: workingSets(x) }); }
  const metrics = sessionMetrics(ex.type), mk = EXM[id] && metrics.find(m => m[0] === EXM[id]) ? EXM[id] : metrics[0][0], metric = metrics.find(m => m[0] === mk);
  const recs = prKinds(ex.type).map(([k, label, f, unit]) => {
    let bv = 0, bt = 0; sessions.forEach(s => s.ds.forEach(set => { const v = f(set); if (v > bv) { bv = v; bt = s.w.start; } }));
    return `<div><span>${label}</span><b>${bv ? fmtN(bv) + ' ' + unit : '–'}</b>${bt ? `<small>${fmtDate(bt)}</small>` : ''}</div>`;
  }).join('');
  const used = usageCount().get(id) || 0;
  return {
    title: ex.name, back: '#/exercises',
    right: `<button class="btn small ghost" data-act="editEx" data-id="${id}">Edit</button>`,
    body: `
    <div class="muted small" style="margin-bottom:10px">${esc(ex.muscle)} · ${esc(ex.equipment)} · ${esc(TYPES[ex.type].label)}</div>
    <div class="card">${howTo(ex, !sessions.length)}</div>
    <h2>Personal records</h2><div class="records">${recs}</div>
    <h2>Progress</h2>
    <div class="card">
      <div class="chips">${metrics.map(m => `<button class="chip ${m[0] === mk ? 'on' : ''}" data-act="exMetric" data-id="${id}" data-k="${m[0]}">${m[1]}</button>`).join('')}</div>
      ${lineChart(sessions.map(s => ({ x: s.w.start, y: metric[2](s.ds) })), metric[3])}
    </div>
    <h2>History · ${plural(sessions.length, 'session')}</h2>
    ${sessions.length ? sessions.slice().reverse().map(s => `<a class="card link" href="#/w/${s.w.id}">
      <div class="row between"><b>${esc(s.w.name)}</b><span class="small muted">${fmtDate(s.w.start)}</span></div>
      ${doneSets(s.x).map((set, j, arr) => `<div class="wset"><span class="lbl t-${set.type}">${setLabels(arr)[j]}</span><span class="grow">${esc(setText(set, ex.type))}</span></div>`).join('')}</a>`).join('')
      : '<p class="empty">Not logged yet.</p>'}
    ${ex.custom && !used ? `<button class="btn danger block mt" data-act="delEx" data-id="${id}">Delete exercise</button>` : ''}`,
  };
};

/* ---------- Settings ---------- */
V.settings = () => {
  const bytes = (localStorage.getItem(KEY) || '').length;
  const sets = S.workouts.reduce((a, w) => a + wStats(w).sets, 0);
  return {
    title: 'Settings', back: '#/workout',
    body: `
    <h2>Workout</h2>
    <div class="card"><label>Default rest timer
      <select data-field="rest">${[0, 30, 45, 60, 90, 120, 150, 180, 240, 300].map(s => `<option value="${s}" ${+S.settings.rest === s ? 'selected' : ''}>${s ? clock(s * 1000) + ' min' : 'Off'}</option>`).join('')}</select></label>
      <label style="margin:0">Weekly goal (workouts per week)
      <select data-field="weeklyGoal">${[1, 2, 3, 4, 5, 6, 7].map(n => `<option value="${n}" ${(S.settings.weeklyGoal || 3) === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <h2>Your data</h2>
    <div class="card small">
      <div>${plural(S.workouts.length, 'workout')} · ${plural(sets, 'set')} · ${plural(S.routines.length, 'routine')} · ${plural(S.exercises.length, 'exercise')} · ${S.body.entries.length} body ${S.body.entries.length === 1 ? 'entry' : 'entries'}</div>
      <div class="muted mt">Stored on this device only (${fmtN(bytes / 1024)} KB). Last backup: <b>${S.settings.lastBackup ? fmtDate(S.settings.lastBackup) : 'never'}</b>.
      Export a backup at least monthly and keep it in iCloud Drive or Google Drive. Clearing browser data or deleting the home-screen app wipes everything.</div>
      <div class="muted mt" id="persist"></div>
    </div>
    <button class="btn primary block" data-act="exportJson">Export backup (JSON)</button>
    <button class="btn block mt" data-act="importJson">Restore from backup</button>
    <button class="btn block mt" data-act="exportCsv">Export all sets (CSV for Excel / Sheets)</button>
    <button class="btn block mt" data-act="exportBodyCsv">Export body measurements (CSV)</button>
    <h2>Danger zone</h2>
    <button class="btn danger block" data-act="reset">Delete all data</button>
    <p class="small muted" style="text-align:center;margin-top:24px">IronLog v${APP_VERSION}</p>`,
    after: async () => {
      const el = $('#persist'); if (!el || !navigator.storage || !navigator.storage.persisted) return;
      const p = await navigator.storage.persisted();
      el.innerHTML = p ? 'Persistent storage: on (the browser will not auto-delete your data).' : 'Persistent storage: not granted. Add the app to your home screen to protect your data.';
    },
  };
};

/* ---------- charts ---------- */
function niceTicks(a, b, n) {
  const raw = (b - a) / n || 1, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw);
  const out = []; for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(+v.toFixed(6)); return out;
}
function lineChart(pts, unit, neutral) {
  if (!pts.length) return '<p class="empty small">Log this exercise to see your progress chart.</p>';
  const W = 340, H = 180, L = 38, R = 12, T = 12, B = 24;
  let x0 = pts[0].x, x1 = pts[pts.length - 1].x; if (x0 === x1) { x0 -= 864e5; x1 += 864e5; }
  let y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y)); const pad = (y1 - y0) * .15 || Math.max(1, y1 * .1);
  y0 = Math.max(0, y0 - pad); y1 += pad;
  const X = x => L + (x - x0) / (x1 - x0) * (W - L - R), Y = y => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  const ticks = niceTicks(y0, y1, 4);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const area = `${d}L${X(pts[pts.length - 1].x).toFixed(1)},${H - B}L${X(pts[0].x).toFixed(1)},${H - B}Z`;
  const last = pts[pts.length - 1], first = pts[0], diff = last.y - first.y;
  return `<div class="row between small" style="margin-bottom:6px"><span>Latest <b>${fmtN(last.y)} ${unit}</b></span>${pts.length > 1 ? `<span class="${diff >= 0 ? '' : 'muted'}" style="color:${neutral ? 'var(--text)' : diff >= 0 ? 'var(--ok)' : 'var(--danger)'}">${diff >= 0 ? '+' : ''}${fmtN(diff)} ${unit} since ${fmtShort(first.x)}</span>` : ''}</div>
  <svg class="chart" viewBox="0 0 ${W} ${H}">
    ${ticks.map(t => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${L - 6}" y="${Y(t) + 3}" text-anchor="end">${fmtN(t)}</text>`).join('')}
    ${pts.length > 1 ? `<path class="area" d="${area}"/><path class="ln" d="${d}"/>` : ''}
    ${pts.map(p => `<circle class="dot" cx="${X(p.x)}" cy="${Y(p.y)}" r="${pts.length > 40 ? 2.5 : 4}"/>`).join('')}
    <text x="${L}" y="${H - 6}">${fmtShort(first.x)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${fmtShort(last.x)}</text>
  </svg>`;
}
function barChart(vals, labels, unit) {
  const W = 340, H = 150, L = 34, R = 6, T = 10, B = 22, max = Math.max(...vals);
  if (!max) return '<p class="empty small">Nothing in the last 12 weeks.</p>';
  const ticks = niceTicks(0, max, 3), top = ticks[ticks.length - 1] < max ? max : ticks[ticks.length - 1];
  const bw = (W - L - R) / vals.length, Y = v => T + (1 - v / top) * (H - T - B);
  const fmt = v => unit === 'kg' && v >= 1000 ? fmtN(v / 1000) + 't' : fmtN(v);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">
    ${ticks.map(t => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${L - 5}" y="${Y(t) + 3}" text-anchor="end">${fmt(t)}</text>`).join('')}
    ${vals.map((v, i) => `<rect class="bar ${i < vals.length - 1 ? '' : ''}" x="${L + i * bw + bw * .18}" y="${Y(v)}" width="${bw * .64}" height="${Math.max(0, H - B - Y(v))}" rx="3"/>`).join('')}
    ${labels.map((l, i) => i % 3 === 2 || i === labels.length - 1 ? `<text x="${L + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${i === labels.length - 1 ? 'This wk' : l}</text>` : '').join('')}
  </svg>`;
}
function heatmap(ws) {
  const days = new Map(); ws.forEach(w => { const k = dayKey(w.start); days.set(k, (days.get(k) || 0) + 1); });
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const start = new Date(weekStart(today.getTime())); start.setDate(start.getDate() - 51 * 7);
  const C = 12, top = 14; let cells = '', labels = '', lastM = -1, active = 0;
  for (let wk = 0; wk < 52; wk++) for (let d = 0; d < 7; d++) {
    const dt = new Date(start); dt.setDate(start.getDate() + wk * 7 + d);
    if (dt > today) continue;
    const n = days.get(dayKey(dt.getTime())) || 0; if (n) active++;
    if (d === 0 && dt.getMonth() !== lastM) { lastM = dt.getMonth(); if (wk < 50) labels += `<text x="${wk * C}" y="9">${dt.toLocaleDateString('en-GB', { month: 'short' })}</text>`; }
    cells += `<rect x="${wk * C}" y="${top + d * C}" width="${C - 2}" height="${C - 2}" rx="2" class="${n > 1 ? 'on2' : n ? 'on' : ''}"><title>${fmtDate(dt)}${n ? ` · ${plural(n, 'workout')}` : ''}</title></rect>`;
  }
  return `<svg class="heat" viewBox="0 0 ${52 * C} ${top + 7 * C}">${labels}${cells}</svg><div class="small muted mt">${plural(active, 'training day')} in the last 12 months</div>`;
}

/* ---------- sheets (bottom panels) ---------- */
let PK = null; // exercise picker state
function openSheet(html, cls = '') { const s = $('#sheet'); s.innerHTML = `<div class="scrim" data-act="closeSheet"></div><div class="panel ${cls}">${html}</div>`; s.classList.add('open'); }
function closeSheet() { const s = $('#sheet'); s.classList.remove('open'); s.innerHTML = ''; PK = null; if (ASK) { const f = ASK; ASK = null; f(null); } }

/* In-app replacements for confirm() / prompt() / alert(): native dialogs look out of place in an installed app
   and some browsers block them. Each returns a Promise. */
let ASK = null;
function ask(title, msg, okLabel = 'OK', danger = false) {
  closeSheet();
  return new Promise(res => {
    openSheet(`<h3>${esc(title)}</h3>${msg ? `<p class="muted" style="margin:-4px 0 18px">${esc(msg)}</p>` : ''}
      <div class="btns"><button class="btn" data-act="askNo">Cancel</button><button class="btn ${danger ? 'danger-solid' : 'primary'}" data-act="askYes">${esc(okLabel)}</button></div>`);
    ASK = v => res(v === true || (typeof v === 'string' && v));
  });
}
function askText(title, msg, value = '', okLabel = 'OK', danger = false) {
  closeSheet();
  return new Promise(res => {
    openSheet(`<h3>${esc(title)}</h3>${msg ? `<p class="muted" style="margin:-4px 0 12px">${esc(msg)}</p>` : ''}
      <input id="ask-in" value="${esc(value)}" autocomplete="off">
      <div class="btns"><button class="btn" data-act="askNo">Cancel</button><button class="btn ${danger ? 'danger-solid' : 'primary'}" data-act="askYes" data-text="1">${esc(okLabel)}</button></div>`);
    ASK = v => res(typeof v === 'string' ? v : null);
    setTimeout(() => { const i = $('#ask-in'); if (i) { i.focus(); i.select(); } }, 50);
  });
}
function info(title, msg) {
  closeSheet();
  openSheet(`<h3>${esc(title)}</h3><p class="muted" style="margin:-4px 0 18px">${esc(msg)}</p><button class="btn primary block" data-act="closeSheet">OK</button>`);
}
function menu(title, items) {
  openSheet(`${title ? `<h3>${esc(title)}</h3>` : ''}${items.map(([label, act, data = {}, cls = '']) =>
    `<button class="menu-item ${cls}" data-act="${act}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${label}</button>`).join('')}
    <button class="btn block mt" data-act="closeSheet">Cancel</button>`);
}
function openPicker(cb, single) { PK = { sel: [], q: '', m: 'All', cb, single }; renderPicker(); }
function renderPicker() {
  openSheet(`<div class="sheet-head"><button class="btn small" data-act="closeSheet">Cancel</button><b>${PK.single ? 'Replace exercise' : 'Add exercises'}</b>
    ${PK.single ? '<span class="sp"></span>' : `<button class="btn small primary" data-act="pickDone" id="pickBtn">Add${PK.sel.length ? ' (' + PK.sel.length + ')' : ''}</button>`}</div>
    <input class="search" type="search" data-field="pq" placeholder="Search exercises" value="${esc(PK.q)}">
    <div id="pickChips">${chips('pickMuscle', PK.m)}</div>
    <div id="pickList">${exRows(filterEx(PK.q, PK.m), usageCount(), PK.sel)}</div>
    <button class="btn block mt" data-act="newExercise" data-from="picker">+ Create custom exercise</button>`, 'tall');
}
function refreshPickList() {
  $('#pickList').innerHTML = exRows(filterEx(PK.q, PK.m), usageCount(), PK.sel);
  const b = $('#pickBtn'); if (b) b.textContent = 'Add' + (PK.sel.length ? ` (${PK.sel.length})` : '');
}
function exForm(ex, from) {
  const opt = (arr, v) => arr.map(o => { const [val, lab] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${val === v ? 'selected' : ''}>${esc(lab)}</option>`; }).join('');
  const keepPK = PK;
  openSheet(`<h3>${ex ? 'Edit exercise' : 'New exercise'}</h3>
    <label>Name<input id="f-name" value="${esc(ex ? ex.name : (PK && PK.q) || '')}" placeholder="e.g. Incline Smith Press"></label>
    <label>Muscle group<select id="f-muscle">${opt(MUSCLES, ex ? ex.muscle : (PK && PK.m !== 'All' ? PK.m : 'Chest'))}</select></label>
    <label>Equipment<select id="f-equip">${opt(EQUIP, ex ? ex.equipment : 'Machine')}</select></label>
    <label>What to track<select id="f-type">${opt(Object.entries(TYPES).map(([k, t]) => [k, t.label]), ex ? ex.type : 'weight')}</select></label>
    <div class="btns"><button class="btn" data-act="${from === 'picker' ? 'backToPicker' : 'closeSheet'}">Cancel</button>
    <button class="btn primary" data-act="saveEx" data-id="${ex ? ex.id : ''}" data-from="${from || ''}">Save</button></div>`);
  PK = keepPK;
}
function listFor(ctx) {
  if (!ctx || ctx === 'active') return S.active ? S.active.exercises : [];
  const r = S.routines.find(r => r.id === ctx.split(':')[1]); return r ? r.exercises : [];
}

/* ---------- data import / export ---------- */
function download(name, text, mime) {
  const blob = new Blob([text], { type: mime }), file = new File([blob], name, { type: mime });
  if (/iPhone|iPad|Android/i.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: name }).catch(() => { });
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const stamp = () => new Date().toISOString().slice(0, 10);
function csv() {
  const q = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v;
  const rows = [['date', 'time', 'workout', 'exercise', 'muscle', 'equipment', 'set', 'set_type', 'kg_or_km', 'reps_sec_or_min', 'est_1rm', 'workout_notes', 'exercise_notes']];
  for (const w of byOldest()) for (const x of w.exercises) {
    const ex = getEx(x.exerciseId), labels = setLabels(x.sets);
    x.sets.forEach((s, j) => rows.push([new Date(w.start).toISOString().slice(0, 10), fmtTime(w.start), w.name, ex.name, ex.muscle, ex.equipment, labels[j], s.type, num(s.kg), num(s.reps), ex.type === 'weight' ? r1(e1rm(s.kg, s.reps)) : '', w.notes || '', x.notes || '']));
  }
  return rows.map(r => r.map(q).join(',')).join('\n');
}
$('#importFile').addEventListener('change', e => {
  const f = e.target.files[0]; if (!f) return;
  const rd = new FileReader();
  rd.onload = async () => {
    try {
      const d = JSON.parse(rd.result);
      if (!d || !Array.isArray(d.workouts) || !Array.isArray(d.exercises)) throw new Error('This file is not an IronLog backup.');
      if (!(await ask('Restore this backup?', `It has ${plural(d.workouts.length, 'workout')} and ${plural((d.routines || []).length, 'routine')}. It replaces ALL data currently in the app. This cannot be undone.`, 'Replace my data', true))) { e.target.value = ''; return; }
      S = mergeSeed(d); save(true); toast('Backup restored'); go('#/history');
    } catch (err) { info('Import failed', err.message); }
    e.target.value = '';
  };
  rd.readAsText(f);
});

/* ---------- actions ---------- */
const ij = t => [+t.dataset.i, +t.dataset.j];
const ACT = {
  back: () => go(curBack || '#/workout'),
  closeSheet,
  askYes: t => { const f = ASK, v = t.dataset.text ? $('#ask-in').value.trim() : true; ASK = null; closeSheet(); if (f) f(v); },
  askNo: () => closeSheet(),
  startEmpty: () => startWorkout(defaultName(), []),
  startRoutine: t => { const r = S.routines.find(r => r.id === t.dataset.id); if (!r.exercises.length) return toast('Add exercises to the routine first'); startWorkout(r.name, fromTemplate(r.exercises)); },
  newRoutine: () => { const r = { id: uid(), name: 'New routine', exercises: [] }; S.routines.push(r); save(); go('#/routine/' + r.id); },
  delRoutine: async t => { if (!(await ask('Delete routine?', 'Your logged workouts are not affected.', 'Delete', true))) return; S.routines = S.routines.filter(r => r.id !== t.dataset.id); save(); go('#/workout'); },
  rSets: t => { const x = listFor('routine:' + t.dataset.id)[+t.dataset.i]; x.sets = Math.min(10, Math.max(1, x.sets + +t.dataset.d)); save(); render(); },

  addEx: t => {
    const ctx = t.dataset.ctx;
    openPicker(ids => {
      const L = listFor(ctx);
      ids.forEach(id => L.push(ctx === 'active' ? { exerciseId: id, notes: '', sets: Array.from({ length: Math.min(6, Math.max(1, prevSets(id, S.active.id).filter(s => s.type !== 'warmup').length)) }, () => newSet()) } : { exerciseId: id, sets: 3 }));
      save(); closeSheet(); render();
      if (ctx === 'active') setTimeout(() => scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 50);
    });
  },
  exMenu: t => {
    const ctx = t.dataset.ctx, i = +t.dataset.i, L = listFor(ctx), ex = getEx(L[i].exerciseId), d = { ctx, i };
    menu(ex.name, [
      ['View history & records', 'openEx', { id: ex.id }],
      ...(i > 0 ? [['Move up', 'exMove', { ...d, d: -1 }]] : []),
      ...(i < L.length - 1 ? [['Move down', 'exMove', { ...d, d: 1 }]] : []),
      ['Replace exercise', 'exReplace', d],
      ['Remove exercise', 'exRemove', d, 'danger'],
    ]);
  },
  exMove: t => { const L = listFor(t.dataset.ctx), i = +t.dataset.i, j = i + +t.dataset.d; [L[i], L[j]] = [L[j], L[i]]; save(); closeSheet(); render(); },
  exRemove: t => { const L = listFor(t.dataset.ctx); L.splice(+t.dataset.i, 1); save(); closeSheet(); render(); },
  exReplace: t => { const L = listFor(t.dataset.ctx), i = +t.dataset.i; openPicker(ids => { L[i].exerciseId = ids[0]; save(); closeSheet(); render(); }, true); },

  pickToggle: t => {
    const id = t.dataset.id;
    if (PK.single) return PK.cb([id]);
    const k = PK.sel.indexOf(id); if (k >= 0) PK.sel.splice(k, 1); else PK.sel.push(id);
    refreshPickList();
  },
  pickMuscle: t => { PK.m = t.dataset.m; $('#pickChips').innerHTML = chips('pickMuscle', PK.m); refreshPickList(); },
  pickDone: () => { if (!PK.sel.length) return toast('Tap exercises to select them'); PK.cb(PK.sel); },
  backToPicker: () => renderPicker(),

  setMenu: t => {
    const [i, j] = ij(t), s = S.active.exercises[i].sets[j];
    menu('Set type', [...SET_TYPES.map(([k, l]) => [l, 'setType', { i, j, type: k }, s.type === k ? 'on' : '']), ['Delete set', 'delSet', { i, j }, 'danger']]);
  },
  setType: t => { const [i, j] = ij(t); S.active.exercises[i].sets[j].type = t.dataset.type; save(); closeSheet(); render(); },
  delSet: t => { const [i, j] = ij(t); S.active.exercises[i].sets.splice(j, 1); save(); closeSheet(); render(); },
  addSet: t => {
    const x = S.active.exercises[+t.dataset.i], last = x.sets[x.sets.length - 1];
    x.sets.push(newSet(last ? { kg: last.kg, reps: last.reps, type: last.type === 'warmup' ? 'normal' : last.type } : {}));
    save(); render();
  },
  usePrev: t => {
    const [i, j] = ij(t), x = S.active.exercises[i], p = prevSets(x.exerciseId, S.active.id)[j]; if (!p) return;
    Object.assign(x.sets[j], { kg: String(num(p.kg)), reps: String(num(p.reps)) }); save(); render();
  },
  tick: t => {
    unlockAudio();
    const [i, j] = ij(t), x = S.active.exercises[i], s = x.sets[j], ex = getEx(x.exerciseId);
    if (s.done) { s.done = false; save(); render(); return; }
    const p = prevSets(x.exerciseId, S.active.id)[j];
    if (s.kg === '' && p) s.kg = String(num(p.kg));
    if (s.reps === '' && p) s.reps = String(num(p.reps));
    if (ex.type === 'cardio' ? !(num(s.kg) > 0 || num(s.reps) > 0) : !(num(s.reps) > 0)) {
      toast(`Enter ${(TYPES[ex.type] || TYPES.weight).b.toLowerCase()} first`);
      const inp = document.querySelector(`input[data-field="reps"][data-i="${i}"][data-j="${j}"]`); if (inp) inp.focus();
      return;
    }
    if (s.kg === '') s.kg = '0';
    s.done = true; justTicked = `${i}-${j}`; if (navigator.vibrate) navigator.vibrate(12);
    startRest(); save(); render(); justTicked = null;
  },
  restAdj: t => { const a = S.active; a.restEnd = Math.max(Date.now() + 1000, a.restEnd + +t.dataset.d * 1000); a.restTotal = Math.max(a.restTotal, Math.ceil((a.restEnd - Date.now()) / 1000)); save(); renderRest(); },
  restSkip: () => { S.active.restEnd = null; save(); renderRest(); },

  finish: async () => {
    const a = S.active, done = a.exercises.reduce((n, x) => n + doneSets(x).length, 0), undone = a.exercises.reduce((n, x) => n + x.sets.filter(s => !s.done).length, 0);
    if (!done) {
      const filled = a.exercises.flatMap(x => x.sets).filter(s => num(s.reps) > 0 || num(s.kg) > 0 && getEx(a.exercises.find(x => x.sets.includes(s)).exerciseId).type === 'cardio');
      if (!filled.length) return info('No completed sets yet', 'Tick ✓ on the sets you have done, or use Discard workout at the bottom of the page.');
      if (!(await ask('Mark filled sets as done?', `You entered ${plural(filled.length, 'set')} but didn't tick ✓. Mark them done and finish?`, 'Mark done & finish'))) return;
      filled.forEach(s => { s.done = true; if (s.kg === '') s.kg = '0'; });
      return ACT.finish();
    }
    if (!(await ask(a.editing ? 'Save changes?' : 'Finish workout?', undone ? `${plural(undone, 'set')} not ticked will be removed.` : `${plural(done, 'set')} done. Nice work.`, a.editing ? 'Save' : 'Finish'))) return;
    const w = {
      id: a.id, name: a.name.trim() || 'Workout', start: a.start, end: a.editing ? a.end : Date.now(), notes: a.notes || '',
      exercises: a.exercises.map(x => ({ exerciseId: x.exerciseId, notes: x.notes || '', sets: doneSets(x).map(s => ({ kg: num(s.kg), reps: num(s.reps), type: s.type, done: true })) })).filter(x => x.sets.length),
    };
    const k = S.workouts.findIndex(o => o.id === w.id); if (k >= 0) S.workouts[k] = w; else S.workouts.push(w);
    S.active = null; releaseWake(); save(true);
    go(`#/w/${w.id}${a.editing ? '' : '/new'}`);
  },
  discard: async () => {
    const a = S.active;
    if (!(await ask(a.editing ? 'Discard your edits?' : 'Discard workout?', a.editing ? 'The workout stays as it was.' : 'Nothing from this session will be saved.', 'Discard', true))) return;
    S.active = null; releaseWake(); save(true); go(a.editing ? `#/w/${a.id}` : '#/workout');
  },
  editW: async t => {
    if (S.active && !(await ask('Workout in progress', 'Discard it to edit this one?', 'Discard & edit', true))) return;
    const w = S.workouts.find(w => w.id === t.dataset.id);
    S.active = { ...JSON.parse(JSON.stringify(w)), editing: true }; save(true); go('#/active');
  },
  repeatW: t => { const w = S.workouts.find(w => w.id === t.dataset.id); startWorkout(w.name, fromTemplate(w.exercises.map(x => ({ exerciseId: x.exerciseId, setTypes: x.sets.map(s => s.type) })))); },
  saveRoutineFromW: async t => {
    const w = S.workouts.find(w => w.id === t.dataset.id), name = await askText('Save as routine', 'Routine name', w.name, 'Save'); if (!name) return;
    const r = { id: uid(), name, exercises: w.exercises.map(x => ({ exerciseId: x.exerciseId, sets: workingSets(x).length || x.sets.length })) };
    S.routines.push(r); save(); toast('Routine saved'); go('#/routine/' + r.id);
  },
  delW: async t => { if (!(await ask('Delete workout?', 'It will be removed from your history and charts. This cannot be undone.', 'Delete', true))) return; S.workouts = S.workouts.filter(w => w.id !== t.dataset.id); save(true); go('#/history'); },

  openEx: t => go('#/ex/' + t.dataset.id),
  goalSheet: () => openSheet(`<h3>Weekly goal</h3><p class="small muted" style="margin-top:-6px">How many workouts do you want to do each week? Pick something you can keep up all year.</p>
    <div class="goal-grid">${[1, 2, 3, 4, 5, 6, 7].map(n => `<button class="${(S.settings.weeklyGoal || 3) === n ? 'on' : ''}" data-act="setGoal" data-n="${n}">${n}</button>`).join('')}</div>
    <button class="btn block" data-act="closeSheet">Close</button>`),
  setGoal: t => { S.settings.weeklyGoal = +t.dataset.n; save(true); closeSheet(); render(); toast(`Weekly goal: ${plural(+t.dataset.n, 'workout')}`); },
  howTo: t => {
    const ex = getEx(t.dataset.id);
    openSheet(`<div class="sheet-head"><h3 style="margin:0">${esc(ex.name)}</h3><button class="btn small" data-act="closeSheet">Close</button></div>
      ${howTo(ex)}<a class="btn ghost block mt" href="#/ex/${ex.id}">History &amp; records ›</a>`);
  },
  exMuscle: t => { EXF.m = t.dataset.m; $('#exChips').innerHTML = chips('exMuscle', EXF.m); $('#exList').innerHTML = exRows(filterEx(EXF.q, EXF.m), usageCount()); },
  exMetric: t => { EXM[t.dataset.id] = t.dataset.k; render(); },
  newExercise: t => exForm(null, t.dataset.from),
  editEx: t => exForm(getEx(t.dataset.id)),
  saveEx: t => {
    const name = $('#f-name').value.trim(), id = t.dataset.id;
    if (!name) return toast('Give the exercise a name');
    if (S.exercises.some(e => e.id !== id && e.name.toLowerCase() === name.toLowerCase())) return toast('An exercise with that name already exists');
    const data = { name, muscle: $('#f-muscle').value, equipment: $('#f-equip').value, type: $('#f-type').value };
    let newId = id;
    if (id) Object.assign(getEx(id), data);
    else { newId = 'c-' + uid(); S.exercises.push({ id: newId, ...data, custom: true }); }
    save();
    if (t.dataset.from === 'picker' && PK) { PK.q = ''; PK.m = 'All'; if (!PK.single) PK.sel.push(newId); if (PK.single) return PK.cb([newId]); renderPicker(); }
    else { closeSheet(); render(); }
    toast(id ? 'Exercise updated' : 'Exercise created');
  },
  delEx: async t => { if (!(await ask('Delete exercise?', 'This custom exercise will be removed from the library and your routines.', 'Delete', true))) return; const id = t.dataset.id; S.exercises = S.exercises.filter(e => e.id !== id); S.routines.forEach(r => { r.exercises = r.exercises.filter(x => x.exerciseId !== id); }); save(); go('#/exercises'); },

  exportJson: () => { S.settings.lastBackup = Date.now(); save(true); download(`ironlog-backup-${stamp()}.json`, JSON.stringify({ ...S, active: null, exportedAt: new Date().toISOString(), appVersion: APP_VERSION }, null, 1), 'application/json'); render(); },
  importJson: () => $('#importFile').click(),
  exportCsv: () => download(`ironlog-sets-${stamp()}.csv`, csv(), 'text/csv'),
  exportBodyCsv: () => download(`ironlog-body-${stamp()}.csv`, bodyCsv(), 'text/csv'),

  bodyLog: () => bodyForm(null),
  bodyEdit: t => bodyForm(S.body.entries.find(e => e.id === t.dataset.id)),
  bodySave: t => {
    const date = $('#b-date').value || todayStr(), e = { id: t.dataset.id || uid(), date, notes: $('#b-notes').value.trim() };
    let any = false, bad = '';
    document.querySelectorAll('[data-b]').forEach(i => {
      const v = i.value.trim(); if (v === '') return;
      const n = num(v), [, l, u] = BF[i.dataset.b];
      if (!(n > 0) || (u === '%' && n >= 70) || (u === 'kg' && n > 400) || (u === 'cm' && n > 250)) { bad = bad || l; return; }
      e[i.dataset.b] = r1(n); any = true;
    });
    if (bad) return toast(`Check the value for ${bad}`);
    if (!any) return toast('Enter at least one measurement');
    const k = S.body.entries.findIndex(x => x.id === e.id);
    if (k >= 0) S.body.entries[k] = e; else S.body.entries.push(e);
    save(true); closeSheet(); render(); toast('Measurements saved');
  },
  bodyDel: async t => { if (!(await ask('Delete this entry?', 'This cannot be undone.', 'Delete', true))) return; S.body.entries = S.body.entries.filter(e => e.id !== t.dataset.id); save(true); closeSheet(); render(); },
  quickWeight: () => {
    const s = fieldSeries('weight'), last = s.length ? s[s.length - 1].y : null;
    openSheet(`<h3>Log body weight</h3>
      <label>Date<input type="date" id="qw-date" value="${todayStr()}" max="${todayStr()}"></label>
      <label>Body weight (kg)<input id="qw-kg" inputmode="decimal" placeholder="${last != null ? fmtN(last) : 'e.g. 84.5'}" autocomplete="off"></label>
      <div class="btns"><button class="btn" data-act="closeSheet">Cancel</button><button class="btn primary" data-act="quickWeightSave">Save</button></div>`);
    setTimeout(() => { const i = $('#qw-kg'); if (i) i.focus(); }, 80);
  },
  quickWeightSave: () => {
    const date = $('#qw-date').value || todayStr(), kg = num($('#qw-kg').value);
    if (!(kg > 20 && kg < 400)) return toast('Enter your weight in kg, e.g. 84.5');
    // Add to an existing entry for that day if there is one, otherwise create a new entry
    const same = S.body.entries.find(e => e.date === date);
    if (same) same.weight = r1(kg); else S.body.entries.push({ id: uid(), date, notes: '', weight: r1(kg) });
    save(true); closeSheet(); render(); toast('Weight saved');
  },
  bodyProfile: () => openSheet(`<h3>Profile</h3>
    <label>Height (cm)<input id="p-height" inputmode="decimal" value="${esc(S.body.height)}" placeholder="e.g. 182"></label>
    <label>Goal body weight (kg, optional)<input id="p-goal" inputmode="decimal" value="${esc(S.body.goal)}" placeholder="e.g. 85"></label>
    <div class="btns"><button class="btn" data-act="closeSheet">Cancel</button><button class="btn primary" data-act="bodyProfileSave">Save</button></div>`),
  bodyProfileSave: () => {
    const h = num($('#p-height').value), g = num($('#p-goal').value);
    if ($('#p-height').value && !(h > 100 && h < 250)) return toast('Height should be in cm, e.g. 182');
    S.body.height = h ? String(r1(h)) : ''; S.body.goal = g ? String(r1(g)) : ''; save(true); closeSheet(); render();
  },
  reset: async () => {
    if (!(await ask('Delete all data?', 'All workouts, routines, body measurements and custom exercises on this device will be deleted.', 'Continue', true))) return;
    if ((await askText('Are you sure?', 'This cannot be undone. Type DELETE to confirm.', '', 'Delete everything', true)) !== 'DELETE') return toast('Nothing was deleted');
    S = defaultState(); save(true); go('#/workout');
  },
};

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const fn = ACT[t.dataset.act]; if (!fn) return;
  e.preventDefault(); fn(t, e);
});
document.addEventListener('input', e => {
  const t = e.target, f = t.dataset.field; if (!f) return;
  const a = S.active;
  switch (f) {
    case 'aw-name': a.name = t.value; break;
    case 'aw-notes': a.notes = t.value; break;
    case 'ex-note': a.exercises[+t.dataset.i].notes = t.value; break;
    case 'kg': case 'reps': a.exercises[+t.dataset.i].sets[+t.dataset.j][f] = t.value; updateActiveStats(); break;
    case 'r-name': S.routines.find(r => r.id === t.dataset.id).name = t.value; break;
    case 'rest': S.settings.rest = +t.value; break;
    case 'weeklyGoal': S.settings.weeklyGoal = +t.value; break;
    case 'exq': EXF.q = t.value; $('#exList').innerHTML = exRows(filterEx(EXF.q, EXF.m), usageCount()); return;
    case 'pq': PK.q = t.value; refreshPickList(); return;
  }
  save();
});
// Select the whole number when tapping a weight/reps box, so typing replaces it
document.addEventListener('focusin', e => { if (e.target.matches('.sr input')) setTimeout(() => e.target.select(), 0); });

/* ---------- boot ---------- */
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  // When a new version of the app installs, save data then reload once so the new version shows straight away.
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!hadController || reloading) return; reloading = true; save(true); location.reload(); });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => { });
}
render();
