// Drives the app in WebKit (Safari's engine) and Chromium against the local test server. Nothing reaches Firebase.
// Run: npm run test:browser      (first time: npm run setup:browser)
//
// 1. Existing features: the same journey on main's code and on this folder's; the results must be identical.
// 2. Crew: three people in three separate browsers.   3. Account deletion.   4. Service worker update from main.

import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { mkdtempSync, readFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { webkit, chromium } from 'playwright';
import { startServer } from './local/server.mjs';
import { SEED_USERS } from './local/seed.mjs';

const REPO = new URL('..', import.meta.url).pathname, PORT = 8100, SHOTS = join(REPO, 'test-results');
rmSync(SHOTS, { recursive: true, force: true }); mkdirSync(SHOTS);
const old = mkdtempSync(join(tmpdir(), 'ironlog-main-'));
execSync(`git archive ${process.env.BASE || 'main'} | tar -x -C "${old}"`, { cwd: REPO });

const server = await startServer({ port: PORT });
const URL_ = server.url, problems = [], google = new Set();
let failed = 0;
async function test(name, fn) {
  const t = Date.now();
  try { await fn(); console.log(`  ok  ${name} (${((Date.now() - t) / 1000).toFixed(1)}s)`); } catch (e) {
    failed++; console.error(`FAIL  ${name}\n${e.stack}`);
    let i = 0; for (const b of [safari, chrome]) for (const c of b.contexts()) for (const p of c.pages()) await p.screenshot({ path: join(SHOTS, `fail-${++i}.png`) }).catch(() => {});
  }
  for (const b of [safari, chrome]) for (const c of b.contexts()) await c.close();
}

const safari = await webkit.launch(), chrome = await chromium.launch();
async function open(browser = safari, { sw = 'block', width = 390 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: sw, acceptDownloads: true, locale: 'en-GB' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => problems.push('page error: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|Load failed|access control|ERR_INTERNET|EventSource/i.test(m.text())) problems.push('console: ' + m.text()); });
  ctx.on('request', r => { if (/googleapis|firebaseapp|firebaseio/.test(r.url())) google.add(r.url()); });
  await page.goto(URL_);
  return page;
}
const act = (page, name, more = '') => page.locator(`[data-act="${name}"]${more}`).first().click();
const go = (page, hash) => page.evaluate(h => { location.hash = h; }, hash);
const see = (page, text) => page.getByText(text).first().waitFor();
const gone = (page, text) => page.getByText(text).first().waitFor({ state: 'detached' });
const yes = page => act(page, 'askYes');
async function signIn(page, who, mode = 'signin') {
  await page.locator('#authEmail').waitFor();
  if (mode === 'signup') await page.getByText('Create an account').click();
  await page.fill('#authEmail', who.email); await page.fill('#authPassword', who.password);
  await page.locator('#authForm button[type=submit]').click();
  await page.locator('#tabs a').first().waitFor();
}
async function logWorkout(page, name, sets, { exercise = 'Bench Press', share = null } = {}) {
  await go(page, '#/workout'); await act(page, 'startEmpty');
  await page.fill('[data-field="aw-name"]', name);
  await act(page, 'addEx');
  await page.fill('[data-field="pq"]', exercise); await act(page, 'pickToggle'); await act(page, 'pickDone');
  for (const [j, [kg, reps]] of sets.entries()) {
    if (await page.locator(`[data-field="kg"][data-i="0"][data-j="${j}"]`).count() === 0) await act(page, 'addSet');
    await page.fill(`[data-field="kg"][data-i="0"][data-j="${j}"]`, String(kg));
    await page.fill(`[data-field="reps"][data-i="0"][data-j="${j}"]`, String(reps));
    await act(page, 'tick', `[data-i="0"][data-j="${j}"]`);
  }
  await act(page, 'finish');
  if (share !== null) await page.locator('#sheet [data-field="shareToCrew"]').setChecked(share);
  await yes(page); await see(page, 'Workout complete!');
}
async function download(page, name) { const [d] = await Promise.all([page.waitForEvent('download'), act(page, name)]); return readFileSync(await d.path(), 'utf8'); }
const synced = async page => { await go(page, '#/settings'); await see(page, 'All changes saved to your account'); };
const docsOf = uid => [...server.backend.docs].filter(([p]) => p.startsWith(`users/${uid}/`));

/* ---------- 1. existing features ---------- */
async function journey(root) {
  server.control.root = root;
  const page = await open(), who = { email: `reg${Math.random().toString(36).slice(2)}@ironlog.test`, password: 'regression' }, out = {};
  const text = async key => { out[key] = (await page.locator('#app').innerText()).replace(/\d\d:\d\d|\b\d+m\b/g, 'TIME'); };
  // sign-in screen: errors, reset
  await page.locator('#authEmail').waitFor();
  await page.fill('#authEmail', who.email); await page.fill('#authPassword', 'wrong-one'); await page.locator('#authForm button[type=submit]').click(); await see(page, 'Email or password is incorrect.');
  await page.getByText('Forgot password?').click(); await page.locator('#authForm button[type=submit]').click(); await see(page, 'a reset link is on its way');
  await signIn(page, who, 'signup');
  // routine
  await act(page, 'newRoutine'); await page.fill('[data-field="r-name"]', 'Push');
  await act(page, 'addEx'); await page.fill('[data-field="pq"]', 'Bench'); await page.locator('[data-act="pickToggle"]').nth(0).click(); await page.locator('[data-act="pickToggle"]').nth(1).click(); await act(page, 'pickDone');
  await act(page, 'rSets', '[data-d="1"]'); await text('routine');
  // workouts
  await logWorkout(page, 'First', [[60, 10], [80, 5]]); await logWorkout(page, 'Second', [[62.5, 10], [85, 5]]); await text('workout page');
  await act(page, 'editW'); await page.fill('[data-field="kg"][data-j="1"]', '87.5'); await act(page, 'finish'); await yes(page); await see(page, '87.5 kg × 5'); await text('edited workout');
  await logWorkout(page, 'Third', [[1, 1]]); await act(page, 'delW'); await yes(page); await see(page, 'Second'); await text('history');
  await go(page, '#/progress'); await page.locator('#app svg').first().waitFor(); await text('progress'); out.charts = await page.locator('#app svg').count();
  // body
  await go(page, '#/body'); await act(page, 'bodyProfile'); await page.fill('#p-height', '184'); await page.fill('#p-goal', '82'); await act(page, 'bodyProfileSave');
  await act(page, 'bodyLog'); await page.fill('[data-b="weight"]', '84,5'); await page.fill('[data-b="waist"]', '85'); await act(page, 'bodySave'); await see(page, '84.5 kg'); await text('body');
  // custom exercise list and settings
  await go(page, '#/exercises'); await page.locator('#app .list-item').first().waitFor(); await text('exercises');
  await go(page, '#/settings'); await page.selectOption('[data-field="rest"]', '120');
  // offline logging, reload offline is covered in the service worker test; then resync
  await page.context().setOffline(true); await see(page, 'Offline: changes');
  await logWorkout(page, 'Offline one', [[70, 6]]);
  const uid = [...server.backend.users.values()].find(u => u.email === who.email).uid, has = () => docsOf(uid).some(([, d]) => d.name === 'Offline one' && d.end);
  await go(page, '#/settings'); await see(page, 'Offline: changes waiting to sync'); assert.ok(!has(), 'nothing sent while offline');
  await page.context().setOffline(false); await see(page, 'All changes saved to your account'); assert.ok(has(), 'sent after reconnecting');
  // exports, delete all, restore
  const json = await download(page, 'exportJson'); out.csv = (await download(page, 'exportCsv')).replace(/\d\d:\d\d/g, 'TIME'); out.bodyCsv = await download(page, 'exportBodyCsv');
  const plain = s => { const d = JSON.parse(s); delete d.exportedAt; delete d.appVersion; delete d.settings.lastBackup; const ids = new Map(); return JSON.stringify(d).replace(/"(id|start|end)":("[a-z0-9]{12,}"|\d{13})/g, (m, k) => `"${k}":"X"`); };
  out.json = plain(json);
  await act(page, 'reset'); await yes(page); await page.fill('#ask-in', 'DELETE'); await yes(page); await see(page, 'No routines yet'); await synced(page);
  assert.deepEqual(docsOf(uid).map(([p]) => p.split('/')[2]), ['settings']);
  await page.setInputFiles('#importFile', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(json) }); await yes(page); await see(page, 'Offline one'); await synced(page);
  const again = await download(page, 'exportJson'); assert.equal(plain(again), out.json, 'restore gives back the same data');
  out.docs = docsOf(uid).map(([p]) => p.split('/')[2]).sort().join();
  // sign out and in on another device: everything is there
  await synced(page); await act(page, 'signOut'); await yes(page); await page.locator('#authEmail').waitFor();
  const second = await open(); await signIn(second, who); await go(second, '#/history'); await see(second, 'Offline one');
  return out;
}

await test('existing features behave exactly as on main', async () => {
  const before = await journey(old); for (const c of safari.contexts()) await c.close();
  const after = await journey(REPO);
  assert.deepEqual(Object.keys(before), Object.keys(after));
  for (const k of Object.keys(before)) assert.equal(after[k], before[k], `"${k}" differs from main`);
});

/* ---------- 2. three people ---------- */
const user = n => ({ email: `${n}-${Date.now()}@ironlog.test`, password: 'three-people' });
async function newMember(name, code) {
  const page = await open(), who = user(name.replace(/\W/g, '').toLowerCase()); await signIn(page, who, 'signup');
  await go(page, '#/crew'); await page.fill('[data-field="crewName"]', name); await page.locator('#crewProfile button[type=submit]').click();
  await page.locator('#crewJoin').waitFor();
  if (code) { await page.fill('[data-field="crewCode"]', code); await page.locator('#crewJoin button').click(); await see(page, 'Nothing shared yet'); }
  return { page, who, uid: [...server.backend.users.values()].find(u => u.email === who.email).uid };
}
const badge = page => page.locator('.tab-badge');

await test('Crew: A creates, B and C join, share, like, comment, delete, leave', async () => {
  server.control.root = REPO;
  const a = await newMember('Ann <img src=x onerror=boom()>');
  await a.page.fill('[data-field="crewGroupName"]', 'Lifters & Co'); await a.page.locator('#crewCreate button').click();
  await see(a.page, '1 member');
  const code = (await a.page.locator('.code').innerText()).trim(); assert.match(code, /^[A-Z2-9]{6}$/);
  // wrong codes
  const b = await newMember('Ben');
  await b.page.fill('[data-field="crewCode"]', 'abc'); await b.page.locator('#crewJoin button').click(); await see(b.page, 'Invite codes are 6');
  await b.page.fill('[data-field="crewCode"]', 'ZZZZZZ'); await b.page.locator('#crewJoin button').click(); await see(b.page, "doesn't match a crew");
  await b.page.fill('[data-field="crewCode"]', code.toLowerCase()); await b.page.locator('#crewJoin button').click(); await see(b.page, 'Nothing shared yet');
  const c = await newMember('Cat', code);
  await see(a.page, '3 members'); // live
  assert.equal(await a.page.locator('#app img[src="x"]').count(), 0, 'names are escaped');
  // everybody shares; the feed is live
  await go(a.page, '#/crew'); await logWorkout(b.page, 'Ben push', [[60, 10], [90, 5]]); await see(a.page, 'Ben push');
  await logWorkout(c.page, 'Cat pull', [[50, 10]]); await logWorkout(a.page, 'Ann legs', [[100, 5]]);
  await go(c.page, '#/crew'); await see(c.page, 'Ann legs'); assert.equal(await c.page.locator('.post').count(), 3); await see(c.page, '90 kg × 5');
  await c.page.screenshot({ path: join(SHOTS, 'feed.png'), fullPage: true });
  const text = JSON.stringify([...server.backend.docs].filter(([p]) => p.includes('/posts/') && !p.includes('seed'))); assert.ok(!/notes|bodyLogs|waist/.test(text));
  // switch off: remembered, not posted
  await logWorkout(c.page, 'Cat secret', [[10, 10]], { share: false }); await see(c.page, 'Not shared with your crew');
  await go(c.page, '#/workout'); await act(c.page, 'startEmpty'); await act(c.page, 'addEx'); await act(c.page, 'pickToggle'); await act(c.page, 'pickDone');
  await c.page.fill('[data-field="kg"]', '20'); await c.page.fill('[data-field="reps"]', '5'); await act(c.page, 'tick'); await act(c.page, 'finish');
  await c.page.locator('#sheet .switch').waitFor(); assert.equal(await c.page.locator('[data-field="shareToCrew"]').isChecked(), false); await c.page.waitForTimeout(500); await c.page.screenshot({ path: join(SHOTS, 'finish.png') });
  await act(c.page, 'askNo'); await act(c.page, 'discard'); await yes(c.page);
  // likes: live, count for Ben's badge, unlike
  await go(b.page, '#/workout'); await go(a.page, '#/crew');
  const benPost = p => p.locator('.post', { hasText: 'Ben push' });
  await benPost(a.page).locator('[data-act="crewLike"]').click(); await badge(b.page).waitFor(); assert.equal(await badge(b.page).innerText(), '1');
  await go(c.page, '#/crew'); await benPost(c.page).locator('[data-act="crewLike"]').click(); await b.page.locator('.tab-badge', { hasText: '2' }).waitFor();
  await benPost(c.page).locator('[data-act="crewLike"]').click(); await b.page.locator('.tab-badge', { hasText: '1' }).waitFor();
  // comments, live on an open post, without losing what is being typed
  await benPost(a.page).locator('.post-title').click(); await see(a.page, 'No comments yet.');
  await benPost(c.page).locator('.post-title').click(); await c.page.fill('#crewComment textarea', 'half writ');
  await a.page.fill('#crewComment textarea', 'Strong <b>set</b>'); await a.page.getByRole('button', { name: 'Send' }).click();
  await see(c.page, 'Strong <b>set</b>'); assert.equal(await c.page.inputValue('#crewComment textarea'), 'half writ'); assert.equal(await a.page.inputValue('#crewComment textarea'), '');
  await c.page.fill('#crewComment textarea', 'x'.repeat(600)); await c.page.getByRole('button', { name: 'Send' }).click(); await see(a.page, 'x'.repeat(500));
  assert.equal([...server.backend.docs.values()].find(d => /^x+$/.test(d.text))?.text.length, 500); await c.page.locator('.comment', { hasText: 'xxx' }).getByText('Delete').click(); await yes(c.page); await gone(a.page, 'x'.repeat(500));
  await c.page.fill('#crewComment textarea', 'Agreed'); await c.page.getByRole('button', { name: 'Send' }).click(); await see(a.page, 'Agreed');
  await a.page.screenshot({ path: join(SHOTS, 'post.png'), fullPage: true });
  assert.equal(await a.page.locator('[data-act="crewDelComment"]').count(), 1, 'Ann can delete only her own comment');
  await b.page.locator('.tab-badge', { hasText: '3' }).waitFor();
  await go(b.page, '#/crew'); await see(b.page, '3 new'); await badge(b.page).waitFor({ state: 'detached' });
  await b.page.reload(); await b.page.locator('#tabs a').first().waitFor(); await see(b.page, 'Ben push'); assert.equal(await badge(b.page).count(), 0, 'seen activity is remembered');
  // Ben (post author) deletes Cat's comment; Ann deletes her own
  await benPost(b.page).locator('.post-title').click(); await b.page.locator('.comment', { hasText: 'Agreed' }).getByText('Delete').click(); await yes(b.page); await gone(a.page, 'Agreed');
  await act(a.page, 'crewDelComment'); await yes(a.page); await see(a.page, 'No comments yet.');
  const [path, post] = [...server.backend.docs].find(([, d]) => d.workoutTitle === 'Ben push'); assert.equal(post.commentCount, 0);
  // editing the workout updates the post; the like stays
  await go(b.page, '#/history'); await see(b.page, 'Ben push'); await b.page.locator('.card.link', { hasText: 'Ben push' }).click(); await act(b.page, 'editW'); await b.page.fill('[data-field="aw-name"]', 'Ben chest'); await act(b.page, 'finish'); await yes(b.page);
  await go(a.page, '#/crew'); await see(a.page, 'Ben chest'); assert.equal(server.backend.docs.get(path).likes.length, 1);
  // leaderboard
  await go(a.page, '#/crew/board'); await a.page.locator('.board tbody tr').nth(2).waitFor(); await a.page.screenshot({ path: join(SHOTS, 'board.png') });
  assert.match(await a.page.locator('.board tbody tr', { hasText: 'Ben' }).innerText(), /1\s+1,050 kg\s+1 wk/);
  // rename shows on old posts
  await go(b.page, '#/crew/profile'); await b.page.fill('[data-field="crewName"]', 'Benny'); await act(b.page, 'crewColour', '[data-colour="pink"]'); assert.equal(await b.page.inputValue('[data-field="crewName"]'), 'Benny'); await b.page.locator('#crewProfile button[type=submit]').click(); await see(b.page, 'Benny');
  // deleting the workout deletes the post
  await go(b.page, '#/history'); await b.page.locator('.card.link', { hasText: 'Ben chest' }).click(); await act(b.page, 'delW'); await yes(b.page); await go(a.page, '#/crew'); await gone(a.page, 'Ben chest'); assert.ok(!server.backend.docs.has(path));
  // Ben leaves and keeps nothing; Ann removes Cat, whose old code no longer works
  await go(b.page, '#/crew/members'); await act(b.page, 'crewLeave'); await act(b.page, 'crewLeaveNow', '[data-posts]'); await b.page.locator('#crewJoin').waitFor();
  await go(a.page, '#/crew/members'); await see(a.page, '2 members'); await a.page.screenshot({ path: join(SHOTS, 'members.png') });
  await act(a.page, 'crewRemove'); await yes(a.page); await c.page.locator('#crewJoin').waitFor(); await see(a.page, '1 member');
  assert.notEqual((await a.page.locator('.code').innerText()).trim(), code);
  await c.page.fill('[data-field="crewCode"]', code); await c.page.locator('#crewJoin button').click(); await see(c.page, "doesn't match a crew");
});

await test('Crew: owner hands over; offline sharing arrives later; load more', async () => {
  const [alex, ben] = SEED_USERS, page = await open(), other = await open();
  await signIn(page, alex); await signIn(other, ben); await go(other, '#/crew'); await see(other, 'Push day');
  await go(page, '#/crew'); await see(page, 'Push day');
  await page.context().setOffline(true); await see(page, 'Offline: changes'); await logWorkout(page, 'Basement session', [[60, 5]]); await go(page, '#/crew'); await see(page, 'Basement session');
  assert.equal(await other.getByText('Basement session').count(), 0);
  await act(page, 'crewLike'); await page.context().setOffline(false); await see(other, 'Basement session');
  // 40 more posts: 30 at first, then the rest
  const at = i => ({ type: 'set', path: `groups/seed-crew/posts/bulk${i}`, data: { ...server.backend.docs.get('groups/seed-crew/posts/p-ben-1'), workoutTitle: `Bulk ${i}` } });
  server.backend.commit(null, Array.from({ length: 40 }, (_, i) => at(i)), { admin: true });
  await other.reload(); await other.locator('.post').nth(29).waitFor(); assert.equal(await other.locator('.post').count(), 30);
  await act(other, 'crewMore'); await other.locator('.post').nth(45).waitFor(); assert.equal(await other.locator('[data-act="crewMore"]').count(), 0);
  // hand over and leave, keeping posts
  await go(page, '#/crew/members'); await act(page, 'crewLeave'); await act(page, 'crewNewOwner', '[data-owner="local-ben"]'); await page.getByText('Leave and keep my posts').click(); await page.locator('#crewJoin').waitFor();
  await go(other, '#/crew/members'); await see(other, 'Change code'); assert.equal(server.backend.docs.get('groups/seed-crew').owner, 'local-ben'); assert.ok(server.backend.docs.has('groups/seed-crew/posts/p-alex-1'));
});

/* ---------- 3. account deletion ---------- */
await test('deleting an account removes everything of mine and nothing of anyone else', async () => {
  server.backend.reset(); (await import('./local/seed.mjs')).seed(server.backend);
  const [alex, ben] = SEED_USERS, page = await open(); await signIn(page, ben); await logWorkout(page, 'Last one', [[60, 5]]); await synced(page);
  await act(page, 'deleteAccount'); await yes(page); await page.fill('#ask-in', 'not-it'); await yes(page); await see(page, 'Email or password is incorrect.'); assert.ok(docsOf(ben.uid).length); await act(page, 'closeSheet');
  await act(page, 'deleteAccount'); await yes(page); await page.fill('#ask-in', ben.password); await yes(page); await page.locator('#authEmail').waitFor();
  const docs = [...server.backend.docs], left = docs.filter(([p, d]) => p.includes(ben.uid) || d.authorUid === ben.uid || d.owner === ben.uid || d.members?.includes(ben.uid));
  assert.deepEqual(left.map(([p]) => p), []);
  assert.ok(server.backend.docs.has('groups/seed-crew/posts/p-alex-1')); assert.equal(server.backend.docs.get('groups/seed-crew/posts/p-alex-1').commentCount, 1);
  await page.fill('#authEmail', ben.email); await page.fill('#authPassword', ben.password); await page.locator('#authForm button[type=submit]').click(); await see(page, 'Email or password is incorrect.');
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => /cache|queue|migrated/.test(k))), []);
  // an owner's crew passes on
  const a = await open(); await signIn(a, alex); await synced(a); await act(a, 'deleteAccount'); await see(a, 'passes to another member'); await yes(a); await a.fill('#ask-in', alex.password); await yes(a); await a.locator('#authEmail').waitFor();
  assert.equal(server.backend.docs.get('groups/seed-crew').owner, 'local-chris'); assert.deepEqual(server.backend.docs.get('groups/seed-crew').members, ['local-chris']);
});

