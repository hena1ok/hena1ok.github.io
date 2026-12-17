// Interventions and case notes per student, with follow-ups.
import { date } from '../../kit/format.js';
import { fail, nextId, addAudit, findStudent, parseDay, dayStart, addDays } from './core.js';
import { studentsOfLecturer } from './calendar.js';

export const INTERVENTION_TYPES = { EMAIL: 'Email', PHONE: 'Phone call', MEETING: 'Meeting', LETTER: 'Warning letter', REFERRAL: 'Referral to counselling' };

export function canManageStudent(state, user, sid) {
  if (!user) return false;
  if (user.role === 'ADMINISTRATOR') return true;
  return user.role === 'LECTURER' && studentsOfLecturer(state, user.id).includes(Number(sid));
}

export function validateIntervention(v, now) {
  if (!INTERVENTION_TYPES[v.type]) return fail('Choose a type.', 'type');
  const note = String(v.note || '').trim();
  if (note.length < 3) return fail('Write a short note.', 'note');
  if (note.length > 500) return fail('At most 500 characters.', 'note');
  let followUp = null;
  if (v.followUp) {
    followUp = parseDay(v.followUp);
    if (isNaN(followUp)) return fail('Enter a valid date.', 'followUp');
    if (followUp < dayStart(now)) return fail('The follow-up date cannot be in the past.', 'followUp');
    if (followUp > addDays(now, 120)) return fail('Choose a date within 120 days.', 'followUp');
  }
  const outcome = String(v.outcome || '').trim();
  if (outcome.length > 300) return fail('At most 300 characters.', 'outcome');
  return { ok: true, value: { type: v.type, note, followUp, outcome } };
}

export function addIntervention(state, { studentId, values, user, now }) {
  const s = findStudent(state, studentId);
  if (!s) return fail('Student not found.');
  if (!canManageStudent(state, user, s.id)) return fail('You can only record interventions for your own students.');
  const r = validateIntervention(values, now);
  if (!r.ok) return r;
  const i = { id: nextId(state, 'intervention'), studentId: s.id, at: now, ...r.value, by: user.id, byName: user.name, doneAt: r.value.followUp ? null : now };
  state.interventions.push(i);
  addAudit(state, user, 'INTERVENTION_RECORDED', s.studentNo, `${INTERVENTION_TYPES[i.type]}${i.followUp ? `, follow up ${date(i.followUp)}` : ''}`, now);
  return { ok: true, intervention: i };
}
export function completeFollowUp(state, { id, outcome, user, now }) {
  const i = state.interventions.find(x => x.id === Number(id));
  if (!i) return fail('Intervention not found.');
  if (!canManageStudent(state, user, i.studentId)) return fail('You can only update your own students.');
  if (i.doneAt) return fail('This follow-up is already done.');
  const o = String(outcome || '').trim();
  if (o.length < 3) return fail('Record the outcome.', 'outcome');
  if (o.length > 300) return fail('At most 300 characters.', 'outcome');
  i.outcome = o; i.doneAt = now; i.doneBy = user.id;
  return { ok: true };
}
/** Open follow-ups due by the end of today (overdue first). */
export const followUpsDue = (state, now, studentIds = null) => state.interventions
  .filter(i => !i.doneAt && i.followUp != null && i.followUp < addDays(dayStart(now), 1) && (!studentIds || studentIds.includes(i.studentId)))
  .sort((a, b) => a.followUp - b.followUp);
export const lastContact = (state, sid) => state.interventions.filter(i => i.studentId === Number(sid)).sort((a, b) => b.at - a.at)[0] || null;
