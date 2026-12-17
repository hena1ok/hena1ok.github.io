// Class attendance analytics: by course, by week, by weekday, chronic absence, register compliance, excuse turnaround.
import { csv, isoDay, date } from '../../kit/format.js';
import { round, findSection, findCourse, findUser, findStudent, fullName, weekStart, addDays, DAY, HOUR } from './core.js';
import { codeOf, classify } from './codes.js';
import { termWeek, DAYS, sectionCode } from './calendar.js';
import { registerState } from './attendance.js';
import { pctCell } from './exams.js';
import { EXCUSE_CATEGORIES, excuseRef } from './excuses.js';

export const PERIODS = { term: 'Whole term to date', w4: 'Last 4 weeks', w2: 'Last 2 weeks', week: 'This week' };
export function periodStart(state, period, now) {
  if (period === 'week') return weekStart(now);
  if (period === 'w2') return addDays(weekStart(now), -7);
  if (period === 'w4') return addDays(weekStart(now), -21);
  return state.settings.termStart;
}

/** Every recorded mark in scope: { m, sec, sid, kind, def }. scope: { courses, sections, from, now } */
export function marksInScope(state, { courses = null, sections = null, from = 0, now }) {
  const out = [];
  for (const m of state.meetings) {
    if (m.cancelled || !m.takenAt || m.start < from || m.start > now) continue;
    if (sections && !sections.includes(m.sectionId)) continue;
    const sec = findSection(state, m.sectionId);
    if (courses && !courses.includes(sec.course)) continue;
    for (const [sid, k] of Object.entries(m.marks)) { const def = codeOf(state, k.c); out.push({ m, sec, sid: Number(sid), def, kind: classify(def) }); }
  }
  return out;
}
const tally = rows => { const att = rows.filter(r => r.kind === 'ATTENDED').length, held = rows.filter(r => r.kind !== 'EXCLUDED').length; return { attended: att, held, excused: rows.length - held, absent: held - att, rate: held ? round(att / held, 4) : null }; };

export function rateByCourse(state, scope) {
  const rows = marksInScope(state, scope);
  return state.courses.filter(c => !scope.courses || scope.courses.includes(c.code)).map(c => ({ course: c, meetings: new Set(rows.filter(r => r.sec.course === c.code).map(r => r.m.id)).size, ...tally(rows.filter(r => r.sec.course === c.code)) }));
}
export function rateByWeek(state, scope) {
  const rows = marksInScope(state, scope);
  const out = [];
  for (let w = weekStart(Math.max(scope.from || 0, state.settings.termStart)); w <= scope.now; w = addDays(w, 7)) {
    const wk = rows.filter(r => r.m.start >= w && r.m.start < addDays(w, 7));
    out.push({ week: termWeek(state.settings, w).week, start: w, ...tally(wk) });
  }
  return out;
}
export function rateByWeekday(state, scope) {
  const rows = marksInScope(state, scope);
  return [1, 2, 3, 4, 5, 6].map(d => ({ day: d, name: DAYS[d], ...tally(rows.filter(r => new Date(r.m.start).getDay() === d)) }));
}
/** Students below the chronic-absence line (the Tier 2 threshold, 90% by default). */
export function chronicAbsence(state, scope, { studentIds = null } = {}) {
  const rows = marksInScope(state, scope);
  const by = new Map();
  rows.forEach(r => { if (!studentIds || studentIds.includes(r.sid)) { if (!by.has(r.sid)) by.set(r.sid, []); by.get(r.sid).push(r); } });
  const line = state.settings.tier2Pct / 100;
  return [...by.entries()].map(([sid, list]) => ({ student: findStudent(state, sid), ...tally(list) })).filter(r => r.student && r.rate != null && r.rate < line).sort((a, b) => a.rate - b.rate);
}
/** Registers due (meetings that have ended) per lecturer: taken, taken within 24 h, not taken. */
export function registerCompliance(state, { from = 0, now, lecturers = null }) {
  const by = new Map();
  for (const m of state.meetings) {
    if (m.cancelled || m.end > now || m.start < from) continue;
    const sec = findSection(state, m.sectionId);
    if (lecturers && !lecturers.includes(sec.lecturerId)) continue;
    const row = by.get(sec.lecturerId) || { lecturer: findUser(state, sec.lecturerId), due: 0, taken: 0, onTime: 0, notTaken: 0, oldest: null };
    row.due++;
    if (m.takenAt) { row.taken++; if (m.takenAt <= m.end + 24 * HOUR) row.onTime++; }
    else if (registerState(state, m, now) === 'NOT_TAKEN') { row.notTaken++; if (!row.oldest || m.start < row.oldest) row.oldest = m.start; }
    by.set(sec.lecturerId, row);
  }
  return [...by.values()].map(r => ({ ...r, rate: r.due ? round(r.taken / r.due, 4) : null, onTimeRate: r.taken ? round(r.onTime / r.taken, 4) : null })).sort((a, b) => (a.rate ?? 1) - (b.rate ?? 1));
}
/** Hours from submission to decision, per reason category; plus open requests and the oldest wait. */
export function excuseTurnaround(state, now, { excuses = null } = {}) {
  const list = excuses || state.excuses;
  return Object.entries(EXCUSE_CATEGORIES).map(([cat, labelText]) => {
    const all = list.filter(e => e.category === cat && e.status !== 'WITHDRAWN');
    const decided = all.filter(e => e.decidedAt);
    const open = all.filter(e => ['PENDING', 'MORE_INFO'].includes(e.status));
    const hours = decided.map(e => (e.decidedAt - e.submittedAt) / HOUR);
    return { category: cat, label: labelText, total: all.length, decided: decided.length, approved: decided.filter(e => e.status === 'APPROVED').length, open: open.length,
      avgHours: hours.length ? round(hours.reduce((a, b) => a + b, 0) / hours.length, 1) : null, oldestOpenDays: open.length ? Math.floor((now - Math.min(...open.map(e => e.submittedAt))) / DAY) : null };
  });
}

