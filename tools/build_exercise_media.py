"""Builds data/exercise-info.js and img/<exercise-id>/0.jpg, 1.jpg from free-exercise-db
(https://github.com/yuhonas/free-exercise-db, Unlicense / public domain).

Usage: python3 tools/build_exercise_media.py path/to/exercises.json
Re-run after adding a line to MAP for a new exercise.
"""
import json, os, subprocess, sys

SRC = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# IronLog exercise id -> free-exercise-db id
MAP = {
 'bench-press': 'Barbell_Bench_Press_-_Medium_Grip', 'incline-bench-press': 'Barbell_Incline_Bench_Press_-_Medium_Grip',
 'decline-bench-press': 'Decline_Barbell_Bench_Press', 'dumbbell-bench-press': 'Dumbbell_Bench_Press',
 'incline-dumbbell-press': 'Incline_Dumbbell_Press', 'dumbbell-fly': 'Dumbbell_Flyes', 'chest-press': 'Leverage_Chest_Press',
 'incline-chest-press': 'Leverage_Incline_Chest_Press', 'pec-deck': 'Butterfly', 'cable-crossover': 'Cable_Crossover',
 'low-to-high-cable-fly': 'Low_Cable_Crossover', 'smith-machine-bench-press': 'Smith_Machine_Bench_Press',
 'smith-machine-incline-press': 'Smith_Machine_Incline_Bench_Press', 'push-up': 'Pushups', 'chest-dip': 'Dips_-_Chest_Version',
 'deadlift': 'Barbell_Deadlift', 'barbell-row': 'Bent_Over_Barbell_Row', 'pendlay-row': 'Bent_Over_Barbell_Row',
 't-bar-row': 'T-Bar_Row_with_Handle', 'rack-pull': 'Rack_Pulls', 'dumbbell-row': 'One-Arm_Dumbbell_Row', 'pull-up': 'Pullups',
 'chin-up': 'Chin-Up', 'assisted-pull-up': 'Band_Assisted_Pull-Up', 'lat-pulldown': 'Wide-Grip_Lat_Pulldown',
 'close-grip-lat-pulldown': 'Close-Grip_Front_Lat_Pulldown', 'single-arm-lat-pulldown': 'One_Arm_Lat_Pulldown',
 'seated-cable-row': 'Seated_Cable_Rows', 'straight-arm-pulldown': 'Straight-Arm_Pulldown', 'chest-supported-row': 'Dumbbell_Incline_Row',
 'seated-row-machine': 'Leverage_Iso_Row', 'back-extension': 'Hyperextensions_Back_Extensions', 'barbell-shrug': 'Barbell_Shrug',
 'dumbbell-shrug': 'Dumbbell_Shrug', 'overhead-press': 'Standing_Military_Press', 'seated-dumbbell-shoulder-press': 'Dumbbell_Shoulder_Press',
 'arnold-press': 'Arnold_Dumbbell_Press', 'shoulder-press-machine': 'Machine_Shoulder_Military_Press',
 'smith-machine-shoulder-press': 'Smith_Machine_Overhead_Shoulder_Press', 'lateral-raise': 'Side_Lateral_Raise',
 'cable-lateral-raise': 'Cable_Seated_Lateral_Raise', 'lateral-raise-machine': 'Side_Lateral_Raise', 'front-raise': 'Front_Dumbbell_Raise',
 'rear-delt-fly': 'Seated_Bent-Over_Rear_Delt_Raise', 'reverse-pec-deck': 'Reverse_Machine_Flyes', 'face-pull': 'Face_Pull',
 'upright-row': 'Upright_Barbell_Row', 'barbell-curl': 'Barbell_Curl', 'ez-bar-curl': 'EZ-Bar_Curl', 'dumbbell-curl': 'Dumbbell_Bicep_Curl',
 'hammer-curl': 'Hammer_Curls', 'incline-dumbbell-curl': 'Incline_Dumbbell_Curl', 'concentration-curl': 'Concentration_Curls',
 'preacher-curl': 'Preacher_Curl', 'preacher-curl-machine': 'Machine_Preacher_Curls', 'cable-curl': 'Standing_Biceps_Cable_Curl',
 'triceps-pushdown': 'Triceps_Pushdown', 'rope-pushdown': 'Triceps_Pushdown_-_Rope_Attachment',
 'overhead-cable-triceps-extension': 'Cable_Rope_Overhead_Triceps_Extension', 'skull-crusher': 'EZ-Bar_Skullcrusher',
 'close-grip-bench-press': 'Close-Grip_Barbell_Bench_Press', 'overhead-dumbbell-extension': 'Standing_Dumbbell_Triceps_Extension',
 'triceps-kickback': 'Tricep_Dumbbell_Kickback', 'triceps-dip': 'Dips_-_Triceps_Version', 'triceps-dip-machine': 'Dip_Machine',
 'wrist-curl': 'Palms-Up_Dumbbell_Wrist_Curl_Over_A_Bench', 'reverse-curl': 'Reverse_Barbell_Curl', 'farmer-s-carry': 'Farmers_Walk',
 'back-squat': 'Barbell_Full_Squat', 'front-squat': 'Front_Barbell_Squat', 'hack-squat': 'Hack_Squat', 'leg-press': 'Leg_Press',
 'leg-extension': 'Leg_Extensions', 'smith-machine-squat': 'Smith_Machine_Squat', 'goblet-squat': 'Goblet_Squat',
 'bulgarian-split-squat': 'Split_Squat_with_Dumbbells', 'walking-lunge': 'Dumbbell_Lunges', 'step-up': 'Dumbbell_Step_Ups',
 'romanian-deadlift': 'Romanian_Deadlift', 'dumbbell-romanian-deadlift': 'Stiff-Legged_Dumbbell_Deadlift',
 'stiff-leg-deadlift': 'Stiff-Legged_Barbell_Deadlift', 'lying-leg-curl': 'Lying_Leg_Curls', 'seated-leg-curl': 'Seated_Leg_Curl',
 'good-morning': 'Good_Morning', 'nordic-curl': 'Natural_Glute_Ham_Raise', 'hip-thrust': 'Barbell_Hip_Thrust',
 'hip-thrust-machine': 'Barbell_Hip_Thrust', 'glute-bridge': 'Barbell_Glute_Bridge', 'sumo-deadlift': 'Sumo_Deadlift',
 'cable-glute-kickback': 'One-Legged_Cable_Kickback', 'hip-abduction': 'Thigh_Abductor', 'hip-adduction': 'Thigh_Adductor',
 'standing-calf-raise': 'Standing_Calf_Raises', 'seated-calf-raise': 'Seated_Calf_Raise',
 'leg-press-calf-raise': 'Calf_Press_On_The_Leg_Press_Machine', 'plank': 'Plank', 'side-plank': 'Side_Bridge',
 'hanging-leg-raise': 'Hanging_Leg_Raise', 'hanging-knee-raise': 'Hanging_Leg_Raise', 'crunch': 'Crunches',
 'decline-crunch': 'Decline_Crunch', 'cable-crunch': 'Cable_Crunch', 'ab-crunch-machine': 'Ab_Crunch_Machine',
 'ab-wheel-rollout': 'Ab_Roller', 'russian-twist': 'Russian_Twist', 'pallof-press': 'Pallof_Press',
 'kettlebell-swing': 'One-Arm_Kettlebell_Swings', 'power-clean': 'Power_Clean', 'clean-and-press': 'Clean_and_Press',
 'thruster': 'Kettlebell_Thruster', 'treadmill': 'Running_Treadmill', 'rowing-machine': 'Rowing_Stationary',
 'stationary-bike': 'Bicycling_Stationary', 'cross-trainer': 'Elliptical_Trainer', 'stair-climber': 'Stairmaster',
}