await test('"Delete all data" also removes my posts', async () => {
  server.backend.reset(); (await import('./local/seed.mjs')).seed(server.backend);
  const page = await open(); await signIn(page, SEED_USERS[0]); await go(page, '#/crew'); await see(page, 'Push day'); await go(page, '#/settings');
  await act(page, 'reset'); await see(page, 'posts you shared'); await yes(page); await page.fill('#ask-in', 'DELETE'); await yes(page); await go(page, '#/crew');
  await page.waitForFunction(() => document.querySelectorAll('.post').length === 3);
  // the screen updates first and the deletes follow, so give the server a moment
  const left = () => [...server.backend.docs.keys()].filter(p => p.includes('/posts/p-alex')); // posts and the comments under them
  for (let i = 0; left().length && i < 50; i++) await new Promise(r => setTimeout(r, 100));
  assert.deepEqual(left(), []);
});

await test('if the crew rules are not deployed, Crew says so and everything else works', async () => {
  const { rules } = server.backend, users = rules.kids.find(k => k.segs[0].lit === 'users');
  server.backend.rules = { ...rules, kids: [users] }; // main's rules
  const page = await open(); await signIn(page, user('early'), 'signup'); await logWorkout(page, 'Still fine', [[60, 5]]); await synced(page);
  await go(page, '#/crew'); await see(page, "isn't available right now"); server.backend.rules = rules;
});

