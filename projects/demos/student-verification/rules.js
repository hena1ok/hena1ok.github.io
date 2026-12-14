// ExamCheck business rules. Pure functions: state and inputs in, results out. No DOM, safe to import in Node.
// Validation failures come back as { ok: false, error, field } so views can show them on the right field.
import { csv, isoDay, dateTime, time, label } from '../kit/format.js';

const MIN = 6e4, DAY = 864e5;

/** Thresholds and limits used by the face service and the attendance service of the original project. */
export const RULES = Object.freeze({
  verifyQuality: 0.35,      // minimum image quality for a verification frame
  frameQuality: 0.35,       // enrolment keeps frames at or above this quality
  enrolTopFrames: 5,        // ...and averages the best five
  enrolFrames: 8,           // frames captured per enrolment
  similarity: 0.55,         // face-match threshold (cosine similarity)
  uniqOther: 0.70,          // uniqueness: closest other template must be below this...
  uniqMargin: 0.10,         // ...or the match must beat it by more than this
  confidence: 0.80,         // check-in needs a confidence score of at least this
  earlyMin: 30,             // check-in opens 30 minutes before the start
  lateMin: 15,              // after start + 15 minutes the student is LATE
  geofenceM: 50,            // device must be within 50 m of the exam hall
  earBlink: 0.25,           // eye aspect ratio below this counts as a closed eye
  blinksRequired: 2,
  reasonMax: 200,           // override reason length
  overrideRoles: ['INVIGILATOR', 'ADMINISTRATOR'],
  maxSessionHours: 6
});

export const ROLE_LABEL = { ADMINISTRATOR: 'Administrator', INVIGILATOR: 'Invigilator', FACULTY: 'Faculty' };
export const ATTENDANCE_STATUSES = ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED', 'PENDING_VERIFICATION'];
export const STUDENT_STATUSES = ['ACTIVE', 'SUSPENDED', 'INACTIVE'];
export const EXAM_TYPES = ['Midterm', 'Final', 'Make-up', 'Quiz'];
export const HALLS = ['Hall A', 'Hall B', 'Hall C', 'Lab 2', 'Auditorium'];
export const SAMPLE_PASSWORD = 'demo1234';

const fail = (error, field = null) => ({ ok: false, error, field });
const round = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;
const clamp01 = n => Math.max(0, Math.min(1, Number(n) || 0));

/** Incrementing ids per counter, stored in state.__ids (same scheme as the kit store's nextId). */
export function nextId(state, name) {
  const ids = state.__ids || (state.__ids = {});
  if (!ids[name]) ids[name] = 1;
  return ids[name]++;
}

export const fullName = s => s ? `${s.first} ${s.last}` : 'Unknown student';
export const findStudent = (state, id) => state.students.find(s => s.id === Number(id)) || null;
export const findSession = (state, id) => state.sessions.find(s => s.id === Number(id)) || null;
export const findUser = (state, id) => state.users.find(u => u.id === Number(id)) || null;
export const findCourse = (state, code) => state.courses.find(c => c.code === code) || null;
export const sameDay = (a, b) => isoDay(a) === isoDay(b);

// ---------- Sign-in ----------
export function authenticate(state, username, password) {
  const u = state.users.find(x => x.username.toLowerCase() === String(username || '').trim().toLowerCase());
  if (!u || password !== SAMPLE_PASSWORD) return fail('Wrong username or password.', 'password');
  if (u.active === false) return fail('This account is disabled.', 'username');
  return { ok: true, user: u };
}

// ---------- Keep the sample timetable around "now" ----------
/** Shifts every timestamp by the time since the data was anchored, so in-progress sessions stay in progress. */
export function reanchor(state, now) {
  const delta = now - (state.anchor || now);
  if (delta < MIN) return 0;
  state.sessions.forEach(s => { s.start += delta; s.end += delta; if (s.cancelledAt) s.cancelledAt += delta; });
  state.records.forEach(r => { r.time += delta; if (r.override) r.override.at += delta; });
  state.attempts.forEach(a => { a.time += delta; });
  state.audit.forEach(a => { a.at += delta; });
  state.students.forEach(s => { if (s.template) s.template.at += delta; s.registeredAt += delta; });
  state.anchor = now;
  return delta;
}

