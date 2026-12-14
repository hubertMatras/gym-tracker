/* Progress tab: totals, training calendar, weekly charts, sets per muscle and main lifts. */

import { DAY_MS } from '../config.js';
import { views } from '../core/registry.js';
import { esc, plural, fmtN, fmtShort, weekStart } from '../core/utils.js';
import { getEx, byOldest, usageCount, workingSets, workoutStats, computePRs, prKinds, weekStreak } from '../core/workouts.js';
import { thumb } from '../ui/media.js';
import { lineChart, barChart, heatmap } from '../ui/charts.js';
import { fieldSeries } from './body.js';

const WEEKS_SHOWN = 12, MUSCLE_DAYS = 30, TOP_LIFTS = 12;

/** Workouts and volume for each of the last 12 weeks, oldest first. */
function weeklyTotals(ws, thisWeek) {
  const labels = [], counts = [], volumes = [];
  for (let k = WEEKS_SHOWN - 1; k >= 0; k--) {
    const start = weekStart(thisWeek - k * 7 * DAY_MS + 3600e3), end = start + 7 * DAY_MS; // +1h guards against clock changes
    const inWeek = ws.filter(w => w.start >= start && w.start < end);
    labels.push(fmtShort(start));
    counts.push(inWeek.length);
    volumes.push(inWeek.reduce((a, w) => a + workoutStats(w).vol, 0));
  }
  return { labels, counts, volumes };
}

/** Working sets per muscle over the last 30 days, most first. */
function setsPerMuscle(ws, now) {
  const m = new Map();
  ws.filter(w => w.start >= now - MUSCLE_DAYS * DAY_MS).forEach(w => w.exercises.forEach(x => {
    const muscle = getEx(x.exerciseId).muscle || 'Other';
    m.set(muscle, (m.get(muscle) || 0) + workingSets(x).length);
  }));
  return [...m].filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
}

/** Most-used exercises, each with its headline record (est. 1RM for weights). */
function mainLifts() {
  const best = computePRs().best;
  return [...usageCount()].sort((a, b) => b[1] - a[1]).slice(0, TOP_LIFTS).map(([id, n]) => {
    const ex = getEx(id), b = best.get(id) || {}, kind = prKinds(ex.type)[ex.type === 'weight' ? 1 : 0][0], rec = b[kind];
    return `
      <a class="list-item" href="#/ex/${id}">${thumb(id, ex.name)}
      <div class="grow"><b>${esc(ex.name)}</b><div class="small muted">${plural(n, 'session')}${rec ? ` · ${rec.label}: ${fmtN(rec.value)} ${rec.unit}` : ''}</div></div><span class="muted">›</span></a>`;
  }).join('');
}

views.progress = () => {
  const ws = byOldest();
  if (!ws.length) return { title: 'Progress', body: '<p class="empty">Your charts, records and training calendar will build up here as you log workouts.</p>' };
  const now = Date.now(), thisWeek = weekStart(now), d = new Date();
  const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), yearStart = new Date(d.getFullYear(), 0, 1).getTime();
  const countSince = from => ws.filter(w => w.start >= from).length;
  const weeks = weeklyTotals(ws, thisWeek);
  const muscles = setsPerMuscle(ws, now), muscleMax = Math.max(1, ...muscles.map(m => m[1]));
  const bodyWeight = fieldSeries('weight');
  const totalTonnes = ws.reduce((a, w) => a + workoutStats(w).vol, 0) / 1000;
  return {
    title: 'Progress',
    body: `
    <div class="stats hl"><div><span>This week</span><b>${countSince(thisWeek)}</b></div><div><span>This month</span><b>${countSince(monthStart)}</b></div><div><span>This year</span><b>${countSince(yearStart)}</b></div></div>
    <div class="stats"><div><span>All workouts</span><b>${ws.length}</b></div><div><span>Week streak</span><b>${weekStreak()} 🔥</b></div><div><span>Total volume</span><b>${fmtN(totalTonnes)} t</b></div></div>
    ${bodyWeight.length ? `<div class="row between"><h2>Body weight</h2><a class="small" href="#/body">Body ›</a></div><div class="card">${lineChart(bodyWeight, 'kg', true)}</div>` : ''}
    <h2>Last 12 months</h2><div class="card">${heatmap(ws)}</div>
    <h2>Workouts per week</h2><div class="card">${barChart(weeks.counts, weeks.labels, '')}</div>
    <h2>Volume per week (kg)</h2><div class="card">${barChart(weeks.volumes, weeks.labels, 'kg')}</div>
    <h2>Working sets per muscle · 30 days</h2>
    <div class="card">${muscles.length ? muscles.map(([m, n]) => `<div class="hbar"><span>${esc(m)}</span><div class="track"><i style="width:${n / muscleMax * 100}%"></i></div><b>${n}</b></div>`).join('') : '<p class="empty small">No sets in the last 30 days.</p>'}</div>
    <h2>Your main lifts</h2>
    <div class="card">${mainLifts()}</div>`,
  };
};
