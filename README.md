# IronLog: personal gym tracker

A Hevy-style workout tracker that runs in your phone's browser and installs to the home screen like an app. Each person signs in with their own account; data syncs through Firebase (free Spark plan) and works offline in the gym.

## What it does

- **Log workouts**: start empty or from a routine. Per set: kg, reps, set type (warm-up, normal, drop, failure). The "Previous" column shows what you did last time; tap ✓ and empty boxes fill from last time.
- **Rest timer** starts automatically after each ticked set (default 90s, change in Settings). Beeps/vibrates when done.
- **Routines**: save your training days (e.g. Push / Pull / Legs) and start them in one tap.
- **Exercise library**: 115 common gym exercises across all muscle groups, plus your own custom ones. Edit any of them to match your gym.
- **How to do each exercise**: every built-in exercise has a start/end photo animation, step-by-step instructions, target muscles and a link to YouTube form videos. Tap the exercise name during a workout to see it without leaving the session. Photos are stored in the repo and cached on your phone, so they work offline.
- **History**: every workout with duration, volume, sets and PRs. Edit, repeat, delete, or save as a routine.
- **Progress**: workouts per week, weekly volume, a 12-month training calendar, week streak, sets per muscle group.
- **Per-exercise charts and records**: estimated 1RM, heaviest weight, session volume, best set volume (or reps / hold time / distance for bodyweight, timed and cardio exercises).
- **Body**: height, goal weight, BMI, and a log of body weight, body fat % and 13 tape measurements (neck, shoulders, chest, waist, hips, left/right arms, forearms, thighs, calves). Each one gets its own chart and history; body weight also shows on the Progress tab.
- **Backup**: export everything as JSON (restore later) or CSV (open in Excel or Google Sheets), for both workouts and body measurements.

## Where your data lives

In your account, in Google Firebase (Cloud Firestore, London region `europe-west2`), with a copy cached on each device so the app works with no signal. Nothing goes into this GitHub repo.

- Sign in once per device. Deleting the home-screen app or clearing browser data only removes the cached copy: sign in again and everything comes back.
- Each person (you and anyone you give the link to) creates their own account and only sees their own data. This is enforced by the database rules in `firestore.rules`, not by the app.
- Changes made offline are kept on the device and upload when the connection returns. An amber bar shows when you are offline. Don't sign out while it says changes are waiting.
- The workout in progress is synced too (at most every 5 seconds while typing), so you can carry on from another device.
- Exporting a backup (Settings > Export backup) now and then is still a good idea.

### Moving data from before accounts

The first time you sign in on a device that has data from the old version (stored in the browser under `ironlog.v1`):

- **Account empty**: the app offers to upload it (in batches of up to 500 writes). The data on the phone is untouched until the upload is confirmed, then kept as a backup under `ironlog.v1.pre-cloud` (never deleted automatically).
- **Account already has data**: the app asks. *Merge* adds the phone's items the account doesn't have and changes nothing already there. *Use my account's data only* uploads nothing and keeps the phone's copy as a backup. *Cancel* signs out.
- Cloud data is never overwritten by the migration.

### Data model (Firestore)

```
users/{uid}/workouts/{id}          one finished workout
users/{uid}/routines/{id}          one routine (+ order: its position in the list)
users/{uid}/bodyLogs/{id}          one body measurement entry
users/{uid}/customExercises/{id}   a custom exercise, or an edited built-in (builtIn: true)
users/{uid}/settings/main          rest timer, weekly goal, last backup, height, goal weight
users/{uid}/settings/active        the workout in progress (absent when none)
```

Built-in exercises are not stored; they come from `data/exercises.js`. The mapping is in `js/core/sync-model.js`.

Free-plan limits (Spark): 20,000 writes and 50,000 reads a day across all users. A finished workout is one write; logging a workout costs about one write per 5 seconds of typing. A handful of users stays far below the limits.

## Firebase setup

Already done for this project (`ironlog-b186f`). To set up a new one:

1. https://console.firebase.google.com > **Add project** (Google Analytics not needed). Stay on the free **Spark** plan.
2. **Build > Authentication > Get started > Sign-in method**: enable **Email/Password** only (leave "Email link" off).
3. **Build > Firestore Database > Create database**: Standard edition, location `europe-west2` (London), start in **production mode**.
4. **Project settings > General > Your apps > Web (</>)**: register the app (no Hosting), copy the `firebaseConfig` values into `firebase-config.js`.
5. Publish the rules (below).

### Authorised domains

Sign-in only works from domains on the list in **Authentication > Settings > Authorised domains**. It needs:

- `localhost` (local testing, any port)
- `hubertmatras.github.io` (the live app)

Add any new domain (e.g. a custom domain or Netlify) before using it, or sign-in fails with "This website is not allowed to sign in".

Optional hardening: the web API key in `firebase-config.js` is public by design (every web app sends it to the browser; the rules protect the data). To stop it being used from other websites, in **Google Cloud console > APIs & Services > Credentials**, open the "Browser key (auto created by Firebase)", set **Application restrictions > Websites** to `http://localhost/*`, `http://localhost:*/*` and `https://hubertmatras.github.io/*`, and save.

### Deploying the database rules

`firestore.rules` lets each signed-in user read and write only their own `users/{uid}/...` data. Either:

- **Console**: Firestore Database > **Rules**, paste the contents of `firestore.rules`, **Publish**.
- **Firebase CLI** (uses `firebase.json`):
  ```bash
  npm install -g firebase-tools
  firebase login
  firebase deploy --only firestore:rules --project ironlog-b186f
  ```

Keep the file and the console in step: if you change the rules in the console, copy them back into `firestore.rules`.

### Updating the Firebase SDK

The SDK (v13.5.1) is loaded from `https://www.gstatic.com/firebasejs/<version>/...` with no npm or bundler. The version is pinned in `js/core/firebase.js` and `sw.js`; change both, bump `CACHE`, and run `python3 tools/check.py` (it fails if they differ). The service worker caches only those three SDK files; all other Firebase traffic goes straight to the network.

## Put it online (free) with GitHub Pages

1. Create an empty repo on GitHub, e.g. `gym-tracker` (no README, no .gitignore).
2. In this folder:
   ```bash
   git remote add origin https://github.com/<your-username>/gym-tracker.git
   git push -u origin main
   ```
3. On GitHub: repo **Settings > Pages > Build and deployment**: Source = *Deploy from a branch*, Branch = `main`, folder `/ (root)`. Save.
4. After a minute the app is live at `https://<your-username>.github.io/gym-tracker/`.

GitHub Pages is free for **public** repos. Only the code is public (including `firebase-config.js`, which is safe); workout data lives in Firestore behind the rules. If you want the repo private, either pay for GitHub Pro, or connect the private repo to **Cloudflare Pages** or **Netlify** (both free, both deploy automatically on every push).

## Install on your phone

- **iPhone (Safari)**: open the link > Share button > *Add to Home Screen*.
- **Android (Chrome)**: open the link > ⋮ menu > *Add to Home screen* / *Install app*.

Open it from the home-screen icon from then on. The first time, it needs an internet connection to sign in and download the Firebase SDK (about 1 MB); after that it opens offline.

## Changing the app

Plain HTML, CSS and JavaScript (ES modules). No build step, no dependencies.

