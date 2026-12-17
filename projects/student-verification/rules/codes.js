// Attendance codes: where the student was (category) kept apart from whether it is excused, and whether it counts as attended.
import { fail, addAudit } from './core.js';

export const CATEGORIES = ['PRESENT', 'LATE', 'ABSENT'];
export const CODE_TONES = [['ok', 'Green'], ['warn', 'Amber'], ['bad', 'Red'], ['info', 'Blue'], ['', 'Grey']];
/** Codes the rules rely on (self check-in, excuse conversion): their code and category cannot change and they stay active. */
export const SYSTEM_CODES = ['P', 'L', 'A', 'E', 'M', 'O'];

export const DEFAULT_CODES = [
  { code: 'P', label: 'Present', category: 'PRESENT', excused: false, countsPresent: true, tone: 'ok', active: true },
  { code: 'L', label: 'Late', category: 'LATE', excused: false, countsPresent: true, tone: 'warn', active: true },
  { code: 'LX', label: 'Late, excused', category: 'LATE', excused: true, countsPresent: true, tone: 'info', active: true },
  { code: 'A', label: 'Absent, unexcused', category: 'ABSENT', excused: false, countsPresent: false, tone: 'bad', active: true },
  { code: 'E', label: 'Excused absence', category: 'ABSENT', excused: true, countsPresent: false, tone: 'info', active: true },
  { code: 'M', label: 'Medical', category: 'ABSENT', excused: true, countsPresent: false, tone: 'info', active: true },
  { code: 'O', label: 'Official university activity', category: 'ABSENT', excused: true, countsPresent: true, tone: 'info', active: true }
];

export const codeOf = (state, code) => state.codes.find(c => c.code === code) || null;
export const activeCodes = state => state.codes.filter(c => c.active);

/**
 * How a code counts in the percentage:
 *   ATTENDED  - counts present (in the numerator and the denominator)
 *   EXCLUDED  - excused and not counted present: left out of the denominator
 *   MISSED    - an unexcused absence: in the denominator only
 */
export function classify(def) {
  if (!def) return null;
  if (def.countsPresent) return 'ATTENDED';
  if (def.excused) return 'EXCLUDED';
  return 'MISSED';
}
/** An unexcused absence (what absence alerts and the tier rules look at). */
export const isUnexcusedAbsence = def => !!def && def.category === 'ABSENT' && !def.excused;

export function codeInUse(state, code) {
  return state.meetings.some(m => Object.values(m.marks || {}).some(k => k.c === code));
}

export function validateCodeDef(state, v, editing = null) {
  const code = String(v.code || '').trim().toUpperCase();
  if (!code) return fail('Enter a short code.', 'code');
  if (!/^[A-Z]{1,3}$/.test(code)) return fail('Use 1 to 3 letters.', 'code');
  if (state.codes.some(c => c.code === code && c.code !== editing)) return fail('That code already exists.', 'code');
  const label = String(v.label || '').trim();
  if (!label) return fail('Enter a label.', 'label');
  if (label.length > 40) return fail('The label must be at most 40 characters.', 'label');
  if (!CATEGORIES.includes(v.category)) return fail('Choose a category.', 'category');
  if (!CODE_TONES.some(([t]) => t === (v.tone || ''))) return fail('Choose a colour.', 'tone');
  if (v.category === 'PRESENT' && !v.countsPresent) return fail('A present code must count as present.', 'countsPresent');
  if (editing) {
    const old = codeOf(state, editing);
    if (!old) return fail('Code not found.');
    if (SYSTEM_CODES.includes(editing) && (code !== editing || v.category !== old.category)) return fail('This code is used by the attendance rules: its code and category cannot change.', code !== editing ? 'code' : 'category');
    if (code !== editing && codeInUse(state, editing)) return fail('This code is used in registers, so it cannot be renamed.', 'code');
  }
  return { ok: true, value: { code, label, category: v.category, excused: !!v.excused, countsPresent: !!v.countsPresent, tone: v.tone || '' } };
}

export function saveCode(state, v, editing, user, now) {
  const r = validateCodeDef(state, v, editing);
  if (!r.ok) return r;
  if (editing) {
    const c = codeOf(state, editing);
    Object.assign(c, r.value);
    addAudit(state, user, 'CODE_UPDATED', c.code, `${c.label} · ${c.category.toLowerCase()}${c.excused ? ', excused' : ''}${c.countsPresent ? ', counts present' : ''}`, now);
    return { ok: true, code: c };
  }
  const c = { ...r.value, active: true };
  state.codes.push(c);
  addAudit(state, user, 'CODE_ADDED', c.code, `${c.label} · ${c.category.toLowerCase()}`, now);
  return { ok: true, code: c };
}

export function setCodeActive(state, code, active, user, now) {
  const c = codeOf(state, code);
  if (!c) return fail('Code not found.');
  if (!active && SYSTEM_CODES.includes(code)) return fail(`${code} is used by the attendance rules and cannot be deactivated.`);
  if (c.active === !!active) return fail(`The code is already ${active ? 'active' : 'inactive'}.`);
  c.active = !!active;
  addAudit(state, user, active ? 'CODE_ACTIVATED' : 'CODE_DEACTIVATED', code, c.label, now);
  return { ok: true, code: c };
}

export function deleteCode(state, code, user, now) {
  const c = codeOf(state, code);
  if (!c) return fail('Code not found.');
  if (SYSTEM_CODES.includes(code)) return fail(`${code} is used by the attendance rules and cannot be deleted.`);
  if (codeInUse(state, code)) return fail(`${code} is used in registers. Deactivate it instead so past registers keep their meaning.`);
  state.codes = state.codes.filter(x => x.code !== code);
  addAudit(state, user, 'CODE_DELETED', code, c.label, now);
  return { ok: true };
}
