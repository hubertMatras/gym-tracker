/* Crew tab: #/crew (feed), #/crew/board, #/crew/members, #/crew/post/<id>, #/crew/profile.
   Set-up screens (name, then create or join) show until there is a profile and a crew. */

import { account } from '../core/store.js';
import { views, actions, fields, tabBadges, onRender } from '../core/registry.js';
import { render, route, go, updateTabs } from '../core/router.js';
import {
  crew, onCrewChange, openFeed, hasMore, loadMore, openPost, closePost, toggleLike, addComment, deleteComment,
  saveProfile, createGroup, joinGroup, leaveGroup, changeCode, loadBoard, activity, activityCount, markActivitySeen,
} from '../core/crew.js';
import { COLOURS, MAX_COMMENT, MAX_NAME, MAX_GROUP_NAME, MAX_MEMBERS, STREAK_WEEKS, readCode, prUnit, leaderboard } from '../core/crew-model.js';
import { esc, plural, fmtN, fmtDur, fmtTime, relDay, initials } from '../core/utils.js';
import { $, toast } from '../ui/dom.js';
import { ICON, MINI } from '../ui/icons.js';
import { ask, menu, closeSheet } from '../ui/sheets.js';

/* What has been typed or chosen but not sent, kept so a redraw doesn't lose it */
const draft = { name: null, colour: null, groupName: '', code: '', comment: '' };
let busy = false, problem = '';
let board = null;            // null = not loaded, false = failed, or the leaderboard rows
let fresh = new Map();       // posts with new activity when the tab was opened, to point them out

const uid = () => account().uid;
const isOwner = () => crew.group.owner === uid();

/* ---------- people ---------- */
const nameOf = (id, fallback) => crew.people.get(id)?.displayName || fallback || 'Former member';
function avatar(id, fallback, cls = '') {
  const p = crew.people.get(id), colour = p && Object.hasOwn(COLOURS, p.avatarColour) ? COLOURS[p.avatarColour] : 'var(--card3)';
  return `<span class="person ${cls}" style="background:${colour}" aria-hidden="true">${esc(initials(nameOf(id, fallback)) || '?')}</span>`;
}

/* ---------- set-up ---------- */
const problemBox = () => (problem ? `<div class="gate-msg err" role="alert">${esc(problem)}</div>` : '');

function profileForm(first) {
  const name = draft.name ?? crew.profile?.displayName ?? '', colour = draft.colour || crew.profile?.avatarColour || 'blue';
  return `<form id="crewProfile" class="card" novalidate>
      <div id="crewPreview">${preview(name, colour)}</div>
      ${first ? '<h3 class="center">What should your crew call you?</h3><p class="muted small center">Your crew sees this name and the workouts you share. Never your email, body weight, measurements or notes.</p>' : ''}
      ${problemBox()}
      <label>Display name<input data-field="crewName" maxlength="${MAX_NAME}" value="${esc(name)}" autocomplete="nickname" required></label>
      <label style="margin:0">Colour</label>
      <div class="colours">${Object.entries(COLOURS).map(([k, c]) => `<button type="button" class="${k === colour ? 'on' : ''}" style="background-color:${c}" data-act="crewColour" data-colour="${k}" aria-label="${k}" aria-pressed="${k === colour}"></button>`).join('')}</div>
      <button class="btn primary block" type="submit">${first ? 'Continue' : 'Save'}</button>
    </form>`;
}
const preview = (name, colour) => `<span class="person lg" style="background:${COLOURS[colour]}">${esc(initials(name.trim()) || '?')}</span>`;

const joinOrCreate = () => `${problemBox()}
    <form id="crewJoin" class="card" novalidate>
      <h3>Join a crew</h3>
      <label>Invite code<input data-field="crewCode" value="${esc(draft.code)}" placeholder="e.g. GYM234" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="10"></label>
      <button class="btn primary block" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Please wait…' : 'Join'}</button>
    </form>
    <form id="crewCreate" class="card" novalidate>
      <h3>Or start one</h3>
      <label>Crew name<input data-field="crewGroupName" value="${esc(draft.groupName)}" maxlength="${MAX_GROUP_NAME}" placeholder="e.g. Sunday lifters" autocomplete="off"></label>
      <button class="btn block" type="submit" ${busy ? 'disabled' : ''}>Create crew</button>
    </form>`;

