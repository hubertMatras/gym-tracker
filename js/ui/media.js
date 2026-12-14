/* Exercise photos and how-to instructions (data/exercise-info.js, from free-exercise-db). */

import { esc, initials, capitalise } from '../core/utils.js';
import { getEx } from '../core/workouts.js';

/** { images, steps, level, primary, secondary } for an exercise, or null if it has no photos. */
const media = id => (self.EXERCISE_INFO && self.EXERCISE_INFO[id]) || null;

/** Square photo (or initials if there is no photo). badge = small number in the corner. */
export function thumb(id, name, badge) {
  const m = media(id);
  return `<div class="avatar ${m ? 'has-img' : ''}">${m ? `<img src="${m.images[0]}" loading="lazy" alt="">` : esc(initials(name))}${badge ? `<span class="badge">${badge}</span>` : ''}</div>`;
}

/** Up to 6 overlapping round thumbnails, then "+N". */
export function thumbStrip(ids) {
  const u = [...new Set(ids)];
  return u.length ? `<div class="strip">${u.slice(0, 6).map(id => thumb(id, getEx(id).name)).join('')}${u.length > 6 ? `<div class="avatar more">+${u.length - 6}</div>` : ''}</div>` : '';
}

/** Start and end position photos, cross-fading (see .demo in CSS). */
function demo(id) {
  const m = media(id);
  if (!m) return '<div class="demo empty">No demo photo for this exercise yet</div>';
  return `<div class="demo"><img src="${m.images[0]}" alt="Start position"><img class="end" src="${m.images[1] || m.images[0]}" alt="End position"></div>`;
}

/** Photo, muscles worked, numbered steps and a YouTube search link. open = show the steps expanded. */
export function howTo(ex, open = true) {
  const m = media(ex.id), yt = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(ex.name + ' exercise proper form');
  const meta = m ? [m.level && capitalise(m.level), m.primary.length && 'Targets: ' + m.primary.join(', '), m.secondary.length && 'Also works: ' + m.secondary.join(', ')].filter(Boolean).join(' · ') : '';
  return `${demo(ex.id)}
    ${meta ? `<div class="small muted mt">${esc(meta)}</div>` : ''}
    ${m && m.steps.length ? `<details class="mt" ${open ? 'open' : ''}><summary>How to do it</summary><ol class="steps">${m.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></details>` : ''}
    <a class="btn block mt" href="${yt}" target="_blank" rel="noopener">▶ Watch form videos on YouTube</a>`;
}
