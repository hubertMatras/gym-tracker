/* Bottom sheets (panels that slide up) and in-app replacements for confirm(), prompt() and alert().
   Native dialogs look out of place in an installed app and some browsers block them, so these return
   Promises instead:
     if (!(await ask('Delete?', 'This cannot be undone.', 'Delete', true))) return;
     const name = await askText('Name', '', 'Push day');   // null if cancelled */

import { esc } from '../core/utils.js';
import { actions, runSheetCloseHooks } from '../core/registry.js';
import { $ } from './dom.js';

export function openSheet(html, cls = '') {
  const s = $('#sheet');
  s.innerHTML = `<div class="scrim" data-act="closeSheet"></div><div class="panel ${cls}">${html}</div>`;
  s.classList.add('open');
}

/** Resolves the open ask()/askText() with its answer (null = cancelled). */
let pendingAnswer = null;

export function closeSheet() {
  const s = $('#sheet');
  s.classList.remove('open');
  s.innerHTML = '';
  runSheetCloseHooks();
  if (pendingAnswer) { const answer = pendingAnswer; pendingAnswer = null; answer(null); }
}

/** Yes/no question. Resolves true or false. danger = red confirm button. extra = more HTML above the buttons. */
export function ask(title, msg, okLabel = 'OK', danger = false, extra = '') {
  closeSheet();
  return new Promise(resolve => {
    openSheet(`<h3>${esc(title)}</h3>${msg ? `<p class="muted" style="margin:-4px 0 18px">${esc(msg)}</p>` : ''}${extra}
      <div class="btns"><button class="btn" data-act="askNo">Cancel</button><button class="btn ${danger ? 'danger-solid' : 'primary'}" data-act="askYes">${esc(okLabel)}</button></div>`);
    pendingAnswer = v => resolve(v === true || (typeof v === 'string' && v));
  });
}

/** Question with a text box. Resolves the trimmed text (a password exactly as typed), or null if cancelled. */
export function askText(title, msg, value = '', okLabel = 'OK', danger = false, type = 'text') {
  closeSheet();
  return new Promise(resolve => {
    openSheet(`<h3>${esc(title)}</h3>${msg ? `<p class="muted" style="margin:-4px 0 12px">${esc(msg)}</p>` : ''}
      <input id="ask-in" type="${type}" value="${esc(value)}" autocomplete="${type === 'password' ? 'current-password' : 'off'}">
      <div class="btns"><button class="btn" data-act="askNo">Cancel</button><button class="btn ${danger ? 'danger-solid' : 'primary'}" data-act="askYes" data-text="1">${esc(okLabel)}</button></div>`);
    pendingAnswer = v => resolve(typeof v === 'string' ? v : null);
    setTimeout(() => { const i = $('#ask-in'); if (i) { i.focus(); i.select(); } }, 50);
  });
}

/** Message with an OK button. */
export function info(title, msg) {
  closeSheet();
  openSheet(`<h3>${esc(title)}</h3><p class="muted" style="margin:-4px 0 18px">${esc(msg)}</p><button class="btn primary block" data-act="closeSheet">OK</button>`);
}

/** List of options. items: [label, action name, data attributes {}, extra CSS class]. */
export function menu(title, items) {
  openSheet(`${title ? `<h3>${esc(title)}</h3>` : ''}${items.map(([label, act, data = {}, cls = '']) =>
    `<button class="menu-item ${cls}" data-act="${act}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}>${label}</button>`).join('')}
    <button class="btn block mt" data-act="closeSheet">Cancel</button>`);
}

Object.assign(actions, {
  closeSheet,
  askYes: el => {
    const answer = pendingAnswer, box = $('#ask-in'), value = el.dataset.text ? (box.type === 'password' ? box.value : box.value.trim()) : true;
    pendingAnswer = null;
    closeSheet();
    if (answer) answer(value);
  },
  askNo: () => closeSheet(),
});