/* ---------- posts ---------- */
function postCard(p, open) {
  const liked = p.likes.includes(uid()), link = `#/crew/post/${encodeURIComponent(p.id)}`, n = open ? 0 : fresh.get(p.id);
  return `<article class="card post">
      <div class="row">${avatar(p.authorUid, p.displayName)}<div class="grow"><b>${esc(nameOf(p.authorUid, p.displayName))}</b><div class="small muted">${relDay(p.workoutAt)} · ${fmtTime(p.workoutAt)}</div></div>${n ? `<span class="new-tag">${n} new</span>` : ''}</div>
      ${open ? `<div class="post-title">${esc(p.workoutTitle)}</div>` : `<a class="post-title" href="${link}">${esc(p.workoutTitle)}</a>`}
      <div class="meta"><span>${MINI.time}${fmtDur(p.durationMin * 60000)}</span><span>${MINI.weight}${fmtN(p.totalVolumeKg)} kg</span><span>${MINI.sets}${plural(p.totalSets, 'set')}</span></div>
      ${p.prs.length ? `<div class="post-prs">${p.prs.map(r => `<span class="pr">🏆 ${esc(r.exercise)}: ${esc(r.type)} ${fmtN(r.value)} ${prUnit(r.type)}</span>`).join('')}</div>` : ''}
      ${p.topExercises.length ? `<div class="post-top">${p.topExercises.map(t => `<div><span>${esc(t.exercise)}</span><b>${esc(t.best)}</b></div>`).join('')}</div>` : ''}
      <div class="post-foot">
        <button class="react ${liked ? 'on' : ''}" data-act="crewLike" data-id="${esc(p.id)}" aria-pressed="${liked}" aria-label="Like">${ICON.heart}${p.likes.length || ''}</button>
        ${open ? `<span class="react" style="cursor:default">${ICON.comment}${p.commentCount || ''}</span>` : `<a class="react" href="${link}" aria-label="Comments">${ICON.comment}${p.commentCount || ''}</a>`}
      </div>
    </article>`;
}

function feed() {
  openFeed();
  if (!crew.posts) return navigator.onLine ? loading() : '<p class="empty">The feed loads when you are back online.</p>';
  if (!crew.posts.length) return '<div class="empty-state"><div class="big">👋</div><b>Nothing shared yet</b>Finish a workout with "Share to crew" on and it shows up here.</div>';
  return crew.posts.map(p => postCard(p, false)).join('') + (hasMore() ? '<button class="btn block" data-act="crewMore">Load more</button>' : '');
}

function commentList() {
  const { post, comments } = crew.open;
  if (!comments) return loading();
  if (!comments.length) return '<p class="empty">No comments yet.</p>';
  return comments.map(c => `<div class="comment">${avatar(c.authorUid, c.displayName, 'sm')}<div class="grow"><b class="small">${esc(nameOf(c.authorUid, c.displayName))}</b> <span class="small muted">${relDay(c.createdAt)} · ${fmtTime(c.createdAt)}</span><p>${esc(c.text)}</p></div>
      ${c.authorUid === uid() || post.authorUid === uid() ? `<button data-act="crewDelComment" data-id="${esc(c.id)}">Delete</button>` : ''}</div>`).join('');
}
function postPage(id) {
  if (crew.open?.id !== id) draft.comment = '';
  openPost(id);
  const { post } = crew.open;
  if (post === false) return '<p class="empty">This post has been deleted.</p>';
  if (!post) return loading();
  return `<div id="crewPost">${postCard(post, true)}</div>
    <h2>Comments</h2>
    <div id="crewComments" aria-live="polite">${commentList()}</div>
    <form id="crewComment" class="comment-form"><textarea data-field="crewComment" maxlength="${MAX_COMMENT}" placeholder="Add a comment" aria-label="Add a comment">${esc(draft.comment)}</textarea><button class="btn primary" type="submit">Send</button></form>`;
}

/* ---------- leaderboard and members ---------- */
function boardPage() {
  if (board === null) return loading();
  if (board === false) return '<p class="empty">The leaderboard could not be loaded. Check your connection and open it again.</p>';
  return `<div class="card"><table class="board"><thead><tr><th>This week</th><th>Sessions</th><th>Volume</th><th>Streak</th></tr></thead><tbody>
      ${board.map(r => `<tr><td><div class="row gap">${avatar(r.uid, '', 'sm')}<span>${esc(nameOf(r.uid))}</span></div></td><td>${r.sessions}</td><td>${fmtN(r.volume)} kg</td><td>${r.streak >= STREAK_WEEKS ? `${STREAK_WEEKS}+` : r.streak} wk</td></tr>`).join('')}
    </tbody></table></div><p class="small muted">Monday to Sunday, counting shared workouts only. Streak: weeks in a row with at least one.</p>`;
}
async function refreshBoard() {
  board = null;
  try { board = leaderboard(await loadBoard(), crew.group.members, Date.now()); } catch (err) { console.error(err); board = false; }
  if (route()[0] === 'crew' && route()[1] === 'board') render();
}

