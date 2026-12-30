/* Accounts: the sign-in gate shown before the app, sign up, password reset, sign out, moving this device's
   old data into the account (migration), and the offline bar.

   While nobody is signed in the page has the class "gate": header and tabs are hidden and #app shows one of
   the screens below instead of the app. */

import { APP_VERSION } from '../config.js';
import { openAccount, closeAccount, deleteAccountData, account, hasUnsyncedChanges, onSyncStatus, syncStatus } from '../core/store.js';
import { actions } from '../core/registry.js';
import { render } from '../core/router.js';
import { esc, plural } from '../core/utils.js';
import { $, toast } from '../ui/dom.js';
import { startCrew, stopCrew, crewHasUnsent, deleteCrewData, crew } from '../core/crew.js';
import { ask, askText, info } from '../ui/sheets.js';

let auth = null;   // js/core/auth.js once the Firebase SDK has loaded
let mode = 'signin', notice = '', error = '', busy = false;
let openingUid = null;

const logo = `<div class="gate-logo"><img src="icons/icon-192.png" alt=""><b>IronLog</b></div>`;

/** Replace the whole page with a gate screen. */
function showGate(html) {
  document.body.classList.add('gate');
  $('#top').innerHTML = ''; $('#tabs').innerHTML = '';
  $('#app').innerHTML = `<div class="gate-wrap">${logo}${html}</div>`;
}

const showLoading = msg => showGate(`<div class="gate-loading"><span class="spinner"></span><p class="muted">${esc(msg)}</p></div>`);

/* ---------- start-up ---------- */
/** Load Firebase, then show the app (signed in) or the sign-in screen. Called once from main.js. */
export async function startAccount() {
  showLoading('Starting…');
  try {
    auth = await import('../core/auth.js');
  } catch (err) {
    console.error(err);
    return showGate(`<div class="card"><b>Can't connect</b><p class="muted small">IronLog needs an internet connection the first time it opens on this device (and after an update). After that it works offline.</p>
      <button class="btn primary block" data-act="gateRetry">Try again</button></div>`);
  }
  const badge = $('#backend');
  badge.hidden = !auth.BACKEND_LABEL;
  badge.textContent = auth.BACKEND_LABEL;
  auth.watchUser(user => { if (user) enterApp(user); else if (!openingUid) showSignIn(); });
}

async function enterApp(user) {
  if (openingUid === user.uid) return;
  openingUid = user.uid;
  showLoading('Loading your data…');
  try {
    const outcome = await openAccount(user, askAboutLocalData);
    if (outcome === 'cancel') { openingUid = null; mode = 'signin'; notice = 'Signed out. Nothing was changed.'; await auth.signOutUser(); return; }
    document.body.classList.remove('gate');
    render();
    startCrew().catch(err => console.error('Crew could not start', err)); // the rest of the app doesn't depend on it
    if (outcome === 'upload' || outcome === 'merge') toast('Your data is now in your account');
    if (outcome === 'offline') toast("No connection: this phone's older data will move to your account next time you're online");
  } catch (err) {
    console.error(err);
    openingUid = null;
    showGate(`<div class="card"><b>Couldn't load your account</b><p class="muted small">${esc(err.message || String(err))}</p>
      <p class="muted small">Nothing on this phone was deleted.</p>
      <button class="btn primary block" data-act="gateRetry">Try again</button><button class="btn block mt" data-act="signOut">Sign out</button></div>`);
  }
}

