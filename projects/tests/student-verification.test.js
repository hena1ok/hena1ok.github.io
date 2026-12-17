import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../student-verification/rules.js';
import { seed } from '../student-verification/data.js';
import { isoDay } from '../kit/format.js';

const MIN = 6e4, HOUR = 36e5, DAY = 864e5;
const admin = { id: 1, name: 'Meron Example', role: 'ADMINISTRATOR' };
const inv = { id: 2, name: 'Dawit Sample', role: 'INVIGILATOR' };
const lecturer = { id: 3, name: 'Liya Example', role: 'LECTURER' };
const otherInv = { id: 4, name: 'Hana Mockford', role: 'INVIGILATOR' };
const lecturer2 = { id: 5, name: 'Yonas Placeholder', role: 'LECTURER' };

/**
 * Small hand-made state. T is a Monday at noon (local time). Term: 14 weeks, T in week 10.
 * Section 1 (SE-401-A, lecturer 3): students 1-3, Monday and Wednesday 08:30-10:30.
 * Section 2 (CS-330-A, lecturer 5): student 1, Tuesday 08:30-10:30. One exam session (SE-401) starting at T.
 */
function build(T = new Date(2026, 11, 14, 12, 0).getTime()) {
  const termStart = R.addDays(R.weekStart(T), -63);
  const st = {
    anchor: T, calAnchor: R.dayStart(T), __ids: { record: 10, attempt: 1, audit: 1, student: 4, session: 2 },
    settings: R.defaultSettings(termStart, R.addDays(termStart, 13 * 7 + 5), []),
    codes: R.DEFAULT_CODES.map(c => ({ ...c })),
    users: [admin, inv, lecturer, otherInv, lecturer2].map(u => ({ ...u, username: u.name.split(' ')[0].toLowerCase() })),
    programmes: [{ code: 'SE', name: 'BSc Software Engineering' }, { code: 'CS', name: 'BSc Computer Science' }],
    courses: [{ code: 'SE-401', name: 'Software Architecture', programme: 'SE', lecturerId: 3, credits: 3 }, { code: 'CS-330', name: 'Database Systems', programme: 'CS', lecturerId: 5, credits: 3 }],
    students: [
      { id: 1, studentNo: 'STU-1001', first: 'Abebe', last: 'Sample', email: 'abebe@students.example', programme: 'SE', year: 3, status: 'ACTIVE', registeredAt: T, template: { ref: 'x', quality: 0.8, frames: 5, at: T - DAY, dims: 512 },
        guardian: { name: 'Almaz Sample', relation: 'Parent', email: 'almaz@example.com', phone: '0900000101', optIn: true } },
      { id: 2, studentNo: 'STU-1002', first: 'Bethel', last: 'Example', email: 'bethel@students.example', programme: 'SE', year: 3, status: 'SUSPENDED', registeredAt: T, template: { ref: 'y', quality: 0.7, frames: 5, at: T, dims: 512 }, guardian: null },
      { id: 3, studentNo: 'STU-1003', first: 'Chala', last: 'Mockford', email: 'chala@students.example', programme: 'SE', year: 4, status: 'ACTIVE', registeredAt: T, template: null, guardian: null }
    ],
    sections: [
      { id: 1, course: 'SE-401', code: 'A', lecturerId: 3, studentIds: [1, 2, 3], slots: [{ day: 1, start: '08:30', end: '10:30', room: 'R101' }, { day: 3, start: '08:30', end: '10:30', room: 'R101' }] },
      { id: 2, course: 'CS-330', code: 'A', lecturerId: 5, studentIds: [1], slots: [{ day: 2, start: '08:30', end: '10:30', room: 'R102' }] }
    ],
    meetings: [], excuses: [], interventions: [], outbox: [], waivers: [], alertState: { tiers: {}, barred: {} },
    sessions: [{ id: 1, course: 'SE-401', type: 'Final', hall: 'Hall A', start: T, end: T + 2 * HOUR, invigilatorId: 2, roster: [1, 2, 3], cancelled: false, seats: {}, seatPlan: null }],
    records: [], attempts: [], incidents: [], audit: []
  };
  st.meetings = R.generateMeetings(st);
  return st;
}
/** Marks every past meeting of a section as taken; code(sid, n) gives the code of the n-th meeting. */
function takeAll(st, sectionId, until, code) {
  const ms = st.meetings.filter(m => m.sectionId === sectionId && m.end <= until);
  ms.forEach((m, n) => { m.takenAt = m.end; m.takenBy = 3; R.findSection(st, sectionId).studentIds.forEach(id => { m.marks[id] = { c: code(id, n) }; }); });
  return ms;
}
const goodFace = { blinks: 2, quality: 0.7, qualitySource: 'sample', similarity: 0.9, maxOther: 0.3 };
const inHall = { distanceM: 10 };
const check = (st, now, over = {}) => R.evaluateCheckIn({ state: st, sessionId: 1, studentId: 1, now, face: { ...goodFace, ...(over.face || {}) }, location: over.location || inHall, ...(over.args || {}) });

// ---------------------------------------------------------------- exam check-in (original rules)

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
  assert.equal(R.DEFAULT_SETTINGS.examEarlyMin, 30);
  assert.equal(R.DEFAULT_SETTINGS.examLateMin, 15);
});

test('authenticate: sample password, case-insensitive username, wrong credentials', () => {
  const st = build();
  assert.equal(R.authenticate(st, 'Meron', 'sample1234').ok, true);
  const bad = R.authenticate(st, 'meron', 'nope');
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'Wrong username or password.');
  assert.equal(R.authenticate(st, 'ghost', 'sample1234').ok, false);
});

test('quality score, frame measurement and enrolment aggregation', () => {
  assert.equal(R.qualityScore({ sharpness: 1, brightness: 1, contrast: 1, size: 1, pose: 1, symmetry: 1 }), 1);
  assert.equal(R.qualityScore({}), 0);
  assert.equal(R.qualityScore({ sharpness: 1 }), 0.22);
  assert.equal(R.qualityScore({ brightness: 2 }), 0.2);
  const w = 16, h = 12, grey = new Uint8ClampedArray(w * h * 4).fill(128);
  const m = R.measureFrame(grey, w, h);
  assert.equal(m.brightness, 1); assert.equal(m.contrast, 0); assert.equal(m.sharpness, 0);
  const board = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = (x + y) % 2 ? 255 : 0; board.set([v, v, v, 255], (y * w + x) * 4); }
  assert.equal(R.measureFrame(board, w, h).sharpness, 1);
  const r = R.aggregateEnrolment([0.9, 0.2, 0.8, 0.7, 0.6, 0.5, 0.4, 0.34]);
  assert.deepEqual(r.kept, [0.9, 0.8, 0.7, 0.6, 0.5]);
  assert.equal(r.quality, 0.7);
  assert.equal(R.aggregateEnrolment([0.1, 0.34]).ok, false);
});