const membersPage = () => `
    <div class="card"><div class="small muted center">Invite code for ${esc(crew.group.name)}</div><div class="code">${esc(crew.group.code)}</div>
      <button class="btn primary block" data-act="crewCopy">Copy code</button>
      ${isOwner() ? '<button class="btn block mt" data-act="crewNewCode">Change code</button>' : ''}</div>
    <h2>${plural(crew.group.members.length, 'member')} <span class="small muted">of ${MAX_MEMBERS}</span></h2>
    <div class="card">${crew.group.members.map(id => `<div class="list-item" style="cursor:default">${avatar(id)}<span class="grow"><b>${esc(nameOf(id))}</b>${id === uid() ? ' <span class="muted small">(you)</span>' : ''}${id === crew.group.owner ? '<div class="small muted">Owner</div>' : ''}</span>
      ${isOwner() && id !== uid() ? `<button class="btn small danger" data-act="crewRemove" data-id="${esc(id)}">Remove</button>` : ''}</div>`).join('')}</div>
    <a class="btn block" href="#/crew/profile">Edit my name and colour</a>
    <button class="btn danger block mt" data-act="crewLeave">Leave crew</button>`;

/* ---------- the tab ---------- */
const loading = () => '<div class="gate-loading"><span class="spinner"></span></div>';
let lastView = null;