await test('narrow phone: six tabs fit', async () => {
  for (const width of [320, 390]) {
    const page = await open(safari, { width }); await signIn(page, SEED_USERS[1]); await page.locator('.post, .hero').first().waitFor();
    const { overflow, tops } = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - innerWidth, tops: [...document.querySelectorAll('#tabs a')].map(a => { const r = a.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), a.querySelector('span').scrollWidth <= Math.ceil(r.width)]; }) }));
    assert.ok(overflow <= 0, 'no sideways scrolling'); assert.equal(tops.length, 6); assert.ok(tops[5][1] <= width && tops.every(t => t[2]), JSON.stringify(tops)); await page.screenshot({ path: join(SHOTS, `tabs-${width}.png`) });
  }
});

/* ---------- 4. service worker ---------- */
for (const [name, browser] of [['Chromium', chrome], ['WebKit', safari]]) await test(`service worker updates from main's version, clears the old cache and works offline (${name})`, async () => {
  const version = root => readFileSync(join(root, 'sw.js'), 'utf8').match(/CACHE = '([^']+)'/)[1], from = version(old), to = version(REPO);
  assert.notEqual(from, to, 'CACHE must be bumped');
  server.control.root = old;
  const page = await open(browser, { sw: 'allow' }), names = () => page.evaluate(() => caches.keys());
  const until = async (fn, what) => { for (let i = 0; i < 100; i++) { try { if (await fn()) return; } catch { /* page reloading */ } await new Promise(r => setTimeout(r, 200)); } throw new Error('Timed out: ' + what + ' ' + JSON.stringify(await names())); };
  await until(async () => (await names()).includes(from) && await page.evaluate(() => !!navigator.serviceWorker.controller), 'old version installed');
  server.control.root = REPO; await page.reload();
  await until(async () => (await names()).join() === to, 'only the new cache is left');
  await signIn(page, SEED_USERS[1]); await page.locator('#tabs a', { hasText: 'Crew' }).waitFor();
  const cached = await page.evaluate(async n => (await (await caches.open(n)).keys()).map(r => r.url), to);
  assert.ok(cached.some(u => u.endsWith('js/core/crew.js')) && cached.filter(u => u.includes('gstatic')).length === 3); assert.ok(!cached.some(u => u.includes(String(PORT + 1))), 'backend traffic is not cached');
  if (name === 'Chromium') { // Playwright's WebKit can't reload through a service worker while "offline"
    await page.context().setOffline(true); await page.reload(); await page.locator('#tabs a').first().waitFor(); await see(page, 'Offline: changes');
  }
});