test('enrolment needs an active student, consent and good frames; saves a template and audits', () => {
  const st = build(), now = st.anchor;
  const agg = R.aggregateEnrolment([0.8, 0.7, 0.6]);
  assert.equal(R.enrolStudent(st, { studentId: 3, consent: false, aggregate: agg, source: 'sample', ref: 'r', user: admin, now }).field, 'consent');
  assert.equal(R.enrolStudent(st, { studentId: 2, consent: true, aggregate: agg, source: 'sample', ref: 'r', user: admin, now }).ok, false);
  assert.equal(R.enrolStudent(st, { studentId: 3, consent: true, aggregate: agg, source: 'camera', ref: 'r', user: admin, now }).ok, true);
  assert.equal(st.students[2].template.quality, 0.7);
  assert.equal(st.audit.at(-1).action, 'TEMPLATE_ENROLLED');
  assert.equal(R.deleteTemplate(st, { studentId: 3, user: admin, now }).ok, true);
  assert.equal(R.deleteTemplate(st, { studentId: 3, user: admin, now }).ok, false);
});

test('blink counting, uniqueness rule and simulated scenarios', () => {
  assert.equal(R.countBlinks([0.3, 0.1, 0.1, 0.3, 0.2, 0.3]), 2);
  assert.equal(R.uniquenessOk(0.6, 0.69), true);
  assert.equal(R.uniquenessOk(0.85, 0.74), true);
  assert.equal(R.uniquenessOk(0.84, 0.74), false);
  const st = build(), now = st.anchor - 10 * MIN;
  const expect = { GENUINE: null, WEAK: 'confidence', LOOKALIKE: 'uniqueness', IMPOSTOR: 'similarity', SPOOF: 'liveness', OUTSIDE: 'geofence' };
  for (const [sc, step] of Object.entries(expect)) for (let i = 0; i < 15; i++) {
    const f = R.simulateFace(Math.random, sc);
    const r = R.evaluateCheckIn({ state: st, sessionId: 1, studentId: 1, now, face: { ...f, quality: f.sampleQuality, qualitySource: 'sample' }, location: f });
    assert.equal(r.ok ? null : r.failed, step, sc);
  }
});

test('check-in window follows the settings: opens 30 min before, LATE after start + 15, closed after end', () => {
  const st = build(), T = st.anchor, s = st.sessions[0];
  assert.equal(R.checkInWindow(s, T - 31 * MIN, st.settings).phase, 'TOO_EARLY');
  assert.equal(R.checkInWindow(s, T - 30 * MIN, st.settings).phase, 'ON_TIME');
  assert.equal(R.checkInWindow(s, T + 15 * MIN + 1, st.settings).phase, 'LATE');
  assert.equal(R.checkInWindow(s, T + 2 * HOUR, st.settings).phase, 'ENDED');
  assert.equal(check(st, T + 5 * MIN).status, 'PRESENT');
  assert.equal(check(st, T + 16 * MIN).status, 'LATE');
  st.settings.examLateMin = 20;
  assert.equal(check(st, T + 16 * MIN).status, 'PRESENT');
  st.settings.examEarlyMin = 10;
  assert.equal(check(st, T - 20 * MIN).failed, 'timing');
  st.sessions[0].cancelled = true;
  assert.equal(check(st, T).failed, 'timing');
});

test('check-in pipeline: every gate in order, later steps not run, seat returned', () => {
  const st = build(), now = st.anchor;
  const r = check(st, now, { face: { blinks: 1 } });
  assert.equal(r.failed, 'liveness');
  assert.ok(r.steps.slice(1).every(s => s.ok === null));
  assert.equal(check(st, now, { face: { quality: 0.34 } }).failed, 'quality');
  assert.equal(check(st, now, { args: { studentId: 3 } }).failed, 'template');
  assert.equal(check(st, now, { face: { similarity: 0.54 } }).failed, 'similarity');
  assert.equal(check(st, now, { face: { similarity: 0.8, maxOther: 0.75 } }).failed, 'uniqueness');
  assert.equal(check(st, now, { args: { studentId: 2 } }).failed, 'roster');
  assert.equal(check(st, now, { location: { distanceM: 51 } }).failed, 'geofence');
  assert.equal(check(st, now, { face: { similarity: 0.79 } }).failed, 'confidence');
  st.sessions[0].seats = { 1: 'B03' };
  assert.equal(check(st, now).seat, 'B03');
  assert.deepEqual(R.CHECKIN_STEPS.filter(s => s.simulated).map(s => s.key), ['liveness', 'similarity', 'uniqueness', 'geofence']);
});

test('check-in refuses students not on the roster and duplicates', () => {
  const st = build(), now = st.anchor;
  st.sessions[0].roster = [2, 3];
  assert.match(check(st, now).reason, /not on the roster/);
  st.sessions[0].roster = [1, 2, 3];
  R.recordCheckIn(st, { result: check(st, now), sessionId: 1, studentId: 1, user: inv, now, source: 'sample' });
  const again = check(st, now + MIN);
  assert.match(again.reason, /Already checked in/);
  R.recordCheckIn(st, { result: again, sessionId: 1, studentId: 1, user: inv, now, source: 'sample' });
  assert.equal(st.records.length, 1);
  assert.equal(st.attempts[0].step, 'roster');
});

test('manual ID admission: only after a failed face step, ID check confirmed, audited and marked MANUAL_ID', () => {
  const st = build(), now = st.anchor + 5 * MIN;
  const base = { sessionId: 1, studentId: 1, reason: 'Student card checked, photo matches', idChecked: true, user: inv, now };
  assert.match(R.manualAdmit(st, base).error, /face check failed/);
  R.recordCheckIn(st, { result: check(st, now, { face: { similarity: 0.4 } }), sessionId: 1, studentId: 1, user: inv, now, source: 'sample' });
  assert.equal(R.manualAdmit(st, { ...base, user: otherInv }).ok, false);
  assert.equal(R.manualAdmit(st, { ...base, idChecked: false }).field, 'idChecked');
  assert.equal(R.manualAdmit(st, { ...base, reason: 'ok' }).field, 'reason');
  const r = R.manualAdmit(st, base);
  assert.equal(r.ok, true);
  assert.equal(r.record.method, 'MANUAL_ID');
  assert.equal(st.audit.at(-1).action, 'MANUAL_ID_ADMIT');
  assert.equal(R.sessionStats(st, st.sessions[0], now).manual, 1);
  assert.match(R.manualAdmit(st, base).error, /Already checked in/);
});

