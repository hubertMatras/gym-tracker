/* IronLog: personal gym tracker. Entry point: loads every screen, wires up page-wide events and draws the app.
   Data is saved to the signed-in user's Firebase account and cached on the device for offline use
   (see core/store.js and features/account.js).

   Folder guide:
     config.js        constants (exercise types, muscles, body fields, defaults)
     core/            data, maths and routing. No HTML except router.js
     ui/              reusable building blocks: sheets, charts, photos, icons
     features/        one file per screen; each registers its views, actions and fields (see core/registry.js) */

import { S, save, onRemoteChange } from './core/store.js';
import { actions, fields, onSheetClose } from './core/registry.js';
import { render, route } from './core/router.js';
import { $ } from './ui/dom.js';
import { closeSheet } from './ui/sheets.js';
import { keepAwake, updateElapsed } from './features/active-workout.js';
import { tickRest } from './features/rest-timer.js';
import { restoreFromFile } from './features/backup.js';
import { startAccount } from './features/account.js';
import { setCrewRedraw } from './features/crew.js';

// Screens: importing a file registers it with the router
import './features/home.js';
import './features/routines.js';
import './features/list-editing.js';
import './features/history.js';
import './features/progress.js';
import './features/body.js';
import './features/exercises.js';
import './features/settings.js';

/* ---------- taps and typing ---------- */
// Any element with data-act="name" runs actions[name] when tapped
document.addEventListener('click', e => {
  const el = /** @type {HTMLElement} */ (e.target).closest('[data-act]');
  if (!el) return;
  const handler = actions[el.dataset.act];
  if (!handler) return;
  e.preventDefault();
  handler(el, e);
});

// Any input with data-field="name" runs fields[name] on every keystroke
document.addEventListener('input', e => {
  const el = /** @type {HTMLInputElement} */ (e.target), handler = fields[el.dataset.field];
  if (handler) handler(el);
});

// Select the whole number when tapping a weight/reps box, so typing replaces it
document.addEventListener('focusin', e => {
  const el = /** @type {HTMLInputElement} */ (e.target);
  if (el.matches('.sr input')) setTimeout(() => el.select(), 0);
});

$('#importFile').addEventListener('change', restoreFromFile);

/* ---------- navigation and lifecycle ---------- */
addEventListener('hashchange', () => { closeSheet(); render(); });

// Save straight away when the app is closed or hidden
addEventListener('pagehide', () => save(true));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) save(true);
  else if (route()[0] === 'active') keepAwake();
});

// Workout clock and rest timer
setInterval(() => {
  if (!S.active) return;
  updateElapsed();
  tickRest();
}, 500);

/* ---------- changes from other devices ---------- */
// Redraw, but not while the user is typing or has a sheet open (that would lose what they're doing)
let redrawWaiting = false;
const userIsBusy = () => $('#sheet').classList.contains('open') || !!document.activeElement?.closest('#app input, #app textarea, #app select');
const redrawIfWaiting = () => setTimeout(() => { if (redrawWaiting && !userIsBusy()) { redrawWaiting = false; render(); } }, 0);
const redrawWhenFree = () => { if (userIsBusy()) redrawWaiting = true; else render(); };
onRemoteChange(redrawWhenFree);
setCrewRedraw(redrawWhenFree);
document.addEventListener('focusout', redrawIfWaiting);
onSheetClose(redrawIfWaiting);

/* ---------- storage and offline ---------- */
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { /* not granted */ });

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  // When a new version of the app installs, save data then reload once so the new version shows straight away
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    save(true);
    location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => { /* offline */ });
}

startAccount(); // sign-in screen, or straight into the app if already signed in on this device
