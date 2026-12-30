/* Crew data: profile, group, feed, comments and leaderboard, straight from Firestore (not part of S).
   Screens read the `crew` object and call the functions below; onCrewChange handlers run when it changes.

   Layout (rules in firestore.rules):
     profiles/{uid}                              { displayName, avatarColour }
     invites/{code}                              { groupId }
     groups/{gid}                                { name, owner, members: [uid], code, joinProof?, createdAt }
     groups/{gid}/posts/{workoutId}              the summary from crew-model.js, likes: [uid], commentCount, lastCommentId?
     groups/{gid}/posts/{workoutId}/comments/{}  { authorUid, displayName, text, createdAt }

   The app shows one crew per person; the data allows more. */

import { S, save, account } from './store.js';
import { canonical } from './sync-model.js';
import { getEx, computePRs } from './workouts.js';
import { toast } from '../ui/dom.js';
import { MAX_COMMENT, MAX_NAME, MAX_GROUP_NAME, cut, newCode, postContent, newActivity, seenNow, boardSince } from './crew-model.js';

export const PAGE = 30;
/** Rules may look up at most 20 documents per batch, so posts are cleared a few comments at a time. */
const COMMENTS_PER_BATCH = 4;

const empty = () => ({
  ready: false,         // profile and group are known
  failed: false,        // they were refused (e.g. the crew rules are not deployed yet)
  profile: null,        // mine, or null before the first set-up
  group: null,          // { id, name, owner, members, code }
  people: new Map(),    // uid -> { displayName, avatarColour }, or null if they have no profile
  posts: null,          // the feed, newest first (null = not loaded)
  limit: PAGE,
  myPosts: [],          // my latest posts, for the activity badge
  open: null,           // the post on screen: { id, post, comments } (null inside = loading, post: false = gone)
});
export const crew = empty();
let fb = null, stops = {}, sending = 0;

const handlers = [];
export const onCrewChange = fn => { handlers.push(fn); };
const changed = () => handlers.forEach(fn => fn());
const me = () => account().uid;

/* ---------- helpers ---------- */
const ref = (...path) => fb.doc(fb.db, ...path);
const posts = gid => fb.collection(fb.db, 'groups', gid, 'posts');
const comments = (gid, pid) => fb.collection(fb.db, 'groups', gid, 'posts', pid, 'comments');
const ms = t => (t && t.toMillis ? t.toMillis() : 0);
const read = d => { const x = d.data({ serverTimestamps: 'estimate' }); return { ...x, id: d.id, createdAt: ms(x.createdAt), ...(x.workoutAt ? { workoutAt: ms(x.workoutAt) } : {}) }; };
const refused = e => e.code === 'permission-denied' || e.code === 'not-found';

/** Listen under a name; listening again under it replaces the previous listener. */
function listen(name, target, onNext, onError) {
  stopListening(name);
  stops[name] = fb.onSnapshot(target, { includeMetadataChanges: true }, onNext, err => { delete stops[name]; console.warn(`Crew: stopped following ${name}`, err.code); // e.g. removed from the crew
    if (onError) onError(err); });
}
function stopListening(...names) { names.forEach(n => { if (stops[n]) stops[n](); delete stops[n]; }); }

/** Send a change without waiting: offline it is queued on the device and sent later. */
function send(promise, whenRefused = 'The crew could not be updated') {
  sending++;
  return promise.catch(err => { console.error(err); toast(refused(err) ? whenRefused : `${whenRefused}: ${err.message}`); }).finally(() => { sending--; });
}
function needOnline() { if (!navigator.onLine) throw new Error('You need an internet connection for this.'); }

/** True if crew changes haven't reached the server (checked before signing out). */
export async function crewHasUnsent() {
  if (!fb || !crew.group) return false;
  if (sending) return true;
  return Promise.race([fb.waitForPendingWrites(fb.db).then(() => false, () => true), new Promise(r => setTimeout(() => r(true), 1500))]);
}