test('override: roles, own sessions, window, reason required and at most 200 characters', () => {
  const st = build(), now = st.anchor + 30 * MIN;
  const base = { sessionId: 1, studentId: 3, status: 'EXCUSED', reason: 'Medical certificate', now };
  assert.equal(R.applyOverride(st, { ...base, user: lecturer }).ok, false);
  assert.match(R.applyOverride(st, { ...base, user: otherInv }).error, /sessions you invigilate/);
  assert.equal(R.applyOverride(st, { ...base, user: inv, reason: '   ' }).field, 'reason');
  assert.equal(R.applyOverride(st, { ...base, user: inv, reason: 'x'.repeat(201) }).field, 'reason');
  const ok = R.applyOverride(st, { ...base, user: inv, reason: 'x'.repeat(200) });
  assert.equal(ok.record.method, 'MANUAL_VERIFICATION');
  assert.equal(st.audit.at(-1).action, 'ATTENDANCE_OVERRIDE');
  assert.equal(R.canOverrideSession(lecturer, st.sessions[0], now, st.settings), false);
});

test('student and guardian validation', () => {
  const st = build(), now = st.anchor;
  const v = { studentNo: 'stu-2001', first: 'Dina', last: 'Placeholder', email: 'Dina@Students.example', programme: 'SE', year: 2 };
  assert.equal(R.validateStudent(st, { ...v, studentNo: 'stu-1001' }).field, 'studentNo');
  assert.equal(R.validateStudent(st, { ...v, email: 'nope' }).field, 'email');
  const r = R.registerStudent(st, v, admin, now);
  assert.equal(r.student.studentNo, 'STU-2001');
  assert.equal(R.setStudentStatus(st, 1, 'SUSPENDED', admin, now).ok, true);
  const g = { name: 'Guardian Example', email: 'g@example.com', phone: '0900000123', optIn: true };
  assert.equal(R.validateGuardian(g).ok, true);
  assert.equal(R.validateGuardian({ ...g, email: 'g@mail.test' }).field, 'email');
  assert.equal(R.validateGuardian({ ...g, phone: '12345' }).field, 'phone');
});

test('exam sessions: validation, course roster by default, cancel and roster changes', () => {
  const st = build(), T = st.anchor, now = T - 24 * HOUR;
  const hm = t => { const x = new Date(t); return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };
  const v = { course: 'CS-330', type: 'Final', hall: 'Hall B', date: isoDay(T), start: hm(T), end: hm(T + HOUR), invigilatorId: '4' };
  assert.equal(R.validateSession(st, v, null, now).ok, true);
  assert.equal(R.validateSession(st, { ...v, hall: 'Hall A' }, null, now).field, 'hall');
  assert.equal(R.validateSession(st, { ...v, invigilatorId: '3' }, null, now).field, 'invigilatorId');
  const saved = R.saveSession(st, { values: v, user: admin, now });
  assert.deepEqual(saved.session.roster, [1]);   // students enrolled in CS-330
  assert.equal(R.cancelSession(st, { id: 1, reason: '', user: admin, now: T - HOUR }).field, 'reason');
  st.records.push({ id: 1, sessionId: 1, studentId: 1, time: T, status: 'PRESENT', method: 'FACIAL_RECOGNITION', confidence: 0.9, override: null });
  assert.match(R.setRoster(st, { id: 1, studentIds: [2, 3], user: admin, now: T }).error, /already has an attendance record/);
  st.sessions[0].seats = { 1: 'A01', 2: 'A03' };
  assert.equal(R.setRoster(st, { id: 1, studentIds: [1, 3], user: admin, now: T }).removed, 1);
  assert.deepEqual(st.sessions[0].seats, { 1: 'A01' });   // seat of the removed student is freed
  assert.equal(R.cancelSession(st, { id: 1, reason: 'Hall flooded', user: admin, now: T }).ok, true);
});

test('exam figures and CSV: implied absentees after the end, excused left out, original headers', () => {
  const st = build(), T = st.anchor;
  st.students[0].last = 'Sample, Jr';
  st.records.push({ id: 1, sessionId: 1, studentId: 1, time: T, status: 'PRESENT', method: 'FACIAL_RECOGNITION', override: null });
  st.records.push({ id: 2, sessionId: 1, studentId: 3, time: T, status: 'EXCUSED', override: { reason: 'x', at: T } });
  const done = R.sessionStats(st, st.sessions[0], T + 3 * HOUR);
  assert.equal(done.absent, 1);
  assert.equal(done.rate, 0.5);
  assert.equal(R.effectiveStatus(st, st.sessions[0], 2, T - HOUR), 'UPCOMING');
  const lines = R.attendanceCsv(st, st.sessions[0], T + 3 * HOUR).split('\n');
  assert.equal(lines[0], 'Student ID,Student Name,Course,Date,Status,Check-in Time,Method');
  assert.match(lines[1], /^STU-1001,"Abebe Sample, Jr",/);
  assert.equal(R.csvFilename('attendance', new Date(2026, 11, 14, 10)), 'attendance_2026-12-14.csv');
});

test('incidents: student and minutes required where relevant, time within the exam', () => {
  const st = build(), s = st.sessions[0], now = st.anchor + 20 * MIN;
  const v = { type: 'LATE_ARRIVAL', time: '12:20', studentId: '1', minutes: 20, description: 'Arrived after the doors closed' };
  assert.equal(R.addIncident(st, { sessionId: 1, values: { ...v, studentId: '' }, user: inv, now }).field, 'studentId');
  assert.equal(R.addIncident(st, { sessionId: 1, values: { ...v, minutes: '' }, user: inv, now }).field, 'minutes');
  assert.equal(R.addIncident(st, { sessionId: 1, values: { ...v, time: '18:00' }, user: inv, now }).field, 'time');
  assert.equal(R.addIncident(st, { sessionId: 1, values: v, user: otherInv, now }).ok, false);
  assert.equal(R.addIncident(st, { sessionId: 1, values: v, user: inv, now }).ok, true);
  assert.equal(R.addIncident(st, { sessionId: 1, values: { type: 'OTHER', time: '12:30', description: 'Fire alarm test' }, user: inv, now }).ok, true);
  assert.equal(R.incidentsOf(st, s.id).length, 2);
});

// ---------------------------------------------------------------- class attendance

