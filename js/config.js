/* App-wide constants. Change values here, not in the screens that use them. */

export const APP_VERSION = '1.2.0';

/* localStorage key for all saved data. Never change it: existing data on phones is stored under this name. */
export const STORAGE_KEY = 'ironlog.v1';

/* How each kind of exercise is logged. a = first input column, b = second input column. */
export const TYPES = {
  weight: { a: 'kg', b: 'Reps', label: 'Weight & reps' },
  bodyweight: { a: '+kg', b: 'Reps', label: 'Bodyweight reps (+ optional weight)' },
  time: { a: '+kg', b: 'Sec', label: 'Duration (seconds)' },
  cardio: { a: 'km', b: 'Min', label: 'Distance & time' },
};

export const MUSCLES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Quads', 'Hamstrings', 'Glutes', 'Adductors', 'Calves', 'Core', 'Full body', 'Cardio'];
export const EQUIPMENT = ['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Smith machine', 'EZ bar', 'Kettlebell', 'Bodyweight', 'Band', 'Other'];
export const SET_TYPES = [['normal', 'Normal set'], ['warmup', 'Warm-up'], ['drop', 'Drop set'], ['failure', 'Failure']];

export const DEFAULT_REST_SECONDS = 90;
export const DEFAULT_WEEKLY_GOAL = 3;
export const REST_OPTIONS = [0, 30, 45, 60, 90, 120, 150, 180, 240, 300];
export const DAY_MS = 864e5;

/* Body measurements: [key, label, unit, group]. The key is what is saved, so never rename one. */
export const BODY_FIELDS = [
  ['weight', 'Body weight', 'kg', 'General'], ['bodyFat', 'Body fat', '%', 'General'],
  ['neck', 'Neck', 'cm', 'Upper body'], ['shoulders', 'Shoulders', 'cm', 'Upper body'], ['chest', 'Chest', 'cm', 'Upper body'],
  ['waist', 'Waist', 'cm', 'Upper body'], ['hips', 'Hips', 'cm', 'Upper body'],
  ['armL', 'Left arm (biceps)', 'cm', 'Arms'], ['armR', 'Right arm (biceps)', 'cm', 'Arms'],
  ['forearmL', 'Left forearm', 'cm', 'Arms'], ['forearmR', 'Right forearm', 'cm', 'Arms'],
  ['thighL', 'Left thigh', 'cm', 'Legs'], ['thighR', 'Right thigh', 'cm', 'Legs'],
  ['calfL', 'Left calf', 'cm', 'Legs'], ['calfR', 'Right calf', 'cm', 'Legs'],
];