/* ---------- 5. the real Firebase SDK ---------- */
await test('js/core/firebase.js: localhost never uses the real project, and the SDK accepts every crew call', async () => {
  server.control.root = REPO; server.control.realSdk = true;
  const page = await open(chrome), contacted = [];
  page.context().on('request', r => { if (!r.url().startsWith(URL_) && !r.url().startsWith('https://www.gstatic.com/firebasejs/')) contacted.push(r.url()); });
  await page.locator('#authEmail').waitFor(); assert.equal(await page.locator('#backend').innerText(), 'EMULATOR');
  const result = await page.evaluate(async () => { // no server is running: writes stay on the device, where the SDK applies them
    const fb = await import('/js/core/firebase.js'), { db } = fb, me = 'u1', g = fb.doc(fb.collection(db, 'groups')), post = fb.doc(db, 'groups', g.id, 'posts', 'w1'), comments = fb.collection(db, 'groups', g.id, 'posts', 'w1', 'comments'), c = fb.doc(comments);
    const batch = (...ops) => { const b = fb.writeBatch(db); ops.forEach(([op, ...args]) => b[op](...args)); b.commit().catch(() => {}); };
    batch(['set', g, { name: 'X', owner: me, members: [me], code: 'ABC234', createdAt: fb.serverTimestamp() }], ['set', fb.doc(db, 'invites', 'ABC234'), { groupId: g.id }]);
    fb.setDoc(post, { authorUid: me, workoutAt: new Date(), createdAt: fb.serverTimestamp(), likes: [], commentCount: 0 });
    fb.updateDoc(post, { likes: fb.arrayUnion(me) }); fb.updateDoc(post, { likes: fb.arrayRemove('other') });
    batch(['set', c, { authorUid: me, text: 'hi', createdAt: fb.serverTimestamp() }], ['update', post, { commentCount: fb.increment(1), lastCommentId: c.id }]);
    const posts = fb.collection(db, 'groups', g.id, 'posts'), mine = fb.where('authorUid', '==', me);
    const queries = [fb.query(fb.collection(db, 'groups'), fb.where('members', 'array-contains', me)), fb.query(posts, mine, fb.orderBy('createdAt', 'desc'), fb.limit(30)), fb.query(posts, fb.orderBy('createdAt', 'desc'), fb.limit(30)),
      fb.query(posts, fb.where('workoutAt', '>=', new Date(0)), fb.orderBy('workoutAt', 'desc'), fb.limit(500)), fb.query(comments, fb.orderBy('createdAt', 'asc')), fb.query(fb.collectionGroup(db, 'posts'), mine), fb.query(fb.collectionGroup(db, 'comments'), mine)];
    const found = await Promise.all(queries.map(q => new Promise((ok, no) => fb.onSnapshot(q, { includeMetadataChanges: true }, s => { if (s.size) ok([s.size, s.docs[0].ref.path.split('/').length, s.metadata.fromCache]); }, no))));
    const p = await new Promise(ok => fb.onSnapshot(post, d => { if (d.exists()) ok(d.data({ serverTimestamps: 'estimate' })); }));
    return { found, likes: p.likes, count: p.commentCount, date: typeof p.createdAt.toMillis(), at: typeof p.workoutAt.toMillis(), project: fb.app.options.projectId };
  });
  assert.deepEqual(result.found.map(f => f[0]), [1, 1, 1, 1, 1, 1, 1]); assert.deepEqual(result.found.map(f => f[1]), [2, 4, 4, 4, 6, 4, 6]);
  assert.deepEqual([result.likes, result.count, result.date, result.at, result.project], [['u1'], 1, 'number', 'number', 'demo-ironlog']);
  // The SDK also pings Google's blank test image when it can't connect; that carries no data
  assert.ok(contacted.every(u => /^http:\/\/127\.0\.0\.1:(8080|9099)\//.test(u) || u.startsWith('https://www.google.com/images/cleardot.gif')), contacted.join());
  problems.splice(0, problems.length, ...problems.filter(p => !/Firestore|firestore/.test(p))); // "could not reach the emulator" is expected here
  server.control.realSdk = false;
});

await test('nothing contacted the real Firebase, and no page errors', async () => { assert.deepEqual([...google], []); assert.deepEqual(problems, []); });

await safari.close(); await chrome.close(); server.stop(); rmSync(old, { recursive: true, force: true });
console.log(failed ? `${failed} failed (screenshots in test-results/)` : 'All browser tests passed. Screenshots in test-results/');
process.exit(failed ? 1 : 0);