test('attendance codes: effect on the percentage, system codes protected, delete only when unused', () => {
  const st = build(), now = st.anchor;
  const eff = Object.fromEntries(st.codes.map(c => [c.code, R.classify(c)]));
  assert.deepEqual(eff, { P: 'ATTENDED', L: 'ATTENDED', LX: 'ATTENDED', A: 'MISSED', E: 'EXCLUDED', M: 'EXCLUDED', O: 'ATTENDED' });
  assert.equal(R.setCodeActive(st, 'P', false, admin, now).ok, false);
  assert.equal(R.deleteCode(st, 'A', admin, now).ok, false);
  assert.equal(R.saveCode(st, { code: 'P', label: 'Dup', category: 'PRESENT', countsPresent: true, tone: 'ok' }, null, admin, now).field, 'code');
  assert.equal(R.saveCode(st, { code: 'A', label: 'Absent', category: 'PRESENT', countsPresent: true, tone: 'ok' }, 'A', admin, now).field, 'category');
  assert.equal(R.saveCode(st, { code: 'SL', label: 'Sick leave', category: 'ABSENT', excused: true, tone: 'info' }, null, admin, now).ok, true);
  assert.equal(R.classify(R.codeOf(st, 'SL')), 'EXCLUDED');
  st.meetings[0].marks[1] = { c: 'SL' };
  assert.match(R.deleteCode(st, 'SL', admin, now).error, /Deactivate it instead/);
  assert.equal(R.setCodeActive(st, 'SL', false, admin, now).ok, true);
  assert.ok(!R.activeCodes(st).some(c => c.code === 'SL'));
  delete st.meetings[0].marks[1];
  assert.equal(R.deleteCode(st, 'SL', admin, now).ok, true);
});

test('timetable: meetings on slot weekdays, skipping holidays; slot clashes are refused', () => {
  const st = build(), now = st.anchor;
  assert.ok(st.meetings.every(m => { const sec = R.findSection(st, m.sectionId); return sec.slots.some(s => s.day === new Date(m.start).getDay()); }));
  assert.equal(st.meetings.filter(m => m.sectionId === 1).length, 28);   // 14 weeks x 2
  const wed = st.meetings.find(m => m.sectionId === 1 && m.start > now && new Date(m.start).getDay() === 3);
  assert.equal(R.addHoliday(st, { date: isoDay(wed.start), name: 'Sample holiday' }, admin, now).ok, true);
  assert.ok(!st.meetings.some(m => m.id === wed.id));
  assert.equal(R.validateSlot(st, 2, { day: '1', start: '09:00', end: '10:00', room: 'R105' }).ok, false);   // student 1 has SE-401 then
  assert.match(R.validateSlot(st, 1, { day: '2', start: '09:00', end: '10:30', room: 'R102' }).error, /R102/);
  assert.equal(R.validateSlot(st, 1, { day: '4', start: '14:00', end: '16:00', room: 'R101' }).ok, true);
  assert.equal(R.validateSlot(st, 1, { day: '4', start: '14:00', end: '14:20', room: 'R101' }).field, 'end');
});

test('percentage maths: excused codes leave the denominator, official activity counts present; projection', () => {
  const st = build(), now = st.anchor;
  // Student 1: A at n=1, M at n=2, O at n=3, L at n=4, else P.
  const ms = takeAll(st, 1, now, (id, n) => id !== 1 ? 'P' : n === 1 ? 'A' : n === 2 ? 'M' : n === 3 ? 'O' : n === 4 ? 'L' : 'P');
  const sd = R.standing(st, 1, 'SE-401', now);
  assert.equal(sd.held, ms.length - 1);
  assert.equal(sd.attended, ms.length - 2);
  assert.equal(sd.excused, 1); assert.equal(sd.absent, 1); assert.equal(sd.late, 1);
  assert.equal(sd.remaining, 28 - ms.length);
  assert.equal(sd.pct, Math.round((ms.length - 2) / (ms.length - 1) * 1e4) / 1e4);
  assert.equal(sd.status, 'OK');
  const f = (attended, held, remaining) => R.finishStanding({ attended, held, remaining, min: 85 }, 0.85, 0.05);
  assert.equal(f(17, 20, 10).canMiss, 1);
  assert.equal(f(17, 20, 10).status, 'AT_RISK');            // 85%: within the margin
  assert.equal(f(19, 20, 10).status, 'OK');
  const barred = f(5, 8, 2);
  assert.equal(barred.status, 'BARRED'); assert.equal(barred.canMiss, -1); assert.equal(barred.best, 0.7);
  barred.min = 85;
  assert.equal(R.projectionText(barred), 'Even attending all 2 remaining classes reaches only 70.0%, below 85%.');
  assert.match(R.projectionText(f(19, 20, 10)), /^You can miss \d+ more of the 10 remaining classes/);
  assert.equal(R.standing(st, 3, 'CS-330', now).status, 'NO_DATA');
});

test('exam eligibility: barred students are refused at the door unless the office grants a waiver', () => {
  const st = build(), now = st.anchor;
  takeAll(st, 1, now, (id, n) => id === 1 && n % 2 === 0 ? 'A' : 'P');
  const el = R.examEligibility(st, 1, 'SE-401', now);
  assert.equal(el.eligible, false);
  assert.equal(el.standing.status, 'BARRED');
  const r = check(st, now);
  assert.equal(r.failed, 'roster');
  assert.match(r.reason, /below the 85% minimum/);
  assert.equal(R.grantWaiver(st, { studentId: 1, course: 'SE-401', reason: 'Documented long illness', user: lecturer, now }).ok, false);
  assert.equal(R.grantWaiver(st, { studentId: 1, course: 'SE-401', reason: 'x', user: admin, now }).field, 'reason');
  assert.equal(R.grantWaiver(st, { studentId: 3, course: 'SE-401', reason: 'Documented long illness', user: admin, now }).field, 'course');   // not barred
  assert.equal(R.grantWaiver(st, { studentId: 1, course: 'SE-401', reason: 'Documented long illness', user: admin, now }).ok, true);
  assert.equal(st.audit.at(-1).action, 'WAIVER_GRANTED');
  assert.equal(check(st, now).ok, true);
  assert.equal(R.barredWithExam(st, now - HOUR, 7).length, 0);
  assert.equal(R.revokeWaiver(st, { id: st.waivers[0].id, user: admin, now }).ok, true);
  assert.equal(R.barredWithExam(st, now - HOUR, 7)[0].student.id, 1);
});