// ---------- Image quality ----------
export const QUALITY_WEIGHTS = Object.freeze({ sharpness: 0.22, brightness: 0.20, contrast: 0.18, size: 0.13, pose: 0.20, symmetry: 0.07 });
/** Weighted quality score 0–1 from the six factors the face service uses. */
export function qualityScore(f) {
  return round(Object.entries(QUALITY_WEIGHTS).reduce((sum, [k, w]) => sum + w * clamp01(f[k]), 0));
}
/** Brightness, contrast and Laplacian sharpness from RGBA pixels (e.g. canvas ImageData.data). */
export function measureFrame(rgba, w, h) {
  const n = w * h, L = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) { L[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]; sum += L[i]; }
  const mean = sum / n;
  let v = 0; for (let i = 0; i < n; i++) v += (L[i] - mean) ** 2;
  const sd = Math.sqrt(v / n);
  let lap = 0, cnt = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; const l = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - w] - L[i + w]; lap += l * l; cnt++;
  }
  return {
    brightness: round(Math.max(0, 1 - Math.abs(mean - 128) / 128)),
    contrast: round(Math.min(1, sd / 64)),
    sharpness: round(Math.min(1, cnt ? (lap / cnt) / 400 : 0))
  };
}
/** Quality of a camera frame. Size, pose and symmetry need a face detector, so they are fixed estimates (0.8). */
export function cameraFrameQuality(rgba, w, h) {
  const m = measureFrame(rgba, w, h);
  const f = { ...m, size: 0.8, pose: 0.8, symmetry: 0.8 };
  return { ...f, quality: qualityScore(f) };
}

// ---------- Enrolment ----------
/** Made-up frame qualities for the sample face (one deliberately poor frame so the drop rule is visible). */
export function sampleFrameQualities(rnd, count = RULES.enrolFrames) {
  return Array.from({ length: count }, (_, i) => round(i === 2 ? 0.28 + rnd() * 0.05 : 0.58 + rnd() * 0.32));
}
/** Keep frames with quality >= 0.35, take the best five, average their quality. */
export function aggregateEnrolment(frames) {
  const idx = frames.map((q, i) => i).filter(i => frames[i] >= RULES.frameQuality).sort((a, b) => frames[b] - frames[a]).slice(0, RULES.enrolTopFrames);
  const kept = idx.map(i => frames[i]);
  if (!kept.length) return { ok: false, error: `No frame reached quality ${RULES.frameQuality}. Improve the lighting, hold still and try again.`, keptIdx: [], kept, processed: frames.length, dropped: frames.length, quality: 0 };
  return {
    ok: true, keptIdx: idx, kept, used: kept.length, processed: frames.length,
    dropped: frames.filter(q => q < RULES.frameQuality).length,
    quality: round(kept.reduce((a, b) => a + b, 0) / kept.length), max: Math.max(...kept), min: Math.min(...kept)
  };
}
export function validateEnrolment({ student, consent, aggregate }) {
  if (!student) return fail('Student not found.');
  if (student.status !== 'ACTIVE') return fail(`Only active students can be enrolled. This student is ${label(student.status).toLowerCase()}.`);
  if (!consent) return fail('The student must consent to biometric processing before enrolment.', 'consent');
  if (!aggregate) return fail('Capture frames first.');
  if (!aggregate.ok) return fail(aggregate.error);
  return { ok: true };
}
export function enrolStudent(state, { studentId, consent, aggregate, source, ref, user, now }) {
  const student = findStudent(state, studentId);
  const v = validateEnrolment({ student, consent, aggregate });
  if (!v.ok) return v;
  const again = !!student.template;
  student.template = { ref, quality: aggregate.quality, frames: aggregate.used, processed: aggregate.processed, mode: source, at: now, dims: 512, consentAt: now };
  addAudit(state, user, again ? 'TEMPLATE_REENROLLED' : 'TEMPLATE_ENROLLED', student.studentNo, `Quality ${aggregate.quality.toFixed(2)} from ${aggregate.used} of ${aggregate.processed} frames (${source === 'camera' ? 'camera' : 'sample face'})`, now);
  return { ok: true, student };
}
export function deleteTemplate(state, { studentId, user, now }) {
  const s = findStudent(state, studentId);
  if (!s) return fail('Student not found.');
  if (!s.template) return fail('This student has no face template.');
  s.template = null;
  addAudit(state, user, 'TEMPLATE_DELETED', s.studentNo, 'Face template removed; the student must enrol again before checking in', now);
  return { ok: true };
}

