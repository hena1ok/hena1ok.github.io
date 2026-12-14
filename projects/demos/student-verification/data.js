// Sample data for ExamCheck. Fictional people and courses; times are relative to now (re-anchored on load).
import { seeded, DAY, HOUR, MIN } from '../kit/random.js';

const FIRST = ['Abebe', 'Bethel', 'Chala', 'Dina', 'Elias', 'Feven', 'Girma', 'Hiwot', 'Ibrahim', 'Jemila', 'Kaleb', 'Lidya', 'Mesfin', 'Naomi',
  'Obsa', 'Rahel', 'Samuel', 'Tsion', 'Yared', 'Zewditu', 'Amanuel', 'Biruk', 'Eden', 'Fikir', 'Hanna', 'Kidist', 'Lemma', 'Mahlet', 'Nahom',
  'Rediet', 'Selam', 'Tewodros', 'Yonatan', 'Meklit', 'Dagim', 'Helen', 'Robel', 'Sara', 'Natnael', 'Bezawit'];
const LAST = ['Sample', 'Example', 'Demo', 'Placeholder', 'Testcase', 'Mockdata', 'Fixture', 'Specimen', 'Prototype', 'Template'];
const SUSPENDED = [6, 19, 31], INACTIVE = [27], NOT_ENROLLED = [4, 12, 22, 35, 38];