test('register: all students marked, lock after the configured hours, office changes need a reason', () => {
  const st = build();
  const m = st.meetings.find(x => x.sectionId === 1 && x.end < st.anchor - 7 * DAY);
  const all = c => ({ 1: { c }, 2: { c }, 3: { c } });
  assert.equal(R.registerState(st, m, m.end + HOUR), 'NOT_TAKEN');
  assert.equal(R.submitRegister(st, { meetingId: m.id, marks: { 1: { c: 'P' }, 2: { c: 'P' }, 3: { c: '' } }, user: lecturer, now: m.end + HOUR }).field, 's3');
  assert.equal(R.submitRegister(st, { meetingId: m.id, marks: all('P'), user: lecturer2, now: m.end + HOUR }).ok, false);
  assert.equal(R.submitRegister(st, { meetingId: m.id, marks: { ...all('P'), 2: { c: 'L', m: 999 } }, user: lecturer, now: m.end + HOUR }).field, 'm2');
  const first = R.submitRegister(st, { meetingId: m.id, marks: { ...all('P'), 1: { c: 'A' } }, user: lecturer, now: m.end + HOUR });
  assert.equal(first.ok, true); assert.equal(first.first, true); assert.equal(first.newlyAbsent, 1);
  const abs = st.outbox.filter(x => x.rule === 'ABSENCE');
  assert.deepEqual(abs.map(x => `${x.recipient}/${x.channel}`).sort(), ['GUARDIAN/EMAIL', 'STUDENT/EMAIL', 'STUDENT/IN_APP']);
  assert.equal(R.registerState(st, m, m.end + 2 * HOUR), 'TAKEN');
  assert.equal(R.submitRegister(st, { meetingId: m.id, marks: all('P'), user: lecturer, now: m.end + 2 * HOUR }).ok, true);
  assert.equal(st.audit.at(-1).action, 'REGISTER_EDITED');
  const late = R.lockTime(st, m) + MIN;
  assert.equal(R.registerState(st, m, late), 'LOCKED');
  assert.match(R.submitRegister(st, { meetingId: m.id, marks: all('A'), user: lecturer, now: late }).error, /locked/);
  assert.equal(R.canTakeRegister(st, admin, m, late).needsReason, true);
  assert.equal(R.submitRegister(st, { meetingId: m.id, marks: all('P'), user: admin, now: late }).field, 'reason');
  assert.equal(R.submitRegister(st, { meetingId: m.id, marks: { ...all('P'), 3: { c: 'E' } }, user: admin, now: late, reason: 'Medical note received late' }).ok, true);
  assert.equal(st.audit.at(-1).action, 'REGISTER_CHANGED_AFTER_LOCK');
  st.settings.lockHours = 24 * 30;
  assert.equal(R.registerState(st, m, late), 'TAKEN');
  assert.ok(R.registersNotTaken(st, st.anchor, [1]).length > 0);
  assert.equal(R.canTakeRegister(st, lecturer, st.meetings.find(x => x.sectionId === 1 && x.start > st.anchor + DAY), st.anchor).ok, false);   // upcoming
});

test('rotating check-in code: 6 digits, changes every 30 s, previous code accepted, older ones expired', () => {
  const t0 = new Date(2026, 11, 14, 8, 30).getTime();
  const c = R.codeAt('abc123', t0);
  assert.match(c, /^\d{6}$/);
  assert.equal(R.codeAt('abc123', t0), c);
  assert.notEqual(R.codeAt('other', t0), c);
  const step = Math.floor(t0 / R.CODE_PERIOD_MS) * R.CODE_PERIOD_MS;
  assert.equal(R.codeAt('abc123', step), R.codeAt('abc123', step + 29999));
  const m = { checkin: { secret: 's1', openedAt: t0, closesAt: t0 + 10 * MIN } };
  const now = t0 + 5 * MIN;
  assert.equal(R.validateCheckinCode(m, R.codeAt('s1', now), now).ok, true);
  assert.equal(R.validateCheckinCode(m, R.codeAt('s1', now - R.CODE_PERIOD_MS), now).ok, true);
  const old = R.codeAt('s1', now - 4 * R.CODE_PERIOD_MS);
  if (old !== R.codeAt('s1', now) && old !== R.codeAt('s1', now - R.CODE_PERIOD_MS)) assert.match(R.validateCheckinCode(m, old, now).error, /expired/);
  assert.equal(R.validateCheckinCode(m, '12345', now).field, 'code');
  assert.match(R.validateCheckinCode(m, R.codeAt('s1', now), t0 + 11 * MIN).error, /closed/);
  assert.ok(R.secondsLeft(step + 1000) === 29);
});

test('self check-in: present, late after the threshold, once only, only while open', () => {
  const st = build();
  const m = st.meetings.find(x => x.sectionId === 1 && R.sameDay(x.start, st.anchor));
  assert.equal(R.openCheckin(st, { meetingId: m.id, minutes: 10, secret: 'k', user: lecturer, now: m.end + MIN }).ok, false);   // class over
  assert.equal(R.openCheckin(st, { meetingId: m.id, minutes: 7, secret: 'k', user: lecturer, now: m.start }).field, 'minutes');
  assert.equal(R.openCheckin(st, { meetingId: m.id, minutes: 20, secret: 'k', user: lecturer, now: m.start }).ok, true);
  const at = t => ({ meetingId: m.id, code: R.codeAt('k', t), now: t });
  assert.equal(R.selfCheckIn(st, { ...at(m.start + 5 * MIN), studentId: 1 }).code, 'P');
  const late = R.selfCheckIn(st, { ...at(m.start + 14 * MIN), studentId: 3 });
  assert.equal(late.code, 'L'); assert.equal(late.minutesLate, 14);
  assert.match(R.selfCheckIn(st, { ...at(m.start + 15 * MIN), studentId: 1 }).error, /already marked/);
  assert.equal(R.selfCheckIn(st, { ...at(m.start + 25 * MIN), studentId: 2 }).ok, false);   // window closed (20 min)
  assert.equal(m.marks[1].src, 'SELF');
  const d = R.draftMarks(st, m);
  assert.equal(d[1].c, 'P'); assert.equal(d[2].c, '');
});