```
index.html              page shell, loads the CSS and js/main.js
sw.js                   offline support (service worker)
firebase-config.js      Firebase project settings (public values)
firestore.rules         database security rules (deploy, see above)
firebase.json           tells the Firebase CLI where the rules are
manifest.webmanifest    home-screen name and icon (icons/)
css/
  base.css              design tokens, buttons, cards, forms, lists
  shell.css             header, tab bar, bottom sheets, rest timer, toast
  screens.css           styles for individual screens
data/
  exercises.js          starter exercise library (edit to match your gym)
  exercise-info.js      exercise photos and steps (generated, see below)
img/                    exercise photos
js/
  main.js               entry point: loads every screen, wires up taps and typing
  config.js             constants: exercise types, muscles, body fields, defaults
  core/                 no screens here
    store.js            the data (S), save, sync with Firestore, migration
    sync-model.js       how S maps to Firestore documents (pure functions)
    cloud.js            Firestore listeners and writes (used only by store.js)
    firebase.js         loads the pinned Firebase SDK, offline cache
    auth.js             sign in / up / out, reset password, error messages
    workouts.js         workout maths: volume, records, streaks
    router.js           #/routes and drawing the current screen
    registry.js         where screens register their views, actions and fields
    utils.js            formatting, dates, numbers, CSV
  ui/                   reusable building blocks
    sheets.js           bottom sheets, ask(), askText(), info(), menu()
    charts.js           line, bar, calendar and ring charts
    media.js            exercise photos and how-to
    icons.js, dom.js
  features/             one file per screen or feature
    home.js, routines.js, active-workout.js, rest-timer.js, history.js,
    progress.js, body.js, exercises.js, exercise-picker.js,
    exercise-list-ui.js, list-editing.js, settings.js, backup.js,
    account.js          sign-in screen, migration prompt, sign out, offline bar
tools/
  check.py              quick health check (run before committing)
  test_sync_model.mjs   tests for the Firestore mapping (node tools/test_sync_model.mjs [backup.json])
  test_store.mjs        tests for saving, syncing and migration against a fake Firestore
  build_exercise_media.py   downloads photos and steps for the library
```

### How a screen works

Each file in `js/features/` plugs itself into `js/core/registry.js`:

- `views.history = () => ({ title, body })` draws the screen at `#/history`.
- `actions.delW = el => {...}` runs when a `<button data-act="delW">` is tapped.
- `fields.rest = el => {...}` runs when a `<select data-field="rest">` changes.

To add a screen: create a file in `js/features/`, import it in `js/main.js`, and add it to `FILES` in `sw.js`.

### Rules that keep your data safe

- All data is one object, `S` (shape documented in `js/core/store.js`). Screens change it and call `save()`; `store.js` writes the changed documents to Firestore. Screens never talk to Firebase or localStorage directly.
- When changing the data shape, only add fields. `upgrade()` in `store.js` fills in anything missing in older saved data.
- Never rename the old `ironlog.v1` localStorage key: the migration reads it from phones that haven't signed in yet.

### Before pushing

1. `python3 tools/check.py` (checks the offline file list, imports and SDK version).
2. `node tools/test_sync_model.mjs` and `node tools/test_store.mjs` (Node 22.15 or newer).
3. Test locally (below).
4. Bump `CACHE` in `sw.js` (e.g. `ironlog-v11`) so phones fetch the new version. Phones switch to it the next time the app is opened.

### Testing locally

```bash
python3 -m http.server 8000
```

Open http://localhost:8000. `localhost` is an authorised domain, so sign-in works against the real Firebase project; use a test account if you don't want to touch your real data. ES modules and the service worker need `http://`, so opening `index.html` as a file does not work.

To test the migration: in the browser console on the sign-in screen, load an exported backup into the old storage key, then sign in:

```js
localStorage.setItem('ironlog.v1', JSON.stringify(await (await fetch('ironlog-backup-2026-12-15.json')).json()))
```

(copy the backup file into this folder first; `ironlog-backup-*.json` is git-ignored). After testing, delete the file.

## Exercise photos and instructions

Photos and instructions come from [free-exercise-db](https://github.com/yuhonas/free-exercise-db), released into the public domain (Unlicense), so they are free to use.

To add a photo for a new exercise:
1. Add the exercise to `data/exercises.js`.
2. Find its match on https://yuhonas.github.io/free-exercise-db/ and add a line to `MAP` in `tools/build_exercise_media.py`.
3. Download the dataset and run the script (macOS):
   ```bash
   curl -sSL -o /tmp/fedb.json https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json
   python3 tools/build_exercise_media.py /tmp/fedb.json
   ```
4. Bump `CACHE` in `sw.js` and push.

Custom exercises you create in the app have no photo, but still get the YouTube form-video link.
