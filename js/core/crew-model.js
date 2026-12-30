/* Crew: what gets shared and how it is counted. Pure functions: no Firebase, no DOM (tools/test_crew_model.mjs). */

import { DAY_MS } from '../config.js';
import { num, round1, weekStart, e1rm } from './utils.js';
import { workoutStats, workingSets, doneSets, countsVolume, prKinds, setText } from './workouts.js';

/* Limits also enforced by firestore.rules: change both together */
export const MAX_MEMBERS = 20, MAX_COMMENT = 500, MAX_NAME = 30, MAX_GROUP_NAME = 40;
const MAX_PRS = 5, MAX_TOP = 5;

/** Avatar colours: the name is what is saved, so only add to this list (and to firestore.rules). */
export const COLOURS = { blue: '#3d8bff', green: '#2fb56d', orange: '#f08c35', red: '#e5534b', purple: '#9a7bf5', teal: '#22a6a6', pink: '#e0629f', yellow: '#c9a227' };

/** Trim and cut to n characters without splitting an emoji. */
export const cut = (s, n) => { let out = ''; for (const c of String(s ?? '').trim()) { if (out.length + c.length > n) break; out += c; } return out.trim(); };

/* No 0/O or 1/I, so a code can be read out loud. 32 characters: every random byte maps evenly. */
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => CODE_CHARS[b % 32]).join('');
/** What was typed, as a code ("gym-234" -> "GYM234"), or '' if it can't be one. */
export const readCode = s => { const c = String(s).toUpperCase().replace(/[^A-Z0-9]/g, ''); return c.length === 6 && [...c].every(x => CODE_CHARS.includes(x)) ? c : ''; };

/* ---------- the post ---------- */
/** The summary shared with the crew. Notes, body weight and measurements are never included.
    prs: this workout's entries from computePRs(). getEx: exercise lookup. */
export function postContent(w, { prs, getEx, displayName }) {
  const st = workoutStats(w);
  const top = w.exercises.map(x => {
    const ex = getEx(x.exerciseId), working = workingSets(x), sets = working.length ? working : doneSets(x);
    if (!sets.length) return null;
    const score = ex.type === 'weight' ? s => e1rm(s.kg, s.reps) : ex.type === 'cardio' ? s => num(s.kg) || num(s.reps) / 1e6 : s => num(s.reps);
    const best = sets.reduce((a, b) => (score(b) > score(a) ? b : a));
    const volume = countsVolume(ex.type) ? sets.reduce((a, s) => a + num(s.kg) * num(s.reps), 0) : 0;
    return { volume, exercise: cut(ex.name, 80) || 'Exercise', best: cut(setText(best, ex.type), 60) };
  }).filter(Boolean).sort((a, b) => b.volume - a.volume).slice(0, MAX_TOP);
  return {
    displayName, workoutTitle: cut(w.name, 80) || 'Workout',
    durationMin: Math.max(0, Math.round(st.dur / 60000)), totalVolumeKg: Math.max(0, round1(st.vol)), totalSets: st.sets,
    prs: prs.slice(0, MAX_PRS).map(p => ({ exercise: cut(getEx(p.exerciseId).name, 80) || 'Exercise', value: round1(p.value), type: p.label })),
    topExercises: top.map(({ exercise, best }) => ({ exercise, best })),
    workoutAt: new Date(w.start),
  };
}

const UNITS = Object.fromEntries(['weight', 'bodyweight', 'time', 'cardio'].flatMap(t => prKinds(t).map(([, label, , unit]) => [label, unit])));
export const prUnit = label => (Object.hasOwn(UNITS, label) ? UNITS[label] : '');

/* ---------- activity badge ---------- */
const countsOf = (p, me) => [p.likes.filter(u => u !== me).length, p.commentCount];
/** New likes and comments per post since `seen` ({ postId: [likes, comments] }): Map(postId -> number). */
export function newActivity(myPosts, seen, me) {
  const out = new Map();
  for (const p of myPosts) {
    const [l0, c0] = (seen && seen[p.id]) || [0, 0], [l, c] = countsOf(p, me);
    const n = Math.max(0, l - l0) + Math.max(0, c - c0);
    if (n) out.set(p.id, n);
  }
  return out;
}
/** What to remember once the user has looked. */
export const seenNow = (myPosts, me) => Object.fromEntries(myPosts.map(p => [p.id, countsOf(p, me)]).filter(([, [l, c]]) => l || c));

/* ---------- leaderboard ---------- */
export const STREAK_WEEKS = 12;
/** The start of the oldest week the leaderboard needs. */
export function boardSince(now) { let t = weekStart(now); for (let i = 1; i < STREAK_WEEKS; i++) t = weekStart(t - DAY_MS); return t; }

/** This week per member: [{ uid, sessions, volume, streak }], best first. posts: [{ authorUid, workoutAt (ms), totalVolumeKg }] */
export function leaderboard(posts, members, now) {
  const thisWeek = weekStart(now);
  return members.map(uid => {
    const mine = posts.filter(p => p.authorUid === uid), week = mine.filter(p => p.workoutAt >= thisWeek && p.workoutAt <= now);
    const weeks = new Set(mine.map(p => weekStart(p.workoutAt)));
    let streak = 0, at = weeks.has(thisWeek) ? thisWeek : weekStart(thisWeek - DAY_MS);
    while (weeks.has(at) && streak < STREAK_WEEKS) { streak++; at = weekStart(at - DAY_MS); }
    return { uid, sessions: week.length, volume: week.reduce((a, p) => a + p.totalVolumeKg, 0), streak };
  }).sort((a, b) => b.sessions - a.sessions || b.volume - a.volume || b.streak - a.streak);
}