test('excuse requests: validation, who decides, approval converts absences and later registers default to the code', () => {
  const st = build(), now = st.anchor;
  takeAll(st, 1, now, (id, n) => 'P');
  takeAll(st, 2, now, () => 'P');
  const wed = st.meetings.filter(m => m.sectionId === 1 && m.takenAt && new Date(m.start).getDay() === 3).at(-1);
  wed.marks[3] = { c: 'A' };
  const v = { from: isoDay(wed.start), to: isoDay(wed.start), category: 'ILLNESS', description: 'Fever, stayed home on clinic advice', docName: 'clinic-note.pdf', docSize: 120000 };
  assert.equal(R.submitExcuse(st, { studentId: 3, values: { ...v, docName: 'virus.exe' }, now }).field, 'doc');
  assert.equal(R.submitExcuse(st, { studentId: 3, values: { ...v, docSize: 11 * 1024 * 1024 }, now }).field, 'doc');
  assert.equal(R.submitExcuse(st, { studentId: 3, values: { ...v, description: 'ill' }, now }).field, 'description');
  assert.equal(R.submitExcuse(st, { studentId: 3, values: { ...v, from: isoDay(now - 40 * DAY), to: isoDay(now - 40 * DAY) }, now }).field, 'from');
  assert.equal(R.submitExcuse(st, { studentId: 3, values: { ...v, to: isoDay(wed.start + 31 * DAY) }, now }).field, 'to');
  const sub = R.submitExcuse(st, { studentId: 3, values: v, now });
  assert.equal(sub.ok, true);
  const e = sub.excuse;
  assert.deepEqual(e.document, { name: 'clinic-note.pdf', size: 120000 });
  assert.match(R.submitExcuse(st, { studentId: 3, values: v, now }).error, /overlap/);
  assert.equal(R.canSeeExcuse(st, lecturer2, e), false);
  assert.equal(R.canDecide(st, lecturer, e), true);
  assert.equal(R.decideExcuse(st, { id: e.id, decision: 'REJECTED', note: '', user: lecturer, now }).field, 'note');
  assert.equal(R.decideExcuse(st, { id: e.id, decision: 'MORE_INFO', note: 'Please attach the clinic note', user: lecturer, now }).ok, true);
  assert.equal(R.respondExcuse(st, { id: e.id, studentId: 3, values: v, now }).excuse.status, 'PENDING');
  const ok = R.decideExcuse(st, { id: e.id, decision: 'APPROVED', note: '', user: lecturer, now });
  assert.equal(ok.converted, 1);
  assert.deepEqual([wed.marks[3].c, wed.marks[3].src, wed.marks[3].was], ['M', 'EXCUSE', 'A']);
  assert.equal(st.audit.at(-1).action, 'EXCUSE_APPROVED');
  assert.ok(st.outbox.some(x => x.rule === 'EXCUSE' && x.studentId === 3 && x.channel === 'IN_APP'));
  assert.equal(R.decideExcuse(st, { id: e.id, decision: 'REJECTED', note: 'x', user: admin, now }).ok, false);   // already decided
  // A request touching two lecturers' classes is decided by the office only.
  const mon = st.meetings.filter(m => m.sectionId === 1 && m.takenAt && new Date(m.start).getDay() === 1).at(-2);
  const two = R.submitExcuse(st, { studentId: 1, values: { from: isoDay(mon.start), to: isoDay(mon.start + DAY), category: 'FAMILY', description: 'Family emergency out of town' }, now }).excuse;
  assert.equal(R.canSeeExcuse(st, lecturer, two), true);
  assert.equal(R.canDecide(st, lecturer, two), false);
  assert.equal(R.canDecide(st, admin, two), true);
  assert.equal(R.withdrawExcuse(st, { id: two.id, studentId: 1, now }).ok, true);
  // Planned absence next Monday: once approved, the register for that day starts with the excuse code.
  const next = st.meetings.find(m => m.sectionId === 1 && m.start > now + 5 * DAY);
  const planned = R.submitExcuse(st, { studentId: 1, values: { from: isoDay(next.start), to: isoDay(next.start), category: 'OFFICIAL', description: 'Representing the university at a contest' }, now }).excuse;
  R.decideExcuse(st, { id: planned.id, decision: 'APPROVED', note: '', user: admin, now });
  const d = R.draftMarks(st, next);
  assert.equal(d[1].c, 'O'); assert.equal(d[1].src, 'EXCUSE'); assert.equal(d[3].c, '');
});

test('early-warning tiers from the settings', () => {
  const s = R.DEFAULT_SETTINGS;
  assert.equal(R.tierFor({ pct: 0.95, unexcused: 1, recent14: 0, consecutive: 0 }, s).tier, 1);
  assert.equal(R.tierFor({ pct: 0.89, unexcused: 2, recent14: 0, consecutive: 0 }, s).tier, 2);
  const t2 = R.tierFor({ pct: 0.95, unexcused: 3, recent14: 3, consecutive: 1 }, s);
  assert.equal(t2.tier, 2); assert.deepEqual(t2.reasons, ['3 unexcused in 14 days']);
  assert.equal(R.tierFor({ pct: 0.95, unexcused: 2, recent14: 0, consecutive: 2 }, s).tier, 2);
  assert.equal(R.tierFor({ pct: 0.79, unexcused: 2, recent14: 0, consecutive: 0 }, s).tier, 3);
  assert.equal(R.tierFor({ pct: 0.95, unexcused: 6, recent14: 0, consecutive: 0 }, s).tier, 3);
  assert.equal(R.tierFor({ pct: null, unexcused: 0, recent14: 0, consecutive: 0 }, s).tier, 1);
  const st = build(), now = st.anchor;
  takeAll(st, 1, now, (id, n, ) => 'P');
  const last2 = st.meetings.filter(m => m.sectionId === 1 && m.takenAt).slice(-2);
  last2.forEach(m => { m.marks[3] = { c: 'A' }; });
  const sig = R.studentSignals(st, 3, now);
  assert.equal(sig.consecutive, 2); assert.equal(sig.unexcused, 2);
  assert.equal(R.studentTier(st, 3, now).tier, 2);
  assert.equal(sig.weekly.length, 8);
});

test('notifications: templates with placeholders, alerts only when tier worsens or a course becomes barred', () => {
  assert.equal(R.fillTemplate('Hi {name}, {course} on {date}{x}', { name: 'A', course: 'SE-401', date: '1 Dec' }), 'Hi A, SE-401 on 1 Dec{x}');
  assert.match(R.validateTemplate({ subject: 'Hi {nam}', body: 'x' }).error, /Unknown placeholder \{nam\}/);
  const st = build(), now = st.anchor;
  assert.equal(R.saveTemplate(st, 'ABSENCE', { subject: 'Missed {course}', body: 'Dear {name}, absent on {date}.' }, admin, now).ok, true);
  const msgs = R.absenceMessages(st, st.students[0], st.meetings[0]);
  assert.equal(msgs.length, 3);   // student in-app + email, guardian email (opted in)
  assert.equal(msgs[0].subject, 'Missed SE-401-A Software Architecture');
  assert.match(msgs[2].body, /^Dear Almaz Sample/);
  st.students[0].guardian.optIn = false;
  assert.equal(R.absenceMessages(st, st.students[0], st.meetings[0]).length, 2);
  takeAll(st, 1, now, () => 'P');
  R.baselineAlerts(st, now);
  assert.equal(R.syncAlerts(st, now).messages, 0);
  st.meetings.filter(m => m.sectionId === 1 && m.takenAt).forEach((m, n) => { if (n % 2) m.marks[3] = { c: 'A' }; });
  const r = R.syncAlerts(st, now);
  assert.equal(r.tiers, 1); assert.equal(r.barred, 1);
  assert.equal(R.syncAlerts(st, now).messages, 0);   // no repeats
  const unread = R.unreadCount(st, 3);
  assert.ok(unread >= 2);
  R.markRead(st, 3, null);
  assert.equal(R.unreadCount(st, 3), 0);
});

