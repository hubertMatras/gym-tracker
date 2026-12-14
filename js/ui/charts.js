/* Hand-drawn SVG charts. Each function returns an HTML string. */

import { DAY_MS } from '../config.js';
import { fmtN, fmtShort, fmtDate, plural, dayKey, weekStart } from '../core/utils.js';

/** Round axis values between a and b, about n of them (e.g. 0, 25, 50, 75). */
function niceTicks(a, b, n) {
  const raw = (b - a) / n || 1, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw);
  const out = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}

/** Line chart of pts [{ x: timestamp, y }]. neutral = don't colour the change green/red (e.g. body weight). */
export function lineChart(pts, unit, neutral) {
  if (!pts.length) return '<p class="empty small">Log this exercise to see your progress chart.</p>';
  const W = 340, H = 180, L = 38, R = 12, T = 12, B = 24;
  let x0 = pts[0].x, x1 = pts[pts.length - 1].x;
  if (x0 === x1) { x0 -= DAY_MS; x1 += DAY_MS; }
  let y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
  const pad = (y1 - y0) * .15 || Math.max(1, y1 * .1);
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

/** Bar chart, one bar per value. Only every third label is shown so they don't overlap; the last reads "This wk". */
export function barChart(vals, labels, unit) {
  const W = 340, H = 150, L = 34, R = 6, T = 10, B = 22, max = Math.max(...vals);
  if (!max) return '<p class="empty small">Nothing in the last 12 weeks.</p>';
  const ticks = niceTicks(0, max, 3), top = ticks[ticks.length - 1] < max ? max : ticks[ticks.length - 1];
  const bw = (W - L - R) / vals.length, Y = v => T + (1 - v / top) * (H - T - B);
  const fmt = v => unit === 'kg' && v >= 1000 ? fmtN(v / 1000) + 't' : fmtN(v);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">
    ${ticks.map(t => `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${L - 5}" y="${Y(t) + 3}" text-anchor="end">${fmt(t)}</text>`).join('')}
    ${vals.map((v, i) => `<rect class="bar" x="${L + i * bw + bw * .18}" y="${Y(v)}" width="${bw * .64}" height="${Math.max(0, H - B - Y(v))}" rx="3"/>`).join('')}
    ${labels.map((l, i) => i % 3 === 2 || i === labels.length - 1 ? `<text x="${L + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${i === labels.length - 1 ? 'This wk' : l}</text>` : '').join('')}
  </svg>`;
}

/** GitHub-style calendar of the last 52 weeks: one square per day, filled on training days. */
export function heatmap(workouts) {
  const days = new Map();
  workouts.forEach(w => { const k = dayKey(w.start); days.set(k, (days.get(k) || 0) + 1); });
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const start = new Date(weekStart(today.getTime())); start.setDate(start.getDate() - 51 * 7);
  const C = 12, top = 14;
  let cells = '', labels = '', lastMonth = -1, active = 0;
  for (let wk = 0; wk < 52; wk++) for (let d = 0; d < 7; d++) {
    const dt = new Date(start); dt.setDate(start.getDate() + wk * 7 + d);
    if (dt > today) continue;
    const n = days.get(dayKey(dt.getTime())) || 0;
    if (n) active++;
    if (d === 0 && dt.getMonth() !== lastMonth) {
      lastMonth = dt.getMonth();
      if (wk < 50) labels += `<text x="${wk * C}" y="9">${dt.toLocaleDateString('en-GB', { month: 'short' })}</text>`;
    }
    cells += `<rect x="${wk * C}" y="${top + d * C}" width="${C - 2}" height="${C - 2}" rx="2" class="${n > 1 ? 'on2' : n ? 'on' : ''}"><title>${fmtDate(dt)}${n ? ` · ${plural(n, 'workout')}` : ''}</title></rect>`;
  }
  return `<svg class="heat" viewBox="0 0 ${52 * C} ${top + 7 * C}">${labels}${cells}</svg><div class="small muted mt">${plural(active, 'training day')} in the last 12 months</div>`;
}

/** Progress ring for the weekly goal on the home screen. */
export function ring(done, goal) {
  const r = 34, c = 2 * Math.PI * r, p = Math.min(1, goal ? done / goal : 0);
  return `<svg class="ring ${done >= goal ? 'done' : ''}" viewBox="0 0 84 84"><circle cx="42" cy="42" r="${r}" class="track"/>
    <circle cx="42" cy="42" r="${r}" class="val" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - p)).toFixed(1)}"/>
    <text x="42" y="44" text-anchor="middle" class="big">${done}</text><text x="42" y="59" text-anchor="middle" class="sm">of ${goal}</text></svg>`;
}
