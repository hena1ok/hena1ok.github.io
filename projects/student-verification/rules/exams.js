// Exam attendance: sessions, check-in window, the 9-step verification pipeline, overrides, manual ID admission,
// seat allocation, incidents, and the exam reports.
import { csv, isoDay, dateTime, time, label } from '../../kit/format.js';
import { fail, round, nextId, addAudit, fullName, findStudent, findSession, findUser, findCourse, sameDay, parseLocal, MIN, DAY, HOUR } from './core.js';
import { examWindow } from './settings.js';
import { courseRoster } from './calendar.js';
import { examEligibility } from './eligibility.js';

/** Thresholds and limits used by the face service and the attendance service of the original project. */
export const RULES = Object.freeze({
  verifyQuality: 0.35, frameQuality: 0.35, enrolTopFrames: 5, enrolFrames: 8,
  similarity: 0.55, uniqOther: 0.70, uniqMargin: 0.10, confidence: 0.80,
  earlyMin: 30, lateMin: 15,      // defaults; the live values come from settings (examEarlyMin / examLateMin)
  geofenceM: 50, earBlink: 0.25, blinksRequired: 2, reasonMax: 200,
  overrideRoles: ['INVIGILATOR', 'ADMINISTRATOR'], maxSessionHours: 6
});
export const ATTENDANCE_STATUSES = ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED', 'PENDING_VERIFICATION'];
export const EXAM_TYPES = ['Midterm', 'Test', 'Final', 'Make-up', 'Quiz'];
export const HALL_LAYOUTS = Object.freeze({ 'Hall A': { rows: 10, cols: 12 }, 'Hall B': { rows: 8, cols: 12 }, 'Hall C': { rows: 8, cols: 10 }, 'Lab 2': { rows: 6, cols: 8 }, Auditorium: { rows: 12, cols: 16 } });
export const HALLS = Object.keys(HALL_LAYOUTS);
export const sessionRef = s => `EXM-${String(s.id).padStart(4, '0')}`;

// ---------- Simulated face pipeline ----------
export const SCENARIOS = Object.freeze({ GENUINE: 'Genuine match', WEAK: 'Weak match (low confidence)', LOOKALIKE: 'Look-alike of another student', IMPOSTOR: 'Different person', SPOOF: 'Printed photo (no blinks)', OUTSIDE: 'Device outside the exam hall' });
export function simulateFace(rnd, scenario = 'GENUINE') {
  const between = (a, b) => a + rnd() * (b - a);
  const ear = Array.from({ length: 28 }, (_, i) => {
    const closed = scenario !== 'SPOOF' && ((i >= 9 && i <= 10) || (i >= 19 && i <= 20));
    return round(closed ? between(0.12, 0.18) : between(0.29, 0.34));
  });
  let similarity = between(0.83, 0.95), maxOther = between(0.18, 0.43);
  if (scenario === 'WEAK') similarity = between(0.60, 0.74);
  if (scenario === 'LOOKALIKE') { similarity = between(0.76, 0.79); maxOther = between(0.72, 0.75); }
  if (scenario === 'IMPOSTOR') { similarity = between(0.22, 0.42); maxOther = between(0.55, 0.8); }
  return { ear, blinks: countBlinks(ear), similarity: round(similarity, 4), maxOther: round(maxOther, 4), sampleQuality: round(between(0.62, 0.87)), distanceM: Math.round(scenario === 'OUTSIDE' ? between(180, 320) : between(4, 30)) };
}
export function countBlinks(series, threshold = RULES.earBlink) {
  let blinks = 0, prev = false;
  for (const v of series) { const closed = v < threshold; if (closed && !prev) blinks++; prev = closed; }
  return blinks;
}
export const uniquenessOk = (similarity, maxOther) => maxOther < RULES.uniqOther || similarity > maxOther + RULES.uniqMargin;

// ---------- Sessions and the check-in window ----------
export function sessionStatus(s, now) {
  if (s.cancelled) return 'CANCELLED';
  if (now < s.start) return 'SCHEDULED';
  if (now < s.end) return 'IN_PROGRESS';
  return 'COMPLETED';
}
/** CANCELLED, TOO_EARLY, ON_TIME, LATE or ENDED. settings: state.settings (falls back to the original 30/15 minutes). */
export function checkInWindow(s, now, settings) {
  const w = examWindow(settings);
  const opensAt = s.start - w.earlyMin * MIN, lateAfter = s.start + w.lateMin * MIN;
  let phase = 'ON_TIME';
  if (s.cancelled) phase = 'CANCELLED';
  else if (now >= s.end) phase = 'ENDED';
  else if (now < opensAt) phase = 'TOO_EARLY';
  else if (now > lateAfter) phase = 'LATE';
  return { phase, opensAt, lateAfter, endsAt: s.end };
}
export function windowText(s, now, settings) {
  const w = checkInWindow(s, now, settings);
  return {
    CANCELLED: 'Session cancelled: check-in is closed.', ENDED: `Session ended at ${time(w.endsAt)}: check-in is closed.`,
    TOO_EARLY: `Check-in opens at ${time(w.opensAt)}.`, ON_TIME: `Check-in open: on time until ${time(w.lateAfter)}, late after that.`,
    LATE: `Check-in open: arrivals now count as late (after ${time(w.lateAfter)}).`
  }[w.phase];
}