test('seat allocation: unique seats, alternate spacing, spare seats kept free, capacity checked', () => {
  const people = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, first: 'F' + i, last: 'L' + String(9 - i), studentNo: `STU-${2000 + i}` }));
  const layout = { rows: 3, cols: 4 };
  assert.equal(R.usableSeats(layout, 'alternate').length, 6);
  assert.match(R.allocate(people, layout, { spacing: 'alternate', spare: 1 }).error, /seats 5/);
  const r = R.allocate(people.slice(0, 5), layout, { spacing: 'alternate', spare: 1 });
  const seats = Object.values(r.seats);
  assert.equal(new Set(seats).size, 5);
  assert.ok(seats.every(s => Number(s.slice(1)) % 2 === 1));   // columns 1 and 3: every other seat
  assert.deepEqual(r.spares, ['C03']);
  assert.ok(!seats.includes('C03'));
  assert.equal(r.seats[5], 'A01');   // alphabetical by surname: L5 first among L5..L9
  const full = R.allocate(people, layout, { spacing: 'none', spare: 2 });
  assert.equal(new Set(Object.values(full.seats)).size, 10);
  const st = build();
  assert.equal(R.allocateSeats(st, { sessionId: 1, spacing: 'alternate', spare: 2, order: 'name', user: otherInv, now: st.anchor - DAY }).ok, false);
  assert.equal(R.allocateSeats(st, { sessionId: 1, spacing: 'alternate', spare: 2, order: 'name', user: inv, now: st.anchor - DAY }).used, 3);
  assert.equal(st.audit.at(-1).action, 'SEATS_ALLOCATED');
  assert.match(R.allocateSeats(st, { sessionId: 1, spacing: 'none', spare: 0, order: 'name', user: inv, now: st.anchor + MIN }).error, /fixed once the exam has started/);
  assert.equal(R.doorList(st, st.sessions[0])[0].seat, 'A01');
  assert.match(R.doorListCsv(st, st.sessions[0]).split('\n')[0], /Seat/);
});

test('settings validation: ranges, tier order, term length and holidays', () => {
  const st = build(), now = st.anchor;
  const base = { ...R.DEFAULT_SETTINGS };
  assert.equal(R.validateRules(base).ok, true);
  assert.equal(R.validateRules({ ...base, minAttendancePct: 101 }).field, 'minAttendancePct');
  assert.equal(R.validateRules({ ...base, minAttendancePct: '' }).field, 'minAttendancePct');
  assert.equal(R.validateRules({ ...base, tier3Pct: 92 }).field, 'tier3Pct');
  assert.equal(R.validateRules({ ...base, tier3Unexcused: 3 }).field, 'tier3Unexcused');
  assert.equal(R.validateRules({ ...base, lockHours: 2.5 }).field, 'lockHours');
  const saved = R.saveRules(st, { ...base, minAttendancePct: 80 }, admin, now);
  assert.deepEqual(saved.changed, ['minAttendancePct']);
  assert.equal(st.settings.minAttendancePct, 80);
  assert.equal(R.saveRules(st, { ...base, minAttendancePct: 80 }, admin, now).unchanged, true);
  const s = st.settings;
  assert.equal(R.validateTerm(st, { termName: 'S1', termStart: isoDay(s.termStart), termEnd: isoDay(R.addDays(s.termStart, 30)) }).field, 'termEnd');
  st.meetings[3].takenAt = st.meetings[3].end;
  assert.equal(R.validateTerm(st, { termName: 'S1', termStart: isoDay(R.addDays(s.termStart, 14)), termEnd: isoDay(s.termEnd) }).field, 'termStart');
  assert.equal(R.validateHoliday(st, { date: isoDay(R.addDays(s.termEnd, 10)), name: 'Out of term' }).field, 'date');
  assert.equal(R.validateHoliday(st, { date: isoDay(R.addDays(s.termStart, 3)), name: '' }).field, 'name');
});

test('interventions: own students only, follow-ups due and completed', () => {
  const st = build(), now = st.anchor;
  assert.equal(R.addIntervention(st, { studentId: 1, values: { type: 'MEETING', note: 'Talked about attendance' }, user: lecturer2, now }).ok, true);   // student 1 is in CS-330
  assert.equal(R.addIntervention(st, { studentId: 3, values: { type: 'MEETING', note: 'Talked' }, user: lecturer2, now }).ok, false);
  assert.equal(R.addIntervention(st, { studentId: 3, values: { type: 'PHONE', note: 'Called', followUp: isoDay(now - 2 * DAY) }, user: lecturer, now }).field, 'followUp');
  const r = R.addIntervention(st, { studentId: 3, values: { type: 'PHONE', note: 'Called the student', followUp: isoDay(now) }, user: lecturer, now });
  assert.equal(R.followUpsDue(st, now).length, 1);
  assert.equal(R.completeFollowUp(st, { id: r.intervention.id, outcome: 'ok', user: lecturer, now }).field, 'outcome');
  assert.equal(R.completeFollowUp(st, { id: r.intervention.id, outcome: 'Agreed to attend every class', user: lecturer, now }).ok, true);
  assert.equal(R.followUpsDue(st, now).length, 0);
  assert.equal(R.lastContact(st, 3).type, 'PHONE');
});

test('reports: rate by course, weekday strip, chronic absence, register compliance and excuse turnaround', () => {
  const st = build(), now = st.anchor;
  takeAll(st, 1, now, (id, n) => id === 3 && n % 3 === 0 ? 'A' : id === 2 && n === 0 ? 'E' : 'P');
  const scope = { from: st.settings.termStart, now };
  const byCourse = R.rateByCourse(st, scope);
  const se = byCourse.find(r => r.course.code === 'SE-401');
  assert.equal(se.excused, 1);
  assert.equal(se.held, se.attended + se.absent);
  assert.equal(byCourse.find(r => r.course.code === 'CS-330').rate, null);
  const days = R.rateByWeekday(st, scope);
  assert.equal(days.length, 6);
  assert.equal(days.find(d => d.day === 2).held, 0);
  assert.deepEqual(R.chronicAbsence(st, scope).map(r => r.student.id), [3]);
  const comp = R.registerCompliance(st, { from: st.settings.termStart, now });
  const lec5 = comp.find(r => r.lecturer.id === 5);
  assert.equal(lec5.taken, 0); assert.equal(lec5.notTaken, lec5.due);
  assert.equal(comp.find(r => r.lecturer.id === 3).rate, 1);
  assert.match(R.complianceCsv(comp).split('\n')[0], /^Lecturer,Registers Due/);
  assert.equal(R.excuseTurnaround(st, now).length, Object.keys(R.EXCUSE_CATEGORIES).length);
  assert.ok(R.rateByWeek(st, scope).length >= 9);
});