/* ---------- sign in / create account / reset password ---------- */
function showSignIn() {
  const titles = { signin: 'Sign in', signup: 'Create account', reset: 'Reset password' };
  const intro = {
    signin: 'Your workouts are saved to your account, so they are safe and on every device.',
    signup: 'Use an email you can open: password reset links are sent there.',
    reset: "Enter your email and we'll send you a link to choose a new password.",
  };
  const button = { signin: 'Sign in', signup: 'Create account', reset: 'Send reset link' };
  showGate(`
    <form id="authForm" class="card gate-card" novalidate>
      <h2 style="margin-top:0">${titles[mode]}</h2>
      <p class="muted small" style="margin-top:-6px">${intro[mode]}</p>
      ${notice ? `<div class="gate-msg ok">${esc(notice)}</div>` : ''}
      ${error ? `<div class="gate-msg err" role="alert">${esc(error)}</div>` : ''}
      <label>Email<input id="authEmail" type="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" required></label>
      ${mode === 'reset' ? '' : `<label>Password<input id="authPassword" type="password" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" required minlength="6"></label>`}
      ${mode === 'signup' ? '<p class="muted small" style="margin-top:-4px">At least 6 characters.</p>' : ''}
      <button class="btn primary block lg" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Please wait…' : button[mode]}</button>
      ${mode === 'signin' ? '<button class="btn ghost block mt" type="button" data-act="authMode" data-mode="reset">Forgot password?</button>' : ''}
    </form>
    <p class="center small muted">${mode === 'signup' || mode === 'reset'
      ? '<a href="#" data-act="authMode" data-mode="signin">Back to sign in</a>'
      : 'New here? <a href="#" data-act="authMode" data-mode="signup">Create an account</a>'}</p>
    <p class="center small muted" style="opacity:.6">v${APP_VERSION}</p>`);
  const email = $('#authEmail');
  email.value = lastEmail;
  (lastEmail && $('#authPassword') ? $('#authPassword') : email).focus();
}

let lastEmail = '';

async function submitAuth() {
  if (busy) return;
  const email = $('#authEmail').value, password = $('#authPassword') ? $('#authPassword').value : '';
  lastEmail = email;
  notice = ''; error = '';
  if (!email.trim()) { error = 'Enter your email address.'; return showSignIn(); }
  if (mode !== 'reset' && !password) { error = 'Enter your password.'; return showSignIn(); }
  busy = true; showSignIn();
  try {
    if (mode === 'signin') await auth.signIn('password', { email, password });
    if (mode === 'signup') await auth.signUp(email, password);
    if (mode === 'reset') { await auth.resetPassword(email); mode = 'signin'; notice = `If there is an account for ${email.trim()}, a reset link is on its way. Check your spam folder too.`; }
    busy = false;
    if (!account() && !openingUid) showSignIn(); // after a reset; a successful sign-in moves on by itself
  } catch (err) {
    busy = false;
    error = auth.friendlyError(err);
    showSignIn();
  }
}

document.addEventListener('submit', e => {
  if (/** @type {HTMLElement} */ (e.target).id !== 'authForm') return;
  e.preventDefault();
  submitAuth();
});

/* ---------- moving this device's old data into the account ---------- */
/** Asked once per account when this device still has data from before accounts existed. */
function askAboutLocalData({ cloudEmpty, summary, email }) {
  const parts = [plural(summary.workouts, 'workout'), plural(summary.routines, 'routine'), `${summary.bodyLogs} body ${summary.bodyLogs === 1 ? 'entry' : 'entries'}`];
  if (summary.exercises) parts.push(plural(summary.exercises, 'custom exercise'));
  const what = `This phone has <b>${parts.join(', ')}</b> saved from before accounts${summary.active ? ', plus a workout in progress' : ''}.`;
  return new Promise(resolve => {
    choose = answer => { choose = null; if (answer === 'upload' || answer === 'merge') showLoading('Uploading… keep the app open'); else showLoading('Loading your data…'); resolve(answer); };
    showGate(cloudEmpty ? `
      <div class="card gate-card">
        <h2 style="margin-top:0">Move your data to your account?</h2>
        <p class="muted">${what} Upload it to <b>${esc(email)}</b> so it's safe and on every device.</p>
        <button class="btn primary block lg" data-act="migrate" data-choice="upload">Upload to my account</button>
        <button class="btn block mt" data-act="migrate" data-choice="later">Not now</button>
        <p class="muted small">Nothing on this phone is deleted. It stays here until the upload is confirmed, and is then kept as a backup.</p>
      </div>` : `
      <div class="card gate-card">
        <h2 style="margin-top:0">Your account already has data</h2>
        <p class="muted">${what} Nothing in your account will be overwritten.</p>
        <button class="btn primary block" data-act="migrate" data-choice="merge">Merge into my account</button>
        <p class="muted small">Adds this phone's workouts, routines and entries that your account doesn't have yet.</p>
        <button class="btn block" data-act="migrate" data-choice="cloud">Use my account's data only</button>
        <p class="muted small">This phone's data is not uploaded. It's kept on the phone as a backup.</p>
        <button class="btn ghost block" data-act="migrate" data-choice="cancel">Cancel and sign out</button>
      </div>`);
  });
}
let choose = null;

/* ---------- signing out ---------- */
async function signOutNow() {
  const unsent = hasUnsyncedChanges() || await crewHasUnsent();
  if (unsent && !(await ask('Sign out?', "Some changes haven't reached your account yet (no connection). If you sign out now they will be lost. Connect to the internet first to keep them.", 'Sign out anyway', true))) return;
  if (account() && !unsent && !(await ask('Sign out?', 'Your data stays in your account. Sign in again to see it.', 'Sign out'))) return;
  showLoading('Signing out…');
  stopCrew();
  try { await auth.signOutUser(); } catch (err) { console.error(err); }
  try { await closeAccount(); } catch (err) { console.error(err); } // removes this account's copy from the device
  location.replace(location.pathname); // fresh start, back to the sign-in screen
}

/* ---------- deleting the account ---------- */
async function deleteAccountNow() {
  if (!navigator.onLine) return info('No connection', 'Connect to the internet to delete your account.');
  const others = crew.group && crew.group.owner === account().uid && crew.group.members.length > 1;
  const msg = `Deletes ${account().email} and everything in it on every device: workouts, routines, body measurements, custom exercises, and your crew profile, posts and comments.${others ? ` ${crew.group.name} passes to another member.` : ''} This cannot be undone, so export a backup first if you want to keep your data.`;
  if (!(await ask('Delete your account?', msg, 'Continue', true))) return;
  const password = await askText('Confirm with your password', 'Your account is deleted as soon as you tap the button.', '', 'Delete my account', true, 'password');
  if (password === null) return;
  if (!password) return toast('Nothing was deleted');
  try { await auth.confirmPassword(password); } catch (err) { return info('Nothing was deleted', auth.friendlyError(err)); }
  showLoading('Deleting your account… keep the app open');
  try {
    await deleteCrewData();
    const clearDevice = await deleteAccountData();
    await auth.deleteLogin();
    await clearDevice().catch(err => console.error(err));
  } catch (err) {
    console.error(err);
    return showGate(`<div class="card"><b>Your account was only partly deleted</b><p class="muted small">Some of your data may already be gone. Open the app again and choose Settings > Delete account to finish.</p>
      <p class="muted small">${esc(err.message || String(err))}</p><button class="btn primary block" data-act="gateRetry">Open the app</button></div>`);
  }
  location.replace(location.pathname);
}

Object.assign(actions, {
  deleteAccount: deleteAccountNow,
  authMode: el => { mode = el.dataset.mode; notice = ''; error = ''; lastEmail = $('#authEmail') ? $('#authEmail').value : lastEmail; showSignIn(); },
  migrate: el => { if (choose) choose(el.dataset.choice); },
  gateRetry: () => location.reload(),
  signOut: signOutNow,
});

/* ---------- offline bar ---------- */
function showStatus(status) {
  const bar = $('#net');
  bar.hidden = status !== 'offline';
  bar.textContent = account() ? 'Offline: changes are saved on this phone and sync when you reconnect' : 'Offline';
  const line = $('#syncLine');
  if (line) line.textContent = syncLabel();
}
onSyncStatus(showStatus);
showStatus(syncStatus());

/** One line for Settings, e.g. "Synced" / "Saving…" / "Offline: changes waiting to sync". */
export function syncLabel() {
  const status = syncStatus();
  if (status === 'offline') return hasUnsyncedChanges() ? 'Offline: changes waiting to sync' : 'Offline: up to date when last online';
  return status === 'syncing' ? 'Saving to your account…' : 'All changes saved to your account';
}
