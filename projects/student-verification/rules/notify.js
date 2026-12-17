// Notifications (simulated): rules produce messages, which are written to an outbox and the student's in-app list.
// Nothing is sent anywhere.
import { date } from '../../kit/format.js';
import { fail, nextId, addAudit, findSection, findCourse, fullName } from './core.js';
import { sectionCode } from './calendar.js';
import { studentStandings } from './attendance.js';
import { studentTier, TIER_LABEL } from './tiers.js';

export const NOTIFY_RULES = { ABSENCE: 'Absence alert', TIER: 'Tier change', EXCUSE: 'Excuse decision', BARRED: 'Barred warning' };
export const CHANNELS = { IN_APP: 'In-app', EMAIL: 'Email (simulated)', SMS: 'SMS (simulated)' };
export const PLACEHOLDERS = ['name', 'course', 'date', 'detail'];

export const DEFAULT_TEMPLATES = {
  ABSENCE: { subject: 'Absence recorded: {course}', body: 'Dear {name}, you were marked absent from {course} on {date}. If you had a reason, submit an excuse request in the student portal within 30 days.' },
  TIER: { subject: 'Your attendance needs attention', body: 'Dear {name}, your attendance is now {detail}. Please contact the attendance office or your lecturer to talk about support.' },
  EXCUSE: { subject: 'Excuse request {detail}', body: 'Dear {name}, your excuse request for {date} was {detail}. See the student portal for details.' },
  BARRED: { subject: 'Below the attendance minimum: {course}', body: 'Dear {name}, your attendance in {course} is {detail}, below the minimum required to sit the exam. Contact the attendance office about a waiver or attend all remaining classes.' }
};

/** Replaces {name} {course} {date} {detail}; unknown placeholders are left as typed. */
export const fillTemplate = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (all, k) => (k in vars ? String(vars[k]) : all));

export function validateTemplate(v) {
  const subject = String(v.subject || '').trim(), body = String(v.body || '').trim();
  if (!subject) return fail('Enter a subject.', 'subject');
  if (subject.length > 120) return fail('At most 120 characters.', 'subject');
  if (!body) return fail('Enter the message.', 'body');
  if (body.length > 600) return fail('At most 600 characters.', 'body');
  for (const [field, s] of [['subject', subject], ['body', body]]) {
    const bad = [...s.matchAll(/\{(\w*)\}/g)].map(m => m[1]).find(k => !PLACEHOLDERS.includes(k));
    if (bad != null) return fail(`Unknown placeholder {${bad}}. Use ${PLACEHOLDERS.map(p => `{${p}}`).join(' ')}.`, field);
  }
  return { ok: true, value: { subject, body } };
}
export function saveTemplate(state, rule, v, user, now) {
  if (!NOTIFY_RULES[rule]) return fail('Unknown notification.');
  const r = validateTemplate(v);
  if (!r.ok) return r;
  state.settings.templates[rule] = r.value;
  addAudit(state, user, 'TEMPLATE_UPDATED', NOTIFY_RULES[rule], r.value.subject, now);
  return { ok: true };
}

/** Builds the message set for one event: student in-app + email, and the guardian's email if the student opted in. */
function build(state, rule, student, vars) {
  const t = state.settings.templates[rule] || DEFAULT_TEMPLATES[rule];
  const v = { name: student.first, ...vars };
  const subject = fillTemplate(t.subject, v), body = fillTemplate(t.body, v);
  const out = [
    { rule, studentId: student.id, recipient: 'STUDENT', channel: 'IN_APP', to: fullName(student), subject, body },
    { rule, studentId: student.id, recipient: 'STUDENT', channel: 'EMAIL', to: student.email, subject, body }
  ];
  const g = student.guardian;
  if (g && g.optIn && rule !== 'EXCUSE') {
    const gv = { ...v, name: g.name };
    out.push({ rule, studentId: student.id, recipient: 'GUARDIAN', channel: 'EMAIL', to: g.email, subject: fillTemplate(t.subject, gv), body: `${fillTemplate(t.body, gv)} (About: ${fullName(student)})` });
  }
  return out;
}
export function absenceMessages(state, student, meeting) {
  const sec = findSection(state, meeting.sectionId);
  return build(state, 'ABSENCE', student, { course: `${sectionCode(sec)} ${findCourse(state, sec.course)?.name || ''}`.trim(), date: date(meeting.start), detail: 'absent' });
}
export function excuseMessages(state, student, e) {
  const word = { APPROVED: 'approved', REJECTED: 'rejected', MORE_INFO: 'returned for more information' }[e.status] || e.status.toLowerCase();
  return build(state, 'EXCUSE', student, { course: '', date: e.from === e.to ? date(e.from) : `${date(e.from)} to ${date(e.to)}`, detail: word + (e.decisionNote ? ` (${e.decisionNote})` : '') });
}
export const tierMessages = (state, student, tier) => build(state, 'TIER', student, { course: '', date: '', detail: TIER_LABEL[tier] });
export function barredMessages(state, student, st) {
  const c = findCourse(state, st.course);
  return build(state, 'BARRED', student, { course: `${st.course} ${c ? c.name : ''}`.trim(), date: '', detail: `${(st.pct * 100).toFixed(1)}%` });
}

export function queueMessages(state, msgs, now) {
  msgs.forEach(m => state.outbox.push({ id: nextId(state, 'msg'), at: now, read: false, ...m }));
  return msgs.length;
}

/**
 * Compares each student's tier and per-course exam standing with the last known values (state.alertState).
 * Tier moves up (worse) -> TIER alert; a course newly below the minimum -> BARRED alert. Returns counts.
 */
export function syncAlerts(state, now) {
  const a = state.alertState || (state.alertState = { tiers: {}, barred: {} });
  let tiers = 0, barred = 0, messages = 0;
  state.students.filter(s => s.status === 'ACTIVE').forEach(s => {
    const t = studentTier(state, s.id, now).tier;
    const prev = a.tiers[s.id];
    if (prev != null && t > prev) { messages += queueMessages(state, tierMessages(state, s, t), now); tiers++; }
    a.tiers[s.id] = t;
    studentStandings(state, s.id, now).forEach(st => {
      const key = `${s.id}|${st.course}`, was = !!a.barred[key], is = st.status === 'BARRED';
      if (is && !was) { messages += queueMessages(state, barredMessages(state, s, st), now); barred++; }
      if (is) a.barred[key] = true; else delete a.barred[key];
    });
  });
  return { tiers, barred, messages };
}
/** Sets the baseline without sending anything (used by the seed). */
export function baselineAlerts(state, now) {
  state.alertState = { tiers: {}, barred: {} };
  state.students.filter(s => s.status === 'ACTIVE').forEach(s => {
    state.alertState.tiers[s.id] = studentTier(state, s.id, now).tier;
    studentStandings(state, s.id, now).forEach(st => { if (st.status === 'BARRED') state.alertState.barred[`${s.id}|${st.course}`] = true; });
  });
}

export const inbox = (state, sid) => state.outbox.filter(m => m.studentId === Number(sid) && m.channel === 'IN_APP').sort((a, b) => b.at - a.at);
export const unreadCount = (state, sid) => inbox(state, sid).filter(m => !m.read).length;
export function markRead(state, sid, id = null) {
  let n = 0;
  inbox(state, sid).forEach(m => { if (!m.read && (id == null || m.id === Number(id))) { m.read = true; n++; } });
  return { ok: true, count: n };
}
export const guardianOk = g => !g || (/^[^\s@]+@example\.com$/i.test(g.email || '') && /^0900000\d{3}$/.test(g.phone || ''));
