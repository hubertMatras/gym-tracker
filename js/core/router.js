/* Hash routing (#/screen/id/extra) and drawing the current screen, header and tab bar. */

import { S, account } from './store.js';
import { views, actions, tabBadges, runRenderHooks } from './registry.js';
import { esc, clock } from './utils.js';
import { $ } from '../ui/dom.js';
import { ICON } from '../ui/icons.js';

const HOME = '#/workout';

/** Which bottom tab is highlighted for each route. */
const TAB_OF = { workout: 'workout', routine: 'workout', active: 'workout', history: 'history', w: 'history', progress: 'progress', exercises: 'exercises', ex: 'exercises', settings: 'settings', body: 'body', bm: 'body', crew: 'crew' };
const TABS = [['workout', 'Workout'], ['history', 'History'], ['progress', 'Progress'], ['body', 'Body'], ['exercises', 'Exercises'], ['crew', 'Crew']];

/** Current route as [name, id, extra], e.g. "#/w/abc/new" -> ['w', 'abc', 'new']. */
export function route() {
  const p = (location.hash || HOME).slice(2).split('/').map(decodeURIComponent);
  return [p[0] || 'workout', p[1] || null, p[2] || null];
}

/** Navigate to a hash. Re-renders if we are already there. */
export const go = hash => { if (location.hash === hash) render(); else location.hash = hash; };

let backHash = null, lastHash = null;

export function render() {
  if (!account()) return; // the sign-in screen (features/account.js) is showing
  const [name, id, extra] = route();
  const v = (views[name] || views.workout)(id, extra);
  backHash = v.back || null;
  renderHeader(name, v);
  $('#app').innerHTML = activeBanner(name) + v.body;
  renderTabs(TAB_OF[name] || 'workout');
  if (location.hash !== lastHash) { scrollTo(0, 0); lastHash = location.hash; }
  if (v.after) v.after();
  runRenderHooks();
}

/** Sub-screens get a back button and small title; main tabs get a large title and the settings cog. */
function renderHeader(name, v) {
  const top = $('#top');
  top.className = v.back ? '' : 'root';
  top.innerHTML = v.back
    ? `<button class="icon" data-act="back" aria-label="Back">${ICON.back}</button><h1>${esc(v.title)}</h1><div class="right">${v.right || '<span class="sp"></span>'}</div>`
    : `<h1>${esc(v.title)}</h1><div class="right">${v.right || ''}${name === 'settings' ? '' : `<a class="icon" href="#/settings" aria-label="Settings">${ICON.gear}</a>`}</div>`;
}

/** "Workout in progress" bar shown on every other screen while a workout is open. */
function activeBanner(name) {
  const a = S.active;
  if (!a || name === 'active') return '';
  return `<a class="banner" href="#/active"><span class="pulse"></span><div class="grow"><b>${a.editing ? 'Editing a workout' : 'Workout in progress'}</b><div class="small">${esc(a.name)}</div></div>${a.editing ? '' : `<b class="elapsed num">${clock(Date.now() - a.start)}</b>`}<span style="font-size:22px">›</span></a>`;
}

function renderTabs(current) {
  $('#tabs').innerHTML = TABS.map(([k, label]) => `<a href="#/${k}" class="${current === k ? 'on' : ''}">${ICON[k]}<span>${label}</span>${tabBadge(k)}</a>`).join('');
}
function tabBadge(k) {
  const n = tabBadges[k] ? tabBadges[k]() : 0;
  return n ? `<i class="tab-badge" aria-label="${n} new">${n > 99 ? '99+' : n}</i>` : '';
}
/** Redraw only the tab bar, e.g. when a badge changes. */
export const updateTabs = () => { if (account()) renderTabs(TAB_OF[route()[0]] || 'workout'); };

Object.assign(actions, {
  back: () => go(backHash || HOME),
});
