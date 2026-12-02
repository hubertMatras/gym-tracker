# IronLog: personal gym tracker

A Hevy-style workout tracker that runs in your phone's browser and installs to the home screen like an app. Free to host, no accounts, no server, works offline in the gym.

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

On your phone, in the browser's storage. Nothing is uploaded anywhere, and nothing goes into this GitHub repo.

That means:

- Install it to the home screen (below). On iPhone this stops Safari auto-clearing the data.
- **Export a backup monthly** (Settings > Export backup) and save it to iCloud Drive or Google Drive. The app reminds you after 30 days.
- Deleting the home-screen app or clearing browser data deletes your workouts unless you have a backup.

## Put it online (free) with GitHub Pages

1. Create an empty repo on GitHub, e.g. `gym-tracker` (no README, no .gitignore).
2. In this folder:
   ```bash
   git remote add origin https://github.com/<your-username>/gym-tracker.git
   git push -u origin main
   ```
3. On GitHub: repo **Settings > Pages > Build and deployment**: Source = *Deploy from a branch*, Branch = `main`, folder `/ (root)`. Save.
4. After a minute the app is live at `https://<your-username>.github.io/gym-tracker/`.

GitHub Pages is free for **public** repos. Only the code is public; your workout data never leaves your phone. If you want the repo private, either pay for GitHub Pro, or connect the private repo to **Cloudflare Pages** or **Netlify** (both free, both deploy automatically on every push).

## Install on your phone

- **iPhone (Safari)**: open the link > Share button > *Add to Home Screen*.
- **Android (Chrome)**: open the link > ⋮ menu > *Add to Home screen* / *Install app*.

Open it from the home-screen icon from then on, not from the browser tab (they use separate storage on iPhone).

## Changing the app

Plain HTML, CSS and JavaScript. No build step, no dependencies.

| File | What it is |
|---|---|
| `index.html` | Page shell |
| `app.js` | All app logic, screens and charts |
| `exercises.js` | Starter exercise library (edit to match your gym) |
| `exercise-info.js`, `img/` | Exercise photos and instructions (generated, see below) |
| `tools/build_exercise_media.py` | Downloads photos and instructions for the library |
| `styles.css` | Look and feel (dark theme) |
| `sw.js` | Offline support |
| `manifest.webmanifest`, `icons/` | Home-screen app name and icon |

To test locally: `python3 -m http.server 8000` in this folder, then open http://localhost:8000.

After changing any file, bump `CACHE` in `sw.js` (e.g. `ironlog-v2`) before pushing, so phones fetch the new version. The update shows after the app is closed and reopened (sometimes twice).

## Exercise photos and instructions

Photos and instructions come from [free-exercise-db](https://github.com/yuhonas/free-exercise-db), released into the public domain (Unlicense), so they are free to use.

To add a photo for a new exercise:
1. Add the exercise to `exercises.js`.
2. Find its match on https://yuhonas.github.io/free-exercise-db/ and add a line to `MAP` in `tools/build_exercise_media.py`.
3. Download the dataset and run the script (macOS):
   ```bash
   curl -sSL -o /tmp/fedb.json https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json
   python3 tools/build_exercise_media.py /tmp/fedb.json
   ```
4. Bump `CACHE` in `sw.js` and push.

Custom exercises you create in the app have no photo, but still get the YouTube form-video link.
