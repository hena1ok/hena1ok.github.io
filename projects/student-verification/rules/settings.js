// Settings: term dates and holidays, attendance thresholds, tiers, register lock, exam check-in window. Every rule reads these.
import { isoDay, date } from '../../kit/format.js';
import { fail, addAudit, parseDay, daysBetween, DAY } from './core.js';
import { DEFAULT_TEMPLATES } from './notify.js';

export const DEFAULT_SETTINGS = Object.freeze({
  termName: 'Semester 1',
  minAttendancePct: 85,     // minimum class attendance to sit the exam (a configurable rule, common in universities)
  atRiskMargin: 5,          // within this many points of the minimum = at risk
  tier2Pct: 90,             // Tier 2 (early) below this overall rate...
  tier3Pct: 80,             // ...Tier 3 (intensive) below this
  tier2Recent: 3,           // or this many unexcused absences in the last 14 days
  tier2Consecutive: 2,      // or this many consecutive unexcused absences in a course
  tier3Unexcused: 6,        // or this many unexcused absences in the term
  lockHours: 48,            // registers can be edited by the lecturer until this long after the meeting
  lateThresholdMin: 10,     // self check-in after start + this counts as late
  examEarlyMin: 30,         // exam check-in opens this long before the start
  examLateMin: 15           // after start + this an exam arrival is LATE
});

const NUM_FIELDS = [
  ['minAttendancePct', 'Minimum attendance', 50, 100],
  ['atRiskMargin', 'At-risk margin', 0, 20],
  ['tier2Pct', 'Tier 2 threshold', 50, 100],
  ['tier3Pct', 'Tier 3 threshold', 30, 99],
  ['tier2Recent', 'Unexcused absences in 14 days', 1, 20],
  ['tier2Consecutive', 'Consecutive absences', 1, 10],
  ['tier3Unexcused', 'Unexcused absences in the term', 1, 40],
  ['lockHours', 'Register lock', 0, 336],
  ['lateThresholdMin', 'Late threshold', 1, 60],
  ['examEarlyMin', 'Exam check-in opens', 0, 120],
  ['examLateMin', 'Exam late after', 0, 120]
];

/** Validates the rules form. Values may be strings or numbers; returns { ok, value } with numbers. */
export function validateRules(v) {
  const out = {};
  for (const [k, labelText, min, max] of NUM_FIELDS) {
    const n = Number(v[k]);
    if (v[k] === '' || v[k] == null || !Number.isFinite(n)) return fail(`Enter the ${labelText.toLowerCase()}.`, k);
    if (!Number.isInteger(n)) return fail('Use a whole number.', k);
    if (n < min || n > max) return fail(`Must be between ${min} and ${max}.`, k);
    out[k] = n;
  }
  if (out.tier3Pct >= out.tier2Pct) return fail('The Tier 3 threshold must be below the Tier 2 threshold.', 'tier3Pct');
  if (out.tier3Unexcused <= out.tier2Recent) return fail('The Tier 3 absence count must be higher than the Tier 2 count.', 'tier3Unexcused');
  if (out.minAttendancePct + out.atRiskMargin > 100) return fail('Minimum plus margin cannot exceed 100.', 'atRiskMargin');
  return { ok: true, value: out };
}

export function saveRules(state, v, user, now) {
  const r = validateRules(v);
  if (!r.ok) return r;
  const changed = Object.keys(r.value).filter(k => state.settings[k] !== r.value[k]);
  if (!changed.length) return { ok: true, unchanged: true };
  const detail = changed.map(k => `${k} ${state.settings[k]} → ${r.value[k]}`).join(', ');
  Object.assign(state.settings, r.value);
  addAudit(state, user, 'SETTINGS_UPDATED', 'Attendance rules', detail, now);
  return { ok: true, changed };
}

/** Term dates: 6 to 26 weeks, and every recorded register must stay inside the term. */
export function validateTerm(state, v) {
  const name = String(v.termName || '').trim();
  if (!name) return fail('Enter the term name.', 'termName');
  if (name.length > 40) return fail('At most 40 characters.', 'termName');
  const start = parseDay(v.termStart), end = parseDay(v.termEnd);
  if (isNaN(start)) return fail('Enter a valid start date.', 'termStart');
  if (isNaN(end)) return fail('Enter a valid end date.', 'termEnd');
  if (end <= start) return fail('The term must end after it starts.', 'termEnd');
  const days = daysBetween(start, end);
  if (days < 41 || days > 182) return fail('A term lasts between 6 and 26 weeks.', 'termEnd');
  const taken = state.meetings.filter(m => m.takenAt || Object.keys(m.marks || {}).length);
  if (taken.length) {
    const first = Math.min(...taken.map(m => m.start)), last = Math.max(...taken.map(m => m.start));
    if (start > first) return fail(`Registers are recorded from ${date(first)}; the term cannot start later.`, 'termStart');
    if (end + DAY <= last) return fail(`Registers are recorded until ${date(last)}; the term cannot end earlier.`, 'termEnd');
  }
  return { ok: true, value: { termName: name, termStart: start, termEnd: end } };
}

export function validateHoliday(state, v) {
  const d = parseDay(v.date);
  if (isNaN(d)) return fail('Enter a valid date.', 'date');
  const name = String(v.name || '').trim();
  if (!name) return fail('Enter a name.', 'name');
  if (name.length > 60) return fail('At most 60 characters.', 'name');
  const s = state.settings;
  if (d < s.termStart || d > s.termEnd) return fail(`Choose a date in the term (${date(s.termStart)} to ${date(s.termEnd)}).`, 'date');
  if (s.holidays.some(x => isoDay(x.date) === isoDay(d))) return fail('That date is already a holiday.', 'date');
  return { ok: true, value: { date: d, name } };
}

export const isHoliday = (settings, t) => settings.holidays.some(x => isoDay(x.date) === isoDay(t));

/** Every exam-window reader goes through this so the settings apply. */
export const examWindow = settings => ({ earlyMin: settings?.examEarlyMin ?? DEFAULT_SETTINGS.examEarlyMin, lateMin: settings?.examLateMin ?? DEFAULT_SETTINGS.examLateMin });

export function defaultSettings(termStart, termEnd, holidays) {
  return { ...DEFAULT_SETTINGS, termStart, termEnd, holidays, templates: JSON.parse(JSON.stringify(DEFAULT_TEMPLATES)) };
}
