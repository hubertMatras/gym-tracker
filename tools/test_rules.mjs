// Tests for firestore.rules, run against our own rules evaluator (tools/local/rules.mjs), not Google's.
// Run: node tools/test_rules.mjs   (runs everything twice: strict and lenient error handling)

import assert from 'node:assert/strict';
import { Backend } from './local/backend.mjs';
import { Sentinel, Timestamp } from './local/model.mjs';

const now = new Sentinel('now'), inc = n => new Sentinel('inc', n), union = (...v) => new Sentinel('union', v), without = (...v) => new Sentinel('remove', v);
const set = (path, data) => ({ type: 'set', path, data }), update = (path, data) => ({ type: 'update', path, data }), del = path => ({ type: 'delete', path });

const CODE = 'ABC234', NEW_CODE = 'XYZ789';
const G = 'groups/g1', P = `${G}/posts/p1`, C = `${P}/comments/c1`;
const post = (uid, extra = {}) => ({
  authorUid: uid, displayName: uid, workoutTitle: 'Push', durationMin: 60, totalVolumeKg: 5230.5, totalSets: 18,
  prs: [{ exercise: 'Bench press', value: 100, type: 'Heaviest weight' }], topExercises: [{ exercise: 'Bench press', best: '100 kg × 5' }],
  workoutAt: new Timestamp(1), createdAt: now, likes: [], commentCount: 0, ...extra,
});
const comment = (uid, text = 'Nice') => ({ authorUid: uid, displayName: uid, text, createdAt: now });
const addComment = (uid, id = 'c1', text) => [set(`${P}/comments/${id}`, comment(uid, text)), update(P, { commentCount: inc(1), lastCommentId: id })];
const removeComment = (id = 'c1') => [del(`${P}/comments/${id}`), update(P, { commentCount: inc(-1), lastCommentId: id })];

let db;
const yes = (uid, ...w) => { try { return db.commit(uid, w.flat()); } catch (e) { throw new Error(`should be allowed: ${e.message} ${e.details || ''}`); } };
const no = (uid, ...w) => assert.throws(() => db.commit(uid, w.flat()), e => e.code === 'permission-denied', 'should be refused');
const canRead = (uid, path) => { db.get(uid, path); };
const cannotRead = (uid, path) => assert.throws(() => db.get(uid, path), { code: 'permission-denied' });
const q = (path, where = [], order = null) => ({ path, where, order, limit: 30 });
const canList = (uid, query) => db.query(uid, query);
const cannotList = (uid, query) => assert.throws(() => db.query(uid, query), { code: 'permission-denied' });

/** ann owns g1, bob is a member with a post p1; cat is signed in but not a member. */
function setUp(lenient) {
  db = new Backend({ lenient });
  yes('ann', set(G, { name: 'Crew', owner: 'ann', members: ['ann'], code: CODE, createdAt: now }), set(`invites/${CODE}`, { groupId: 'g1' }));
  yes('bob', update(G, { members: union('bob'), joinProof: `bob:${CODE}` }));
  yes('bob', set(P, post('bob')));
}

