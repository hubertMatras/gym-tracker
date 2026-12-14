/* Tiny DOM helpers shared by every screen. */

export const $ = selector => document.querySelector(selector);

/** Short message at the bottom of the screen that fades out by itself. */
let toastTimer;
export function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}
