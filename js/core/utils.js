/* Small pure helpers: ids, escaping, numbers, dates and text formatting. No app state in here. */

import { DAY_MS } from '../config.js';

/* ---------- ids & text ---------- */
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/** Escape text before putting it into HTML. Use on every user-entered value. */
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const initials = name => name.split(/[\s-]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
export const capitalise = s => s ? s[0].toUpperCase() + s.slice(1) : '';

/* ---------- numbers ---------- */
/** Parse what was typed into a number box. Accepts "82,5". Anything invalid becomes 0. */
export const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : 0; };
export const round1 = n => Math.round(n * 10) / 10;
export const fmtN = n => round1(n).toLocaleString('en-GB');
/** "+1.5 kg", "−2 cm", "±0 kg" */
export const signed = (n, unit) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${fmtN(Math.abs(n))} ${unit}`;

/** Estimated one-rep max (Epley formula). */
export function e1rm(kg, reps) {
  kg = num(kg); reps = num(reps);
  if (kg <= 0 || reps <= 0) return 0;
  return reps === 1 ? kg : kg * (1 + reps / 30);
}

/* ---------- dates & times ---------- */
export const fmtDate = ts => new Date(ts).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const fmtShort = ts => new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const fmtTime = ts => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** Duration as "45m" or "1h 05m". */
export function fmtDur(ms) {
  const m = Math.max(0, Math.round(ms / 60000)), h = Math.floor(m / 60);
  return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
}

/** Stopwatch format: "4:05" or "1:04:05". */
export function clock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0');
}

export const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

/** Monday 00:00 of the week containing ts. */
export function weekStart(ts) {
  const d = new Date(ts); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

/** "Today", "Yesterday", "3 days ago" or a short date. lower = lowercase for use mid-sentence. */
export function relDay(ts, lower) {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const d = new Date(ts); d.setHours(0, 0, 0, 0);
  const n = Math.round((d0.getTime() - d.getTime()) / DAY_MS);
  const s = n === 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 7 ? `${n} days ago` : fmtShort(ts);
  return lower && n < 7 ? s.toLowerCase() : s;
}

/** Today as "YYYY-MM-DD" (local time), the format used by date inputs. */
export const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** "YYYY-MM-DD" to a timestamp at midday, so time zones never shift the day. */
export const dateTs = s => new Date(s + 'T12:00:00').getTime();
/** Today as "YYYY-MM-DD" (UTC), used in export file names. */
export const fileStamp = () => new Date().toISOString().slice(0, 10);

/* ---------- CSV ---------- */
const csvCell = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v;
export const toCsv = rows => rows.map(r => r.map(csvCell).join(',')).join('\n');