const tests = {
  // ----- existing private data -----
  'users/{uid} is owner-only for every existing collection': () => {
    for (const col of ['workouts', 'routines', 'bodyLogs', 'customExercises', 'settings']) {
      const path = `users/ann/${col}/x`;
      yes('ann', set(path, { a: 1 })); canRead('ann', path); canList('ann', q(`users/ann/${col}`));
      yes('ann', update(path, { a: 2 }));
      for (const other of ['bob', 'cat', null]) {
        cannotRead(other, path); cannotList(other, q(`users/ann/${col}`));
        no(other, set(path, { a: 3 })); no(other, update(path, { a: 3 })); no(other, del(path)); no(other, set(`users/ann/${col}/new`, { a: 1 }));
      }
      yes('ann', del(path));
    }
  },
  'collection-group search never lists private collections': () => {
    for (const group of ['workouts', 'routines', 'bodyLogs', 'customExercises', 'settings']) {
      assert.throws(() => db.query('ann', { group, where: [], order: null }), e => ['permission-denied', 'failed-precondition'].includes(e.code));
    }
  },
  // ----- profiles -----
  'profiles: read one when signed in, never list, write only your own': () => {
    yes('ann', set('profiles/ann', { displayName: 'Ann', avatarColour: 'blue' }));
    canRead('cat', 'profiles/ann'); cannotRead(null, 'profiles/ann'); cannotList('cat', q('profiles'));
    no('cat', set('profiles/ann', { displayName: 'Hacked', avatarColour: 'blue' })); no('cat', del('profiles/ann'));
    for (const bad of [{ displayName: '', avatarColour: 'blue' }, { displayName: 'x'.repeat(31), avatarColour: 'blue' }, { displayName: 5, avatarColour: 'blue' }, { displayName: 'A', avatarColour: 'url(x)' }, { displayName: 'A', avatarColour: 'blue', weight: 80 }]) no('ann', set('profiles/ann', bad));
  },
  // ----- groups and invites -----
  'non-members cannot read a group, its posts or comments': () => {
    yes('ann', addComment('ann'));
    for (const who of ['cat', null]) {
      for (const p of [G, P, C]) cannotRead(who, p);
      cannotList(who, q(`${G}/posts`, [], ['createdAt', 'desc'])); cannotList(who, q(`${P}/comments`)); cannotList(who, q('groups'));
    }
    for (const p of [G, P, C]) canRead('ann', p);
    canList('bob', q(`${G}/posts`, [], ['createdAt', 'desc'])); canList('bob', q(`${P}/comments`));
  },
  'only groups I am in can be listed': () => {
    assert.equal(canList('ann', q('groups', [['members', 'array-contains', 'ann']])).length, 1);
    assert.equal(canList('cat', q('groups', [['members', 'array-contains', 'cat']])).length, 0);
    cannotList('cat', q('groups', [['members', 'array-contains', 'ann']]));
  },
  'creating a group: only as its owner and only member': () => {
    const g = extra => set('groups/g2', { name: 'X', owner: 'cat', members: ['cat'], code: NEW_CODE, createdAt: now, ...extra });
    no('cat', g({ owner: 'ann' })); no('cat', g({ members: ['cat', 'ann'] })); no('cat', g({ name: '' })); no('cat', g({ createdAt: new Timestamp(1) })); no(null, g());
    yes('cat', g(), set(`invites/${NEW_CODE}`, { groupId: 'g2' }));
  },
  'invite codes: look up but not list; only the owner makes or deletes them': () => {
    canRead('cat', `invites/${CODE}`); cannotList('cat', q('invites')); cannotRead(null, `invites/${CODE}`);
    no('cat', set(`invites/${NEW_CODE}`, { groupId: 'g1' })); no('bob', set(`invites/${NEW_CODE}`, { groupId: 'g1' })); no('bob', del(`invites/${CODE}`));
    no('ann', set('invites/abc', { groupId: 'g1' }));
    no('cat', set(`invites/${CODE}`, { groupId: 'g1' }));
  },
  'joining needs a valid code for this group': () => {
    const join = proof => update(G, { members: union('cat'), ...(proof === undefined ? {} : { joinProof: proof }) });
    no('cat', join()); no('cat', join('cat:ZZZZZZ')); no('cat', join(CODE)); no('cat', join(`bob:${CODE}`)); no('cat', join('')); no('cat', join(5));
    yes('dan', set('groups/g2', { name: 'X', owner: 'dan', members: ['dan'], code: NEW_CODE, createdAt: now }), set(`invites/${NEW_CODE}`, { groupId: 'g2' }));
    no('cat', join(`cat:${NEW_CODE}`)); // a valid code, but for another group
    yes('cat', join(`cat:${CODE}`)); canRead('cat', P);
  },
  'the code left in the group by the last person to join does not let anyone else in': () => {
    assert.equal(db.docs.get(G).joinProof, `bob:${CODE}`);
    no('cat', update(G, { members: union('cat') }));
  },
  'nobody can add someone else, or add extra people while joining': () => {
    no('bob', update(G, { members: union('cat') })); no('ann', update(G, { members: union('cat') }));
    no('ann', update(G, { members: union('cat'), joinProof: `ann:${CODE}` })); no('cat', update(G, { members: union('cat', 'dan'), joinProof: `cat:${CODE}` }));
    no('cat', update(G, { members: ['cat'], joinProof: `cat:${CODE}` })); no('cat', update(G, { members: union('cat'), joinProof: `cat:${CODE}`, owner: 'cat' }));
    no('cat', update(G, { members: ['ann', 'bob', 'cat', 'cat'], joinProof: `cat:${CODE}` }));
  },
  'a group holds at most 20 people': () => {
    db.docs.set(G, { ...db.docs.get(G), members: Array.from({ length: 20 }, (_, i) => 'm' + i) });
    no('cat', update(G, { members: union('cat'), joinProof: `cat:${CODE}` }));
  },
  'leaving: only yourself; the owner must hand over': () => {
    no('bob', update(G, { members: without('ann') })); no('bob', update(G, { members: without('bob'), owner: 'bob' })); no('cat', update(G, { members: without('bob') }));
    no('ann', update(G, { members: without('ann') })); no('ann', update(G, { members: without('ann'), owner: 'cat' }));
    yes('ann', update(G, { members: without('ann'), owner: 'bob' })); cannotRead('ann', P);
    yes('bob', del(`invites/${CODE}`), update(G, { members: without('bob') })); // the last one out
    no('cat', set(G, { name: 'Mine', owner: 'cat', members: ['cat'], code: NEW_CODE, createdAt: now })); // can't take over the id
    cannotRead('cat', P);
  },
  'a member can leave after the code has changed': () => {
    yes('ann', update(G, { code: NEW_CODE }), del(`invites/${CODE}`), set(`invites/${NEW_CODE}`, { groupId: 'g1' }));
    yes('bob', update(G, { members: without('bob') }));
  },
  'the owner removes a member and changes the code; the old code stops working': () => {
    no('bob', update(G, { code: NEW_CODE })); no('bob', update(G, { name: 'Mine' })); no('bob', update(G, { owner: 'bob' }));
    yes('ann', update(G, { members: without('bob'), code: NEW_CODE }), del(`invites/${CODE}`), set(`invites/${NEW_CODE}`, { groupId: 'g1' }));
    cannotRead('bob', G); cannotRead('bob', P);
    no('bob', update(G, { members: union('bob'), joinProof: `bob:${CODE}` })); no('bob', update(G, { members: union('bob') }));
    yes('bob', update(G, { members: union('bob'), joinProof: `bob:${NEW_CODE}` }));
  },
  'groups cannot be deleted': () => { no('ann', del(G)); no('bob', del(G)); },
  // ----- posts -----
  'posts: members only, as yourself, with a valid summary': () => {
    const p2 = `${G}/posts/p2`;
    no('cat', set(p2, post('cat'))); no('ann', set(p2, post('bob'))); no(null, set(p2, post('ann')));
    const bad = [{ likes: ['ann'] }, { commentCount: 5 }, { createdAt: new Timestamp(1) }, { bodyWeight: 80 }, { totalSets: '18' }, { totalSets: 1.5 }, { durationMin: -1 },
      { workoutTitle: 'x'.repeat(81) }, { workoutTitle: '' }, { displayName: 'x'.repeat(31) }, { workoutAt: 'today' }, { prs: 'none' }, { prs: [{ exercise: 'x', value: '1', type: 'y' }] },
      { prs: [{ exercise: 'x', value: 1, type: 'y', extra: 1 }] }, { prs: Array(6).fill({ exercise: 'x', value: 1, type: 'y' }) }, { topExercises: Array(6).fill({ exercise: 'x', best: 'y' }) },
      { topExercises: ['x'] }, { topExercises: [{ exercise: 'x', best: 'y'.repeat(61) }] }, { lastCommentId: 'c1' }];
    for (const b of bad) no('ann', set(p2, post('ann', b)));
    const missing = post('ann'); delete missing.prs; no('ann', set(p2, missing));
    yes('ann', set(p2, post('ann', { prs: Array(5).fill({ exercise: 'x', value: 1, type: 'y' }), topExercises: Array(5).fill({ exercise: 'x', best: 'y' }) })));
  },
  'posts: only the author edits or deletes, and not the likes, counts or date': () => {
    for (const who of ['ann', 'cat', null]) { no(who, update(P, { workoutTitle: 'Hacked' })); no(who, del(P)); }
    no('bob', update(P, { likes: ['ann', 'cat'] })); no('bob', update(P, { commentCount: 50 })); no('bob', update(P, { createdAt: new Timestamp(5) })); no('bob', update(P, { authorUid: 'ann' })); no('bob', set(P, post('bob', { likes: ['ann'] })));
    no('bob', update(P, { workoutTitle: '' })); no('bob', update(P, { totalSets: 'lots' }));
    yes('bob', update(P, { workoutTitle: 'Pull', totalSets: 20 })); yes('bob', del(P));
  },
  'likes: only as yourself': () => {
    no('ann', update(P, { likes: union('bob') })); no('ann', update(P, { likes: union('ann', 'bob') })); no('cat', update(P, { likes: union('cat') }));
    no('ann', update(P, { likes: ['ann', 'ann'] })); no('ann', update(P, { likes: union('ann'), workoutTitle: 'x' })); no('ann', update(P, { likes: 'ann' }));
    yes('ann', update(P, { likes: union('ann') })); yes('bob', update(P, { likes: union('bob') }));
    no('bob', update(P, { likes: without('ann') })); no('bob', update(P, { likes: [] }));
    yes('ann', update(P, { likes: without('ann') })); assert.deepEqual(db.docs.get(P).likes, ['bob']);
  },
  // ----- comments -----
  'comments: 1 to 500 characters, as yourself, members only': () => {
    no('ann', addComment('ann', 'c1', 'x'.repeat(501))); no('ann', addComment('ann', 'c1', '')); no('ann', addComment('ann', 'c1', 5)); no('ann', addComment('bob')); no('cat', addComment('cat')); no(null, addComment('cat'));
    no('ann', [set(C, { ...comment('ann'), extra: 1 }), update(P, { commentCount: inc(1), lastCommentId: 'c1' })]);
    yes('ann', addComment('ann', 'c1', 'x'.repeat(500))); assert.equal(db.docs.get(P).commentCount, 1);
  },
  'commentCount moves only with a real comment, one at a time': () => {
    no('ann', set(C, comment('ann'))); no('ann', update(P, { commentCount: inc(1), lastCommentId: 'c1' })); no('ann', update(P, { commentCount: inc(1) }));
    no('ann', [set(C, comment('ann')), update(P, { commentCount: inc(2), lastCommentId: 'c1' })]);
    no('ann', [set(C, comment('ann')), set(`${P}/comments/c2`, comment('ann')), update(P, { commentCount: inc(1), lastCommentId: 'c1' })]);
    yes('ann', addComment('ann'));
    no('ann', update(P, { commentCount: inc(1), lastCommentId: 'c1' })); no('ann', update(P, { commentCount: inc(-1), lastCommentId: 'c1' })); no('ann', update(P, { commentCount: inc(-1), lastCommentId: 'nope' }));
    no('ann', del(C)); yes('ann', removeComment()); assert.equal(db.docs.get(P).commentCount, 0);
  },
  'comments: nobody edits; only the comment or post author deletes': () => {
    yes('ann', update(G, { name: 'Crew' })); yes('dan', update(G, { members: union('dan'), joinProof: `dan:${CODE}` }));
    yes('ann', addComment('ann'));
    no('ann', update(C, { text: 'edited' })); no('bob', update(C, { text: 'edited' }));
    no('dan', removeComment()); no('cat', removeComment()); yes('bob', removeComment()); // bob wrote the post
    yes('ann', addComment('ann')); yes('ann', removeComment());
  },
  // ----- account deletion -----
  'account deletion: finds and removes my posts and comments, also after leaving': () => {
    yes('ann', addComment('ann')); yes('ann', set(`${G}/posts/p2`, post('ann')));
    yes('ann', update(G, { members: without('ann'), owner: 'bob' }));
    const mine = group => db.query('ann', { group, where: [['authorUid', '==', 'ann']], order: null });
    assert.equal(mine('posts').length, 1); assert.equal(mine('comments').length, 1);
    for (const group of ['posts', 'comments']) {
      cannotList('ann', { group, where: [['authorUid', '==', 'bob']], order: null });
      assert.throws(() => db.query('ann', { group, where: [], order: null }), { code: 'permission-denied' });
    }
    yes('ann', removeComment()); yes('ann', del(`${G}/posts/p2`));
    assert.equal(db.docs.get(P).commentCount, 0);
  },
  'deleting a post with comments: all together, or a comment left behind by its author': () => {
    yes('ann', addComment('ann')); yes('bob', addComment('bob', 'c2'));
    yes('bob', del(C), del(P));
    yes('bob', del(`${P}/comments/c2`)); // the post is already gone
  },
  'anything else is closed': () => { for (const p of ['other/x', 'groups/g1/secrets/x']) { cannotRead('ann', p); no('ann', set(p, { a: 1 })); } },
};

/** Firestore stops at 1,000 expressions per request. We count roughly, so keep well below it. */
const MAX_STEPS = 850;
let failed = 0, steps = 0;
for (const lenient of [false, true]) for (const [name, fn] of Object.entries(tests)) {
  try { setUp(lenient); fn(); steps = Math.max(steps, db.maxSteps); if (!lenient) console.log('  ok  ' + name); } catch (e) { failed++; console.error(`FAIL  ${name}${lenient ? ' (lenient)' : ''}\n      ${e.message}\n      ${e.stack.split('\n').find(l => l.includes('test_rules')) || ''}`); }
}
if (steps > MAX_STEPS) { failed++; console.error(`FAIL  a rule check takes about ${steps} steps (keep under ${MAX_STEPS})`); }
console.log(failed ? `${failed} failed` : `All ${Object.keys(tests).length} rules tests passed, in strict and lenient mode (our evaluator, not Google's). Largest rule check: about ${steps} steps.`);
process.exit(failed ? 1 : 0);