// ---------- Check-in decision ----------
const STEP_DEFS = [
  ['liveness', 'Liveness: blink twice', true],
  ['quality', `Image quality ≥ ${RULES.verifyQuality}`, false],
  ['template', 'Enrolled face template', false],
  ['similarity', `Face match: similarity ≥ ${RULES.similarity}`, true],
  ['uniqueness', 'Uniqueness against other enrolled faces', true],
  ['roster', 'Eligibility: active, on the roster, class attendance, not yet checked in', false],
  ['timing', 'Check-in window', false],
  ['geofence', `Location within ${RULES.geofenceM} m of the hall`, true],
  ['confidence', `Confidence score ≥ ${RULES.confidence}`, false]
];
export const CHECKIN_STEPS = STEP_DEFS.map(([key, title, simulated]) => ({ key, title, simulated }));
export const FACE_STEPS = ['liveness', 'quality', 'template', 'similarity', 'uniqueness'];

export function evaluateCheckIn({ state, sessionId, studentId, now, face, location }) {
  const session = findSession(state, sessionId), student = findStudent(state, studentId);
  if (!session) return { ...fail('Choose an exam session.', 'session'), steps: [] };
  if (!student) return { ...fail('Choose a student.', 'student'), steps: [] };
  const others = state.students.filter(s => s.template && s.id !== student.id).length;
  const confidence = round(face.similarity, 4);
  const w = checkInWindow(session, now, state.settings);
  const status = w.phase === 'LATE' ? 'LATE' : 'PRESENT';
  const already = state.records.some(r => r.sessionId === session.id && r.studentId === student.id);
  const lateMin = examWindow(state.settings).lateMin;
  const checks = {
    liveness: () => face.blinks >= RULES.blinksRequired ? [true, `${face.blinks} blinks detected (eye aspect ratio below ${RULES.earBlink}).`] : [false, `${face.blinks} blinks detected: the face did not blink, possibly a photo or a screen.`],
    quality: () => [face.quality >= RULES.verifyQuality, `Quality ${face.quality.toFixed(2)}${face.qualitySource === 'camera' ? ', measured from the camera frame' : ' (sample face)'}${face.quality >= RULES.verifyQuality ? '' : `; below ${RULES.verifyQuality}. Improve the lighting and try again.`}`],
    template: () => student.template ? [true, `Template on file, enrolled ${dateTime(student.template.at)}.`] : [false, 'No face template: enrol this student before check-in.'],
    similarity: () => [face.similarity >= RULES.similarity, `Similarity ${face.similarity.toFixed(3)}${face.similarity >= RULES.similarity ? '' : ': the face does not match the enrolled template'}.`],
    uniqueness: () => { const ok = uniquenessOk(face.similarity, face.maxOther); return [ok, `Closest of ${others} other templates: ${face.maxOther.toFixed(3)}. ${ok ? 'Passes' : 'Fails'} the rule (closest other below ${RULES.uniqOther}, or the match is more than ${RULES.uniqMargin} higher).`]; },
    roster: () => {
      if (student.status !== 'ACTIVE') return [false, `Student is ${label(student.status).toLowerCase()}; only active students can check in.`];
      if (!session.roster.includes(student.id)) return [false, 'Student is not on the roster for this session.'];
      if (already) return [false, 'Already checked in to this session.'];
      const el = examEligibility(state, student.id, session.course, now);
      if (!el.eligible) return [false, el.reason];
      return [true, el.waiver ? `On the roster. ${el.reason} Waiver by ${el.waiver.byName}: ${el.waiver.reason}` : `Active student on the roster; class attendance ${el.standing.pct == null ? 'not recorded yet' : (el.standing.pct * 100).toFixed(1) + '%'} meets the ${el.standing.min}% minimum.`];
    },
    timing: () => {
      if (w.phase === 'CANCELLED') return [false, 'The session was cancelled.'];
      if (w.phase === 'ENDED') return [false, `The session ended at ${time(w.endsAt)}.`];
      if (w.phase === 'TOO_EARLY') return [false, `Too early: check-in opens at ${time(w.opensAt)}.`];
      return [true, status === 'LATE' ? `After ${time(w.lateAfter)} (start + ${lateMin} min): counts as LATE.` : `Before ${time(w.lateAfter)}: counts as PRESENT.`];
    },
    geofence: () => [location.distanceM <= RULES.geofenceM, `Device ${location.distanceM} m from ${session.hall}${location.distanceM <= RULES.geofenceM ? '' : `; must be within ${RULES.geofenceM} m`}.`],
    confidence: () => [confidence >= RULES.confidence, `Confidence ${confidence.toFixed(4)}${confidence >= RULES.confidence ? '' : `; below ${RULES.confidence}`}.`]
  };
  const steps = []; let failed = null, reason = null;
  for (const d of CHECKIN_STEPS) {
    if (failed) { steps.push({ ...d, ok: null, detail: 'Not run.' }); continue; }
    const [ok, detail] = checks[d.key]();
    steps.push({ ...d, ok, detail });
    if (!ok) { failed = d.key; reason = detail; }
  }
  const seat = seatOf(session, student.id);
  return failed ? { ok: false, error: reason, failed, reason, steps, confidence, seat } : { ok: true, status, confidence, steps, seat };
}
export function recordCheckIn(state, { result, sessionId, studentId, user, now, source }) {
  if (result.ok) {
    const rec = { id: nextId(state, 'record'), sessionId: Number(sessionId), studentId: Number(studentId), time: now, method: 'FACIAL_RECOGNITION', confidence: result.confidence, status: result.status, by: user.id, source, override: null };
    state.records.push(rec);
    return { ok: true, record: rec };
  }
  const step = CHECKIN_STEPS.find(s => s.key === result.failed);
  const att = { id: nextId(state, 'attempt'), sessionId: Number(sessionId), studentId: Number(studentId), time: now, step: result.failed, stepTitle: step ? step.title : '', reason: result.reason, by: user.id };
  state.attempts.push(att);
  return { ok: true, attempt: att };
}

