import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../student-verification/rules.js';
import { seed } from '../student-verification/data.js';

const MIN = 6e4, HOUR = 36e5;
const admin = { id: 1, name: 'Meron Example', role: 'ADMINISTRATOR' };
const inv = { id: 2, name: 'Dawit Sample', role: 'INVIGILATOR' };
const otherInv = { id: 4, name: 'Hana Demo', role: 'INVIGILATOR' };
const faculty = { id: 3, name: 'Liya Example', role: 'FACULTY' };

/** Small hand-made state: one session starting at T, three students. */
function mini(T = Date.UTC(2026, 11, 14, 9)) {
  return {
    anchor: T, __ids: { record: 10, attempt: 1, audit: 1, student: 4, session: 2 },
    users: [admin, inv, faculty, otherInv].map(u => ({ ...u, username: u.name.split(' ')[0].toLowerCase() })),
    programmes: [{ code: 'SE', name: 'BSc Software Engineering' }, { code: 'CS', name: 'BSc Computer Science' }],
    courses: [{ code: 'SE-401', name: 'Software Architecture', programme: 'SE', facultyId: 3 }, { code: 'CS-330', name: 'Database Systems', programme: 'CS', facultyId: 5 }],
    students: [
      { id: 1, studentNo: 'STU-1001', first: 'Abebe', last: 'Sample', email: 'abebe@students.example', programme: 'SE', year: 3, status: 'ACTIVE', registeredAt: T, template: { ref: 'x', quality: 0.8, frames: 5, at: T - 864e5, dims: 512 } },
      { id: 2, studentNo: 'STU-1002', first: 'Bethel', last: 'Example', email: 'bethel@students.example', programme: 'SE', year: 3, status: 'SUSPENDED', registeredAt: T, template: { ref: 'y', quality: 0.7, frames: 5, at: T, dims: 512 } },
      { id: 3, studentNo: 'STU-1003', first: 'Chala', last: 'Demo', email: 'chala@students.example', programme: 'SE', year: 4, status: 'ACTIVE', registeredAt: T, template: null }
    ],
    sessions: [{ id: 1, course: 'SE-401', type: 'Final', hall: 'Hall A', start: T, end: T + 2 * HOUR, invigilatorId: 2, roster: [1, 2, 3], cancelled: false }],
    records: [], attempts: [], audit: []
  };
}
const goodFace = { blinks: 2, quality: 0.7, qualitySource: 'sample', similarity: 0.9, maxOther: 0.3 };
const inHall = { distanceM: 10 };
const check = (st, now, over = {}) => R.evaluateCheckIn({ state: st, sessionId: 1, studentId: 1, now, face: { ...goodFace, ...(over.face || {}) }, location: over.location || inHall, ...(over.args || {}) });

test('thresholds match the original services', () => {
  assert.equal(R.RULES.verifyQuality, 0.35);
  assert.equal(R.RULES.similarity, 0.55);
  assert.equal(R.RULES.uniqOther, 0.70);
  assert.equal(R.RULES.uniqMargin, 0.10);
  assert.equal(R.RULES.confidence, 0.80);
  assert.equal(R.RULES.earlyMin, 30);
  assert.equal(R.RULES.lateMin, 15);
  assert.equal(R.RULES.reasonMax, 200);
  assert.deepEqual(R.RULES.overrideRoles, ['INVIGILATOR', 'ADMINISTRATOR']);
});

test('authenticate: sample password, case-insensitive username, wrong credentials', () => {
  const st = mini();
  assert.equal(R.authenticate(st, 'Meron', 'demo1234').ok, true);
  const bad = R.authenticate(st, 'meron', 'nope');
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'Wrong username or password.');
  assert.equal(R.authenticate(st, 'ghost', 'demo1234').ok, false);
});

test('quality score uses the six weights and stays in 0..1', () => {
  assert.equal(R.qualityScore({ sharpness: 1, brightness: 1, contrast: 1, size: 1, pose: 1, symmetry: 1 }), 1);
  assert.equal(R.qualityScore({}), 0);
  assert.equal(R.qualityScore({ sharpness: 1 }), 0.22);
  assert.equal(R.qualityScore({ brightness: 2 }), 0.2);   // clamped
});