views.crew = (id, extra) => {
  if (crew.failed) return { title: 'Crew', body: '<div class="empty-state"><div class="big">🔌</div><b>Crew isn\'t available right now</b>The rest of the app works as usual. Close the app and open it again later.</div>' };
  if (!crew.ready) return { title: 'Crew', body: navigator.onLine ? loading() : '<p class="empty">Crew needs a connection the first time you open it on this device.</p>' };
  if (!crew.profile) return { title: 'Crew', body: profileForm(true) };
  if (id === 'profile') return { title: 'My crew profile', back: crew.group ? '#/crew/members' : '#/crew', body: profileForm(false) };
  if (!crew.group) return { title: 'Crew', body: joinOrCreate() };
  if (id === 'post' && extra) return { title: 'Post', back: '#/crew', body: postPage(extra) };
  const tab = ['board', 'members'].includes(id) ? id : 'feed';
  if (tab === 'board' && lastView !== 'board') refreshBoard();
  if (activity().size) { fresh = activity(); markActivitySeen(); }
  return {
    title: 'Crew',
    body: `<nav class="segments" aria-label="Crew sections">${[['feed', '', 'Feed'], ['board', '/board', 'Leaderboard'], ['members', '/members', 'Members']].map(([k, path, label]) => `<a href="#/crew${path}" class="${k === tab ? 'on' : ''}" ${k === tab ? 'aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
      ${{ feed, board: boardPage, members: membersPage }[tab]()}`,
  };
};
tabBadges.crew = activityCount;

onRender(() => {
  const [name, id] = route();
  lastView = name === 'crew' ? id || 'feed' : null;
  if (lastView !== 'post') closePost();
  if (lastView === null) fresh = new Map();
});

/** Data arrived. An open post is updated in place, so a half-written comment and the keyboard stay put. */
let redraw = render;
export const setCrewRedraw = fn => { redraw = fn; };
onCrewChange(() => {
  if (!account()) return;
  const [name, id] = route();
  if (name !== 'crew') return updateTabs();
  const post = $('#crewPost');
  if (id === 'post' && post && crew.open?.post) {
    post.innerHTML = postCard(crew.open.post, true);
    $('#crewComments').innerHTML = commentList();
    markActivitySeen();
    return updateTabs();
  }
  redraw();
});

/* ---------- what the buttons do ---------- */
/** Run something that needs the server, showing why if it fails. */
async function attempt(fn) {
  if (busy) return false;
  busy = true; problem = ''; render();
  try { await fn(); return true; } catch (err) {
    console.warn(err);
    problem = err.code === 'permission-denied' ? 'That was refused. Close the app, open it again and retry.' : err.message || 'Something went wrong. Try again.';
    if (crew.group) toast(problem);
    return false;
  } finally { busy = false; if (route()[0] === 'crew') render(); }
}

const SUBMIT = {
  crewProfile: () => {
    problem = '';
    const first = !crew.profile;
    try { saveProfile(draft.name ?? crew.profile?.displayName ?? '', draft.colour || crew.profile?.avatarColour || 'blue'); } catch (err) { problem = err.message; return render(); }
    draft.name = draft.colour = null;
    if (first) return render();
    toast('Saved');
    go(crew.group ? '#/crew/members' : '#/crew');
  },
  crewJoin: async () => {
    const code = readCode(draft.code);
    if (!code) { problem = 'Invite codes are 6 letters and numbers.'; return render(); }
    if (await attempt(() => joinGroup(code))) { draft.code = ''; toast("You're in"); }
  },
  crewCreate: async () => { if (await attempt(() => createGroup(draft.groupName))) { draft.groupName = ''; go('#/crew/members'); } },
  crewComment: () => {
    const { post } = crew.open || {};
    if (!post || !addComment(post.id, draft.comment)) return;
    draft.comment = ''; $('#crewComment textarea').value = '';
  },
};
document.addEventListener('submit', e => {
  const run = SUBMIT[/** @type {HTMLElement} */ (e.target).id];
  if (!run) return;
  e.preventDefault();
  run();
});

const findPost = id => (crew.open?.id === id && crew.open.post) || (crew.posts || []).find(p => p.id === id);

/** Leaving, once any new owner is known: keep or delete my posts. */
function askAboutPosts(newOwner) {
  menu(`Leave ${crew.group.name}?`, [
    ['Leave and keep my posts', 'crewLeaveNow', { owner: newOwner }],
    ['Leave and delete my posts', 'crewLeaveNow', { owner: newOwner, posts: 1 }, 'danger'],
  ]);
}

Object.assign(actions, {
  crewColour: el => { draft.colour = el.dataset.colour; render(); },
  crewMore: () => { loadMore(); },
  crewLike: el => { const p = findPost(el.dataset.id); if (p) toggleLike(p); },
  crewDelComment: async el => {
    const { id } = el.dataset, post = crew.open.id;
    if (await ask('Delete comment?', 'This cannot be undone.', 'Delete', true)) deleteComment(post, id);
  },
  crewCopy: async () => {
    try { await navigator.clipboard.writeText(crew.group.code); toast('Code copied'); } catch { toast('Press and hold the code to copy it'); }
  },
  crewNewCode: async () => {
    if (await ask('Change the code?', 'The old code stops working. People already in the crew stay in.', 'Change code') && await attempt(() => changeCode())) toast('New code ready');
  },
  crewRemove: async el => {
    const { id } = el.dataset;
    if (await ask(`Remove ${nameOf(id)}?`, 'They lose access to the crew straight away, and the invite code changes so they cannot rejoin with the old one. Their posts stay until they delete them.', 'Remove', true) && await attempt(() => changeCode(id))) toast('Removed');
  },
  crewLeave: async () => {
    const others = crew.group.members.filter(id => id !== uid());
    if (!others.length) {
      if (await ask('Close this crew?', "You're the only member, so leaving closes it and deletes your posts.", 'Leave', true)) await attempt(() => leaveGroup());
      return;
    }
    if (isOwner()) return menu('Who should be the new owner?', others.map(id => [esc(nameOf(id)), 'crewNewOwner', { owner: id }]));
    askAboutPosts('');
  },
  crewNewOwner: el => { const { owner } = el.dataset; closeSheet(); askAboutPosts(owner); },
  crewLeaveNow: async el => {
    const { owner, posts } = el.dataset;
    closeSheet();
    if (await attempt(() => leaveGroup({ newOwner: owner || null, deletePosts: !!posts }))) { go('#/crew'); toast('You left the crew'); }
  },
});

Object.assign(fields, {
  crewName: el => { draft.name = el.value; $('#crewPreview').innerHTML = preview(el.value, draft.colour || crew.profile?.avatarColour || 'blue'); },
  crewGroupName: el => { draft.groupName = el.value; },
  crewCode: el => { draft.code = el.value; },
  crewComment: el => { draft.comment = el.value; },
});
