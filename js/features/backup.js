/* Backups and exports: JSON backup and restore, sets as CSV, body measurements as CSV. */

import { APP_VERSION } from '../config.js';
import { S, upgrade, replaceState, save, account } from '../core/store.js';
import { actions } from '../core/registry.js';
import { render, go } from '../core/router.js';
import { num, plural, round1, fmtTime, e1rm, fileStamp, toCsv } from '../core/utils.js';
import { getEx, byOldest, setLabels } from '../core/workouts.js';
import { $, toast } from '../ui/dom.js';
import { ask, info } from '../ui/sheets.js';
import { bodyCsv } from './body.js';

/** Save a file. On phones this opens the share sheet (so you can pick Files / iCloud Drive); elsewhere it downloads. */
function download(name, text, mime) {
  const blob = new Blob([text], { type: mime }), file = new File([blob], name, { type: mime });
  if (/iPhone|iPad|Android/i.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: name }).catch(() => { /* share cancelled */ });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/** Every logged set, one row each, for Excel or Google Sheets. */
function setsCsv() {
  const rows = [['date', 'time', 'workout', 'exercise', 'muscle', 'equipment', 'set', 'set_type', 'kg_or_km', 'reps_sec_or_min', 'est_1rm', 'workout_notes', 'exercise_notes']];
  for (const w of byOldest()) for (const x of w.exercises) {
    const ex = getEx(x.exerciseId), labels = setLabels(x.sets);
    x.sets.forEach((s, j) => rows.push([
      new Date(w.start).toISOString().slice(0, 10), fmtTime(w.start), w.name, ex.name, ex.muscle, ex.equipment,
      labels[j], s.type, num(s.kg), num(s.reps), ex.type === 'weight' ? round1(e1rm(s.kg, s.reps)) : '', w.notes || '', x.notes || '',
    ]));
  }
  return toCsv(rows);
}

/** Restore from a backup file chosen in the hidden file input (#importFile). */
export function restoreFromFile(event) {
  const input = event.target, file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const d = JSON.parse(String(reader.result));
      if (!d || !Array.isArray(d.workouts) || !Array.isArray(d.exercises)) throw new Error('This file is not an IronLog backup.');
      const msg = `It has ${plural(d.workouts.length, 'workout')} and ${plural((d.routines || []).length, 'routine')}. It replaces ALL data in your account (${account().email}) on every device you use. This cannot be undone, so export a backup first if unsure.`;
      if (!(await ask('Restore this backup?', msg, 'Replace my data', true))) { input.value = ''; return; }
      replaceState(upgrade(d));
      toast('Backup restored');
      go('#/history');
    } catch (err) { info('Import failed', err.message); }
    input.value = '';
  };
  reader.readAsText(file);
}

Object.assign(actions, {
  exportJson: () => {
    S.settings.lastBackup = Date.now(); save(true);
    const backup = { ...S, active: null, exportedAt: new Date().toISOString(), appVersion: APP_VERSION };
    download(`ironlog-backup-${fileStamp()}.json`, JSON.stringify(backup, null, 1), 'application/json');
    render();
  },
  importJson: () => $('#importFile').click(),
  exportCsv: () => download(`ironlog-sets-${fileStamp()}.csv`, setsCsv(), 'text/csv'),
  exportBodyCsv: () => download(`ironlog-body-${fileStamp()}.csv`, bodyCsv(), 'text/csv'),
});
