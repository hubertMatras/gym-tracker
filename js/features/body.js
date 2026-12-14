/* Body tab (#/body): height, weight, BMI, goal weight and body-part measurements over time.
   One measurement (#/bm/<key>) has its own chart and history. */

import { BODY_FIELDS } from '../config.js';
import { S, save } from '../core/store.js';
import { views, actions } from '../core/registry.js';
import { render } from '../core/router.js';
import { uid, esc, num, round1, fmtN, fmtDate, signed, todayStr, dateTs, toCsv } from '../core/utils.js';
import { $, toast } from '../ui/dom.js';
import { openSheet, closeSheet, ask } from '../ui/sheets.js';
import { lineChart } from '../ui/charts.js';

const FIELD = Object.fromEntries(BODY_FIELDS.map(f => [f[0], f]));

/** Catches typos such as 845 instead of 84.5. */
const isPlausible = (n, unit) => n > 0 && !(unit === '%' && n >= 70) && !(unit === 'kg' && n > 400) && !(unit === 'cm' && n > 250);
const MIN_WEIGHT = 20, MAX_WEIGHT = 400, MIN_HEIGHT = 100, MAX_HEIGHT = 250;

/* ---------- data ---------- */
const entriesNewestFirst = () => [...S.body.entries].sort((a, b) => b.date.localeCompare(a.date));

/** One measurement over time, oldest first: [{ x: timestamp, y: value }]. */
export const fieldSeries = key => entriesNewestFirst().filter(e => e[key] != null && e[key] !== '').reverse().map(e => ({ x: dateTs(e.date), y: num(e[key]) }));

const latest = key => { const s = fieldSeries(key); return s.length ? s[s.length - 1].y : null; };

export function bodyCsv() {
  const rows = [['date', ...BODY_FIELDS.map(([, label, unit]) => `${label} (${unit})`), 'notes']];
  entriesNewestFirst().reverse().forEach(e => rows.push([e.date, ...BODY_FIELDS.map(([k]) => e[k] ?? ''), e.notes || '']));
  return toCsv(rows);
}

/* ---------- screens ---------- */
function latestRows() {
  return BODY_FIELDS.map(([k, label, unit]) => {
    const s = fieldSeries(k);
    if (!s.length) return '';
    const last = s[s.length - 1], prev = s[s.length - 2];
    return `<a class="list-item" href="#/bm/${k}"><div class="grow"><b>${label}</b><div class="small muted">${fmtDate(last.x)}${prev ? ` · ${signed(last.y - prev.y, unit)} vs previous` : ''}</div></div><b>${fmtN(last.y)} ${unit}</b><span class="muted">›</span></a>`;
  }).join('');
}

function logHistory(entries) {
  return entries.map(e => {
    const parts = BODY_FIELDS.filter(([k]) => e[k] != null).map(([k, label, unit]) => `${label} ${fmtN(e[k])} ${unit}`);
    return `<div class="card link" data-act="bodyEdit" data-id="${e.id}"><div class="row between"><b>${fmtDate(dateTs(e.date))}</b><span class="small muted">Edit</span></div>
        <div class="small muted">${esc(parts.slice(0, 3).join(' · '))}${parts.length > 3 ? ` · +${parts.length - 3} more` : ''}</div>${e.notes ? `<div class="small mt">${esc(e.notes)}</div>` : ''}</div>`;
  }).join('');
}

const MEASURING_TIPS = `<details class="card small mt"><summary>How to measure consistently</summary><ul class="steps">
      <li>Same time each time: morning, after the toilet, before food or drink.</li>
      <li>Weigh weekly (or daily and look at the trend). Measure body parts every 2 to 4 weeks.</li>
      <li>Tape flat on the skin, snug but not compressing. Relaxed muscles unless you always flex.</li>
      <li>Chest: at nipple line. Waist: at the navel. Hips: widest point of the glutes. Arms, thighs, calves: widest point.</li>
      <li>BMI ignores muscle, so it reads high for lifters. Use waist and weight trends instead.</li></ul></details>`;