/* ---------- starting and stopping ---------- */
/** After sign-in. Costs a few reads: my profile, my group, its members and my latest posts. */
export async function startCrew() {
  fb = await import('./firebase.js');
  const uid = me(), known = { profile: false, group: false };
  const got = part => { known[part] = true; crew.ready = known.profile && known.group; changed(); };
  const failed = () => { crew.failed = true; changed(); };
  // "Not there" only counts when it comes from the server: offline, a missing document may just not be cached
  listen('profile', ref('profiles', uid), d => {
    if (!d.exists() && d.metadata.fromCache) return;
    crew.profile = d.exists() ? d.data() : null;
    crew.people.set(uid, crew.profile);
    got('profile');
  }, failed);
  listen('group', fb.query(fb.collection(fb.db, 'groups'), fb.where('members', 'array-contains', uid)), snap => {
    if (snap.empty && snap.metadata.fromCache) return;
    const d = snap.docs.find(x => x.id === crew.group?.id) || snap.docs[0];
    // A group being created isn't on the server yet, so its posts can't be read: wait for it to be confirmed
    if (d && d.id !== crew.group?.id && d.metadata.hasPendingWrites) return;
    setGroup(d ? { ...d.data(), id: d.id } : null);
    got('group');
  }, failed);
}

function setGroup(group) {
  if (group?.id !== crew.group?.id) {
    stopListening('feed', 'mine', 'post', 'comments');
    Object.assign(crew, { posts: null, limit: PAGE, myPosts: [], open: null });
  }
  crew.group = group;
  if (!group) return;
  if (!stops.mine) {
    listen('mine', fb.query(posts(group.id), fb.where('authorUid', '==', me()), fb.orderBy('createdAt', 'desc'), fb.limit(PAGE)), snap => { crew.myPosts = snap.docs.map(read); changed(); });
  }
  loadPeople(group.members);
}

async function loadPeople(uids) {
  const missing = uids.filter(u => !crew.people.has(u));
  missing.forEach(u => crew.people.set(u, null));
  await Promise.all(missing.map(async u => {
    try { const d = await fb.getDoc(ref('profiles', u)); crew.people.set(u, d.exists() ? d.data() : null); } catch { crew.people.delete(u); /* offline: try again next time */ }
  }));
  if (missing.length) changed();
}

export function stopCrew() {
  stopListening(...Object.keys(stops));
  Object.assign(crew, empty());
}

/* ---------- profile and group ---------- */
export function saveProfile(name, avatarColour) {
  const displayName = cut(name, MAX_NAME);
  if (!displayName) throw new Error('Enter a name.');
  send(fb.setDoc(ref('profiles', me()), { displayName, avatarColour }), 'Your profile could not be saved');
}

export async function createGroup(name) {
  needOnline();
  const groupName = cut(name, MAX_GROUP_NAME), gref = fb.doc(fb.collection(fb.db, 'groups'));
  if (!groupName) throw new Error('Enter a name for your crew.');
  for (let attempt = 1; ; attempt++) {
    const code = newCode(), batch = fb.writeBatch(fb.db);
    batch.set(gref, { name: groupName, owner: me(), members: [me()], code, createdAt: fb.serverTimestamp() });
    batch.set(ref('invites', code), { groupId: gref.id });
    try { return await batch.commit(); } catch (err) { if (!refused(err) || attempt === 3) throw err; } // that code may be taken: try another
  }
}

export async function joinGroup(code) {
  needOnline();
  const invite = await fb.getDoc(ref('invites', code));
  if (!invite.exists()) throw new Error("That code doesn't match a crew. Check it with whoever sent it: codes change when someone is removed.");
  try {
    await fb.updateDoc(ref('groups', invite.data().groupId), { members: fb.arrayUnion(me()), joinProof: `${me()}:${code}` });
  } catch (err) { throw refused(err) ? new Error("Couldn't join. The crew may be full.") : err; }
}

/** newOwner is needed when the owner leaves and others remain. The last one out closes the crew. */
export async function leaveGroup({ newOwner = null, deletePosts = false } = {}) {
  needOnline();
  const g = crew.group, last = g.members.length === 1;
  if (deletePosts || last) await deleteMyPosts(g.id);
  await leave(g, newOwner);
}
function leave(g, newOwner) {
  const batch = fb.writeBatch(fb.db);
  if (g.members.length === 1) batch.delete(ref('invites', g.code));
  batch.update(ref('groups', g.id), { members: fb.arrayRemove(me()), ...(g.owner === me() && g.members.length > 1 ? { owner: newOwner } : {}) });
  return batch.commit();
}

