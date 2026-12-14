/* Rest timer: starts when a set is ticked, floats above the tab bar, beeps and vibrates when time is up. */

import { S, save } from '../core/store.js';
import { actions, onRender } from '../core/registry.js';
import { clock } from '../core/utils.js';
import { $, toast } from '../ui/dom.js';

/* ---------- sound ---------- */
let audio;
/** iPhone only allows sound after a tap, so call this from a tap handler before the timer runs out. */
export function unlockAudio() {
  try {
    audio = audio || new (window.AudioContext || /** @type {any} */ (window).webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch (e) { /* no audio support */ }
}

function beep() {
  try {
    if (audio) [0, .25].forEach(delay => {
      const osc = audio.createOscillator(), gain = audio.createGain(), t = audio.currentTime + delay;
      osc.frequency.value = 880; osc.connect(gain); gain.connect(audio.destination);
      gain.gain.setValueAtTime(.25, t); gain.gain.exponentialRampToValueAtTime(.001, t + .2);
      osc.start(t); osc.stop(t + .2);
    });
  } catch (e) { /* no audio support */ }
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
}

/* ---------- timer ---------- */
/** Start the rest countdown using the default from Settings (does nothing if it is Off or you're editing a past workout). */
export function startRest() {
  const sec = +S.settings.rest, a = S.active;
  if (!sec || !a || a.editing) return;
  a.restEnd = Date.now() + sec * 1000;
  a.restTotal = sec;
}

const barWidth = (left, a) => Math.min(100, left / (a.restTotal * 1000) * 100);

function renderRest() {
  const a = S.active, el = $('#rest');
  if (!a || !a.restEnd || a.restEnd <= Date.now()) { el.className = ''; el.innerHTML = ''; return; }
  const left = a.restEnd - Date.now();
  el.className = 'on';
  el.innerHTML = `<div class="bar"><i id="rest-bar" style="width:${barWidth(left, a)}%"></i></div>
    <div class="row between"><div><span class="small muted" style="display:block;font-weight:600">Rest</span><b id="rest-left">${clock(left)}</b></div>
    <div class="row" style="gap:6px"><button class="btn small" data-act="restAdj" data-d="-15">−15</button><button class="btn small" data-act="restAdj" data-d="15">+15</button><button class="btn small primary" data-act="restSkip">Skip</button></div></div>`;
}

/** Called twice a second: count down, and finish with a beep. */
export function tickRest() {
  const a = S.active;
  if (!a || !a.restEnd) return;
  const left = a.restEnd - Date.now();
  if (left <= 0) {
    a.restEnd = null; save(); beep();
    toast('Rest over. Next set!');
    renderRest();
    return;
  }
  const label = $('#rest-left'), bar = $('#rest-bar');
  if (label) label.textContent = clock(left); else renderRest();
  if (bar) bar.style.width = barWidth(left, a) + '%';
}

onRender(renderRest);

Object.assign(actions, {
  restAdj: el => {
    const a = S.active;
    a.restEnd = Math.max(Date.now() + 1000, a.restEnd + +el.dataset.d * 1000);
    a.restTotal = Math.max(a.restTotal, Math.ceil((a.restEnd - Date.now()) / 1000));
    save(); renderRest();
  },
  restSkip: () => { S.active.restEnd = null; save(); renderRest(); },
});
