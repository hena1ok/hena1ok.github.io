// Shared pieces for every rules module: ids, lookups, dates, sign-in, audit, migration and re-anchoring.
// Pure: no DOM. Validation failures are { ok: false, error, field }.
import { isoDay } from '../../kit/format.js';

export const MIN = 6e4, HOUR = 36e5, DAY = 864e5;
export const SAMPLE_PASSWORD = 'sample1234';
export const ROLE_LABEL = { ADMINISTRATOR: 'Administrator', LECTURER: 'Lecturer', INVIGILATOR: 'Invigilator', STUDENT: 'Student' };
export const STUDENT_STATUSES = ['ACTIVE', 'SUSPENDED', 'INACTIVE'];

export const fail = (error, field = null) => ({ ok: false, error, field });
export const round = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;
export const clamp01 = n => Math.max(0, Math.min(1, Number(n) || 0));
export const text = (v, max) => { const t = String(v ?? '').trim(); return max ? t.slice(0, max + 1) : t; };

/** Incrementing ids per counter, stored in state.__ids (same scheme as the kit store's nextId). */
export function nextId(state, name) {
  const ids = state.__ids || (state.__ids = {});
  if (!ids[name]) ids[name] = 1;
  return ids[name]++;
}

export const fullName = s => s ? `${s.first} ${s.last}` : 'Unknown student';
export const findStudent = (state, id) => state.students.find(s => s.id === Number(id)) || null;
export const findUser = (state, id) => state.users.find(u => u.id === Number(id)) || null;
export const findCourse = (state, code) => state.courses.find(c => c.code === code) || null;
export const findSection = (state, id) => state.sections.find(s => s.id === Number(id)) || null;
export const findMeeting = (state, id) => state.meetings.find(m => m.id === Number(id)) || null;
export const findSession = (state, id) => state.sessions.find(s => s.id === Number(id)) || null;
export const userName = (state, id) => findUser(state, id)?.name || 'System';
/** The student record behind a STUDENT user, else null. */
export const studentOf = (state, user) => user && user.role === 'STUDENT' ? findStudent(state, user.studentId) : null;

// ---------- Dates (local time) ----------
export const sameDay = (a, b) => isoDay(a) === isoDay(b);
export const dayStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** Adds whole calendar days (safe across daylight-saving changes). */
export const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
/** Monday 00:00 of the week containing t. */
export const weekStart = t => { const d = new Date(dayStart(t)); const dow = (d.getDay() + 6) % 7; return addDays(d.getTime(), -dow); };
export const daysBetween = (a, b) => Math.round((dayStart(b) - dayStart(a)) / DAY);
/** "2026-12-14" -> local midnight timestamp, or NaN. */
export function parseDay(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return NaN;
  const t = new Date(`${s}T00:00:00`).getTime();
  return isoDay(t) === s ? t : NaN;
}
/** "2026-12-14" + "09:30" -> local timestamp, or NaN. */
export function parseLocal(day, hm) {
  if (!/^\d{2}:\d{2}$/.test(hm || '')) return NaN;
  const d = parseDay(day);
  if (isNaN(d)) return NaN;
  const [H, M] = hm.split(':').map(Number);
  if (H > 23 || M > 59) return NaN;
  return new Date(`${day}T${hm}:00`).getTime();
}
/** "09:30" -> minutes after midnight, or NaN. */
export const hmToMin = hm => { if (!/^\d{2}:\d{2}$/.test(hm || '')) return NaN; const [H, M] = hm.split(':').map(Number); return H > 23 || M > 59 ? NaN : H * 60 + M; };

// ---------- Sign-in ----------
export function authenticate(state, username, password) {
  const u = state.users.find(x => x.username.toLowerCase() === String(username || '').trim().toLowerCase());
  if (!u || password !== SAMPLE_PASSWORD) return fail('Wrong username or password.', 'password');
  if (u.active === false) return fail('This account is disabled.', 'username');
  return { ok: true, user: u };
}

// ---------- Audit ----------
export function addAudit(state, user, action, target, detail, now) {
  const e = { id: nextId(state, 'audit'), at: now, actorId: user ? user.id : null, actorName: user ? user.name : 'System', role: user ? user.role : 'SYSTEM', action, target, detail };
  state.audit.push(e);
  return e;
}

// ---------- Migration ----------
/** Earlier builds called lecturers FACULTY. Renames the role everywhere it is stored; returns how many entries changed. */
export function migrateRoles(state) {
  let n = 0;
  (state.users || []).forEach(u => { if (u.role === 'FACULTY') { u.role = 'LECTURER'; n++; } });
  (state.audit || []).forEach(a => { if (a.role === 'FACULTY') { a.role = 'LECTURER'; n++; } });
  (state.courses || []).forEach(c => { if (c.facultyId != null && c.lecturerId == null) { c.lecturerId = c.facultyId; delete c.facultyId; n++; } });
  return n;
}

// ---------- Keep the sample data around "now" ----------
const shiftKeys = (o, keys, fn) => { if (o) keys.forEach(k => { if (typeof o[k] === 'number') o[k] = fn(o[k]); }); };
/**
 * Exam-day data (sessions, check-ins, attempts, incidents, audit) moves by the exact time since the data was anchored,
 * so in-progress exams stay in progress. Term data (timetable meetings, registers, excuses, outbox...) moves by whole
 * weeks only, so every meeting stays on its timetable weekday. Returns { delta, weeks }.
 */
export function reanchor(state, now) {
  const delta = now - (state.anchor || now);
  let weeks = 0;
  if (delta >= MIN) {
    const exact = t => t + delta;
    state.sessions.forEach(s => shiftKeys(s, ['start', 'end', 'cancelledAt'], exact));
    state.records.forEach(r => { shiftKeys(r, ['time'], exact); shiftKeys(r.override, ['at'], exact); shiftKeys(r.manual, ['at'], exact); });
    state.attempts.forEach(a => shiftKeys(a, ['time'], exact));
    (state.incidents || []).forEach(i => shiftKeys(i, ['at'], exact));
    state.audit.forEach(a => shiftKeys(a, ['at'], exact));
    state.students.forEach(s => { shiftKeys(s, ['registeredAt'], exact); shiftKeys(s.template, ['at', 'consentAt'], exact); });
    (state.waivers || []).forEach(w => shiftKeys(w, ['at'], exact));
    state.anchor = now;
  }
  if (state.calAnchor) {
    weeks = Math.floor(daysBetween(state.calAnchor, now) / 7);
    if (weeks > 0) {
      const wk = t => addDays(t, weeks * 7);
      shiftKeys(state.settings, ['termStart', 'termEnd'], wk);
      (state.settings.holidays || []).forEach(h => shiftKeys(h, ['date'], wk));
      state.meetings.forEach(m => {
        shiftKeys(m, ['start', 'end', 'takenAt', 'editedAt'], wk);
        shiftKeys(m.checkin, ['openedAt', 'closesAt'], wk);
        Object.values(m.marks || {}).forEach(k => shiftKeys(k, ['at'], wk));
      });
      (state.excuses || []).forEach(e => { shiftKeys(e, ['from', 'to', 'submittedAt', 'decidedAt'], wk); (e.history || []).forEach(x => shiftKeys(x, ['at'], wk)); });
      (state.interventions || []).forEach(i => shiftKeys(i, ['at', 'followUp', 'doneAt'], wk));
      (state.outbox || []).forEach(o => shiftKeys(o, ['at'], wk));
      state.calAnchor = wk(state.calAnchor);
    }
  }
  return { delta: delta >= MIN ? delta : 0, weeks };
}