// ---------- CSV ----------
export const rateByCourseCsv = rows => csv([['Course', 'Course Name', 'Meetings Recorded', 'Attended', 'Held (excl. excused)', 'Unexcused Absences', 'Excused', 'Attendance Rate'], ...rows.map(r => [r.course.code, r.course.name, r.meetings, r.attended, r.held, r.absent, r.excused, pctCell(r.rate)])]);
export const rateByWeekCsv = rows => csv([['Term Week', 'Week Starting', 'Attended', 'Held', 'Attendance Rate'], ...rows.map(r => [r.week, isoDay(r.start), r.attended, r.held, pctCell(r.rate)])]);
export const rateByWeekdayCsv = rows => csv([['Weekday', 'Attended', 'Held', 'Attendance Rate'], ...rows.map(r => [r.name, r.attended, r.held, pctCell(r.rate)])]);
export const chronicCsv = rows => csv([['Student ID', 'Student Name', 'Programme', 'Attended', 'Held', 'Unexcused Absences', 'Attendance Rate'], ...rows.map(r => [r.student.studentNo, fullName(r.student), r.student.programme, r.attended, r.held, r.absent, pctCell(r.rate)])]);
export const complianceCsv = rows => csv([['Lecturer', 'Registers Due', 'Taken', 'Taken Within 24h', 'Not Taken', 'Oldest Not Taken', 'Compliance'], ...rows.map(r => [r.lecturer?.name || '', r.due, r.taken, r.onTime, r.notTaken, r.oldest ? isoDay(r.oldest) : '', pctCell(r.rate)])]);
export const turnaroundCsv = rows => csv([['Reason', 'Requests', 'Decided', 'Approved', 'Open', 'Average Hours to Decision', 'Oldest Open (days)'], ...rows.map(r => [r.label, r.total, r.decided, r.approved, r.open, r.avgHours ?? '', r.oldestOpenDays ?? ''])]);
export const watchlistCsv = rows => csv([['Student ID', 'Student Name', 'Tier', 'Overall Rate', 'Unexcused Absences', 'Unexcused (14 days)', 'Reasons', 'Last Contact'], ...rows.map(r => [r.student.studentNo, fullName(r.student), r.tier, pctCell(r.signals.pct), r.signals.unexcused, r.signals.recent14, r.reasons.join('; '), r.lastContact ? isoDay(r.lastContact.at) : ''])]);
export const outboxCsv = (state, rows) => csv([['Message', 'Time', 'Rule', 'Channel', 'Recipient', 'To', 'Subject'], ...rows.map(m => [`MSG-${String(m.id).padStart(5, '0')}`, `${date(m.at)}`, m.rule, m.channel, m.recipient, m.to, m.subject])]);
export const excusesCsv = (state, rows) => csv([['Request', 'Student ID', 'Student Name', 'From', 'To', 'Reason', 'Status', 'Submitted', 'Document'], ...rows.map(e => { const s = findStudent(state, e.studentId); return [excuseRef(e), s?.studentNo, fullName(s), isoDay(e.from), isoDay(e.to), EXCUSE_CATEGORIES[e.category], e.status, isoDay(e.submittedAt), e.document ? e.document.name : '']; })]);
export const registerCsv = (state, m) => {
  const sec = findSection(state, m.sectionId);
  return csv([['Section', 'Date', 'Student ID', 'Student Name', 'Code', 'Minutes Late', 'Note'], ...sec.studentIds.map(id => findStudent(state, id)).filter(Boolean).map(s => { const k = m.marks[s.id]; return [sectionCode(sec), isoDay(m.start), s.studentNo, fullName(s), k ? k.c : '', k && k.m != null ? k.m : '', k && k.n ? k.n : '']; })]);
};
export const courseName = (state, code) => findCourse(state, code)?.name || code;