/** Owner: change the invite code, and remove someone at the same time so they can't come back with the old one. */
export async function changeCode(removeUid = null) {
  needOnline();
  const g = crew.group;
  for (let attempt = 1; ; attempt++) {
    const code = newCode(), batch = fb.writeBatch(fb.db);
    batch.update(ref('groups', g.id), { code, ...(removeUid ? { members: fb.arrayRemove(removeUid) } : {}) });
    batch.delete(ref('invites', g.code));
    batch.set(ref('invites', code), { groupId: g.id });
    try { return await batch.commit(); } catch (err) { if (!refused(err) || attempt === 3) throw err; }
  }
}

/* ---------- sharing workouts ---------- */
const contentOf = w => postContent(w, { prs: computePRs().byW.get(w.id) || [], getEx, displayName: crew.profile.displayName });
export const canShare = () => !!(crew.group && crew.profile);

/** Share a finished workout. The post has the workout's id, so sharing it twice can't make two posts. */
export function sharePost(w) {
  const post = ref('groups', crew.group.id, 'posts', w.id), content = contentOf(w);
  w.crewPost = crew.group.id;
  save(true);
  send(fb.setDoc(post, { ...content, authorUid: me(), likes: [], commentCount: 0, createdAt: fb.serverTimestamp() })
    .catch(err => { if (!refused(err)) throw err; return fb.updateDoc(post, content); }), // already shared: bring it up to date
  'This workout could not be shared');
}

/** After editing a shared workout. Does nothing visible if the post is gone or I have left that crew. */
export function updatePost(w) {
  if (!w.crewPost || w.crewPost !== crew.group?.id || !crew.profile) return;
  sending++;
  fb.updateDoc(ref('groups', w.crewPost, 'posts', w.id), contentOf(w)).catch(err => console.warn('Post not updated', err)).finally(() => { sending--; });
}

/** Take a workout's post down. */
export function deletePost(w) {
  if (!w.crewPost || !fb) return;
  send(removePost(w.crewPost, w.id), 'The crew post could not be deleted');
}

async function removePost(gid, pid) {
  let ids = [];
  try { ids = (await fb.getDocs(comments(gid, pid))).docs.map(d => d.id); } catch (err) { if (!refused(err)) throw err; } // no longer a member: comments can't be listed
  const commits = []; // started one after the other without waiting, so offline they are all queued on the device
  do {
    const batch = fb.writeBatch(fb.db), part = ids.splice(0, COMMENTS_PER_BATCH);
    part.forEach(id => batch.delete(ref('groups', gid, 'posts', pid, 'comments', id)));
    if (!ids.length) batch.delete(ref('groups', gid, 'posts', pid));
    commits.push(batch.commit());
  } while (ids.length);
  await Promise.all(commits);
}

const mineEverywhere = group => fb.query(fb.collectionGroup(fb.db, group), fb.where('authorUid', '==', me()));
/** Delete my posts in one crew, or in every crew I have ever been in. */
export async function deleteMyPosts(gid = null) {
  if (!fb) return;
  const found = (await fb.getDocs(mineEverywhere('posts'))).docs.map(d => d.ref.path.split('/')).filter(p => !gid || p[1] === gid);
  const removals = found.map(([, g, , pid]) => removePost(g, pid));
  const shared = S.workouts.filter(w => w.crewPost && (!gid || w.crewPost === gid));
  shared.forEach(w => { delete w.crewPost; });
  if (shared.length) save(true);
  await Promise.all(removals);
}

/* ---------- feed ---------- */
export function openFeed() {
  if (stops.feed || !crew.group) return;
  listen('feed', fb.query(posts(crew.group.id), fb.orderBy('createdAt', 'desc'), fb.limit(crew.limit)), snap => {
    crew.posts = snap.docs.map(read);
    loadPeople([...new Set(crew.posts.map(p => p.authorUid))]);
    changed();
  });
}
export const hasMore = () => !!crew.posts && crew.posts.length >= crew.limit;
export function loadMore() { crew.limit += PAGE; stopListening('feed'); openFeed(); }

export function toggleLike(p) {
  const mine = p.likes.includes(me());
  send(fb.updateDoc(ref('groups', crew.group.id, 'posts', p.id), { likes: mine ? fb.arrayRemove(me()) : fb.arrayUnion(me()) }), 'Your like could not be saved');
}