views.body = () => {
  const b = S.body, weights = fieldSeries('weight'), weight = latest('weight'), height = num(b.height);
  const bmi = weight && height ? weight / ((height / 100) ** 2) : null, goal = num(b.goal);
  const rows = latestRows(), entries = entriesNewestFirst();
  const goalCard = goal && weight != null
    ? `<div class="card small"><b>Goal weight: ${fmtN(goal)} kg</b> · ${Math.abs(weight - goal) < 0.05 ? 'reached 🎯' : `${fmtN(Math.abs(weight - goal))} kg to ${weight > goal ? 'lose' : 'gain'}`}</div>` : '';
  return {
    title: 'Body',
    body: `
    <div class="stats">
      <div data-act="bodyProfile"><span>Height</span><b>${height ? fmtN(height) + ' cm' : '–'}</b></div>
      <div data-act="quickWeight"><span>Weight</span><b>${weight != null ? fmtN(weight) + ' kg' : '–'}</b></div>
      <div data-act="bodyProfile"><span>BMI</span><b>${bmi ? bmi.toFixed(1) : '–'}</b></div>
    </div>
    ${goalCard}
    <button class="btn primary block" data-act="bodyLog">+ Log measurements</button>
    <button class="btn block mt" data-act="bodyProfile">Edit height &amp; goal weight</button>
    ${weights.length ? `<h2>Body weight</h2><div class="card">${lineChart(weights, 'kg', true)}</div>` : ''}
    <h2>Latest measurements</h2>
    ${rows ? `<div class="card">${rows}</div>` : '<p class="empty">Nothing logged yet. Tap "Log measurements" and fill in whatever you measured: weight only is fine.</p>'}
    ${entries.length ? `<h2>Log history</h2>${logHistory(entries)}` : ''}
    ${MEASURING_TIPS}`,
  };
};

views.bm = key => {
  const f = FIELD[key];
  if (!f) return { title: 'Body', back: '#/body', body: '<p class="empty">Not found.</p>' };
  const [, label, unit] = f, s = fieldSeries(key);
  if (!s.length) return { title: label, back: '#/body', body: '<p class="empty">Nothing logged yet.</p>' };
  const ys = s.map(p => p.y), first = s[0], last = s[s.length - 1];
  const history = s.slice().reverse().map((p, i, arr) => `<div class="wset"><span class="grow">${fmtDate(p.x)}</span><b>${fmtN(p.y)} ${unit}</b><span class="small muted" style="width:76px;text-align:right">${arr[i + 1] ? signed(p.y - arr[i + 1].y, unit) : ''}</span></div>`).join('');
  return {
    title: label, back: '#/body',
    body: `
    <div class="stats"><div><span>Latest</span><b>${fmtN(last.y)} ${unit}</b></div><div><span>Change</span><b>${signed(last.y - first.y, unit)}</b></div><div><span>Entries</span><b>${s.length}</b></div></div>
    <div class="stats"><div><span>Start</span><b>${fmtN(first.y)} ${unit}</b></div><div><span>Lowest</span><b>${fmtN(Math.min(...ys))} ${unit}</b></div><div><span>Highest</span><b>${fmtN(Math.max(...ys))} ${unit}</b></div></div>
    <div class="card">${lineChart(s, unit, true)}</div>
    <h2>History</h2><div class="card">${history}</div>`,
  };
};

/* ---------- forms ---------- */
/** Full measurements form. entry = existing entry to edit, or null for a new one. */
function bodyForm(entry) {
  let group = '', inputs = '';
  for (const [k, label, unit, g] of BODY_FIELDS) {
    if (g !== group) { inputs += `${group ? '</div>' : ''}<h2>${g}</h2><div class="bgrid">`; group = g; }
    const last = latest(k);
    inputs += `<label>${label} (${unit})<input inputmode="decimal" data-b="${k}" value="${entry && entry[k] != null ? entry[k] : ''}" placeholder="${last != null ? fmtN(last) : ''}"></label>`;
  }
  const id = entry ? entry.id : '';
  openSheet(`<div class="sheet-head"><button class="btn small" data-act="closeSheet">Cancel</button><b>${entry ? 'Edit entry' : 'Log measurements'}</b>
      <button class="btn small primary" data-act="bodySave" data-id="${id}">Save</button></div>
    <label>Date<input type="date" id="b-date" value="${entry ? entry.date : todayStr()}" max="${todayStr()}"></label>
    <p class="small muted" style="margin:0">Fill in only what you measured. Grey numbers are your last values.</p>
    ${inputs}</div>
    <label class="mt">Notes<input id="b-notes" value="${esc(entry && entry.notes || '')}" placeholder="e.g. morning, before breakfast"></label>
    <button class="btn primary block lg" data-act="bodySave" data-id="${id}">Save measurements</button>
    ${entry ? `<button class="btn danger block mt" data-act="bodyDel" data-id="${entry.id}">Delete entry</button>` : ''}`, 'tall');
}

