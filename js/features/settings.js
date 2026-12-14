/* Settings (#/settings): rest timer, weekly goal, data summary, backups and delete all data. */

import { APP_VERSION, REST_OPTIONS, DEFAULT_WEEKLY_GOAL } from '../config.js';
import { S, save, defaultState, replaceState, storedSize } from '../core/store.js';
import { views, actions, fields } from '../core/registry.js';
import { go } from '../core/router.js';
import { plural, fmtN, fmtDate, clock } from '../core/utils.js';
import { workoutStats } from '../core/workouts.js';
import { $, toast } from '../ui/dom.js';
import { ask, askText } from '../ui/sheets.js';

/** Ask the browser not to auto-delete our data, and say whether it agreed. */
async function showPersistence() {
  const el = $('#persist');
  if (!el || !navigator.storage || !navigator.storage.persisted) return;
  const persisted = await navigator.storage.persisted();
  el.innerHTML = persisted
    ? 'Persistent storage: on (the browser will not auto-delete your data).'
    : 'Persistent storage: not granted. Add the app to your home screen to protect your data.';
}

views.settings = () => {
  const sets = S.workouts.reduce((a, w) => a + workoutStats(w).sets, 0), entries = S.body.entries.length;
  const goal = S.settings.weeklyGoal || DEFAULT_WEEKLY_GOAL;
  return {
    title: 'Settings', back: '#/workout',
    body: `
    <h2>Workout</h2>
    <div class="card"><label>Default rest timer
      <select data-field="rest">${REST_OPTIONS.map(s => `<option value="${s}" ${+S.settings.rest === s ? 'selected' : ''}>${s ? clock(s * 1000) + ' min' : 'Off'}</option>`).join('')}</select></label>
      <label style="margin:0">Weekly goal (workouts per week)
      <select data-field="weeklyGoal">${[1, 2, 3, 4, 5, 6, 7].map(n => `<option value="${n}" ${goal === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <h2>Your data</h2>
    <div class="card small">
      <div>${plural(S.workouts.length, 'workout')} · ${plural(sets, 'set')} · ${plural(S.routines.length, 'routine')} · ${plural(S.exercises.length, 'exercise')} · ${entries} body ${entries === 1 ? 'entry' : 'entries'}</div>
      <div class="muted mt">Stored on this device only (${fmtN(storedSize() / 1024)} KB). Last backup: <b>${S.settings.lastBackup ? fmtDate(S.settings.lastBackup) : 'never'}</b>.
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
    after: showPersistence,
  };
};

Object.assign(actions, {
  /** Two steps on purpose: confirm, then type DELETE. Built-in exercises come back; everything else is gone. */
  reset: async () => {
    if (!(await ask('Delete all data?', 'All workouts, routines, body measurements and custom exercises on this device will be deleted.', 'Continue', true))) return;
    if ((await askText('Are you sure?', 'This cannot be undone. Type DELETE to confirm.', '', 'Delete everything', true)) !== 'DELETE') return toast('Nothing was deleted');
    replaceState(defaultState());
    go('#/workout');
  },
});

Object.assign(fields, {
  rest: el => { S.settings.rest = +el.value; save(); },
  weeklyGoal: el => { S.settings.weeklyGoal = +el.value; save(); },
});