/** Follow one post and its comments while it is on screen. */
export function openPost(id) {
  if (crew.open?.id === id && stops.post) return;
  crew.open = { id, post: (crew.posts || crew.myPosts).find(p => p.id === id) || null, comments: null };
  const gid = crew.group.id, open = crew.open;
  listen('post', ref('groups', gid, 'posts', id), d => { if (!d.exists() && d.metadata.fromCache) return; open.post = d.exists() ? read(d) : false; changed(); });
  listen('comments', fb.query(comments(gid, id), fb.orderBy('createdAt', 'asc')), snap => {
    open.comments = snap.docs.map(read);
    loadPeople([...new Set(open.comments.map(c => c.authorUid))]);
    changed();
  });
}
export function closePost() { if (!crew.open) return; stopListening('post', 'comments'); crew.open = null; }

export function addComment(pid, text) {
  const body = cut(text, MAX_COMMENT);
  if (!body) return false;
  const gid = crew.group.id, c = fb.doc(comments(gid, pid)), batch = fb.writeBatch(fb.db);
  batch.set(c, { authorUid: me(), displayName: crew.profile.displayName, text: body, createdAt: fb.serverTimestamp() });
  batch.update(ref('groups', gid, 'posts', pid), { commentCount: fb.increment(1), lastCommentId: c.id });
  send(batch.commit(), 'Your comment could not be posted');
  return true;
}
function commentRemoval(gid, pid, cid) {
  const batch = fb.writeBatch(fb.db);
  batch.delete(ref('groups', gid, 'posts', pid, 'comments', cid));
  batch.update(ref('groups', gid, 'posts', pid), { commentCount: fb.increment(-1), lastCommentId: cid });
  return batch.commit();
}
export const deleteComment = (pid, cid) => { send(commentRemoval(crew.group.id, pid, cid), 'The comment could not be deleted'); };

/* ---------- activity badge ---------- */
export const activity = () => newActivity(crew.myPosts, S.settings.lastSeenActivity, me());
export const activityCount = () => (account() && crew.group ? [...activity().values()].reduce((a, n) => a + n, 0) : 0);
/** Everything on my posts has been seen. Only saves when something changed. */
export function markActivitySeen() {
  const seen = seenNow(crew.myPosts, me());
  if (canonical(seen) === canonical(S.settings.lastSeenActivity || {})) return;
  S.settings.lastSeenActivity = seen;
  save();
}

/* ---------- leaderboard ---------- */
/** Posts from the last 12 weeks. Read once each time the leaderboard is opened. */
export async function loadBoard() {
  const q = fb.query(posts(crew.group.id), fb.where('workoutAt', '>=', new Date(boardSince(Date.now()))), fb.orderBy('workoutAt', 'desc'), fb.limit(500));
  return (await fb.getDocs(q)).docs.map(read);
}

/* ---------- account deletion ---------- */
/** Remove everything of mine that others can see: posts, comments, memberships, profile. Safe to run again if it
    stops half way. An owner's crew passes to its longest-standing other member. */
export async function deleteCrewData() {
  needOnline();
  if (!fb) fb = await import('./firebase.js');
  stopCrew();
  for (const d of (await fb.getDocsFromServer(mineEverywhere('posts'))).docs) { const [, gid, , pid] = d.ref.path.split('/'); await removePost(gid, pid); }
  for (const d of (await fb.getDocsFromServer(mineEverywhere('comments'))).docs) {
    const [, gid, , pid, , cid] = d.ref.path.split('/');
    try { await commentRemoval(gid, pid, cid); } catch (err) {
      if (!refused(err)) throw err;
      const batch = fb.writeBatch(fb.db); // the post is already gone: only the comment is left
      batch.delete(d.ref);
      await batch.commit();
    }
  }
  const mine = await fb.getDocsFromServer(fb.query(fb.collection(fb.db, 'groups'), fb.where('members', 'array-contains', me())));
  for (const d of mine.docs) { const g = { ...d.data(), id: d.id }; await leave(g, g.members.find(u => u !== me())); }
  const batch = fb.writeBatch(fb.db);
  batch.delete(ref('profiles', me()));
  await batch.commit();
}