// ---------- Manual ID verification fallback ----------
/** The student's last refused attempt in this session failed at a face step (so a physical ID check may admit them). */
export function faceFailedFor(state, sessionId, studentId) {
  const last = state.attempts.filter(a => a.sessionId === Number(sessionId) && a.studentId === Number(studentId)).sort((a, b) => b.time - a.time)[0];
  return last && FACE_STEPS.includes(last.step) ? last : null;
}
/**
 * Admits a student whose face check failed after the invigilator checked a physical ID card. Eligibility and the window
 * still apply. Logged as MANUAL_ID with the reason and an audit entry.
 */
export function manualAdmit(state, { sessionId, studentId, reason, idChecked, user, now }) {
  const s = findSession(state, sessionId), st = findStudent(state, studentId);
  if (!s || !st) return fail('Session or student not found.');
  if (!user || !RULES.overrideRoles.includes(user.role)) return fail('Only an invigilator or administrator can admit manually.');
  if (user.role === 'INVIGILATOR' && s.invigilatorId !== user.id) return fail('You can only admit students to sessions you invigilate.');
  if (!faceFailedFor(state, s.id, st.id)) return fail('Manual admission is for students whose face check failed. Run the face check first.');
  if (!idChecked) return fail('Confirm that you checked the physical ID card.', 'idChecked');
  const r = String(reason || '').trim();
  if (r.length < 5) return fail('Describe the ID check (for example the card number seen).', 'reason');
  if (r.length > RULES.reasonMax) return fail(`At most ${RULES.reasonMax} characters.`, 'reason');
  if (st.status !== 'ACTIVE') return fail(`Student is ${label(st.status).toLowerCase()}.`);
  if (!s.roster.includes(st.id)) return fail('Student is not on the roster for this session.');
  if (state.records.some(x => x.sessionId === s.id && x.studentId === st.id)) return fail('Already checked in to this session.');
  const el = examEligibility(state, st.id, s.course, now);
  if (!el.eligible) return fail(el.reason);
  const w = checkInWindow(s, now, state.settings);
  if (!['ON_TIME', 'LATE'].includes(w.phase)) return fail(windowText(s, now, state.settings));
  const rec = { id: nextId(state, 'record'), sessionId: s.id, studentId: st.id, time: now, method: 'MANUAL_ID', confidence: null, status: w.phase === 'LATE' ? 'LATE' : 'PRESENT', by: user.id, override: null, manual: { reason: r, by: user.id, byName: user.name, at: now } };
  state.records.push(rec);
  addAudit(state, user, 'MANUAL_ID_ADMIT', `${st.studentNo} · ${s.course}`, `Face check failed; admitted after physical ID check: ${r}`, now);
  return { ok: true, record: rec };
}