test('measureFrame: flat grey is bright but has no contrast or sharpness; a checkerboard is sharp', () => {
  const w = 16, h = 12, grey = new Uint8ClampedArray(w * h * 4).fill(128);
  const m = R.measureFrame(grey, w, h);
  assert.equal(m.brightness, 1); assert.equal(m.contrast, 0); assert.equal(m.sharpness, 0);
  const board = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = (x + y) % 2 ? 255 : 0; board.set([v, v, v, 255], (y * w + x) * 4); }
  const b = R.measureFrame(board, w, h);
  assert.equal(b.sharpness, 1); assert.equal(b.contrast, 1);
  const q = R.cameraFrameQuality(board, w, h);
  assert.ok(q.quality > 0.35 && q.quality <= 1);
});

test('enrolment keeps frames >= 0.35 and averages the best five', () => {
  const r = R.aggregateEnrolment([0.9, 0.2, 0.8, 0.7, 0.6, 0.5, 0.4, 0.34]);
  assert.equal(r.ok, true);
  assert.deepEqual(r.kept, [0.9, 0.8, 0.7, 0.6, 0.5]);
  assert.equal(r.quality, 0.7);
  assert.equal(r.dropped, 2);
  assert.deepEqual(r.keptIdx, [0, 2, 3, 4, 5]);
  const few = R.aggregateEnrolment([0.35, 0.1]);
  assert.equal(few.ok, true); assert.equal(few.used, 1); assert.equal(few.quality, 0.35);
  const none = R.aggregateEnrolment([0.1, 0.34]);
  assert.equal(none.ok, false); assert.match(none.error, /0\.35/);
});

test('enrolment needs an active student, consent and good frames; saves a template and audits', () => {
  const st = mini(), now = st.anchor;
  const agg = R.aggregateEnrolment([0.8, 0.7, 0.6]);
  assert.equal(R.enrolStudent(st, { studentId: 3, consent: false, aggregate: agg, source: 'sample', ref: 'r', user: admin, now }).field, 'consent');
  assert.equal(R.enrolStudent(st, { studentId: 2, consent: true, aggregate: agg, source: 'sample', ref: 'r', user: admin, now }).ok, false);
  assert.equal(R.enrolStudent(st, { studentId: 3, consent: true, aggregate: null, source: 'sample', ref: 'r', user: admin, now }).ok, false);
  const ok = R.enrolStudent(st, { studentId: 3, consent: true, aggregate: agg, source: 'camera', ref: 'r', user: admin, now });
  assert.equal(ok.ok, true);
  assert.equal(st.students[2].template.quality, 0.7);
  assert.equal(st.students[2].template.frames, 3);
  assert.equal(st.audit.at(-1).action, 'TEMPLATE_ENROLLED');
  assert.equal(R.deleteTemplate(st, { studentId: 3, user: admin, now }).ok, true);
  assert.equal(st.students[2].template, null);
  assert.equal(R.deleteTemplate(st, { studentId: 3, user: admin, now }).ok, false);
});

test('blink counting and the uniqueness rule', () => {
  assert.equal(R.countBlinks([0.3, 0.1, 0.1, 0.3, 0.2, 0.3]), 2);
  assert.equal(R.countBlinks([0.3, 0.31, 0.29]), 0);
  assert.equal(R.uniquenessOk(0.6, 0.69), true);           // closest other below 0.70
  assert.equal(R.uniquenessOk(0.85, 0.74), true);          // beats it by more than 0.10
  assert.equal(R.uniquenessOk(0.84, 0.74), false);         // exactly 0.10 is not enough
  assert.equal(R.uniquenessOk(0.78, 0.72), false);
});

test('simulated scenarios fail at the intended step', () => {
  const st = mini(), now = st.anchor - 10 * MIN;
  const expect = { GENUINE: null, WEAK: 'confidence', LOOKALIKE: 'uniqueness', IMPOSTOR: 'similarity', SPOOF: 'liveness', OUTSIDE: 'geofence' };
  for (const [sc, step] of Object.entries(expect)) {
    for (let i = 0; i < 20; i++) {
      const f = R.simulateFace(Math.random, sc);
      const r = R.evaluateCheckIn({ state: st, sessionId: 1, studentId: 1, now, face: { ...f, quality: f.sampleQuality, qualitySource: 'sample' }, location: f });
      assert.equal(r.ok ? null : r.failed, step, sc);
    }
  }
});

