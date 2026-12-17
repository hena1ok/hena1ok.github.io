// Exam eligibility from class attendance, and administrator waivers.
import { fail, nextId, addAudit, findStudent, findCourse, fullName } from './core.js';
import { standing } from './attendance.js';

export const findWaiver = (state, sid, course) => state.waivers.find(w => w.studentId === Number(sid) && w.course === course) || null;

/** Eligible unless the course standing is BARRED with no waiver on file. */
export function examEligibility(state, sid, course, now) {
  const st = standing(state, sid, course, now);
  const waiver = findWaiver(state, sid, course);
  if (st.status !== 'BARRED') return { eligible: true, standing: st, waiver, reason: null };
  if (waiver) return { eligible: true, standing: st, waiver, reason: `Below the ${st.min}% minimum; admitted on a waiver.` };
  return { eligible: false, standing: st, waiver: null, reason: `Class attendance in ${course} is ${(st.pct * 100).toFixed(1)}%, below the ${st.min}% minimum, and there is no waiver.` };
}

export function grantWaiver(state, { studentId, course, reason, user, now }) {
  if (!user || user.role !== 'ADMINISTRATOR') return fail('Only the attendance office can grant waivers.');
  const s = findStudent(state, studentId);
  if (!s) return fail('Student not found.');
  if (!findCourse(state, course)) return fail('Choose a course.', 'course');
  const st = standing(state, s.id, course, now);
  if (st.status !== 'BARRED') return fail(`${fullName(s)} meets the minimum in ${course}; no waiver is needed.`, 'course');
  if (findWaiver(state, s.id, course)) return fail('A waiver is already on file for this course.', 'course');
  const r = String(reason || '').trim();
  if (r.length < 5) return fail('Give the reason for the waiver.', 'reason');
  if (r.length > 200) return fail('At most 200 characters.', 'reason');
  const w = { id: nextId(state, 'waiver'), studentId: s.id, course, reason: r, by: user.id, byName: user.name, at: now };
  state.waivers.push(w);
  addAudit(state, user, 'WAIVER_GRANTED', `${s.studentNo} · ${course}`, `${(st.pct * 100).toFixed(1)}% attendance: ${r}`, now);
  return { ok: true, waiver: w };
}
export function revokeWaiver(state, { id, user, now }) {
  const w = state.waivers.find(x => x.id === Number(id));
  if (!w) return fail('Waiver not found.');
  if (!user || user.role !== 'ADMINISTRATOR') return fail('Only the attendance office can revoke waivers.');
  state.waivers = state.waivers.filter(x => x !== w);
  addAudit(state, user, 'WAIVER_REVOKED', `${findStudent(state, w.studentId)?.studentNo} · ${w.course}`, w.reason, now);
  return { ok: true };
}