// ---------- Simulated face pipeline ----------
export const SCENARIOS = Object.freeze({
  GENUINE: 'Genuine match',
  WEAK: 'Weak match (low confidence)',
  LOOKALIKE: 'Look-alike of another student',
  IMPOSTOR: 'Different person',
  SPOOF: 'Printed photo (no blinks)',
  OUTSIDE: 'Device outside the exam hall'
});
/** Simulated measurements for one verification attempt. rnd() returns numbers in [0, 1). */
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
  return {
    ear, blinks: countBlinks(ear),
    similarity: round(similarity, 4), maxOther: round(maxOther, 4),
    sampleQuality: round(between(0.62, 0.87)),
    distanceM: Math.round(scenario === 'OUTSIDE' ? between(180, 320) : between(4, 30))
  };
}
/** Counts open -> closed transitions where the eye aspect ratio drops below the blink threshold. */
export function countBlinks(series, threshold = RULES.earBlink) {
  let blinks = 0, prev = false;
  for (const v of series) { const closed = v < threshold; if (closed && !prev) blinks++; prev = closed; }
  return blinks;
}
/** 1:N uniqueness: closest other template below 0.70, or the match beats it by more than 0.10. */
export const uniquenessOk = (similarity, maxOther) => maxOther < RULES.uniqOther || similarity > maxOther + RULES.uniqMargin;