test('check-in window: opens 30 min before, LATE after start + 15, closed after end', () => {
  const st = mini(), T = st.anchor;
  assert.equal(R.checkInWindow(st.sessions[0], T - 31 * MIN).phase, 'TOO_EARLY');
  assert.equal(R.checkInWindow(st.sessions[0], T - 30 * MIN).phase, 'ON_TIME');
  assert.equal(R.checkInWindow(st.sessions[0], T + 15 * MIN).phase, 'ON_TIME');
  assert.equal(R.checkInWindow(st.sessions[0], T + 15 * MIN + 1).phase, 'LATE');
  assert.equal(R.checkInWindow(st.sessions[0], T + 2 * HOUR).phase, 'ENDED');
  assert.equal(check(st, T - 31 * MIN).failed, 'timing');
  assert.equal(check(st, T + 5 * MIN).status, 'PRESENT');
  assert.equal(check(st, T + 16 * MIN).status, 'LATE');
  assert.equal(check(st, T + 3 * HOUR).failed, 'timing');
  st.sessions[0].cancelled = true;
  assert.equal(check(st, T).failed, 'timing');
  assert.equal(R.sessionStatus(st.sessions[0], T), 'CANCELLED');
});

test('check-in pipeline: every gate, in order, with later steps not run', () => {
  const st = mini(), now = st.anchor;
  const r = check(st, now, { face: { blinks: 1 } });
  assert.equal(r.failed, 'liveness');
  assert.ok(r.steps.slice(1).every(s => s.ok === null));
  assert.equal(r.steps.length, R.CHECKIN_STEPS.length);
  assert.equal(check(st, now, { face: { quality: 0.34 } }).failed, 'quality');
  assert.equal(check(st, now, { face: { quality: 0.35 } }).ok, true);
  assert.equal(check(st, now, { args: { studentId: 3 } }).failed, 'template');
  assert.equal(check(st, now, { face: { similarity: 0.54 } }).failed, 'similarity');
  assert.equal(check(st, now, { face: { similarity: 0.8, maxOther: 0.75 } }).failed, 'uniqueness');
  assert.equal(check(st, now, { args: { studentId: 2 } }).failed, 'roster');            // suspended
  assert.equal(check(st, now, { location: { distanceM: 51 } }).failed, 'geofence');
  assert.equal(check(st, now, { location: { distanceM: 50 } }).ok, true);
  assert.equal(check(st, now, { face: { similarity: 0.79 } }).failed, 'confidence');
  assert.equal(check(st, now, { face: { similarity: 0.8 } }).ok, true);
  const simulated = R.CHECKIN_STEPS.filter(s => s.simulated).map(s => s.key);
  assert.deepEqual(simulated, ['liveness', 'similarity', 'uniqueness', 'geofence']);
});

test('check-in refuses students not on the roster and duplicates', () => {
  const st = mini(), now = st.anchor;
  st.sessions[0].roster = [2, 3];
  assert.match(check(st, now).reason, /not on the roster/);
  st.sessions[0].roster = [1, 2, 3];
  const r = check(st, now);
  R.recordCheckIn(st, { result: r, sessionId: 1, studentId: 1, user: inv, now, source: 'sample' });
  assert.equal(st.records.length, 1);
  assert.equal(st.records[0].confidence, 0.9);
  assert.equal(st.records[0].method, 'FACIAL_RECOGNITION');
  const again = check(st, now + MIN);
  assert.match(again.reason, /Already checked in/);
  R.recordCheckIn(st, { result: again, sessionId: 1, studentId: 1, user: inv, now, source: 'sample' });
  assert.equal(st.records.length, 1);
  assert.equal(st.attempts.length, 1);
  assert.equal(st.attempts[0].step, 'roster');
});