// ---------- Manual override ----------
export function canOverrideSession(user, session, now, settings) {
  if (!user || !RULES.overrideRoles.includes(user.role)) return false;
  if (user.role === 'INVIGILATOR' && session.invigilatorId !== user.id) return false;
  if (session.cancelled) return false;
  return now >= checkInWindow(session, now, settings).opensAt;
}
export function validateOverride({ user, session, record, status, reason, now, settings }) {
  if (!user || !RULES.overrideRoles.includes(user.role)) return fail('Only an invigilator or administrator can override attendance.');
  if (!session) return fail('Session not found.');
  if (user.role === 'INVIGILATOR' && session.invigilatorId !== user.id) return fail('You can only override attendance for sessions you invigilate.');
  if (session.cancelled) return fail('This session was cancelled.');
  if (now < checkInWindow(session, now, settings).opensAt) return fail('Attendance can be overridden once check-in has opened.');
  if (!ATTENDANCE_STATUSES.includes(status)) return fail('Choose a status.', 'status');
  if (record && record.status === status) return fail(`The status is already ${label(status).toLowerCase()}.`, 'status');
  const r = String(reason || '').trim();
  if (!r) return fail('Override reason is required.', 'reason');
  if (r.length > RULES.reasonMax) return fail(`Override reason must not exceed ${RULES.reasonMax} characters.`, 'reason');
  return { ok: true, reason: r };
}
export function applyOverride(state, { user, sessionId, studentId, status, reason, now }) {
  const session = findSession(state, sessionId), student = findStudent(state, studentId);
  if (!student) return fail('Student not found.');
  if (session && !session.roster.includes(student.id)) return fail('The student is not on this session roster.');
  let record = state.records.find(r => r.sessionId === Number(sessionId) && r.studentId === Number(studentId)) || null;
  const v = validateOverride({ user, session, record, status, reason, now, settings: state.settings });
  if (!v.ok) return v;
  const from = record ? record.status : null;
  if (!record) {
    record = { id: nextId(state, 'record'), sessionId: session.id, studentId: student.id, time: now, method: 'MANUAL_VERIFICATION', confidence: null, status, by: user.id, override: null };
    state.records.push(record);
  }
  record.status = status;
  record.override = { by: user.id, byName: user.name, reason: v.reason, at: now, from };
  addAudit(state, user, 'ATTENDANCE_OVERRIDE', `${student.studentNo} · ${session.course}`, `${from ? label(from) : 'Not checked in'} → ${label(status)}: ${v.reason}`, now);
  return { ok: true, record };
}