// ---------- Sessions and the check-in window ----------
/** SCHEDULED, IN_PROGRESS, COMPLETED or CANCELLED, from the clock (as the original scheduler does). */
export function sessionStatus(s, now) {
  if (s.cancelled) return 'CANCELLED';
  if (now < s.start) return 'SCHEDULED';
  if (now < s.end) return 'IN_PROGRESS';
  return 'COMPLETED';
}
/** Where `now` falls for check-in: CANCELLED, TOO_EARLY, ON_TIME, LATE or ENDED. */
export function checkInWindow(s, now) {
  const opensAt = s.start - RULES.earlyMin * MIN, lateAfter = s.start + RULES.lateMin * MIN;
  let phase = 'ON_TIME';
  if (s.cancelled) phase = 'CANCELLED';
  else if (now >= s.end) phase = 'ENDED';
  else if (now < opensAt) phase = 'TOO_EARLY';
  else if (now > lateAfter) phase = 'LATE';
  return { phase, opensAt, lateAfter, endsAt: s.end };
}
export function windowText(s, now) {
  const w = checkInWindow(s, now);
  return {
    CANCELLED: 'Session cancelled: check-in is closed.',
    ENDED: `Session ended at ${time(w.endsAt)}: check-in is closed.`,
    TOO_EARLY: `Check-in opens at ${time(w.opensAt)}.`,
    ON_TIME: `Check-in open: on time until ${time(w.lateAfter)}, late after that.`,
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
  ['roster', 'Eligibility: active, on the roster, not yet checked in', false],
  ['timing', 'Check-in window', false],
  ['geofence', `Location within ${RULES.geofenceM} m of the hall`, true],
  ['confidence', `Confidence score ≥ ${RULES.confidence}`, false]
];
export const CHECKIN_STEPS = STEP_DEFS.map(([key, title, simulated]) => ({ key, title, simulated }));

/**
 * Runs the full decision: face pipeline results, then the attendance rules in the attendance service's order.
 * face: { blinks, quality, qualitySource: 'camera' | 'sample', similarity, maxOther }   location: { distanceM }
 * Returns { ok, status, confidence, steps:[{ key, title, simulated, ok, detail }], failed, reason }.
 */
export function evaluateCheckIn({ state, sessionId, studentId, now, face, location }) {
  const session = findSession(state, sessionId), student = findStudent(state, studentId);
  if (!session) return { ...fail('Choose an exam session.', 'session'), steps: [] };
  if (!student) return { ...fail('Choose a student.', 'student'), steps: [] };
  const others = state.students.filter(s => s.template && s.id !== student.id).length;
  const confidence = round(face.similarity, 4);
  const w = checkInWindow(session, now);
  const status = w.phase === 'LATE' ? 'LATE' : 'PRESENT';
  const already = state.records.some(r => r.sessionId === session.id && r.studentId === student.id);

  const checks = {
    liveness: () => face.blinks >= RULES.blinksRequired
      ? [true, `${face.blinks} blinks detected (eye aspect ratio below ${RULES.earBlink}).`]
      : [false, `${face.blinks} blinks detected: the face did not blink, possibly a photo or a screen.`],
    quality: () => [face.quality >= RULES.verifyQuality, `Quality ${face.quality.toFixed(2)}${face.qualitySource === 'camera' ? ', measured from the camera frame' : ' (sample face)'}${face.quality >= RULES.verifyQuality ? '' : `; below ${RULES.verifyQuality}. Improve the lighting and try again.`}`],
    template: () => student.template ? [true, `Template on file, enrolled ${dateTime(student.template.at)}.`] : [false, 'No face template: enrol this student before check-in.'],
    similarity: () => [face.similarity >= RULES.similarity, `Similarity ${face.similarity.toFixed(3)}${face.similarity >= RULES.similarity ? '' : ': the face does not match the enrolled template'}.`],
    uniqueness: () => {
      const ok = uniquenessOk(face.similarity, face.maxOther);
      return [ok, `Closest of ${others} other templates: ${face.maxOther.toFixed(3)}. ${ok ? 'Passes' : 'Fails'} the rule (closest other below ${RULES.uniqOther}, or the match is more than ${RULES.uniqMargin} higher).`];
    },
    roster: () => {
      if (student.status !== 'ACTIVE') return [false, `Student is ${label(student.status).toLowerCase()}; only active students can check in.`];
      if (!session.roster.includes(student.id)) return [false, 'Student is not on the roster for this session.'];
      if (already) return [false, 'Already checked in to this session.'];
      return [true, 'Active student on the session roster.'];
    },
    timing: () => {
      if (w.phase === 'CANCELLED') return [false, 'The session was cancelled.'];
      if (w.phase === 'ENDED') return [false, `The session ended at ${time(w.endsAt)}.`];
      if (w.phase === 'TOO_EARLY') return [false, `Too early: check-in opens at ${time(w.opensAt)}.`];
      return [true, status === 'LATE' ? `After ${time(w.lateAfter)} (start + ${RULES.lateMin} min): counts as LATE.` : `Before ${time(w.lateAfter)}: counts as PRESENT.`];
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
  return failed ? { ok: false, error: reason, failed, reason, steps, confidence } : { ok: true, status, confidence, steps };
}

/** Saves the outcome: an attendance record on success, a refused attempt otherwise. */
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

// ---------- Manual override ----------
export function canOverrideSession(user, session, now) {
  if (!user || !RULES.overrideRoles.includes(user.role)) return false;
  if (user.role === 'INVIGILATOR' && session.invigilatorId !== user.id) return false;
  if (session.cancelled) return false;
  return now >= checkInWindow(session, now).opensAt;
}
export function validateOverride({ user, session, record, status, reason, now }) {
  if (!user || !RULES.overrideRoles.includes(user.role)) return fail('Only an invigilator or administrator can override attendance.');
  if (!session) return fail('Session not found.');
  if (user.role === 'INVIGILATOR' && session.invigilatorId !== user.id) return fail('You can only override attendance for sessions you invigilate.');
  if (session.cancelled) return fail('This session was cancelled.');
  if (now < checkInWindow(session, now).opensAt) return fail('Attendance can be overridden once check-in has opened.');
  if (!ATTENDANCE_STATUSES.includes(status)) return fail('Choose a status.', 'status');
  if (record && record.status === status) return fail(`The status is already ${label(status).toLowerCase()}.`, 'status');
  const r = String(reason || '').trim();
  if (!r) return fail('Override reason is required.', 'reason');
  if (r.length > RULES.reasonMax) return fail(`Override reason must not exceed ${RULES.reasonMax} characters.`, 'reason');
  return { ok: true, reason: r };
}
/** Changes the student's record, or creates a manual one if they never checked in. */
export function applyOverride(state, { user, sessionId, studentId, status, reason, now }) {
  const session = findSession(state, sessionId), student = findStudent(state, studentId);
  if (!student) return fail('Student not found.');
  if (session && !session.roster.includes(student.id)) return fail('The student is not on this session roster.');
  let record = state.records.find(r => r.sessionId === Number(sessionId) && r.studentId === Number(studentId)) || null;
  const v = validateOverride({ user, session, record, status, reason, now });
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

// ---------- Students ----------
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function validateStudent(state, v, editingId = null) {
  const no = String(v.studentNo || '').trim();
  if (!no) return fail('Enter the student ID.', 'studentNo');
  if (no.length > 20) return fail('Student ID must be at most 20 characters.', 'studentNo');
  if (!/^[A-Za-z0-9-]+$/.test(no)) return fail('Use letters, digits and hyphens only.', 'studentNo');
  if (state.students.some(s => s.id !== editingId && s.studentNo.toLowerCase() === no.toLowerCase())) return fail('That student ID is already registered.', 'studentNo');
  for (const [k, l] of [['first', 'first name'], ['last', 'last name']]) {
    const t = String(v[k] || '').trim();
    if (!t) return fail(`Enter the ${l}.`, k);
    if (t.length > 50) return fail(`The ${l} must be at most 50 characters.`, k);
  }
  const email = String(v.email || '').trim();
  if (!EMAIL.test(email)) return fail('Enter a valid email address.', 'email');
  if (state.students.some(s => s.id !== editingId && s.email.toLowerCase() === email.toLowerCase())) return fail('That email is already registered.', 'email');
  if (!state.programmes.some(p => p.code === v.programme)) return fail('Choose a programme.', 'programme');
  const year = Number(v.year);
  if (!Number.isInteger(year) || year < 1 || year > 5) return fail('Year must be between 1 and 5.', 'year');
  return { ok: true, value: { studentNo: no.toUpperCase(), first: String(v.first).trim(), last: String(v.last).trim(), email: email.toLowerCase(), programme: v.programme, year } };
}
export function registerStudent(state, v, user, now) {
  const r = validateStudent(state, v);
  if (!r.ok) return r;
  const s = { id: nextId(state, 'student'), ...r.value, status: 'ACTIVE', template: null, registeredAt: now };
  state.students.push(s);
  addAudit(state, user, 'STUDENT_REGISTERED', s.studentNo, `${fullName(s)}, ${s.programme} year ${s.year}`, now);
  return { ok: true, student: s };
}
export function updateStudent(state, id, v, user, now) {
  const s = findStudent(state, id);
  if (!s) return fail('Student not found.');
  const r = validateStudent(state, v, s.id);
  if (!r.ok) return r;
  const changed = Object.keys(r.value).filter(k => s[k] !== r.value[k]);
  if (!changed.length) return { ok: true, student: s, unchanged: true };
  Object.assign(s, r.value);
  addAudit(state, user, 'STUDENT_UPDATED', s.studentNo, `Changed ${changed.map(k => ({ studentNo: 'student ID', first: 'first name', last: 'last name' }[k] || k)).join(', ')}`, now);
  return { ok: true, student: s };
}
export function setStudentStatus(state, id, status, user, now) {
  const s = findStudent(state, id);
  if (!s) return fail('Student not found.');
  if (!STUDENT_STATUSES.includes(status)) return fail('Unknown status.');
  if (s.status === status) return fail(`The student is already ${label(status).toLowerCase()}.`);
  const from = s.status;
  s.status = status;
  addAudit(state, user, status === 'SUSPENDED' ? 'STUDENT_SUSPENDED' : 'STUDENT_REACTIVATED', s.studentNo, `${label(from)} → ${label(status)}`, now);
  return { ok: true, student: s };
}

// ---------- Exam sessions ----------
/** "2026-12-14" + "09:30" -> local timestamp, or NaN. */
export function parseLocal(day, hm) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '') || !/^\d{2}:\d{2}$/.test(hm || '')) return NaN;
  return new Date(`${day}T${hm}:00`).getTime();
}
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
  if (end - start > RULES.maxSessionHours * 36e5) return fail(`A session can last at most ${RULES.maxSessionHours} hours.`, 'end');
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
/** Default roster: every student in the course's programme who has not withdrawn. */
export const programmeRoster = (state, courseCode) => {
  const c = findCourse(state, courseCode);
  return c ? state.students.filter(s => s.programme === c.programme && s.status !== 'INACTIVE').map(s => s.id) : [];
};
export function saveSession(state, { values, editingId = null, rosterMode = 'programme', user, now }) {
  const r = validateSession(state, values, editingId, now);
  if (!r.ok) return r;
  if (editingId != null) {
    const s = findSession(state, editingId);
    Object.assign(s, r.value);
    addAudit(state, user, 'SESSION_UPDATED', sessionRef(s), `${s.course} · ${s.hall} · ${dateTime(s.start)}`, now);
    return { ok: true, session: s };
  }
  const s = { id: nextId(state, 'session'), ...r.value, roster: rosterMode === 'programme' ? programmeRoster(state, r.value.course) : [], cancelled: false };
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
  const unknown = ids.find(x => !findStudent(state, x));
  if (unknown) return fail('One of the selected students does not exist.');
  const kept = state.records.filter(r => r.sessionId === s.id && !ids.includes(r.studentId));
  if (kept.length) return fail(`${fullName(findStudent(state, kept[0].studentId))} already has an attendance record; keep them on the roster.`);
  const added = ids.filter(x => !s.roster.includes(x)).length, removed = s.roster.filter(x => !ids.includes(x)).length;
  s.roster = ids;
  if (added || removed) addAudit(state, user, 'ROSTER_UPDATED', sessionRef(s), `${added} added, ${removed} removed, ${ids.length} on roster`, now);
  return { ok: true, session: s, added, removed };
}
export const sessionRef = s => `EXM-${String(s.id).padStart(4, '0')}`;

// ---------- Attendance figures ----------
const recordsOf = (state, sessionId) => state.records.filter(r => r.sessionId === sessionId);
/** A roster student's status for a session: the record's status, or ABSENT / NOT_CHECKED_IN / UPCOMING when there is none. */
export function effectiveStatus(state, session, studentId, now) {
  const r = state.records.find(x => x.sessionId === session.id && x.studentId === studentId);
  if (r) return r.status;
  const st = sessionStatus(session, now);
  if (st === 'COMPLETED') return 'ABSENT';
  if (st === 'SCHEDULED' && now < checkInWindow(session, now).opensAt) return 'UPCOMING';
  return 'NOT_CHECKED_IN';
}
/** Rate = attended (present + late) / (roster − excused). Returns null when there is nothing to divide by. */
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
    roster, present, late, excused, absent, pending: count('PENDING_VERIFICATION'),
    notCheckedIn: completed ? 0 : notCheckedIn, checkedIn: present + late,
    overrides: recs.filter(r => r.override).length,
    refused: state.attempts.filter(a => a.sessionId === session.id).length,
    rate: rate(present + late, roster, excused)
  };
}
/** Every session a student is on the roster of (not cancelled), newest first, with their status. */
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

