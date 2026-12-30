/* Sharing a workout with the crew: the switch when finishing, and the card on a finished workout. */

import { S, save } from '../core/store.js';
import { actions, fields } from '../core/registry.js';
import { render } from '../core/router.js';
import { crew, canShare, sharePost, deletePost } from '../core/crew.js';
import { esc } from '../core/utils.js';
import { toast } from '../ui/dom.js';
import { ask } from '../ui/sheets.js';

const wantsToShare = () => S.settings.shareToCrew !== false;

/** The "Share to crew" switch for the finish sheet ('' when not in a crew). On at first, then as last left. */
export const shareSwitch = () => (canShare()
  ? `<label class="switch"><span>Share to crew<br><span class="small muted">${esc(crew.group.name)} sees a summary, never your notes or body data</span></span><input type="checkbox" role="switch" data-field="shareToCrew" ${wantsToShare() ? 'checked' : ''}></label>` : '');

/** After a new workout is saved. */
export function shareIfWanted(w) { if (canShare() && wantsToShare()) sharePost(w); }

/** On a finished workout's page: whether it is shared, and a button to change that. */
export function shareCard(w) {
  if (!canShare()) return '';
  const shared = w.crewPost === crew.group.id;
  return `<div class="card row between"><div class="grow small">${shared ? `Shared with <b>${esc(crew.group.name)}</b>` : 'Not shared with your crew'}</div>
    <button class="btn small ${shared ? '' : 'soft'}" data-act="${shared ? 'unshareW' : 'shareW'}" data-id="${esc(w.id)}">${shared ? 'Stop sharing' : 'Share'}</button></div>`;
}

const find = el => S.workouts.find(w => w.id === el.dataset.id);
Object.assign(actions, {
  shareW: el => { sharePost(find(el)); toast('Shared with your crew'); render(); },
  unshareW: async el => {
    const w = find(el);
    if (!(await ask('Stop sharing?', 'The post, its likes and its comments will be deleted. The workout stays in your history.', 'Delete post', true))) return;
    deletePost(w);
    delete w.crewPost;
    save(true); render();
  },
});
Object.assign(fields, { shareToCrew: el => { S.settings.shareToCrew = el.checked; save(); } });