// ---------- Exam sessions ----------
const overlaps = (a, b) => a.start < b.end && b.start < a.end;
export function validateSession(state, v, editingId, now) {
  const editing = editingId != null ? findSession(state, editingId) : null;
  if (editingId != null && !editing) return fail('Session not found.');
  if (editing) {
    const st = sessionStatus(editing, now);
    if (st === 'CANCELLED') return fail('A cancelled session cannot be edited.');
    if (st === 'COMPLETED') return fail('A completed session cannot be edited.');
  }
  const course = findCourse(state, v.course);
  if (!course) return fail('Choose a course.', 'course');
  if (!EXAM_TYPES.includes(v.type)) return fail('Choose an exam type.', 'type');
  if (!HALLS.includes(v.hall)) return fail('Choose an exam hall.', 'hall');
  const start = parseLocal(v.date, v.start), end = parseLocal(v.date, v.end);
  if (isNaN(start)) return fail('Enter a valid date and start time.', isNaN(parseLocal(v.date, '00:00')) ? 'date' : 'start');
  if (isNaN(end)) return fail('Enter a valid end time.', 'end');
  if (end <= start) return fail('End time must be after the start time.', 'end');
  if (end - start > RULES.maxSessionHours * HOUR) return fail(`A session can last at most ${RULES.maxSessionHours} hours.`, 'end');
  const startChanged = !editing || editing.start !== start;
  if (startChanged && start < now) return fail('Choose a start time in the future.', 'start');
  const inv = findUser(state, v.invigilatorId);
  if (!inv || inv.role !== 'INVIGILATOR') return fail('Choose an invigilator.', 'invigilatorId');
  const span = { start, end };
  const live = state.sessions.filter(s => s.id !== editingId && !s.cancelled && overlaps(s, span));
  const hallClash = live.find(s => s.hall === v.hall);
  if (hallClash) return fail(`${v.hall} is booked for ${hallClash.course} from ${time(hallClash.start)} to ${time(hallClash.end)}.`, 'hall');
  const invClash = live.find(s => s.invigilatorId === inv.id);
  if (invClash) return fail(`${inv.name} is invigilating ${invClash.course} at that time.`, 'invigilatorId');
  return { ok: true, value: { course: course.code, type: v.type, hall: v.hall, start, end, invigilatorId: inv.id } };
}
export function saveSession(state, { values, editingId = null, rosterMode = 'course', user, now }) {
  const r = validateSession(state, values, editingId, now);
  if (!r.ok) return r;
  if (editingId != null) {
    const s = findSession(state, editingId);
    const hallChanged = s.hall !== r.value.hall;
    Object.assign(s, r.value);
    if (hallChanged) { s.seats = {}; s.seatPlan = null; }
    addAudit(state, user, 'SESSION_UPDATED', sessionRef(s), `${s.course} · ${s.hall} · ${dateTime(s.start)}${hallChanged ? ' · seats cleared (hall changed)' : ''}`, now);
    return { ok: true, session: s };
  }
  const s = { id: nextId(state, 'session'), ...r.value, roster: rosterMode === 'course' ? courseRoster(state, r.value.course) : [], cancelled: false, seats: {}, seatPlan: null };
  state.sessions.push(s);
  addAudit(state, user, 'SESSION_CREATED', sessionRef(s), `${s.course} · ${s.hall} · ${dateTime(s.start)} · ${s.roster.length} on roster`, now);
  return { ok: true, session: s };
}
export function cancelSession(state, { id, reason, user, now }) {
  const s = findSession(state, id);
  if (!s) return fail('Session not found.');
  const st = sessionStatus(s, now);
  if (st === 'CANCELLED') return fail('This session is already cancelled.');
  if (st === 'COMPLETED') return fail('A completed session cannot be cancelled.');
  const r = String(reason || '').trim();
  if (!r) return fail('Enter a reason for the cancellation.', 'reason');
  if (r.length > RULES.reasonMax) return fail(`The reason must not exceed ${RULES.reasonMax} characters.`, 'reason');
  s.cancelled = true; s.cancelledAt = now; s.cancelReason = r;
  addAudit(state, user, 'SESSION_CANCELLED', sessionRef(s), `${s.course}: ${r}`, now);
  return { ok: true, session: s };
}
export function setRoster(state, { id, studentIds, user, now }) {
  const s = findSession(state, id);
  if (!s) return fail('Session not found.');
  const st = sessionStatus(s, now);
  if (st === 'CANCELLED' || st === 'COMPLETED') return fail(`The roster of a ${label(st).toLowerCase()} session cannot change.`);
  const ids = [...new Set(studentIds.map(Number))];
  if (ids.find(x => !findStudent(state, x))) return fail('One of the selected students does not exist.');
  const kept = state.records.filter(r => r.sessionId === s.id && !ids.includes(r.studentId));
  if (kept.length) return fail(`${fullName(findStudent(state, kept[0].studentId))} already has an attendance record; keep them on the roster.`);
  const added = ids.filter(x => !s.roster.includes(x)).length, removed = s.roster.filter(x => !ids.includes(x)).length;
  s.roster = ids;
  Object.keys(s.seats || {}).forEach(k => { if (!ids.includes(Number(k))) delete s.seats[k]; });
  if (added || removed) addAudit(state, user, 'ROSTER_UPDATED', sessionRef(s), `${added} added, ${removed} removed, ${ids.length} on roster`, now);
  return { ok: true, session: s, added, removed };
}

// ---------- Seat allocation ----------
export const seatLabel = (r, c) => `${String.fromCharCode(65 + r)}${String(c + 1).padStart(2, '0')}`;
export const SEAT_ORDERS = { name: 'Alphabetical by surname', studentNo: 'By student ID' };
/** Seats in allocation order (row by row). Alternate spacing leaves every other seat in a row empty. */
export function usableSeats(layout, spacing = 'none') {
  const out = [];
  for (let r = 0; r < layout.rows; r++) for (let c = 0; c < layout.cols; c++) if (spacing !== 'alternate' || c % 2 === 0) out.push(seatLabel(r, c));
  return out;
}
const byName = (a, b) => a.last.localeCompare(b.last) || a.first.localeCompare(b.first) || a.studentNo.localeCompare(b.studentNo);
/** Pure allocation: students -> seats, keeping `spare` seats free at the back. */
export function allocate(students, layout, { spacing = 'none', spare = 0, order = 'name' } = {}) {
  const seats = usableSeats(layout, spacing);
  const capacity = seats.length - spare;
  if (students.length > capacity) return fail(`This layout seats ${Math.max(0, capacity)} (${seats.length} usable, ${spare} spare); the roster has ${students.length}. Turn off alternate seating, use fewer spare seats or choose a larger hall.`, 'spacing');
  const list = students.slice().sort(order === 'studentNo' ? (a, b) => a.studentNo.localeCompare(b.studentNo) : byName);
  const map = {};
  list.forEach((s, i) => { map[s.id] = seats[i]; });
  return { ok: true, seats: map, spares: seats.slice(seats.length - spare), capacity, used: list.length };
}
export function allocateSeats(state, { sessionId, spacing, spare, order, user, now }) {
  const s = findSession(state, sessionId);
  if (!s) return fail('Session not found.');
  if (user.role === 'INVIGILATOR' && s.invigilatorId !== user.id) return fail('You can only plan seats for sessions you invigilate.');
  const st = sessionStatus(s, now);
  if (st !== 'SCHEDULED') return fail(st === 'CANCELLED' ? 'This session was cancelled.' : 'Seats are fixed once the exam has started.');
  if (!['none', 'alternate'].includes(spacing)) return fail('Choose the spacing.', 'spacing');
  const sp = Number(spare);
  if (!Number.isInteger(sp) || sp < 0 || sp > 20) return fail('Spare seats must be between 0 and 20.', 'spare');
  if (!SEAT_ORDERS[order]) return fail('Choose an order.', 'order');
  const layout = HALL_LAYOUTS[s.hall];
  const students = s.roster.map(id => findStudent(state, id)).filter(Boolean);
  const r = allocate(students, layout, { spacing, spare: sp, order });
  if (!r.ok) return r;
  s.seats = r.seats;
  s.seatPlan = { spacing, spare: sp, order, at: now, by: user.id, spares: r.spares };
  addAudit(state, user, 'SEATS_ALLOCATED', sessionRef(s), `${r.used} seats in ${s.hall} (${spacing === 'alternate' ? 'alternate seats' : 'every seat'}, ${sp} spare)`, now);
  return { ok: true, ...r };
}
export const seatOf = (session, sid) => (session && session.seats && session.seats[sid]) || null;
/** Students on the roster without a seat (e.g. added after allocation). */
export const unseated = session => session.roster.filter(id => !seatOf(session, id));

