// Absence excuse requests: submit, review (lecturer for own courses, attendance office for all), approve -> convert absences.
import { date } from '../../kit/format.js';
import { fail, nextId, addAudit, findStudent, findSection, fullName, parseDay, dayStart, daysBetween, addDays } from './core.js';
import { sectionsOfStudent } from './calendar.js';
import { codeOf, isUnexcusedAbsence } from './codes.js';
import { excuseMessages, queueMessages, syncAlerts } from './notify.js';

export const EXCUSE_CATEGORIES = { ILLNESS: 'Illness', FAMILY: 'Family emergency', OFFICIAL: 'Official university activity', RELIGIOUS: 'Religious observance', OTHER: 'Other' };
/** The code an approved excuse converts absences to. */
export const EXCUSE_CODE = { ILLNESS: 'M', FAMILY: 'E', OFFICIAL: 'O', RELIGIOUS: 'E', OTHER: 'E' };
export const DOC_MAX_BYTES = 10 * 1024 * 1024;
export const MAX_RANGE_DAYS = 30;
export const BACKDATE_DAYS = 30;

export const findExcuse = (state, id) => state.excuses.find(e => e.id === Number(id)) || null;
export const excuseRef = e => `EXC-${String(e.id).padStart(4, '0')}`;

/** Meetings of the student's sections on the days of the range (not cancelled). */
export function affectedMeetings(state, sid, from, to) {
  const ids = sectionsOfStudent(state, sid).map(s => s.id);
  const end = addDays(dayStart(to), 1);
  return state.meetings.filter(m => ids.includes(m.sectionId) && !m.cancelled && m.start >= dayStart(from) && m.start < end).sort((a, b) => a.start - b.start);
}
export const affectedCourses = (state, e) => [...new Set(affectedMeetings(state, e.studentId, e.from, e.to).map(m => findSection(state, m.sectionId).course))];

/** values: { from, to (YYYY-MM-DD), category, description, docName, docSize } */
export function validateExcuse(state, sid, v, now, editingId = null) {
  const from = parseDay(v.from), to = parseDay(v.to);
  if (isNaN(from)) return fail('Enter the first day of the absence.', 'from');
  if (isNaN(to)) return fail('Enter the last day of the absence.', 'to');
  if (to < from) return fail('The last day cannot be before the first day.', 'to');
  if (daysBetween(from, to) + 1 > MAX_RANGE_DAYS) return fail(`One request covers at most ${MAX_RANGE_DAYS} days.`, 'to');
  if (daysBetween(from, now) > BACKDATE_DAYS) return fail(`Requests can be made up to ${BACKDATE_DAYS} days after the absence.`, 'from');
  if (daysBetween(now, from) > 60) return fail('Requests can be made at most 60 days ahead.', 'from');
  if (!EXCUSE_CATEGORIES[v.category]) return fail('Choose a reason.', 'category');
  const desc = String(v.description || '').trim();
  if (desc.length < 10) return fail('Describe the reason in at least 10 characters.', 'description');
  if (desc.length > 500) return fail('The description must be at most 500 characters.', 'description');
  let doc = null;
  if (v.docName) {
    const name = String(v.docName).trim();
    if (name.length > 120) return fail('The file name is too long.', 'doc');
    if (!/\.(pdf|jpe?g|png|docx?)$/i.test(name)) return fail('Use a PDF, JPG, PNG or Word file.', 'doc');
    const size = Number(v.docSize) || 0;
    if (size > DOC_MAX_BYTES) return fail('The file must be 10 MB or smaller.', 'doc');
    doc = { name, size };
  }
  if (!affectedMeetings(state, sid, from, to).length) return fail('You have no classes on those days.', 'from');
  const clash = state.excuses.find(e => e.id !== editingId && e.studentId === Number(sid) && ['PENDING', 'MORE_INFO', 'APPROVED'].includes(e.status) && e.from <= to && from <= e.to);
  if (clash) return fail(`These days overlap request ${excuseRef(clash)} (${date(clash.from)} to ${date(clash.to)}).`, 'from');
  return { ok: true, value: { from, to, category: v.category, description: desc, document: doc } };
}