// ---------- Reports ----------
const inCourses = (courses, code) => !courses || courses.includes(code);
/** Sessions that have started (in progress or completed), optionally limited to some courses. */
export function sessionReport(state, now, { courses } = {}) {
  return state.sessions
    .filter(s => inCourses(courses, s.course) && ['IN_PROGRESS', 'COMPLETED'].includes(sessionStatus(s, now)))
    .sort((a, b) => b.start - a.start)
    .map(s => ({ session: s, status: sessionStatus(s, now), ...sessionStats(state, s, now) }));
}
/** One row per student with completed sessions in the given courses. */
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

// ---------- Dashboards ----------
export function adminMetrics(state, now) {
  const active = state.students.filter(s => s.status === 'ACTIVE');
  const today = state.records.filter(r => sameDay(r.time, now) && r.time <= now);
  return {
    activeSessions: state.sessions.filter(s => sessionStatus(s, now) === 'IN_PROGRESS').length,
    checkedInToday: today.filter(r => r.status === 'PRESENT' || r.status === 'LATE').length,
    lateToday: today.filter(r => r.status === 'LATE').length,
    refusedToday: state.attempts.filter(a => sameDay(a.time, now)).length,
    overrides7d: state.records.filter(r => r.override && now - r.override.at <= 7 * DAY).length,
    enrolled: active.filter(s => s.template).length,
    activeStudents: active.length,
    coverage: active.length ? round(active.filter(s => s.template).length / active.length, 4) : 0
  };
}
/** Active students on upcoming or open rosters who have no face template yet. */
export function unenrolledOnRosters(state, now) {
  const open = state.sessions.filter(s => ['SCHEDULED', 'IN_PROGRESS'].includes(sessionStatus(s, now)));
  const ids = new Set(open.flatMap(s => s.roster));
  return state.students.filter(s => ids.has(s.id) && s.status === 'ACTIVE' && !s.template);
}
export const nextSessionFor = (state, studentId, now) => state.sessions
  .filter(s => s.roster.includes(studentId) && ['SCHEDULED', 'IN_PROGRESS'].includes(sessionStatus(s, now)))
  .sort((a, b) => a.start - b.start)[0] || null;