// ---------- Incidents ----------
export const INCIDENT_TYPES = { LATE_ARRIVAL: 'Late arrival', LEFT_EARLY: 'Left early', ILLNESS: 'Illness', MALPRACTICE: 'Suspected malpractice', ID_PROBLEM: 'ID problem', OTHER: 'Other' };
const NEEDS_STUDENT = ['LATE_ARRIVAL', 'LEFT_EARLY', 'MALPRACTICE'];
export function validateIncident(state, session, v) {
  if (!INCIDENT_TYPES[v.type]) return fail('Choose the type.', 'type');
  const t = parseLocal(isoDay(session.start), v.time);
  if (isNaN(t)) return fail('Enter the time.', 'time');
  const early = examWindow(state.settings).earlyMin;
  if (t < session.start - early * MIN || t > session.end + HOUR) return fail(`Use a time between ${time(session.start - early * MIN)} and ${time(session.end + HOUR)}.`, 'time');
  const sid = v.studentId ? Number(v.studentId) : null;
  if (NEEDS_STUDENT.includes(v.type) && !sid) return fail('Choose the student.', 'studentId');
  if (sid && !session.roster.includes(sid)) return fail('The student is not on this roster.', 'studentId');
  let minutes = null;
  if (v.type === 'LATE_ARRIVAL') {
    minutes = Number(v.minutes);
    if (v.minutes === '' || !Number.isInteger(minutes) || minutes < 1 || minutes > 240) return fail('Enter minutes late (1 to 240).', 'minutes');
  }
  const d = String(v.description || '').trim();
  if (d.length < 5) return fail('Describe what happened.', 'description');
  if (d.length > 500) return fail('At most 500 characters.', 'description');
  return { ok: true, value: { type: v.type, at: t, studentId: sid, minutes, description: d } };
}
export function addIncident(state, { sessionId, values, user, now }) {
  const s = findSession(state, sessionId);
  if (!s) return fail('Session not found.');
  if (!user || !RULES.overrideRoles.includes(user.role)) return fail('Only an invigilator or administrator can log incidents.');
  if (user.role === 'INVIGILATOR' && s.invigilatorId !== user.id) return fail('You can only log incidents for sessions you invigilate.');
  if (s.cancelled) return fail('This session was cancelled.');
  if (now < s.start - examWindow(state.settings).earlyMin * MIN) return fail('Incidents can be logged once check-in has opened.');
  const r = validateIncident(state, s, values);
  if (!r.ok) return r;
  const i = { id: nextId(state, 'incident'), sessionId: s.id, ...r.value, by: user.id, byName: user.name, loggedAt: now };
  state.incidents.push(i);
  const st = i.studentId ? findStudent(state, i.studentId) : null;
  addAudit(state, user, 'INCIDENT_LOGGED', sessionRef(s), `${INCIDENT_TYPES[i.type]}${st ? ` · ${st.studentNo}` : ''}: ${i.description}`, now);
  return { ok: true, incident: i };
}
export const incidentsOf = (state, sessionId) => state.incidents.filter(i => i.sessionId === Number(sessionId)).sort((a, b) => a.at - b.at);

