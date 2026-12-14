// Starter exercise library. Edit freely: add, rename or remove to match your gym.
// Format: [name, muscle group, equipment, tracking type]
// Tracking types: weight (kg x reps), bodyweight (reps, optional added kg),
// time (seconds, optional added kg), cardio (km + minutes). Default is weight.
export const SEED_EXERCISES = [
  // Chest
  ['Bench Press', 'Chest', 'Barbell'],
  ['Incline Bench Press', 'Chest', 'Barbell'],
  ['Decline Bench Press', 'Chest', 'Barbell'],
  ['Dumbbell Bench Press', 'Chest', 'Dumbbell'],
  ['Incline Dumbbell Press', 'Chest', 'Dumbbell'],
  ['Dumbbell Fly', 'Chest', 'Dumbbell'],
  ['Chest Press', 'Chest', 'Machine'],
  ['Incline Chest Press', 'Chest', 'Machine'],
  ['Pec Deck', 'Chest', 'Machine'],
  ['Cable Crossover', 'Chest', 'Cable'],
  ['Low-to-High Cable Fly', 'Chest', 'Cable'],
  ['Smith Machine Bench Press', 'Chest', 'Smith machine'],
  ['Smith Machine Incline Press', 'Chest', 'Smith machine'],
  ['Push-Up', 'Chest', 'Bodyweight', 'bodyweight'],
  ['Chest Dip', 'Chest', 'Bodyweight', 'bodyweight'],

  // Back
  ['Deadlift', 'Back', 'Barbell'],
  ['Barbell Row', 'Back', 'Barbell'],
  ['Pendlay Row', 'Back', 'Barbell'],
  ['T-Bar Row', 'Back', 'Barbell'],
  ['Rack Pull', 'Back', 'Barbell'],
  ['Dumbbell Row', 'Back', 'Dumbbell'],
  ['Pull-Up', 'Back', 'Bodyweight', 'bodyweight'],
  ['Chin-Up', 'Back', 'Bodyweight', 'bodyweight'],
  ['Assisted Pull-Up', 'Back', 'Machine'],
  ['Lat Pulldown', 'Back', 'Cable'],
  ['Close-Grip Lat Pulldown', 'Back', 'Cable'],
  ['Single-Arm Lat Pulldown', 'Back', 'Cable'],
  ['Seated Cable Row', 'Back', 'Cable'],
  ['Straight-Arm Pulldown', 'Back', 'Cable'],
  ['Chest-Supported Row', 'Back', 'Machine'],
  ['Seated Row Machine', 'Back', 'Machine'],
  ['Back Extension', 'Back', 'Bodyweight', 'bodyweight'],
  ['Barbell Shrug', 'Back', 'Barbell'],
  ['Dumbbell Shrug', 'Back', 'Dumbbell'],

  // Shoulders
  ['Overhead Press', 'Shoulders', 'Barbell'],
  ['Seated Dumbbell Shoulder Press', 'Shoulders', 'Dumbbell'],
  ['Arnold Press', 'Shoulders', 'Dumbbell'],
  ['Shoulder Press Machine', 'Shoulders', 'Machine'],
  ['Smith Machine Shoulder Press', 'Shoulders', 'Smith machine'],
  ['Lateral Raise', 'Shoulders', 'Dumbbell'],
  ['Cable Lateral Raise', 'Shoulders', 'Cable'],
  ['Lateral Raise Machine', 'Shoulders', 'Machine'],
  ['Front Raise', 'Shoulders', 'Dumbbell'],
  ['Rear Delt Fly', 'Shoulders', 'Dumbbell'],
  ['Reverse Pec Deck', 'Shoulders', 'Machine'],
  ['Face Pull', 'Shoulders', 'Cable'],
  ['Upright Row', 'Shoulders', 'Barbell'],

  // Biceps
  ['Barbell Curl', 'Biceps', 'Barbell'],
  ['EZ Bar Curl', 'Biceps', 'EZ bar'],
  ['Dumbbell Curl', 'Biceps', 'Dumbbell'],
  ['Hammer Curl', 'Biceps', 'Dumbbell'],
  ['Incline Dumbbell Curl', 'Biceps', 'Dumbbell'],
  ['Concentration Curl', 'Biceps', 'Dumbbell'],
  ['Preacher Curl', 'Biceps', 'EZ bar'],
  ['Preacher Curl Machine', 'Biceps', 'Machine'],
  ['Cable Curl', 'Biceps', 'Cable'],

  // Triceps
  ['Triceps Pushdown', 'Triceps', 'Cable'],
  ['Rope Pushdown', 'Triceps', 'Cable'],
  ['Overhead Cable Triceps Extension', 'Triceps', 'Cable'],
  ['Skull Crusher', 'Triceps', 'EZ bar'],
  ['Close-Grip Bench Press', 'Triceps', 'Barbell'],
  ['Overhead Dumbbell Extension', 'Triceps', 'Dumbbell'],
  ['Triceps Kickback', 'Triceps', 'Dumbbell'],
  ['Triceps Dip', 'Triceps', 'Bodyweight', 'bodyweight'],
  ['Triceps Dip Machine', 'Triceps', 'Machine'],

  // Forearms
  ['Wrist Curl', 'Forearms', 'Dumbbell'],
  ['Reverse Curl', 'Forearms', 'EZ bar'],
  ["Farmer's Carry", 'Forearms', 'Dumbbell'],

  // Quads
  ['Back Squat', 'Quads', 'Barbell'],
  ['Front Squat', 'Quads', 'Barbell'],
  ['Hack Squat', 'Quads', 'Machine'],
  ['Leg Press', 'Quads', 'Machine'],
  ['Leg Extension', 'Quads', 'Machine'],
  ['Smith Machine Squat', 'Quads', 'Smith machine'],
  ['Goblet Squat', 'Quads', 'Dumbbell'],
  ['Bulgarian Split Squat', 'Quads', 'Dumbbell'],
  ['Walking Lunge', 'Quads', 'Dumbbell'],
  ['Step-Up', 'Quads', 'Dumbbell'],

  // Hamstrings
  ['Romanian Deadlift', 'Hamstrings', 'Barbell'],
  ['Dumbbell Romanian Deadlift', 'Hamstrings', 'Dumbbell'],
  ['Stiff-Leg Deadlift', 'Hamstrings', 'Barbell'],
  ['Lying Leg Curl', 'Hamstrings', 'Machine'],
  ['Seated Leg Curl', 'Hamstrings', 'Machine'],
  ['Good Morning', 'Hamstrings', 'Barbell'],
  ['Nordic Curl', 'Hamstrings', 'Bodyweight', 'bodyweight'],

  // Glutes and adductors
  ['Hip Thrust', 'Glutes', 'Barbell'],
  ['Hip Thrust Machine', 'Glutes', 'Machine'],
  ['Glute Bridge', 'Glutes', 'Barbell'],
  ['Sumo Deadlift', 'Glutes', 'Barbell'],
  ['Cable Glute Kickback', 'Glutes', 'Cable'],
  ['Hip Abduction', 'Glutes', 'Machine'],
  ['Hip Adduction', 'Adductors', 'Machine'],

  // Calves
  ['Standing Calf Raise', 'Calves', 'Machine'],
  ['Seated Calf Raise', 'Calves', 'Machine'],
  ['Leg Press Calf Raise', 'Calves', 'Machine'],

  // Core
  ['Plank', 'Core', 'Bodyweight', 'time'],
  ['Side Plank', 'Core', 'Bodyweight', 'time'],
  ['Hanging Leg Raise', 'Core', 'Bodyweight', 'bodyweight'],
  ['Hanging Knee Raise', 'Core', 'Bodyweight', 'bodyweight'],
  ['Crunch', 'Core', 'Bodyweight', 'bodyweight'],
  ['Decline Crunch', 'Core', 'Bodyweight', 'bodyweight'],
  ['Cable Crunch', 'Core', 'Cable'],
  ['Ab Crunch Machine', 'Core', 'Machine'],
  ['Ab Wheel Rollout', 'Core', 'Other', 'bodyweight'],
  ['Russian Twist', 'Core', 'Bodyweight', 'bodyweight'],
  ['Pallof Press', 'Core', 'Cable'],

  // Full body
  ['Kettlebell Swing', 'Full body', 'Kettlebell'],
  ['Power Clean', 'Full body', 'Barbell'],
  ['Clean and Press', 'Full body', 'Barbell'],
  ['Thruster', 'Full body', 'Barbell'],

  // Cardio
  ['Treadmill', 'Cardio', 'Machine', 'cardio'],
  ['Rowing Machine', 'Cardio', 'Machine', 'cardio'],
  ['Stationary Bike', 'Cardio', 'Machine', 'cardio'],
  ['Cross Trainer', 'Cardio', 'Machine', 'cardio'],
  ['Stair Climber', 'Cardio', 'Machine', 'cardio'],
].map(([name, muscle, equipment, type]) => ({
  id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  name, muscle, equipment, type: type || 'weight', custom: false,
}));