// ---------- Audit ----------
export function addAudit(state, user, action, target, detail, now) {
  const e = { id: nextId(state, 'audit'), at: now, actorId: user ? user.id : null, actorName: user ? user.name : 'System', role: user ? user.role : 'SYSTEM', action, target, detail };
  state.audit.push(e);
  return e;
}

// ---------- CSV ----------
export const csvFilename = (prefix, now) => `${prefix}_${isoDay(now)}.csv`;
/** Attendance export: same columns as the original (N/A when empty), plus roster students with no record. */
export function attendanceCsv(state, session, now) {
  const course = findCourse(state, session.course);
  const rows = [['Student ID', 'Student Name', 'Course', 'Date', 'Status', 'Check-in Time', 'Method']];
  session.roster.map(id => findStudent(state, id)).filter(Boolean).sort((a, b) => a.studentNo.localeCompare(b.studentNo)).forEach(st => {
    const r = state.records.find(x => x.sessionId === session.id && x.studentId === st.id);
    rows.push([st.studentNo, fullName(st), `${session.course} - ${course ? course.name : ''}`, isoDay(session.start),
      r ? r.status : effectiveStatus(state, session, st.id, now), r && r.time ? dateTime(r.time) : 'N/A', r && r.method ? r.method : 'N/A']);
  });
  return csv(rows);
}
const pctCell = r => r == null ? 'N/A' : (r * 100).toFixed(1) + '%';
export function sessionReportCsv(state, rows) {
  return csv([['Session', 'Course', 'Course Name', 'Date', 'Hall', 'Status', 'Roster', 'Present', 'Late', 'Absent', 'Excused', 'Overrides', 'Attendance Rate'],
    ...rows.map(r => [sessionRef(r.session), r.session.course, findCourse(state, r.session.course)?.name || '', dateTime(r.session.start), r.session.hall, r.status, r.roster, r.present, r.late, r.absent, r.excused, r.overrides, pctCell(r.rate)])]);
}
export function studentReportCsv(rows) {
  return csv([['Student ID', 'Student Name', 'Programme', 'Sessions', 'Attended', 'Late', 'Absent', 'Excused', 'Attendance Rate'],
    ...rows.map(r => [r.student.studentNo, fullName(r.student), r.student.programme, r.sessions, r.attended, r.late, r.absent, r.excused, pctCell(r.rate)])]);
}
export function courseReportCsv(rows) {
  return csv([['Course', 'Course Name', 'Programme', 'Completed Sessions', 'Upcoming Sessions', 'Roster Places', 'Attended', 'Late', 'Excused', 'Overrides', 'Attendance Rate', 'Students Below 75%'],
    ...rows.map(r => [r.course.code, r.course.name, r.course.programme, r.sessions, r.upcoming, r.roster, r.attended, r.late, r.excused, r.overrides, pctCell(r.rate), r.lowStudents])]);
}