// ---------- Attendance figures ----------
const recordsOf = (state, sessionId) => state.records.filter(r => r.sessionId === sessionId);
export function effectiveStatus(state, session, studentId, now) {
  const r = state.records.find(x => x.sessionId === session.id && x.studentId === studentId);
  if (r) return r.status;
  const st = sessionStatus(session, now);
  if (st === 'COMPLETED') return 'ABSENT';
  if (st === 'SCHEDULED' && now < checkInWindow(session, now, state.settings).opensAt) return 'UPCOMING';
  return 'NOT_CHECKED_IN';
}
export const rate = (attended, total, excused = 0) => total - excused > 0 ? round(attended / (total - excused), 4) : null;
export function sessionStats(state, session, now) {
  const recs = recordsOf(state, session.id);
  const count = st => recs.filter(r => r.status === st).length;
  const roster = session.roster.length;
  const notCheckedIn = session.roster.filter(id => !recs.some(r => r.studentId === id)).length;
  const completed = sessionStatus(session, now) === 'COMPLETED';
  const present = count('PRESENT'), late = count('LATE'), excused = count('EXCUSED');
  const absent = count('ABSENT') + (completed ? notCheckedIn : 0);
  return {
    roster, present, late, excused, absent, pending: count('PENDING_VERIFICATION'), notCheckedIn: completed ? 0 : notCheckedIn, checkedIn: present + late,
    overrides: recs.filter(r => r.override).length, manual: recs.filter(r => r.method === 'MANUAL_ID').length,
    refused: state.attempts.filter(a => a.sessionId === session.id).length, incidents: state.incidents.filter(i => i.sessionId === session.id).length,
    rate: rate(present + late, roster, excused)
  };
}
export function studentHistory(state, studentId, now) {
  return state.sessions.filter(s => !s.cancelled && s.roster.includes(studentId)).sort((a, b) => b.start - a.start).map(s => {
    const rec = state.records.find(r => r.sessionId === s.id && r.studentId === studentId) || null;
    return { session: s, record: rec, status: effectiveStatus(state, s, studentId, now) };
  });
}
export function studentSummary(state, studentId, now) {
  const done = studentHistory(state, studentId, now).filter(x => sessionStatus(x.session, now) === 'COMPLETED');
  const c = st => done.filter(x => x.status === st).length;
  const attended = c('PRESENT') + c('LATE');
  return { sessions: done.length, attended, late: c('LATE'), absent: c('ABSENT'), excused: c('EXCUSED'), rate: rate(attended, done.length, c('EXCUSED')) };
}
const inCourses = (courses, code) => !courses || courses.includes(code);
export function sessionReport(state, now, { courses } = {}) {
  return state.sessions.filter(s => inCourses(courses, s.course) && ['IN_PROGRESS', 'COMPLETED'].includes(sessionStatus(s, now)))
    .sort((a, b) => b.start - a.start).map(s => ({ session: s, status: sessionStatus(s, now), ...sessionStats(state, s, now) }));
}
export function studentReport(state, now, { courses } = {}) {
  const done = state.sessions.filter(s => inCourses(courses, s.course) && sessionStatus(s, now) === 'COMPLETED');
  const ids = [...new Set(done.flatMap(s => s.roster))];
  return ids.map(id => {
    const st = findStudent(state, id);
    const statuses = done.filter(s => s.roster.includes(id)).map(s => effectiveStatus(state, s, id, now));
    const c = x => statuses.filter(y => y === x).length;
    const attended = c('PRESENT') + c('LATE');
    return { student: st, sessions: statuses.length, attended, late: c('LATE'), absent: c('ABSENT'), excused: c('EXCUSED'), rate: rate(attended, statuses.length, c('EXCUSED')) };
  }).filter(r => r.student);
}
export function courseReport(state, now, { courses } = {}) {
  return state.courses.filter(c => inCourses(courses, c.code)).map(c => {
    const ss = state.sessions.filter(s => s.course === c.code);
    const done = ss.filter(s => sessionStatus(s, now) === 'COMPLETED');
    const tot = done.reduce((a, s) => { const x = sessionStats(state, s, now); a.roster += x.roster; a.attended += x.checkedIn; a.excused += x.excused; a.late += x.late; a.overrides += x.overrides; return a; }, { roster: 0, attended: 0, excused: 0, late: 0, overrides: 0 });
    const upcoming = ss.filter(s => sessionStatus(s, now) === 'SCHEDULED').length;
    const lowStudents = studentReport(state, now, { courses: [c.code] }).filter(r => r.rate != null && r.rate < 0.75).length;
    return { course: c, sessions: done.length, upcoming, ...tot, rate: rate(tot.attended, tot.roster, tot.excused), lowStudents };
  });
}
export function examMetrics(state, now) {
  const active = state.students.filter(s => s.status === 'ACTIVE');
  const today = state.records.filter(r => sameDay(r.time, now) && r.time <= now);
  return {
    activeSessions: state.sessions.filter(s => sessionStatus(s, now) === 'IN_PROGRESS').length,
    checkedInToday: today.filter(r => r.status === 'PRESENT' || r.status === 'LATE').length,
    lateToday: today.filter(r => r.status === 'LATE').length,
    refusedToday: state.attempts.filter(a => sameDay(a.time, now)).length,
    overrides7d: state.records.filter(r => r.override && now - r.override.at <= 7 * DAY).length,
    enrolled: active.filter(s => s.template).length, activeStudents: active.length,
    coverage: active.length ? round(active.filter(s => s.template).length / active.length, 4) : 0
  };
}
export function unenrolledOnRosters(state, now) {
  const open = state.sessions.filter(s => ['SCHEDULED', 'IN_PROGRESS'].includes(sessionStatus(s, now)));
  const ids = new Set(open.flatMap(s => s.roster));
  return state.students.filter(s => ids.has(s.id) && s.status === 'ACTIVE' && !s.template);
}
export const nextSessionFor = (state, studentId, now) => state.sessions
  .filter(s => s.roster.includes(studentId) && ['SCHEDULED', 'IN_PROGRESS'].includes(sessionStatus(s, now))).sort((a, b) => a.start - b.start)[0] || null;