test('override: roles, own sessions, window, reason required and at most 200 characters', () => {
  const st = mini(), now = st.anchor + 30 * MIN;
  const base = { sessionId: 1, studentId: 3, status: 'EXCUSED', reason: 'Medical certificate', now };
  assert.equal(R.applyOverride(st, { ...base, user: faculty }).ok, false);
  assert.match(R.applyOverride(st, { ...base, user: otherInv }).error, /sessions you invigilate/);
  assert.equal(R.applyOverride(st, { ...base, user: inv, reason: '   ' }).field, 'reason');
  assert.equal(R.applyOverride(st, { ...base, user: inv, reason: 'x'.repeat(201) }).field, 'reason');
  assert.equal(R.applyOverride(st, { ...base, user: inv, status: 'GONE' }).field, 'status');
  assert.equal(R.applyOverride(st, { ...base, user: inv, now: st.anchor - 31 * MIN }).ok, false);
  const ok = R.applyOverride(st, { ...base, user: inv, reason: 'x'.repeat(200) });
  assert.equal(ok.ok, true);
  assert.equal(ok.record.method, 'MANUAL_VERIFICATION');
  assert.equal(ok.record.override.from, null);
  assert.equal(st.audit.at(-1).action, 'ATTENDANCE_OVERRIDE');
  assert.equal(R.applyOverride(st, { ...base, user: admin }).field, 'status');           // already excused
  const change = R.applyOverride(st, { ...base, user: admin, status: 'PRESENT', reason: 'Arrived with a note' });
  assert.equal(change.record.override.from, 'EXCUSED');
  assert.equal(st.records.length, 1);
  assert.equal(R.canOverrideSession(inv, st.sessions[0], now), true);
  assert.equal(R.canOverrideSession(otherInv, st.sessions[0], now), false);
  assert.equal(R.canOverrideSession(faculty, st.sessions[0], now), false);
});

test('student validation, register, update, suspend and reactivate', () => {
  const st = mini(), now = st.anchor;
  const v = { studentNo: 'stu-2001', first: 'Dina', last: 'Placeholder', email: 'Dina@Students.example', programme: 'SE', year: 2 };
  assert.equal(R.validateStudent(st, { ...v, studentNo: '' }).field, 'studentNo');
  assert.equal(R.validateStudent(st, { ...v, studentNo: 'X'.repeat(21) }).field, 'studentNo');
  assert.equal(R.validateStudent(st, { ...v, studentNo: 'STU 1' }).field, 'studentNo');
  assert.equal(R.validateStudent(st, { ...v, studentNo: 'stu-1001' }).field, 'studentNo');
  assert.equal(R.validateStudent(st, { ...v, first: ' ' }).field, 'first');
  assert.equal(R.validateStudent(st, { ...v, email: 'nope' }).field, 'email');
  assert.equal(R.validateStudent(st, { ...v, email: 'ABEBE@students.example' }).field, 'email');
  assert.equal(R.validateStudent(st, { ...v, programme: 'XX' }).field, 'programme');
  assert.equal(R.validateStudent(st, { ...v, year: 6 }).field, 'year');
  const r = R.registerStudent(st, v, admin, now);
  assert.equal(r.ok, true);
  assert.equal(r.student.studentNo, 'STU-2001');
  assert.equal(r.student.email, 'dina@students.example');
  assert.equal(r.student.status, 'ACTIVE');
  assert.equal(R.updateStudent(st, r.student.id, { ...v, year: 3 }, admin, now).ok, true);
  assert.equal(R.updateStudent(st, r.student.id, { ...v, year: 3 }, admin, now).unchanged, true);
  assert.equal(R.updateStudent(st, 1, { ...v, studentNo: 'STU-2001' }, admin, now).field, 'studentNo');
  assert.equal(R.setStudentStatus(st, 1, 'SUSPENDED', admin, now).ok, true);
  assert.equal(R.setStudentStatus(st, 1, 'SUSPENDED', admin, now).ok, false);
  assert.equal(R.setStudentStatus(st, 1, 'ACTIVE', admin, now).ok, true);
  assert.deepEqual(st.audit.map(a => a.action), ['STUDENT_REGISTERED', 'STUDENT_UPDATED', 'STUDENT_SUSPENDED', 'STUDENT_REACTIVATED']);
});

