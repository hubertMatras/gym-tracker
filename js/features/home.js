/* Workout tab (home): weekly goal ring, streak, start buttons and the list of routines. */

import { DEFAULT_WEEKLY_GOAL, DAY_MS } from '../config.js';
import { S, save } from '../core/store.js';
import { views, actions } from '../core/registry.js';
import { render, go } from '../core/router.js';
import { uid, esc, plural, fmtDate, relDay, weekStart } from '../core/utils.js';
import { byNewest, weekStreak, fromTemplate } from '../core/workouts.js';
import { toast } from '../ui/dom.js';
import { openSheet, closeSheet } from '../ui/sheets.js';
import { thumbStrip } from '../ui/media.js';
import { ring } from '../ui/charts.js';
import { startWorkout } from './active-workout.js';

const BACKUP_REMINDER_DAYS = 30;

const weeklyGoal = () => S.settings.weeklyGoal || DEFAULT_WEEKLY_GOAL;

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Late session?' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

function defaultWorkoutName() {
  const h = new Date().getHours();
  return h < 12 ? 'Morning workout' : h < 17 ? 'Afternoon workout' : 'Evening workout';
}

views.workout = () => {
  const backupDue = S.workouts.length >= 3 && (!S.settings.lastBackup || Date.now() - S.settings.lastBackup > BACKUP_REMINDER_DAYS * DAY_MS);
  const goal = weeklyGoal(), thisWeek = S.workouts.filter(w => w.start >= weekStart(Date.now())).length;
  const streak = weekStreak(), last = byNewest()[0];
  const lastDone = name => S.workouts.filter(w => w.name === name).sort((a, b) => b.start - a.start)[0];
  const headline = thisWeek >= goal ? 'Weekly goal hit 💪' : thisWeek ? `${goal - thisWeek} more this week` : `Let's get ${goal} in this week`;

  const backupCard = backupDue ? `<a class="card warn link" href="#/settings"><b>Back up your data</b><div class="small muted">It lives only on this phone. Last backup: ${S.settings.lastBackup ? fmtDate(S.settings.lastBackup) : 'never'}. Tap to export.</div></a>` : '';

  const routineCards = S.routines.map(r => {
    const l = lastDone(r.name);
    return `
      <div class="card">
        <a class="row between" href="#/routine/${r.id}" style="color:inherit">
          <div class="grow"><div class="card-title">${esc(r.name)}</div>
            <div class="small muted">${plural(r.exercises.length, 'exercise')} · ${l ? 'last done ' + relDay(l.start, true) : 'not done yet'}</div></div>
          <span class="chev">›</span>
        </a>
        ${thumbStrip(r.exercises.map(x => x.exerciseId))}
        <button class="btn primary block mt" data-act="startRoutine" data-id="${r.id}">Start ${esc(r.name)}</button>
      </div>`;
  }).join('');

  const noRoutines = `<div class="empty-state"><div class="big">📋</div><b>No routines yet</b>Create one per training day (e.g. Push, Pull, Legs) so starting a session takes one tap.<br><button class="btn primary mt" data-act="newRoutine">Create a routine</button></div>`;

  return {
    title: 'Workout',
    body: `
    ${backupCard}
    <div class="hero">
      <div class="row">
        <button class="ring-btn" data-act="goalSheet" aria-label="Weekly goal">${ring(thisWeek, goal)}</button>
        <div class="grow">
          <div class="eyebrow">${greeting()}</div>
          <div class="hero-title">${headline}</div>
          <div class="small muted">${streak ? `🔥 ${plural(streak, 'week')} streak` : 'Train this week to start a streak'}${last ? `<br>Last: ${esc(last.name)} · ${relDay(last.start, true)}` : ''}</div>
        </div>
      </div>
      <button class="btn primary block lg mt" data-act="startEmpty">Start empty workout</button>
    </div>
    <div class="section-head"><h2>Routines</h2><button class="btn small soft" data-act="newRoutine">+ New</button></div>
    ${S.routines.length ? routineCards : noRoutines}`,
  };
};

Object.assign(actions, {
  startEmpty: () => startWorkout(defaultWorkoutName(), []),
  startRoutine: el => {
    const r = S.routines.find(r => r.id === el.dataset.id);
    if (!r.exercises.length) return toast('Add exercises to the routine first');
    startWorkout(r.name, fromTemplate(r.exercises));
  },
  newRoutine: () => {
    const r = { id: uid(), name: 'New routine', exercises: [] };
    S.routines.push(r); save();
    go('#/routine/' + r.id);
  },
  goalSheet: () => openSheet(`<h3>Weekly goal</h3><p class="small muted" style="margin-top:-6px">How many workouts do you want to do each week? Pick something you can keep up all year.</p>
    <div class="goal-grid">${[1, 2, 3, 4, 5, 6, 7].map(n => `<button class="${weeklyGoal() === n ? 'on' : ''}" data-act="setGoal" data-n="${n}">${n}</button>`).join('')}</div>
    <button class="btn block" data-act="closeSheet">Close</button>`),
  setGoal: el => {
    S.settings.weeklyGoal = +el.dataset.n; save(true);
    closeSheet(); render();
    toast(`Weekly goal: ${plural(+el.dataset.n, 'workout')}`);
  },
});