/** Students who are barred for a course whose exam starts within `days`, with no waiver. */
export function barredWithExam(state, now, days = 7) {
  const out = [];
  state.sessions.filter(s => !s.cancelled && s.end > now && s.start < now + days * DAY).forEach(s => s.roster.forEach(id => {
    const st = findStudent(state, id);
    if (!st || st.status !== 'ACTIVE' || state.records.some(r => r.sessionId === s.id && r.studentId === id)) return;
    const el = examEligibility(state, id, s.course, now);
    if (!el.eligible) out.push({ student: st, session: s, standing: el.standing });
  }));
  return out.sort((a, b) => a.session.start - b.session.start);
}

// ---------- CSV ----------
export const csvFilename = (prefix, now) => `${prefix}_${isoDay(now)}.csv`;
export function attendanceCsv(state, session, now) {
  const course = findCourse(state, session.course);
  const rows = [['Student ID', 'Student Name', 'Course', 'Date', 'Status', 'Check-in Time', 'Method']];
  session.roster.map(id => findStudent(state, id)).filter(Boolean).sort((a, b) => a.studentNo.localeCompare(b.studentNo)).forEach(st => {
    const r = state.records.find(x => x.sessionId === session.id && x.studentId === st.id);
    rows.push([st.studentNo, fullName(st), `${session.course} - ${course ? course.name : ''}`, isoDay(session.start), r ? r.status : effectiveStatus(state, session, st.id, now), r && r.time ? dateTime(r.time) : 'N/A', r && r.method ? r.method : 'N/A']);
  });
  return csv(rows);
}
export const pctCell = r => r == null ? 'N/A' : (r * 100).toFixed(1) + '%';
export function sessionReportCsv(state, rows) {
  return csv([['Session', 'Course', 'Course Name', 'Date', 'Hall', 'Status', 'Roster', 'Present', 'Late', 'Absent', 'Excused', 'Overrides', 'Manual ID', 'Incidents', 'Attendance Rate'],
    ...rows.map(r => [sessionRef(r.session), r.session.course, findCourse(state, r.session.course)?.name || '', dateTime(r.session.start), r.session.hall, r.status, r.roster, r.present, r.late, r.absent, r.excused, r.overrides, r.manual, r.incidents, pctCell(r.rate)])]);
}
export function studentReportCsv(rows) {
  return csv([['Student ID', 'Student Name', 'Programme', 'Sessions', 'Attended', 'Late', 'Absent', 'Excused', 'Attendance Rate'],
    ...rows.map(r => [r.student.studentNo, fullName(r.student), r.student.programme, r.sessions, r.attended, r.late, r.absent, r.excused, pctCell(r.rate)])]);
}
export function courseReportCsv(rows) {
  return csv([['Course', 'Course Name', 'Programme', 'Completed Sessions', 'Upcoming Sessions', 'Roster Places', 'Attended', 'Late', 'Excused', 'Overrides', 'Attendance Rate', 'Students Below 75%'],
    ...rows.map(r => [r.course.code, r.course.name, r.course.programme, r.sessions, r.upcoming, r.roster, r.attended, r.late, r.excused, r.overrides, pctCell(r.rate), r.lowStudents])]);
}
export function doorListCsv(state, session) {
  const rows = session.roster.map(id => findStudent(state, id)).filter(Boolean).sort(byName);
  return csv([['Surname', 'First name', 'Student ID', 'Seat'], ...rows.map(s => [s.last, s.first, s.studentNo, seatOf(session, s.id) || 'Not seated'])]);
}
export const doorList = (state, session) => session.roster.map(id => findStudent(state, id)).filter(Boolean).sort(byName).map(s => ({ student: s, seat: seatOf(session, s.id) }));