test('session validation: future start, duration, hall and invigilator clashes', () => {
  const st = mini(), T = st.anchor, now = T - 24 * HOUR;
  const d = new Date(T); const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hm = t => { const x = new Date(t); return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };
  const v = { course: 'CS-330', type: 'Final', hall: 'Hall B', date: iso, start: hm(T), end: hm(T + HOUR), invigilatorId: '4' };
  assert.equal(R.validateSession(st, v, null, now).ok, true);
  assert.equal(R.validateSession(st, { ...v, course: 'NOPE' }, null, now).field, 'course');
  assert.equal(R.validateSession(st, { ...v, date: 'x' }, null, now).field, 'date');
  assert.equal(R.validateSession(st, { ...v, end: hm(T - HOUR) }, null, now).field, 'end');
  assert.equal(R.validateSession(st, { ...v, hall: 'Hall A' }, null, now).field, 'hall');
  assert.equal(R.validateSession(st, { ...v, invigilatorId: '2' }, null, now).field, 'invigilatorId');
  assert.equal(R.validateSession(st, { ...v, invigilatorId: '3' }, null, now).field, 'invigilatorId');   // faculty, not an invigilator
  assert.equal(R.validateSession(st, v, null, T + HOUR).field, 'start');
  const saved = R.saveSession(st, { values: v, rosterMode: 'programme', user: admin, now });
  assert.equal(saved.ok, true);
  assert.deepEqual(saved.session.roster, []);   // no CS students in this state
  assert.equal(R.validateSession(st, { ...v }, 1, T + 3 * HOUR).ok, false);   // completed session cannot be edited
});

test('cancel and roster changes', () => {
  const st = mini(), T = st.anchor;
  assert.equal(R.cancelSession(st, { id: 1, reason: '', user: admin, now: T - HOUR }).field, 'reason');
  assert.equal(R.cancelSession(st, { id: 1, reason: 'x', user: admin, now: T + 3 * HOUR }).ok, false);
  st.records.push({ id: 1, sessionId: 1, studentId: 1, time: T, status: 'PRESENT', method: 'FACIAL_RECOGNITION', confidence: 0.9, override: null });
  assert.match(R.setRoster(st, { id: 1, studentIds: [2, 3], user: admin, now: T }).error, /already has an attendance record/);
  const r = R.setRoster(st, { id: 1, studentIds: [1, 3], user: admin, now: T });
  assert.equal(r.ok, true); assert.equal(r.removed, 1); assert.equal(r.added, 0);
  assert.equal(R.cancelSession(st, { id: 1, reason: 'Hall flooded', user: admin, now: T }).ok, true);
  assert.equal(R.cancelSession(st, { id: 1, reason: 'again', user: admin, now: T }).ok, false);
  assert.equal(R.setRoster(st, { id: 1, studentIds: [1], user: admin, now: T }).ok, false);
});

test('attendance figures: implied absentees only after the session ends; excused left out of the rate', () => {
  const st = mini(), T = st.anchor;
  st.records.push({ id: 1, sessionId: 1, studentId: 1, time: T, status: 'PRESENT', override: null });
  st.records.push({ id: 2, sessionId: 1, studentId: 3, time: T, status: 'EXCUSED', override: { reason: 'x', at: T } });
  const live = R.sessionStats(st, st.sessions[0], T + MIN);
  assert.equal(live.notCheckedIn, 1); assert.equal(live.absent, 0); assert.equal(live.overrides, 1);
  const done = R.sessionStats(st, st.sessions[0], T + 3 * HOUR);
  assert.equal(done.absent, 1); assert.equal(done.notCheckedIn, 0);
  assert.equal(done.rate, 0.5);   // 1 attended / (3 roster - 1 excused)
  assert.equal(R.effectiveStatus(st, st.sessions[0], 2, T + 3 * HOUR), 'ABSENT');
  assert.equal(R.effectiveStatus(st, st.sessions[0], 2, T - HOUR), 'UPCOMING');
  assert.equal(R.effectiveStatus(st, st.sessions[0], 2, T - 10 * MIN), 'NOT_CHECKED_IN');
  assert.equal(R.rate(0, 0), null);
  const sr = R.studentReport(st, T + 3 * HOUR);
  assert.equal(sr.find(r => r.student.id === 3).rate, null);
  assert.equal(sr.find(r => r.student.id === 1).rate, 1);
  const cr = R.courseReport(st, T + 3 * HOUR, { courses: ['SE-401'] });
  assert.equal(cr.length, 1); assert.equal(cr[0].sessions, 1); assert.equal(cr[0].rate, 0.5);
  assert.equal(R.sessionReport(st, T - HOUR).length, 0);
  assert.equal(R.sessionReport(st, T + MIN, { courses: ['CS-330'] }).length, 0);
});