db = {e['id']: e for e in json.load(open(sys.argv[1]))}
info, missing = {}, []
for mine, theirs in MAP.items():
    e = db.get(theirs)
    if not e: missing.append(f'{mine} -> {theirs}'); continue
    imgs = []
    for k, rel in enumerate(e['images'][:2]):
        out = os.path.join(ROOT, 'img', mine, f'{k}.jpg')
        os.makedirs(os.path.dirname(out), exist_ok=True)
        if not os.path.exists(out):
            subprocess.run(['curl', '-sSfL', '-o', out, SRC + rel], check=True)
            subprocess.run(['sips', '-Z', '480', '-s', 'format', 'jpeg', '-s', 'formatOptions', '55', out, '--out', out], capture_output=True)  # shrink (macOS)
        imgs.append(f'img/{mine}/{k}.jpg')
    info[mine] = {'images': imgs, 'steps': e['instructions'], 'level': e.get('level'),
                  'primary': e.get('primaryMuscles', []), 'secondary': e.get('secondaryMuscles', [])}

with open(os.path.join(ROOT, 'data', 'exercise-info.js'), 'w') as f:
    f.write('// Generated by tools/build_exercise_media.py from free-exercise-db (public domain). Do not edit by hand.\n')
    f.write('// Set on self (= window in the app, the worker in sw.js) so both can read it.\n')
    f.write('self.EXERCISE_INFO = ' + json.dumps(info, indent=0, ensure_ascii=False) + ';\n')
print(len(info), 'exercises with media')
if missing: print('MISSING:', *missing, sep='\n  ')
