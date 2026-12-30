# Testing IronLog

Everything here uses made-up accounts and data. Nothing reaches the real Firebase project.

## Automated tests

First time only (about 520 MB of test browsers in `.tools/`, ignored by git):

```bash
npm install
```
```bash
npm run setup:browser
```

Then:

```bash
npm test
```

| Part | What it checks |
|---|---|
| `npm run test:unit` | File list, imports, sync, migration, what gets shared, badge, leaderboard |
| `npm run test:rules` | `firestore.rules`: private data, joining, likes, comments, limits, account deletion |
| `npm run test:browser` | The app in WebKit (Safari's engine) and Chromium: existing features compared with `main`, three people in a crew, offline, service worker update |

**The rules tests use our own evaluator, not Google's.** The official one is the Firebase emulator, which needs Java. Ours reads the real `firestore.rules` and catches mistakes in the logic, but can't prove that Google's engine agrees on every detail. That is why the last section below matters.

## Manual checklist

```bash
npm run dev
```

Open http://localhost:8000. The badge at the top must say **LOCAL TEST DATA**. Restarting the server resets everything.

| Account | Password |
|---|---|
| alex@ironlog.test | test-alex |
| ben@ironlog.test | test-ben |
| chris@ironlog.test | test-chris |

These three are already in "Test Crew" (code GYM234). For three people at once, use a normal Safari window, a Private window, and another browser such as Chrome.

### Existing features

- [ ] Create an account, sign out, sign in again
- [ ] Create a routine, start it, tick sets, finish
- [ ] Edit, repeat and delete a workout in History
- [ ] Progress charts and Body measurements look right
- [ ] Export JSON and CSV, then restore the JSON
- [ ] Turn Wi-Fi off, log a workout, turn it on: Settings says "All changes saved to your account" (localhost keeps working without Wi-Fi, so use the browser's offline mode in its developer tools for a true test)

### Three people (create three new accounts: A, B and C)

- [ ] **A**: Crew tab, choose a name and colour, create a crew, copy the code
- [ ] **B**: try a wrong code (refused), then A's code
- [ ] **C**: join with the code. A sees 3 members without refreshing
- [ ] Each finishes a workout with "Share to crew" on. All three appear in everyone's feed
- [ ] **C** finishes one with the switch off: it is not in the feed, and the switch is still off next time
- [ ] **A** likes and comments on B's post. B's Crew tab shows a badge, which clears when B opens it
- [ ] **C** opens the same post and comments: A sees it straight away
- [ ] **A** sees Delete on their own comment only. **B**, whose post it is, sees it on every comment. B deletes C's comment
- [ ] **B** edits the workout: the post changes. **B** deletes it: the post goes
- [ ] Leaderboard shows this week's sessions, volume and streak for all three
- [ ] **B** leaves. **A** removes C: C loses access at once and the old code no longer works
- [ ] **A** deletes their account in Settings: the login stops working

## After deploying (real Firebase)

Do this with two throwaway accounts before telling anyone about the feature. It is the first time Google's own engine runs the new rules.

- [ ] Your own account: existing workouts are all there, and a new one saves
- [ ] Throwaway 1 creates a crew. Throwaway 2 is refused with a wrong code, then joins with the right one
- [ ] Both share, like, comment and delete a comment
- [ ] Throwaway 1 removes throwaway 2, who can't get back in with the old code
- [ ] Delete both accounts in Settings. In the Firebase console, `profiles` has neither of them