export function submitExcuse(state, { studentId, values, now }) {
  const st = findStudent(state, studentId);
  if (!st) return fail('Student not found.');
  const r = validateExcuse(state, st.id, values, now);
  if (!r.ok) return r;
  const e = { id: nextId(state, 'excuse'), studentId: st.id, ...r.value, status: 'PENDING', submittedAt: now, decidedAt: null, decidedBy: null, decisionNote: '', history: [{ at: now, by: null, status: 'PENDING', note: 'Submitted' }] };
  state.excuses.push(e);
  return { ok: true, excuse: e };
}
/** Student answers a MORE_INFO request: updates the request and sends it back for review. */
export function respondExcuse(state, { id, studentId, values, now }) {
  const e = findExcuse(state, id);
  if (!e || e.studentId !== Number(studentId)) return fail('Request not found.');
  if (e.status !== 'MORE_INFO') return fail('Only requests waiting for more information can be updated.');
  const r = validateExcuse(state, e.studentId, values, now, e.id);
  if (!r.ok) return r;
  Object.assign(e, r.value, { status: 'PENDING' });
  e.history.push({ at: now, by: null, status: 'PENDING', note: 'Updated by the student' });
  return { ok: true, excuse: e };
}
export function withdrawExcuse(state, { id, studentId, now }) {
  const e = findExcuse(state, id);
  if (!e || e.studentId !== Number(studentId)) return fail('Request not found.');
  if (!['PENDING', 'MORE_INFO'].includes(e.status)) return fail('Only open requests can be withdrawn.');
  e.status = 'WITHDRAWN';
  e.history.push({ at: now, by: null, status: 'WITHDRAWN', note: 'Withdrawn by the student' });
  return { ok: true };
}

/** Lecturers decide requests whose classes are all in their own sections; the attendance office decides any. */
export function canDecide(state, user, e) {
  if (!user) return false;
  if (user.role === 'ADMINISTRATOR') return true;
  if (user.role !== 'LECTURER') return false;
  const ms = affectedMeetings(state, e.studentId, e.from, e.to);
  return ms.length > 0 && ms.every(m => findSection(state, m.sectionId).lecturerId === user.id);
}
/** Whether a lecturer sees the request at all (it touches one of their sections). */
export function canSeeExcuse(state, user, e) {
  if (user.role === 'ADMINISTRATOR') return true;
  if (user.role === 'STUDENT') return user.studentId === e.studentId;
  if (user.role !== 'LECTURER') return false;
  return affectedMeetings(state, e.studentId, e.from, e.to).some(m => findSection(state, m.sectionId).lecturerId === user.id);
}

/**
 * decision: APPROVED | REJECTED | MORE_INFO. Rejection and more-info need a note.
 * Approval converts unexcused absences (and unmarked self check-in gaps are left alone) on those days to the excuse code,
 * is audited, notifies the student, and re-checks eligibility. Registers taken later default to the excuse code.
 */
export function decideExcuse(state, { id, decision, note, user, now }) {
  const e = findExcuse(state, id);
  if (!e) return fail('Request not found.');
  if (!canDecide(state, user, e)) return fail(user && user.role === 'LECTURER' ? 'This request covers classes of other lecturers; the attendance office decides it.' : 'You cannot decide this request.');
  if (!['PENDING', 'MORE_INFO'].includes(e.status)) return fail(`This request is already ${e.status.toLowerCase()}.`);
  if (!['APPROVED', 'REJECTED', 'MORE_INFO'].includes(decision)) return fail('Choose a decision.', 'decision');
  const n = String(note || '').trim();
  if (decision !== 'APPROVED' && !n) return fail(decision === 'REJECTED' ? 'Give the reason for the rejection.' : 'Say what information is needed.', 'note');
  if (n.length > 300) return fail('The note must be at most 300 characters.', 'note');
  let converted = 0;
  if (decision === 'APPROVED') {
    const code = EXCUSE_CODE[e.category];
    affectedMeetings(state, e.studentId, e.from, e.to).forEach(m => {
      const k = m.marks[e.studentId];
      if (k && isUnexcusedAbsence(codeOf(state, k.c))) { m.marks[e.studentId] = { ...k, c: code, n: `Approved excuse ${excuseRef(e)}`, by: user.id, at: now, src: 'EXCUSE', was: k.c }; converted++; }
    });
  }
  e.status = decision; e.decisionNote = n;
  if (decision !== 'MORE_INFO') { e.decidedAt = now; e.decidedBy = user.id; }
  e.history.push({ at: now, by: user.id, status: decision, note: n || (decision === 'APPROVED' ? `Approved; ${converted} absences converted to ${EXCUSE_CODE[e.category]}` : '') });
  const st = findStudent(state, e.studentId);
  addAudit(state, user, decision === 'APPROVED' ? 'EXCUSE_APPROVED' : decision === 'REJECTED' ? 'EXCUSE_REJECTED' : 'EXCUSE_MORE_INFO', `${excuseRef(e)} · ${st.studentNo}`,
    `${fullName(st)}, ${date(e.from)}${e.to !== e.from ? ` to ${date(e.to)}` : ''}${decision === 'APPROVED' ? `: ${converted} absences converted to ${EXCUSE_CODE[e.category]}` : `: ${n}`}`, now);
  queueMessages(state, excuseMessages(state, st, e), now);
  syncAlerts(state, now);
  return { ok: true, excuse: e, converted };
}

/** Requests a user can review, oldest pending first. */
export function reviewQueue(state, user) {
  return state.excuses.filter(e => e.status !== 'WITHDRAWN' && canSeeExcuse(state, user, e));
}
export const pendingFor = (state, user) => reviewQueue(state, user).filter(e => e.status === 'PENDING');