test('CSV output: original headers, N/A fallbacks, quoting and file name', () => {
  const st = mini(), T = st.anchor;
  st.students[0].last = 'Sample, Jr';
  st.records.push({ id: 1, sessionId: 1, studentId: 1, time: T, status: 'PRESENT', method: 'FACIAL_RECOGNITION', override: null });
  const lines = R.attendanceCsv(st, st.sessions[0], T + 3 * HOUR).split('\n');
  assert.equal(lines[0], 'Student ID,Student Name,Course,Date,Status,Check-in Time,Method');
  assert.equal(lines.length, 4);
  assert.match(lines[1], /^STU-1001,"Abebe Sample, Jr",SE-401 - Software Architecture,/);
  assert.match(lines[2], /ABSENT,N\/A,N\/A$/);
  assert.equal(R.csvFilename('attendance', new Date(2026, 11, 14, 10)), 'attendance_2026-12-14.csv');
  const rep = R.sessionReportCsv(st, R.sessionReport(st, T + 3 * HOUR)).split('\n');
  assert.equal(rep.length, 2);
  assert.match(rep[1], /33\.3%$/);
  assert.match(R.courseReportCsv(R.courseReport(st, T + 3 * HOUR)).split('\n')[0], /^Course,Course Name/);
  assert.match(R.studentReportCsv(R.studentReport(st, T + 3 * HOUR)).split('\n')[0], /^Student ID,Student Name/);
});

test('re-anchoring shifts every timestamp by the time since the anchor', () => {
  const st = mini(), T = st.anchor;
  st.records.push({ id: 1, sessionId: 1, studentId: 1, time: T, status: 'PRESENT', override: { at: T + 1 } });
  st.attempts.push({ id: 1, time: T }); st.audit.push({ id: 1, at: T });
  assert.equal(R.reanchor(st, T + 30 * 1000), 0);   // under a minute: no shift
  const d = R.reanchor(st, T + HOUR);
  assert.equal(d, HOUR);
  assert.equal(st.sessions[0].start, T + HOUR);
  assert.equal(st.records[0].time, T + HOUR);
  assert.equal(st.records[0].override.at, T + 1 + HOUR);
  assert.equal(st.students[0].template.at, T - 864e5 + HOUR);
  assert.equal(st.anchor, T + HOUR);
});

test('sample data is consistent and exercises every state', () => {
  const st = seed(), now = Date.now();
  assert.ok(st.students.length >= 40);
  assert.equal(new Set(st.programmes.map(p => p.code)).size, 3);
  assert.equal(st.courses.length, 8);
  const statuses = st.sessions.map(s => R.sessionStatus(s, now));
  for (const x of ['COMPLETED', 'IN_PROGRESS', 'SCHEDULED', 'CANCELLED']) assert.ok(statuses.includes(x), x);
  assert.ok(st.students.some(s => s.status === 'SUSPENDED'));
  assert.ok(st.students.some(s => s.status === 'ACTIVE' && !s.template));
  const keys = st.records.map(r => `${r.sessionId}-${r.studentId}`);
  assert.equal(new Set(keys).size, keys.length, 'one record per student per session');
  assert.ok(st.records.every(r => R.ATTENDANCE_STATUSES.includes(r.status)));
  for (const a of st.sessions) for (const b of st.sessions) {
    if (a.id >= b.id || a.cancelled || b.cancelled || !(a.start < b.end && b.start < a.end)) continue;
    assert.notEqual(a.hall, b.hall, 'hall clash');
    assert.notEqual(a.invigilatorId, b.invigilatorId, 'invigilator clash');
  }
  assert.ok(st.students.every(s => /@students\.example$/.test(s.email)));
  assert.equal(R.authenticate(st, 'invigilator', 'demo1234').user.role, 'INVIGILATOR');
  assert.equal(R.authenticate(st, 'faculty', 'demo1234').user.role, 'FACULTY');
  // ids continue after the seed
  const before = st.records.length;
  const id = R.nextId(st, 'record');
  assert.ok(id > Math.max(...st.records.map(r => r.id)));
  assert.equal(st.records.length, before);
});