test('FACULTY role and facultyId from earlier builds migrate to LECTURER', () => {
  const st = { users: [{ id: 3, role: 'FACULTY' }, { id: 1, role: 'ADMINISTRATOR' }], audit: [{ role: 'FACULTY' }], courses: [{ code: 'X', facultyId: 3 }] };
  assert.equal(R.migrateRoles(st), 3);
  assert.equal(st.users[0].role, 'LECTURER');
  assert.equal(st.audit[0].role, 'LECTURER');
  assert.deepEqual(st.courses[0], { code: 'X', lecturerId: 3 });
  assert.equal(R.migrateRoles(st), 0);
  assert.equal(R.ROLE_LABEL.LECTURER, 'Lecturer');
});

test('re-anchoring: exam data moves by the exact delta, term data by whole weeks', () => {
  const st = build(), T = st.anchor;
  st.records.push({ id: 1, sessionId: 1, studentId: 1, time: T, status: 'PRESENT', override: { at: T + 1 } });
  const m = st.meetings[5], start = m.start, termStart = st.settings.termStart;
  assert.deepEqual(R.reanchor(st, T + 30 * 1000), { delta: 0, weeks: 0 });
  const r = R.reanchor(st, T + 15 * DAY);
  assert.equal(r.delta, 15 * DAY); assert.equal(r.weeks, 2);
  assert.equal(st.sessions[0].start, T + 15 * DAY);
  assert.equal(st.records[0].override.at, T + 1 + 15 * DAY);
  assert.equal(m.start, R.addDays(start, 14));
  assert.equal(new Date(m.start).getDay(), new Date(start).getDay());
  assert.equal(st.settings.termStart, R.addDays(termStart, 14));
  assert.equal(R.reanchor(st, T + 16 * DAY).weeks, 0);
});

// ---------------------------------------------------------------- sample data

test('sample data: accounts, healthy / at-risk / barred students, clash-free timetable, every state present', () => {
  const st = seed(), now = Date.now();
  assert.ok(!st.users.some(u => u.role === 'FACULTY'));
  for (const [u, role] of [['admin', 'ADMINISTRATOR'], ['lecturer', 'LECTURER'], ['invigilator', 'INVIGILATOR'], ['student', 'STUDENT'], ['student2', 'STUDENT'], ['student3', 'STUDENT']])
    assert.equal(R.authenticate(st, u, 'sample1234').user.role, role, u);
  const worst = u => R.overallStanding(st, R.studentOf(st, R.authenticate(st, u, 'sample1234').user).id, now).worst;
  assert.equal(worst('student'), 'OK');
  assert.equal(worst('student2'), 'AT_RISK');
  assert.equal(worst('student3'), 'BARRED');
  // timetable: no room, lecturer or student clashes; meetings on slot days, never on holidays
  const slots = st.sections.flatMap(sec => sec.slots.map(s => ({ sec, s })));
  for (const a of slots) for (const b of slots) {
    if (a === b || a.s.day !== b.s.day || !(R.hmToMin(a.s.start) < R.hmToMin(b.s.end) && R.hmToMin(b.s.start) < R.hmToMin(a.s.end))) continue;
    assert.notEqual(a.s.room, b.s.room, 'room clash');
    assert.notEqual(a.sec.lecturerId, b.sec.lecturerId, 'lecturer clash');
    assert.ok(!a.sec.studentIds.some(x => b.sec.studentIds.includes(x)), 'student clash');
  }
  assert.ok(st.meetings.filter(m => !m.extra).every(m => R.findSection(st, m.sectionId).slots.some(s => s.day === new Date(m.start).getDay())));
  assert.ok(!st.meetings.some(m => R.isHoliday(st.settings, m.start)));
  assert.ok(R.registersNotTaken(st, now).length > 0);
  for (const s of ['PENDING', 'MORE_INFO', 'APPROVED', 'REJECTED']) assert.ok(st.excuses.some(e => e.status === s), s);
  const tiers = R.watchlist(st, now).map(r => r.tier);
  for (const t of [1, 2, 3]) assert.ok(tiers.includes(t), `tier ${t}`);
  assert.equal(R.syncAlerts(structuredClone(st), now).messages, 0, 'baseline set: no alerts right after the seed');
  // exams
  const statuses = st.sessions.map(s => R.sessionStatus(s, now));
  for (const x of ['COMPLETED', 'IN_PROGRESS', 'SCHEDULED', 'CANCELLED']) assert.ok(statuses.includes(x), x);
  const keys = st.records.map(r => `${r.sessionId}-${r.studentId}`);
  assert.equal(new Set(keys).size, keys.length);
  for (const s of st.sessions) { const seats = Object.values(s.seats || {}); assert.equal(new Set(seats).size, seats.length, 'seat used twice'); }
  for (const a of st.sessions) for (const b of st.sessions) {
    if (a.id >= b.id || a.cancelled || b.cancelled || !(a.start < b.end && b.start < a.end)) continue;
    assert.notEqual(a.hall, b.hall); assert.notEqual(a.invigilatorId, b.invigilatorId);
  }
  assert.ok(st.records.some(r => r.method === 'MANUAL_ID'));
  // fictional contacts only
  assert.ok(st.students.every(s => /@students\.example$/.test(s.email)));
  assert.ok(st.students.filter(s => s.guardian).every(s => R.guardianOk(s.guardian)));
  assert.ok(st.outbox.every(m => m.channel === 'IN_APP' || /@(students\.)?example(\.com)?$/.test(m.to)));
  // ids continue after the seed
  for (const [k, list] of [['record', st.records], ['meeting', st.meetings], ['excuse', st.excuses], ['msg', st.outbox]]) {
    const id = R.nextId(st, k);
    assert.ok(id > Math.max(...list.map(r => r.id)), k);
  }
});

test('sample data holds its shape at any time of the week (seeded at several fixed clocks)', () => {
  const monday = new Date(2026, 11, 14, 0, 0).getTime();
  for (const h of [5, 9, 13, 19, 23, 34, 58, 83, 107, 131, 155]) {
    const now = monday + h * HOUR + 17 * MIN, st = seed(now), when = new Date(now).toString().slice(0, 21);
    assert.deepEqual([1, 2, 3].map(id => R.overallStanding(st, id, now).worst), ['OK', 'AT_RISK', 'BARRED'], when);
    assert.equal(R.syncAlerts(structuredClone(st), now).messages, 0, when);
    assert.equal(new Set(R.watchlist(st, now).map(r => r.tier)).size, 3, when);
    const hr = new Date(now).getHours();
    if (hr >= 7 && hr < 20) assert.ok(st.meetings.some(m => m.checkin && R.findSection(st, m.sectionId).lecturerId === 3 && R.checkinOpen(m, now)), `live class for the lecturer at ${when}`);
  }
});