function saveBodyForm(el) {
  const date = $('#b-date').value || todayStr(), entry = { id: el.dataset.id || uid(), date, notes: $('#b-notes').value.trim() };
  let any = false, bad = '';
  document.querySelectorAll('[data-b]').forEach(input => {
    const v = input.value.trim();
    if (v === '') return;
    const n = num(v), [, label, unit] = FIELD[input.dataset.b];
    if (!isPlausible(n, unit)) { bad = bad || label; return; }
    entry[input.dataset.b] = round1(n);
    any = true;
  });
  if (bad) return toast(`Check the value for ${bad}`);
  if (!any) return toast('Enter at least one measurement');
  const k = S.body.entries.findIndex(x => x.id === entry.id);
  if (k >= 0) S.body.entries[k] = entry; else S.body.entries.push(entry);
  save(true); closeSheet(); render();
  toast('Measurements saved');
}

Object.assign(actions, {
  bodyLog: () => bodyForm(null),
  bodyEdit: el => bodyForm(S.body.entries.find(e => e.id === el.dataset.id)),
  bodySave: saveBodyForm,
  bodyDel: async el => {
    if (!(await ask('Delete this entry?', 'This cannot be undone.', 'Delete', true))) return;
    S.body.entries = S.body.entries.filter(e => e.id !== el.dataset.id);
    save(true); closeSheet(); render();
  },

  /** Tap the Weight tile: log just today's weight. */
  quickWeight: () => {
    const last = latest('weight');
    openSheet(`<h3>Log body weight</h3>
      <label>Date<input type="date" id="qw-date" value="${todayStr()}" max="${todayStr()}"></label>
      <label>Body weight (kg)<input id="qw-kg" inputmode="decimal" placeholder="${last != null ? fmtN(last) : 'e.g. 84.5'}" autocomplete="off"></label>
      <div class="btns"><button class="btn" data-act="closeSheet">Cancel</button><button class="btn primary" data-act="quickWeightSave">Save</button></div>`);
    setTimeout(() => { const i = $('#qw-kg'); if (i) i.focus(); }, 80);
  },
  quickWeightSave: () => {
    const date = $('#qw-date').value || todayStr(), kg = num($('#qw-kg').value);
    if (!(kg > MIN_WEIGHT && kg < MAX_WEIGHT)) return toast('Enter your weight in kg, e.g. 84.5');
    // Add to an existing entry for that day if there is one, otherwise create a new entry
    const sameDay = S.body.entries.find(e => e.date === date);
    if (sameDay) sameDay.weight = round1(kg);
    else S.body.entries.push({ id: uid(), date, notes: '', weight: round1(kg) });
    save(true); closeSheet(); render();
    toast('Weight saved');
  },

  bodyProfile: () => openSheet(`<h3>Profile</h3>
    <label>Height (cm)<input id="p-height" inputmode="decimal" value="${esc(S.body.height)}" placeholder="e.g. 182"></label>
    <label>Goal body weight (kg, optional)<input id="p-goal" inputmode="decimal" value="${esc(S.body.goal)}" placeholder="e.g. 85"></label>
    <div class="btns"><button class="btn" data-act="closeSheet">Cancel</button><button class="btn primary" data-act="bodyProfileSave">Save</button></div>`),
  bodyProfileSave: () => {
    const h = num($('#p-height').value), g = num($('#p-goal').value);
    if ($('#p-height').value && !(h > MIN_HEIGHT && h < MAX_HEIGHT)) return toast('Height should be in cm, e.g. 182');
    S.body.height = h ? String(round1(h)) : '';
    S.body.goal = g ? String(round1(g)) : '';
    save(true); closeSheet(); render();
  },
});
