/* Test accounts and a sample crew for the local test server. Made-up people; these accounts exist nowhere else. */

import { Timestamp } from './model.mjs';

export const SEED_USERS = [
  { uid: 'local-alex', name: 'Alex', email: 'alex@ironlog.test', password: 'test-alex', colour: 'blue' },
  { uid: 'local-ben', name: 'Ben', email: 'ben@ironlog.test', password: 'test-ben', colour: 'orange' },
  { uid: 'local-chris', name: 'Chris', email: 'chris@ironlog.test', password: 'test-chris', colour: 'green' },
];
export const SEED_CODE = 'GYM234';

export function seed(backend) {
  const [alex, ben, chris] = SEED_USERS.map(u => u.uid), HOUR = 36e5, now = Date.now();
  const at = hoursAgo => new Timestamp(now - hoursAgo * HOUR);
  const set = (path, data) => ({ type: 'set', path, data });
  SEED_USERS.forEach(u => backend.signUp(u.email, u.password, u.uid));
  const names = Object.fromEntries(SEED_USERS.map(u => [u.uid, u.name]));

  const writes = [
    ...SEED_USERS.map(u => set(`profiles/${u.uid}`, { displayName: u.name, avatarColour: u.colour })),
    set('groups/seed-crew', { name: 'Test Crew', owner: alex, members: [alex, ben, chris], code: SEED_CODE, createdAt: at(900) }),
    set(`invites/${SEED_CODE}`, { groupId: 'seed-crew' }),
  ];
  const post = (id, uid, hoursAgo, workoutTitle, durationMin, totalVolumeKg, totalSets, topExercises, prs, likes, comments = []) => {
    const path = `groups/seed-crew/posts/${id}`;
    writes.push(set(path, {
      authorUid: uid, displayName: names[uid], workoutTitle, durationMin, totalVolumeKg, totalSets, prs, topExercises: topExercises.map(([exercise, best]) => ({ exercise, best })),
      workoutAt: at(hoursAgo + 1), createdAt: at(hoursAgo), likes, commentCount: comments.length, ...(comments.length ? { lastCommentId: `${id}-c${comments.length - 1}` } : {}),
    }));
    comments.forEach(([who, text], i) => writes.push(set(`${path}/comments/${id}-c${i}`, { authorUid: who, displayName: names[who], text, createdAt: at(hoursAgo - 0.5 - i / 10) })));
  };
  post('p-alex-1', alex, 3, 'Push day', 62, 6240, 18, [['Bench Press', '100 kg × 5'], ['Shoulder Press', '55 kg × 8'], ['Triceps Pushdown', '35 kg × 12']],
    [{ exercise: 'Bench Press', value: 100, type: 'Heaviest weight' }], [ben, chris], [[ben, 'Triple figures, nice one'], [chris, 'Spot me next week?']]);
  post('p-ben-1', ben, 20, 'Legs', 75, 9800, 20, [['Squat', '130 kg × 5'], ['Leg Press', '220 kg × 10']], [], [alex]);
  post('p-chris-1', chris, 30, 'Pull day', 55, 5100, 16, [['Pull Up', '12 reps'], ['Barbell Row', '70 kg × 8']], [{ exercise: 'Pull Up', value: 12, type: 'Most reps' }], []);
  post('p-alex-2', alex, 8 * 24, 'Pull day', 58, 5900, 17, [['Deadlift', '160 kg × 3']], [], []);
  post('p-ben-2', ben, 9 * 24, 'Push day', 50, 4700, 15, [['Dumbbell Bench Press', '34 kg × 10']], [], [alex]);
  backend.commit(null, writes, { admin: true });
}