export function seed() {
  const now = Date.now();
  const rnd = seeded(20261214);
  const midnight = n => { const d = new Date(now - n * DAY); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const dayAt = (n, hour) => midnight(n) + hour * HOUR;   // n days ago (negative = ahead) at a fixed hour
  const hex = () => Array.from({ length: 16 }, () => Math.floor(rnd() * 256).toString(16).padStart(2, '0')).join('');

  const users = [
    { id: 1, username: 'admin', name: 'Meron Example', role: 'ADMINISTRATOR', email: 'meron.example@examcheck.example' },
    { id: 2, username: 'invigilator', name: 'Dawit Sample', role: 'INVIGILATOR', email: 'dawit.sample@examcheck.example' },
    { id: 3, username: 'faculty', name: 'Liya Example', role: 'FACULTY', email: 'liya.example@examcheck.example' },
    { id: 4, username: 'hana', name: 'Hana Demo', role: 'INVIGILATOR', email: 'hana.demo@examcheck.example' },
    { id: 5, username: 'yonas', name: 'Yonas Placeholder', role: 'FACULTY', email: 'yonas.placeholder@examcheck.example' },
    { id: 6, username: 'ruth', name: 'Ruth Specimen', role: 'INVIGILATOR', email: 'ruth.specimen@examcheck.example' }
  ];
  const programmes = [
    { code: 'SE', name: 'BSc Software Engineering' },
    { code: 'CS', name: 'BSc Computer Science' },
    { code: 'IS', name: 'BSc Information Systems' }
  ];
  const courses = [
    { code: 'SE-401', name: 'Software Architecture', programme: 'SE', facultyId: 3 },
    { code: 'SE-412', name: 'Distributed Systems', programme: 'SE', facultyId: 3 },
    { code: 'SE-320', name: 'Software Testing', programme: 'SE', facultyId: 5 },
    { code: 'CS-330', name: 'Database Systems', programme: 'CS', facultyId: 3 },
    { code: 'CS-210', name: 'Data Structures', programme: 'CS', facultyId: 5 },
    { code: 'CS-450', name: 'Machine Learning', programme: 'CS', facultyId: 5 },
    { code: 'IS-305', name: 'Enterprise Systems', programme: 'IS', facultyId: 5 },
    { code: 'IS-220', name: 'Business Process Modelling', programme: 'IS', facultyId: 5 }
  ];

  const students = FIRST.map((first, i) => {
    const last = LAST[i % LAST.length];
    const status = SUSPENDED.includes(i) ? 'SUSPENDED' : INACTIVE.includes(i) ? 'INACTIVE' : 'ACTIVE';
    const enrolled = !NOT_ENROLLED.includes(i) && status !== 'INACTIVE';
    const frames = rnd() < 0.8 ? 5 : 4;
    return {
      id: i + 1, studentNo: `STU-${1001 + i}`, first, last, email: `${first}.${last}${i + 1}@students.example`.toLowerCase(),
      programme: ['SE', 'CS', 'IS'][i % 3], year: 3 + (i % 2), status, registeredAt: now - (120 + i) * DAY,
      template: enrolled ? { ref: hex(), quality: Math.round((0.56 + rnd() * 0.34) * 1000) / 1000, frames, processed: 8, mode: 'sample', at: now - (20 + Math.floor(rnd() * 40)) * DAY, dims: 512, consentAt: now - 60 * DAY } : null
    };
  });
  const byProg = p => students.filter(s => s.programme === p && s.status !== 'INACTIVE').map(s => s.id);
  const courseOf = code => courses.find(c => c.code === code);

  let sid = 0;
  const sessions = [];
  const mk = (course, hall, start, mins, invigilatorId, type, extra = {}) => {
    const all = byProg(courseOf(course).programme);
    const roster = extra.subset ? all.filter((_, i) => i % 5 !== 2) : all;   // electives: not everyone takes them
    const s = { id: ++sid, course, type, hall, start, end: start + mins * MIN, invigilatorId, roster, cancelled: false };
    if (extra.cancel) Object.assign(s, { cancelled: true, cancelledAt: now - 2 * DAY, cancelReason: extra.cancel });
    sessions.push(s);
    return s;
  };
  // Past week (completed)
  const past = [
    mk('CS-210', 'Hall C', dayAt(7, 9), 120, 4, 'Midterm'),
    mk('SE-320', 'Hall A', dayAt(6, 14), 90, 2, 'Midterm'),
    mk('IS-220', 'Hall B', dayAt(6, 9), 120, 6, 'Midterm'),
    mk('SE-401', 'Hall A', dayAt(5, 9), 120, 2, 'Midterm'),
    mk('CS-330', 'Lab 2', dayAt(4, 14), 120, 2, 'Midterm'),
    mk('IS-305', 'Hall B', dayAt(3, 9), 120, 4, 'Midterm'),
    mk('CS-450', 'Auditorium', dayAt(2, 14), 150, 6, 'Midterm', { subset: true }),
    mk('SE-412', 'Hall A', dayAt(1, 9), 90, 2, 'Midterm'),
    mk('CS-210', 'Hall C', dayAt(1, 14), 90, 4, 'Quiz')
  ];
  // Today, relative to now
  const tDone = mk('IS-220', 'Hall B', now - 4 * HOUR, 90, 2, 'Final');                 // finished earlier
  const tOnTime = mk('SE-401', 'Hall A', now - 5 * MIN, 120, 2, 'Final');               // in progress, still on time
  const tLate1 = mk('CS-210', 'Hall C', now - 40 * MIN, 120, 4, 'Final');               // in progress, arrivals are late
  const tLate2 = mk('IS-305', 'Auditorium', now - 30 * MIN, 120, 6, 'Final');           // in progress, arrivals are late
  mk('CS-330', 'Lab 2', now + 150 * MIN, 120, 2, 'Final');                              // later today: too early
  // Upcoming
  mk('CS-450', 'Auditorium', dayAt(-1, 9), 150, 6, 'Final', { subset: true });
  mk('SE-320', 'Hall A', dayAt(-2, 14), 120, 2, 'Final');
  mk('IS-305', 'Hall B', dayAt(-3, 9), 90, 4, 'Make-up', { cancel: 'Hall unavailable; make-up exam moves to next term' });
  mk('SE-412', 'Lab 2', dayAt(-4, 9), 90, 2, 'Final');
  mk('CS-330', 'Lab 2', dayAt(-6, 14), 90, 4, 'Make-up', { subset: true });

  const stu = id => students.find(s => s.id === id);
  const userName = id => users.find(u => u.id === id).name;
  const records = [], attempts = [], audit = [];
  let rid = 0, aid = 0, auid = 0;
  const addAudit = (at, actorId, action, target, detail) => {
    const u = users.find(x => x.id === actorId);
    audit.push({ id: ++auid, at, actorId, actorName: u.name, role: u.role, action, target, detail });
  };
  const rec = (s, studentId, time, status, extra = {}) => {
    const r = { id: ++rid, sessionId: s.id, studentId, time, method: 'FACIAL_RECOGNITION', confidence: Math.round((0.84 + rnd() * 0.12) * 10000) / 10000, status, by: s.invigilatorId, override: null, ...extra };
    records.push(r);
    return r;
  };
  const refuse = (s, studentId, time, step, stepTitle, reason) => attempts.push({ id: ++aid, sessionId: s.id, studentId, time, step, stepTitle, reason, by: s.invigilatorId });
  const override = (s, r, status, reason, by, at) => {
    const from = r.status; r.status = status;
    r.override = { by, byName: userName(by), reason, at, from };
    addAudit(at, by, 'ATTENDANCE_OVERRIDE', `${stu(r.studentId).studentNo} · ${s.course}`, `${from === null ? 'Not checked in' : from[0] + from.slice(1).toLowerCase().replace(/_/g, ' ')} → ${status[0] + status.slice(1).toLowerCase().replace(/_/g, ' ')}: ${reason}`);
  };

  // Completed sessions: most enrolled active students attend, some late, a few absent; manual verification for the unenrolled.
  [...past, tDone].forEach((s, si) => {
    s.roster.forEach(id => {
      const st = stu(id);
      if (st.status !== 'ACTIVE') {
        if (rnd() < 0.5) refuse(s, id, s.start - 10 * MIN, 'roster', 'Eligibility: active, on the roster, not yet checked in', 'Student is suspended; only active students can check in.');
        return;
      }
      const roll = rnd();
      if (!st.template) {
        if (roll < 0.7) {
          refuse(s, id, s.start - 12 * MIN, 'template', 'Enrolled face template', 'No face template: enrol this student before check-in.');
          const r = rec(s, id, s.start - 8 * MIN, null, { method: 'MANUAL_VERIFICATION', confidence: null });
          override(s, r, 'PRESENT', 'Identity checked against student ID card; face template not enrolled yet', s.invigilatorId, s.start - 7 * MIN);
        }
        return;
      }
      if (roll < 0.80) rec(s, id, s.start - (25 - Math.floor(rnd() * 25)) * MIN, 'PRESENT');
      else if (roll < 0.90) rec(s, id, s.start + (16 + Math.floor(rnd() * 25)) * MIN, 'LATE');
      else if (roll < 0.93) {
        refuse(s, id, s.start - 6 * MIN, 'similarity', 'Face match: similarity ≥ 0.55', 'Similarity 0.481: the face does not match the enrolled template.');
        const r = rec(s, id, s.start - 3 * MIN, null, { method: 'MANUAL_VERIFICATION', confidence: null });
        override(s, r, 'PRESENT', 'Face match failed in poor light; identity confirmed with ID card', s.invigilatorId, s.start - 2 * MIN);
      }
      // otherwise absent: no record
    });
    if (si === 2 || si === 6) {   // one excused absence in a couple of sessions
      const id = s.roster.find(x => stu(x).status === 'ACTIVE' && !records.some(r => r.sessionId === s.id && r.studentId === x));
      if (id) { const r = rec(s, id, s.end, null, { method: 'MANUAL_VERIFICATION', confidence: null }); override(s, r, 'EXCUSED', 'Medical certificate submitted to the registrar', 1, s.end + 3 * HOUR); }
    }
  });

  // In-progress sessions: part of the roster already checked in.
  const fill = (s, share, lateFrom) => {
    s.roster.forEach((id, i) => {
      const st = stu(id);
      if (st.status !== 'ACTIVE' || !st.template || rnd() > share) return;
      const t = s.start - (28 - Math.floor(rnd() * 26)) * MIN;
      if (lateFrom && i % 6 === 5) rec(s, id, Math.min(now - 2 * MIN, s.start + (16 + (i % 9)) * MIN), 'LATE');
      else if (t < now) rec(s, id, t, 'PRESENT');
    });
  };
  fill(tOnTime, 0.55, false);
  fill(tLate1, 0.8, true);
  fill(tLate2, 0.75, true);
  const susp = tOnTime.roster.find(id => stu(id).status === 'SUSPENDED');
  if (susp) refuse(tOnTime, susp, now - 14 * MIN, 'roster', 'Eligibility: active, on the roster, not yet checked in', 'Student is suspended; only active students can check in.');
  const noTpl = tOnTime.roster.find(id => stu(id).status === 'ACTIVE' && !stu(id).template);
  if (noTpl) refuse(tOnTime, noTpl, now - 11 * MIN, 'template', 'Enrolled face template', 'No face template: enrol this student before check-in.');
  const lateRec = records.find(r => r.sessionId === tLate1.id && r.status === 'PRESENT');
  if (lateRec) refuse(tLate1, lateRec.studentId, lateRec.time - 2 * MIN, 'liveness', 'Liveness: blink twice', '0 blinks detected: the face did not blink, possibly a photo or a screen.');

  // Administrative history
  addAudit(now - 9 * DAY, 1, 'SESSION_CREATED', 'EXM-0001', 'CS-210 · Hall C · midterm timetable published');
  addAudit(now - 8 * DAY, 1, 'STUDENT_SUSPENDED', students[6].studentNo, 'Active → Suspended');
  addAudit(now - 6 * DAY, 1, 'STUDENT_SUSPENDED', students[19].studentNo, 'Active → Suspended');
  addAudit(now - 5 * DAY, 1, 'TEMPLATE_REENROLLED', students[10].studentNo, 'Quality 0.81 from 5 of 8 frames (sample face)');
  addAudit(now - 3 * DAY, 1, 'SESSION_CREATED', 'EXM-0010', 'Final exam timetable published (10 sessions)');
  addAudit(now - 2 * DAY, 1, 'SESSION_CANCELLED', 'EXM-0018', 'IS-305: Hall unavailable; make-up exam moves to next term');
  addAudit(now - 2 * DAY + 2 * HOUR, 1, 'STUDENT_SUSPENDED', students[31].studentNo, 'Active → Suspended');
  addAudit(now - DAY, 1, 'STUDENT_REGISTERED', students[38].studentNo, `${students[38].first} ${students[38].last}, IS year ${students[38].year}`);
  audit.sort((a, b) => a.at - b.at);
  audit.forEach((a, i) => { a.id = i + 1; });

  return {
    anchor: now, users, programmes, courses, students, sessions, records, attempts, audit,
    __ids: { student: students.length + 1, session: sid + 1, record: rid + 1, attempt: aid + 1, audit: audit.length + 1 }
  };
}
