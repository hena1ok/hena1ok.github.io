// Sample data for ExamCheck. Fictional people, courses and institution; everything is dated relative to now.
// The same data is produced on every reset (seeded random numbers).
import { seeded, DAY, HOUR, MIN } from '../kit/random.js';
import { DEFAULT_CODES } from './rules/codes.js';
import { defaultSettings } from './rules/settings.js';
import { generateMeetings, courseRoster } from './rules/calendar.js';
import { dayStart, addDays, weekStart, findStudent, findSection } from './rules/core.js';
import { EXCUSE_CODE, affectedMeetings } from './rules/excuses.js';
import { studentTier, } from './rules/tiers.js';
import { absenceMessages, excuseMessages, tierMessages, barredMessages, baselineAlerts } from './rules/notify.js';
import { studentStandings } from './rules/attendance.js';
import { examEligibility } from './rules/eligibility.js';
import { allocate, HALL_LAYOUTS } from './rules/exams.js';

const FIRST = ['Abebe', 'Bethel', 'Chala', 'Dina', 'Elias', 'Feven', 'Girma', 'Hiwot', 'Ibrahim', 'Jemila', 'Kaleb', 'Lidya', 'Mesfin', 'Naomi',
  'Obsa', 'Rahel', 'Samuel', 'Tsion', 'Yared', 'Zewditu', 'Amanuel', 'Biruk', 'Eden', 'Fikir', 'Hanna', 'Kidist', 'Lemma', 'Mahlet', 'Nahom',
  'Rediet', 'Selam', 'Tewodros', 'Yonatan', 'Meklit', 'Dagim', 'Helen', 'Robel', 'Sara', 'Natnael', 'Bezawit', 'Abel', 'Betelhem', 'Ermias',
  'Firaol', 'Genet', 'Haile', 'Iman', 'Kalkidan', 'Lulit', 'Mekdes', 'Nardos', 'Rahwa', 'Semhal', 'Tamrat', 'Wubet', 'Yeabsira', 'Zelalem',
  'Ayana', 'Bisrat', 'Etsub'];
const LAST = ['Sample', 'Example', 'Mockford', 'Placeholder', 'Testcase', 'Mockdata', 'Fixture', 'Specimen', 'Prototype', 'Template'];
const GUARDIAN_FIRST = ['Alemu', 'Tigist', 'Mulu', 'Getachew', 'Almaz', 'Bekele', 'Worku', 'Askale'];
const SUSPENDED = [6, 19, 31, 44], INACTIVE = [27], NOT_ENROLLED = [4, 12, 22, 35, 38, 51, 57];
const BARRED = [14, 40, 53], AT_RISK = [8, 17, 23, 29, 34, 46, 58], RECENT = [11, 20, 25, 37, 49];

// Weekly timetable (day 1 = Monday). Periods: P1 08:30-10:30, P2 10:45-12:45, P3 14:00-16:00, P4 16:15-17:45.
const P = { 1: ['08:30', '10:30'], 2: ['10:45', '12:45'], 3: ['14:00', '16:00'], 4: ['16:15', '17:45'] };
const slot = (day, p, room) => ({ day, start: P[p][0], end: P[p][1], room });

export function seed(now = Date.now()) {   // now: for tests
  const rnd = seeded(20261215);
  const midnight = n => dayStart(addDays(now, -n));
  const dayAt = (n, hour) => midnight(n) + hour * HOUR;
  const hex = () => Array.from({ length: 16 }, () => Math.floor(rnd() * 256).toString(16).padStart(2, '0')).join('');

  const users = [
    { id: 1, username: 'admin', name: 'Meron Example', role: 'ADMINISTRATOR', email: 'meron.example@examcheck.example', title: 'Attendance office' },
    { id: 2, username: 'invigilator', name: 'Dawit Sample', role: 'INVIGILATOR', email: 'dawit.sample@examcheck.example' },
    { id: 3, username: 'lecturer', name: 'Liya Example', role: 'LECTURER', email: 'liya.example@examcheck.example' },
    { id: 4, username: 'hana', name: 'Hana Mockford', role: 'INVIGILATOR', email: 'hana.mockford@examcheck.example' },
    { id: 5, username: 'yonas', name: 'Yonas Placeholder', role: 'LECTURER', email: 'yonas.placeholder@examcheck.example' },
    { id: 6, username: 'ruth', name: 'Ruth Specimen', role: 'INVIGILATOR', email: 'ruth.specimen@examcheck.example' },
    { id: 7, username: 'registrar', name: 'Selam Fixture', role: 'ADMINISTRATOR', email: 'selam.fixture@examcheck.example', title: 'Registrar' },
    { id: 8, username: 'tigist', name: 'Tigist Prototype', role: 'LECTURER', email: 'tigist.prototype@examcheck.example' },
    { id: 9, username: 'bereket', name: 'Bereket Mockdata', role: 'LECTURER', email: 'bereket.mockdata@examcheck.example' },
    { id: 10, username: 'student', name: 'Abebe Sample', role: 'STUDENT', studentId: 1 },
    { id: 11, username: 'student2', name: 'Bethel Example', role: 'STUDENT', studentId: 2 },
    { id: 12, username: 'student3', name: 'Chala Mockford', role: 'STUDENT', studentId: 3 }
  ];
  const programmes = [{ code: 'SE', name: 'BSc Software Engineering' }, { code: 'CS', name: 'BSc Computer Science' }, { code: 'IS', name: 'BSc Information Systems' }];
  const courses = [
    { code: 'SE-401', name: 'Software Architecture', programme: 'SE', lecturerId: 3, credits: 3 },
    { code: 'SE-412', name: 'Distributed Systems', programme: 'SE', lecturerId: 8, credits: 3 },
    { code: 'SE-320', name: 'Software Testing', programme: 'SE', lecturerId: 5, credits: 3 },
    { code: 'CS-330', name: 'Database Systems', programme: 'CS', lecturerId: 3, credits: 4 },
    { code: 'CS-210', name: 'Data Structures', programme: 'CS', lecturerId: 9, credits: 4 },
    { code: 'CS-450', name: 'Machine Learning', programme: 'CS', lecturerId: 8, credits: 3 },
    { code: 'IS-305', name: 'Enterprise Systems', programme: 'IS', lecturerId: 5, credits: 3 },
    { code: 'IS-220', name: 'Business Process Modelling', programme: 'IS', lecturerId: 9, credits: 3 }
  ];

  const students = FIRST.map((first, i) => {
    const last = LAST[i % LAST.length];
    const status = SUSPENDED.includes(i) ? 'SUSPENDED' : INACTIVE.includes(i) ? 'INACTIVE' : 'ACTIVE';
    const enrolled = !NOT_ENROLLED.includes(i) && status !== 'INACTIVE';
    const frames = rnd() < 0.8 ? 5 : 4;
    const g = i < 3 || rnd() < 0.5;
    const gf = GUARDIAN_FIRST[i % GUARDIAN_FIRST.length];
    return {
      id: i + 1, studentNo: `STU-${1001 + i}`, first, last, email: `${first}.${last}${i + 1}@students.example`.toLowerCase(),
      programme: ['SE', 'CS', 'IS'][i % 3], year: 3 + (i % 2), status, registeredAt: now - (120 + i) * DAY,
      template: enrolled ? { ref: hex(), quality: Math.round((0.56 + rnd() * 0.34) * 1000) / 1000, frames, processed: 8, mode: 'sample', at: now - (20 + Math.floor(rnd() * 40)) * DAY, dims: 512, consentAt: now - 60 * DAY } : null,
      guardian: g ? { name: `${gf} ${last}`, relation: i % 2 ? 'Mother' : 'Father', email: `${gf}.${last}${i + 1}@example.com`.toLowerCase(), phone: `0900000${String(100 + i)}`, optIn: i === 1 || i === 2 ? true : i === 0 ? false : rnd() < 0.6 } : null
    };
  });
  const ofProg = p => students.filter(s => s.programme === p).map(s => s.id);
  const even = ids => ids.filter((_, i) => i % 2 === 0), oddOf = ids => ids.filter((_, i) => i % 2 === 1);
  const SE = ofProg('SE'), CS = ofProg('CS'), IS = ofProg('IS');
  const sections = [
    { id: 1, course: 'SE-401', code: 'A', lecturerId: 3, studentIds: even(SE), slots: [slot(1, 1, 'R101'), slot(3, 1, 'R101')] },
    { id: 2, course: 'SE-401', code: 'B', lecturerId: 3, studentIds: oddOf(SE), slots: [slot(1, 2, 'R101'), slot(3, 2, 'R101')] },
    { id: 3, course: 'SE-412', code: 'A', lecturerId: 8, studentIds: even(SE), slots: [slot(2, 1, 'R102'), slot(4, 1, 'R102')] },
    { id: 4, course: 'SE-412', code: 'B', lecturerId: 8, studentIds: oddOf(SE), slots: [slot(2, 2, 'R102'), slot(4, 2, 'R102')] },
    { id: 5, course: 'SE-320', code: 'A', lecturerId: 5, studentIds: SE.slice(), slots: [slot(5, 1, 'R201'), slot(2, 3, 'R201')] },
    { id: 6, course: 'SE-320', code: 'B', lecturerId: 5, studentIds: CS.slice(), slots: [slot(1, 3, 'R201'), slot(4, 3, 'R201')] },
    { id: 7, course: 'CS-330', code: 'A', lecturerId: 3, studentIds: CS.slice(), slots: [slot(2, 1, 'Lab 1'), slot(5, 2, 'Lab 1')] },
    { id: 8, course: 'CS-330', code: 'B', lecturerId: 8, studentIds: IS.slice(), slots: [slot(3, 3, 'Lab 1'), slot(6, 1, 'Lab 1')] },
    { id: 9, course: 'CS-210', code: 'A', lecturerId: 9, studentIds: even(CS), slots: [slot(1, 1, 'R103'), slot(3, 2, 'R103')] },
    { id: 10, course: 'CS-210', code: 'B', lecturerId: 9, studentIds: oddOf(CS), slots: [slot(1, 2, 'R103'), slot(3, 1, 'R103')] },
    { id: 11, course: 'CS-450', code: 'A', lecturerId: 8, studentIds: CS.filter((_, i) => i % 5 !== 2), slots: [slot(4, 4, 'Lab 2'), slot(6, 2, 'Lab 2')] },
    { id: 12, course: 'IS-305', code: 'A', lecturerId: 5, studentIds: even(IS), slots: [slot(1, 1, 'R104'), slot(4, 2, 'R104')] },
    { id: 13, course: 'IS-305', code: 'B', lecturerId: 5, studentIds: oddOf(IS), slots: [slot(1, 2, 'R104'), slot(4, 1, 'R104')] },
    { id: 14, course: 'IS-220', code: 'A', lecturerId: 9, studentIds: IS.slice(), slots: [slot(2, 2, 'R105'), slot(5, 3, 'R105')] }
  ];

  // Term of 14 weeks; today is in week 10. Two holidays have passed, one is ahead.
  const termStart = addDays(weekStart(now), -63);
  const termEnd = addDays(termStart, 13 * 7 + 5);
  const holidays = [
    { date: addDays(termStart, 2 * 7 + 2), name: 'Sample public holiday' },
    { date: addDays(termStart, 5 * 7 + 4), name: 'University founding day (sample)' },
    { date: addDays(termStart, 11 * 7), name: 'Mid-semester break day' }
  ];
  const settings = defaultSettings(termStart, termEnd, holidays);

  const state = {
    anchor: now, calAnchor: dayStart(now), settings, codes: DEFAULT_CODES.map(c => ({ ...c })),
    users, programmes, courses, students, sections, meetings: [], excuses: [], interventions: [], outbox: [], waivers: [], alertState: { tiers: {}, barred: {} },
    sessions: [], records: [], attempts: [], incidents: [], audit: [],
    __ids: {}
  };
  state.meetings = generateMeetings(state);
  const stu = id => findStudent(state, id);
  const userName = id => users.find(u => u.id === id).name;
  let auid = 0;
  const addAudit = (at, actorId, action, target, detail) => { const u = users.find(x => x.id === actorId); state.audit.push({ id: ++auid, at, actorId, actorName: u.name, role: u.role, action, target, detail }); };

  // ---------- Class registers ----------
  const profile = students.map((s, i) => {
    if (i === 0) return { p: 1 };
    if (i === 1 || i === 2) return { fixed: true };
    // Patterns for the at-risk and barred groups are regular (every k-th class missed) so their status is stable.
    if (BARRED.includes(i)) return { every: 4, off: i % 4 };
    if (AT_RISK.includes(i)) return { every: 9, off: i % 9 };
    if (s.status === 'SUSPENDED') return { p: 0.9 };
    return { p: 0.994 };
  });
  const seen = {};   // `${sid}|${sectionId}` -> meetings counted so far (for the fixed patterns)
  const fixedAbsent = (i, sec, n) => {
    if (i === 1) return n === 3 || n === 9 || n === 19;                          // 85-89% for 14-23 classes: at risk
    if (sec.course === 'CS-330' || sec.course === 'IS-305') return n % 3 === 1;   // ~67%: barred
    return n % 8 === 5;                                                           // ~88%: at risk
  };
  state.meetings.forEach(m => {
    const sec = findSection(state, m.sectionId);
    if (m.end > now) return;
    const ageDays = (now - m.start) / DAY;
    const skipP = sec.lecturerId === 5 ? (ageDays < 21 ? 0.22 : 0.03) : (ageDays < 10 ? 0.02 : 0);
    if (rnd() < skipP) return;
    const lateSubmit = rnd() < (sec.lecturerId === 5 ? 0.15 : 0.04);
    m.takenAt = Math.min(now - 5 * MIN, lateSubmit ? m.end + (26 + rnd() * 14) * HOUR : m.end - Math.floor(rnd() * 25) * MIN);
    m.takenBy = sec.lecturerId;
    const dow = new Date(m.start).getDay();
    sec.studentIds.forEach(id => {
      const s = stu(id), i = id - 1;
      if (s.status === 'INACTIVE') return;
      const key = `${id}|${sec.id}`; const n = seen[key] = (seen[key] ?? -1) + 1;
      const pr = profile[i];
      let attend;
      if (pr.fixed) attend = !fixedAbsent(i, sec, n);
      else if (pr.every) attend = (n + pr.off) % pr.every !== 0;
      else attend = rnd() < pr.p - (dow === 1 || dow === 5 ? 0.016 : 0);   // Monday and Friday dip
      if (!attend) { m.marks[id] = { c: 'A' }; return; }
      if (i !== 0 && rnd() < 0.06) m.marks[id] = { c: 'L', m: 5 + Math.floor(rnd() * 20) };
      else if (i === 0 && n === 3) m.marks[id] = { c: 'L', m: 7 };
      else m.marks[id] = { c: 'P' };
    });
  });
  // A few otherwise regular students missed their last two classes in one course (early-warning Tier 2).
  RECENT.forEach(i => {
    const clean = x => x.studentIds.includes(i + 1) && !state.meetings.some(m => m.sectionId === x.id && m.marks[i + 1]?.c === 'A');
    const sec = state.sections.find(clean) || state.sections.find(x => x.studentIds.includes(i + 1));
    state.meetings.filter(m => m.sectionId === sec.id && m.takenAt && m.marks[i + 1]).slice(-2).forEach(m => { m.marks[i + 1] = { c: 'A' }; });
  });
  // Today: classes in progress with self check-in open (simulated rotating code). The sample lecturer always has one:
  // a timetabled class if one is running now, otherwise (07:00-20:00) a make-up class that started 20 minutes ago. The healthy sample
  // student's running class (if any) gets check-in open too.
  const running = state.meetings.filter(m => m.start <= now && now < m.end);
  const mine = m => findSection(state, m.sectionId).lecturerId === 3;
  const busy1 = running.some(m => findSection(state, m.sectionId).studentIds.includes(1));
  let lecLive = running.find(m => mine(m) && findSection(state, m.sectionId).studentIds.includes(1)) || running.find(mine);
  const hour = new Date(now).getHours();
  if (!lecLive && hour >= 7 && hour < 20) {   // only during the teaching day
    const sec = state.sections.find(x => x.lecturerId === 3 && (busy1 ? !x.studentIds.includes(1) : x.studentIds.includes(1)));
    const start = Math.floor((now - 20 * MIN) / (5 * MIN)) * 5 * MIN;
    lecLive = { id: state.meetings.length + 1, sectionId: sec.id, start, end: start + 90 * MIN, room: 'Lab 1', cancelled: false, marks: {}, extra: 'Make-up class' };
    state.meetings.push(lecLive);
  }
  const stuLive = running.find(m => findSection(state, m.sectionId).studentIds.includes(1));
  [...new Set([lecLive, stuLive].filter(Boolean))].forEach(live => {
    live.checkin = { secret: hex(), openedAt: Math.max(live.start - 10 * MIN, now - 8 * MIN), closesAt: Math.min(live.end, now + 40 * MIN), by: findSection(state, live.sectionId).lecturerId };
    findSection(state, live.sectionId).studentIds.filter(id => id !== 1 && stu(id).status === 'ACTIVE' && rnd() < 0.45)
      .forEach(id => { live.marks[id] = { c: 'P', at: live.checkin.openedAt + Math.floor(rnd() * 6) * MIN, src: 'SELF' }; });
  });

  // ---------- Excuse requests ----------
  let eid = 0;
  const DESC = {
    ILLNESS: 'I had a fever and stayed at home on the advice of the campus clinic.',
    FAMILY: 'A close family member was taken to hospital and I had to travel home.',
    OFFICIAL: 'I represented the university at the inter-university programming contest.',
    RELIGIOUS: 'Religious observance on these days; I informed my lecturers in advance.',
    OTHER: 'Transport to campus was not running on that day because of road works.'
  };
  const DOCS = { ILLNESS: ['clinic-note.pdf', 182400], FAMILY: ['hospital-letter.jpg', 905000], OFFICIAL: ['contest-invitation.pdf', 120300], RELIGIOUS: null, OTHER: null };
  const absentDays = sid => [...new Set(state.meetings.filter(m => m.takenAt && m.marks[sid]?.c === 'A').map(m => dayStart(m.start)))].sort((a, b) => b - a);
  const lecturersOn = (sid, d) => [...new Set(affectedMeetings(state, sid, d, d).map(m => findSection(state, m.sectionId).lecturerId))];
  const used = new Set();
  const mkExcuse = (sid, from, to, category, status, opts = {}) => {
    const key = `${sid}|${from}`; if (used.has(key)) return null; used.add(key);
    const submittedAt = opts.submittedAt ?? Math.min(now - 2 * HOUR, addDays(from, 1) + (9 + Math.floor(rnd() * 6)) * HOUR);
    const decidedAt = ['APPROVED', 'REJECTED'].includes(status) ? Math.min(now - HOUR, submittedAt + (6 + Math.floor(rnd() * 60)) * HOUR) : null;
    const decidedBy = opts.decidedBy ?? (lecturersOn(sid, from).length === 1 && rnd() < 0.5 ? lecturersOn(sid, from)[0] : (rnd() < 0.6 ? 1 : 7));
    const doc = DOCS[category] && opts.doc !== false ? { name: DOCS[category][0], size: DOCS[category][1] } : null;
    const e = { id: ++eid, studentId: sid, from, to, category, description: opts.description || DESC[category], document: doc, status, submittedAt, decidedAt, decidedBy: decidedAt ? decidedBy : null, decisionNote: opts.note || '', history: [{ at: submittedAt, by: null, status: 'PENDING', note: 'Submitted' }] };
    if (status === 'MORE_INFO') e.history.push({ at: Math.min(now - HOUR, submittedAt + 20 * HOUR), by: opts.decidedBy || 1, status: 'MORE_INFO', note: e.decisionNote });
    if (decidedAt) {
      let converted = 0;
      if (status === 'APPROVED') affectedMeetings(state, sid, from, to).forEach(m => { const k = m.marks[sid]; if (k && k.c === 'A') { m.marks[sid] = { c: EXCUSE_CODE[category], n: `Approved excuse EXC-${String(e.id).padStart(4, '0')}`, src: 'EXCUSE', was: 'A' }; converted++; } });
      e.history.push({ at: decidedAt, by: decidedBy, status, note: e.decisionNote || `Approved; ${converted} absences converted to ${EXCUSE_CODE[category]}` });
      const s = stu(sid);
      addAudit(decidedAt, decidedBy, status === 'APPROVED' ? 'EXCUSE_APPROVED' : 'EXCUSE_REJECTED', `EXC-${String(e.id).padStart(4, '0')} · ${s.studentNo}`, status === 'APPROVED' ? `${converted} absences converted to ${EXCUSE_CODE[category]}` : e.decisionNote);
    }
    state.excuses.push(e);
    return e;
  };
  // Sample student accounts
  const official = state.meetings.filter(m => m.takenAt && m.marks[1] && now - m.start > 10 * DAY && now - m.start < 20 * DAY).map(m => dayStart(m.start))[0];
  if (official) {
    affectedMeetings(state, 1, official, official).forEach(m => { if (m.marks[1]) m.marks[1] = { c: 'A' }; });
    mkExcuse(1, official, official, 'OFFICIAL', 'APPROVED', { decidedBy: 1, submittedAt: addDays(official, -3) + 10 * HOUR });
  }
  const b = absentDays(2);
  if (b[2]) mkExcuse(2, b[2], b[2], 'ILLNESS', 'APPROVED', { decidedBy: 1 });
  if (b[0]) mkExcuse(2, b[0], b[0], 'FAMILY', 'PENDING');
  const c = absentDays(3);
  if (c[3]) mkExcuse(3, c[3], c[3], 'OTHER', 'REJECTED', { decidedBy: 7, note: 'Transport problems are not an accepted reason; the absence stays unexcused.', doc: false });
  if (c[1]) mkExcuse(3, c[1], c[1], 'ILLNESS', 'MORE_INFO', { note: 'Please attach the clinic note or a medical certificate.', doc: false });
  // Other students: pending ones the "lecturer" account can decide come first.
  const cands = [];
  students.forEach(s => { if (s.id > 3 && s.status === 'ACTIVE') absentDays(s.id).filter(d => now - d < 26 * DAY).slice(0, 2).forEach(d => cands.push({ sid: s.id, d, lec: lecturersOn(s.id, d) })); });
  const forLiya = cands.filter(x => x.lec.length === 1 && x.lec[0] === 3);
  const others = cands.filter(x => !(x.lec.length === 1 && x.lec[0] === 3));
  const cats = ['ILLNESS', 'FAMILY', 'ILLNESS', 'OTHER', 'RELIGIOUS', 'ILLNESS', 'FAMILY', 'OFFICIAL'];
  forLiya.slice(0, 3).forEach((x, i) => mkExcuse(x.sid, x.d, x.d, cats[i], i === 2 ? 'APPROVED' : 'PENDING', i === 2 ? { decidedBy: 3 } : {}));
  const plan = ['PENDING', 'APPROVED', 'PENDING', 'REJECTED', 'APPROVED', 'PENDING', 'APPROVED', 'MORE_INFO', 'APPROVED', 'PENDING', 'REJECTED'];
  others.filter((_, i) => i % 3 === 0).slice(0, plan.length).forEach((x, i) => mkExcuse(x.sid, x.d, x.d, cats[(i + 3) % cats.length], plan[i],
    plan[i] === 'REJECTED' ? { note: 'The document does not cover these dates.' } : plan[i] === 'MORE_INFO' ? { note: 'Which classes did you miss? Please add the dates of travel.' } : {}));
  // Future requests: approved official activity (registers will default to O) and a pending religious observance.
  const nextWeek = addDays(weekStart(now), 8), later = addDays(weekStart(now), 10);
  mkExcuse(5, nextWeek, nextWeek, 'OFFICIAL', 'APPROVED', { decidedBy: 1, submittedAt: now - 2 * DAY });
  mkExcuse(10, later, addDays(later, 1), 'RELIGIOUS', 'PENDING', { submittedAt: now - 20 * HOUR });

  // ---------- Exam sessions (rosters = course enrolment) ----------
  let sid = 0;
  const mk = (course, hall, start, mins, invigilatorId, type, extra = {}) => {
    const s = { id: ++sid, course, type, hall, start, end: start + mins * MIN, invigilatorId, roster: courseRoster(state, course), cancelled: false, seats: {}, seatPlan: null };
    if (extra.cancel) Object.assign(s, { cancelled: true, cancelledAt: now - 2 * DAY, cancelReason: extra.cancel });
    state.sessions.push(s);
    return s;
  };
  const past = [
    mk('CS-210', 'Hall C', dayAt(7, 9), 120, 4, 'Midterm'), mk('SE-320', 'Hall A', dayAt(6, 14), 90, 2, 'Midterm'),
    mk('IS-220', 'Hall B', dayAt(6, 9), 120, 6, 'Midterm'), mk('SE-401', 'Hall A', dayAt(5, 9), 120, 2, 'Midterm'),
    mk('CS-330', 'Lab 2', dayAt(4, 14), 120, 2, 'Midterm'), mk('IS-305', 'Hall B', dayAt(3, 9), 120, 4, 'Midterm'),
    mk('CS-450', 'Auditorium', dayAt(2, 14), 150, 6, 'Midterm'), mk('SE-412', 'Hall A', dayAt(1, 9), 90, 2, 'Midterm'),
    mk('CS-210', 'Hall C', dayAt(1, 14), 90, 4, 'Quiz')
  ];
  const tDone = mk('IS-220', 'Hall B', now - 4 * HOUR, 90, 2, 'Test');
  const tOnTime = mk('SE-401', 'Hall A', now - 5 * MIN, 120, 2, 'Test');
  const tLate1 = mk('CS-210', 'Hall C', now - 40 * MIN, 120, 4, 'Test');
  const tLate2 = mk('IS-305', 'Auditorium', now - 30 * MIN, 120, 6, 'Test');
  mk('CS-330', 'Lab 2', now + 150 * MIN, 120, 2, 'Test');
  mk('CS-450', 'Auditorium', dayAt(-1, 9), 150, 6, 'Test');
  mk('SE-320', 'Hall A', dayAt(-2, 14), 120, 2, 'Test');
  mk('IS-305', 'Hall B', dayAt(-3, 9), 90, 4, 'Make-up', { cancel: 'Hall unavailable; make-up exam moves to next term' });
  mk('SE-412', 'Lab 2', dayAt(-4, 9), 90, 2, 'Test');
  mk('CS-330', 'Lab 2', dayAt(-6, 14), 90, 4, 'Make-up');
  state.sessions.forEach(s => {
    if (s.cancelled) return;
    const roster = s.roster.map(stu);
    let r = allocate(roster, HALL_LAYOUTS[s.hall], { spacing: 'alternate', spare: 2, order: 'name' });
    if (!r.ok) r = allocate(roster, HALL_LAYOUTS[s.hall], { spacing: 'none', spare: 2, order: 'name' });
    if (r.ok) { s.seats = r.seats; s.seatPlan = { spacing: r.capacity + 2 < HALL_LAYOUTS[s.hall].rows * HALL_LAYOUTS[s.hall].cols ? 'alternate' : 'none', spare: 2, order: 'name', at: s.start - 3 * DAY, by: 1, spares: r.spares }; }
  });

  // Waiver: one barred student may sit an upcoming exam.
  const upcomingCourses = state.sessions.filter(s => !s.cancelled && s.end > now).map(s => s.course);
  for (const i of BARRED) {
    const st = studentStandings(state, i + 1, now).find(x => x.status === 'BARRED' && upcomingCourses.includes(x.course));
    if (st) { state.waivers.push({ id: 1, studentId: i + 1, course: st.course, reason: 'Long-term illness documented by the campus clinic; recovery plan agreed with the lecturer.', by: 7, byName: userName(7), at: now - 3 * DAY }); addAudit(now - 3 * DAY, 7, 'WAIVER_GRANTED', `${stu(i + 1).studentNo} · ${st.course}`, `${(st.pct * 100).toFixed(1)}% attendance: long-term illness documented`); break; }
  }

  let rid = 0, aid = 0, iid = 0;
  const rec = (s, studentId, time, status, extra = {}) => { const r = { id: ++rid, sessionId: s.id, studentId, time, method: 'FACIAL_RECOGNITION', confidence: Math.round((0.84 + rnd() * 0.12) * 10000) / 10000, status, by: s.invigilatorId, override: null, ...extra }; state.records.push(r); return r; };
  const refuse = (s, studentId, time, step, stepTitle, reason) => state.attempts.push({ id: ++aid, sessionId: s.id, studentId, time, step, stepTitle, reason, by: s.invigilatorId });
  const incident = (s, type, at, studentId, description, minutes = null) => state.incidents.push({ id: ++iid, sessionId: s.id, type, at, studentId, minutes, description, by: s.invigilatorId, byName: userName(s.invigilatorId), loggedAt: at + 2 * MIN });
  const manual = (s, id, t, reason) => {
    const r = rec(s, id, t, 'PRESENT', { method: 'MANUAL_ID', confidence: null, manual: { reason, by: s.invigilatorId, byName: userName(s.invigilatorId), at: t } });
    addAudit(t, s.invigilatorId, 'MANUAL_ID_ADMIT', `${stu(id).studentNo} · ${s.course}`, `Face check failed; admitted after physical ID check: ${reason}`);
    return r;
  };
  const ELIG = 'Eligibility: active, on the roster, class attendance, not yet checked in';
  const eligible = (id, course) => examEligibility(state, id, course, now);

  [...past, tDone].forEach((s, si) => {
    let lateLogged = false;
    s.roster.forEach(id => {
      const st = stu(id);
      if (st.status !== 'ACTIVE') { if (rnd() < 0.5) refuse(s, id, s.start - 10 * MIN, 'roster', ELIG, 'Student is suspended; only active students can check in.'); return; }
      const el = eligible(id, s.course);
      if (!el.eligible) { refuse(s, id, s.start - 9 * MIN, 'roster', ELIG, el.reason); return; }
      const roll = rnd();
      if (!st.template) {
        if (roll < 0.7) { refuse(s, id, s.start - 12 * MIN, 'template', 'Enrolled face template', 'No face template: enrol this student before check-in.'); manual(s, id, s.start - 8 * MIN, 'Student ID card checked against the roster photo; face template not enrolled yet'); }
        return;
      }
      if (roll < 0.80) rec(s, id, s.start - (25 - Math.floor(rnd() * 25)) * MIN, 'PRESENT');
      else if (roll < 0.90) { const t = s.start + (16 + Math.floor(rnd() * 25)) * MIN; rec(s, id, t, 'LATE'); if (!lateLogged) { incident(s, 'LATE_ARRIVAL', t, id, 'Arrived after the late cut-off; said the bus was delayed. Given the standard time.', Math.round((t - s.start) / MIN)); lateLogged = true; } }
      else if (roll < 0.93) { refuse(s, id, s.start - 6 * MIN, 'similarity', 'Face match: similarity ≥ 0.55', 'Similarity 0.481: the face does not match the enrolled template.'); manual(s, id, s.start - 3 * MIN, 'Face match failed in poor light; student ID card and signature checked'); }
    });
    if (si === 2 || si === 6) {
      const id = s.roster.find(x => stu(x).status === 'ACTIVE' && !state.records.some(r => r.sessionId === s.id && r.studentId === x));
      if (id) { const r = rec(s, id, s.end, null, { method: 'MANUAL_VERIFICATION', confidence: null }); r.status = 'EXCUSED'; r.override = { by: 1, byName: userName(1), reason: 'Medical certificate submitted to the registrar', at: s.end + 3 * HOUR, from: null }; addAudit(s.end + 3 * HOUR, 1, 'ATTENDANCE_OVERRIDE', `${stu(id).studentNo} · ${s.course}`, 'Not checked in → Excused: Medical certificate submitted to the registrar'); }
    }
    if (si === 3) incident(s, 'ILLNESS', s.start + 50 * MIN, s.roster.find(x => state.records.some(r => r.sessionId === s.id && r.studentId === x && r.status === 'PRESENT')), 'Felt unwell and left with a first-aid officer; paper collected at the time of leaving.');
    if (si === 5) incident(s, 'OTHER', s.start + 20 * MIN, null, 'Projector clock was five minutes fast; corrected and announced to the hall.');
  });
  const fill = (s, share, lateFrom) => s.roster.forEach((id, i) => {
    const st = stu(id);
    if (st.status !== 'ACTIVE' || !st.template || rnd() > share) return;
    if (!eligible(id, s.course).eligible) { if (rnd() < 0.7) refuse(s, id, Math.max(s.start - 20 * MIN, now - 25 * MIN), 'roster', ELIG, eligible(id, s.course).reason); return; }
    const t = s.start - (28 - Math.floor(rnd() * 26)) * MIN;
    if (lateFrom && i % 6 === 5) rec(s, id, Math.min(now - 2 * MIN, s.start + (16 + (i % 9)) * MIN), 'LATE');
    else if (t < now) rec(s, id, t, 'PRESENT');
  });
  fill(tOnTime, 0.55, false); fill(tLate1, 0.8, true); fill(tLate2, 0.75, true);
  const susp = tOnTime.roster.find(id => stu(id).status === 'SUSPENDED');
  if (susp) refuse(tOnTime, susp, now - 14 * MIN, 'roster', ELIG, 'Student is suspended; only active students can check in.');
  const noTpl = tOnTime.roster.find(id => stu(id).status === 'ACTIVE' && !stu(id).template && !state.records.some(r => r.sessionId === tOnTime.id && r.studentId === id));
  if (noTpl) refuse(tOnTime, noTpl, now - 11 * MIN, 'template', 'Enrolled face template', 'No face template: enrol this student before check-in.');
  const lateRec = state.records.find(r => r.sessionId === tLate1.id && r.status === 'LATE');
  if (lateRec) incident(tLate1, 'LATE_ARRIVAL', lateRec.time, lateRec.studentId, 'Arrived late with a note from the library desk.', Math.round((lateRec.time - tLate1.start) / MIN));
  const pres = state.records.find(r => r.sessionId === tLate1.id && r.status === 'PRESENT');
  if (pres) refuse(tLate1, pres.studentId, pres.time - 2 * MIN, 'liveness', 'Liveness: blink twice', '0 blinks detected: the face did not blink, possibly a photo or a screen.');

  // ---------- Interventions ----------
  const tiers = students.filter(s => s.status === 'ACTIVE').map(s => ({ s, t: studentTier(state, s.id, now) })).filter(x => x.t.tier > 1).sort((a, b) => b.t.tier - a.t.tier || a.s.id - b.s.id);
  const TYPES = ['EMAIL', 'PHONE', 'MEETING', 'LETTER', 'REFERRAL'];
  const NOTES = { EMAIL: 'Sent a reminder about the attendance minimum and the excuse process.', PHONE: 'Called the student; reported transport difficulties on Mondays.', MEETING: 'Met in the attendance office; agreed to attend every class for the next three weeks.', LETTER: 'Printed the attendance warning letter and handed it over.', REFERRAL: 'Referred to student counselling with the student\'s consent.' };
  let ivid = 0;
  const addIv = (studentId, type, daysAgo, by, followIn, outcome) => {
    const at = dayStart(addDays(now, -daysAgo)) + 10 * HOUR;
    const followUp = followIn == null ? null : dayStart(addDays(now, followIn));
    state.interventions.push({ id: ++ivid, studentId, at, type, note: NOTES[type], followUp, outcome: outcome || '', by, byName: userName(by), doneAt: outcome || followUp == null ? at + (outcome ? 2 * DAY : 0) : null });
  };
  addIv(3, 'EMAIL', 16, 1, null, null);
  addIv(3, 'LETTER', 6, 1, 0, null);
  addIv(2, 'EMAIL', 9, 3, 2, null);
  tiers.filter(x => x.s.id > 3).slice(0, 12).forEach((x, i) => {
    const type = TYPES[i % TYPES.length];
    const by = i % 3 === 0 ? 3 : 1;
    if (i % 4 === 0) addIv(x.s.id, type, 12 + i, by, null, 'Student attended all classes the following week.');
    else if (i % 4 === 1) addIv(x.s.id, type, 5 + (i % 3), by, -1 - (i % 2), null);     // overdue follow-up
    else if (i % 4 === 2) addIv(x.s.id, type, 3, by, 4 + i % 3, null);                  // follow-up ahead
    else addIv(x.s.id, type, 8, by, 0, null);                                            // due today
  });

  // ---------- Notification outbox history (simulated; nothing was sent) ----------
  let mid = 0;
  const put = (msgs, at, read) => msgs.forEach(m => state.outbox.push({ id: ++mid, at, read, ...m }));
  state.meetings.filter(m => m.takenAt && now - m.start < 7 * DAY).forEach(m => Object.entries(m.marks).forEach(([id, k]) => {
    if (k.c === 'A') put(absenceMessages(state, stu(Number(id)), m), m.takenAt + 5 * MIN, now - m.start > (Number(id) <= 3 ? 6 : 3) * DAY);
  }));
  state.excuses.filter(e => e.status !== 'PENDING').forEach(e => put(excuseMessages(state, stu(e.studentId), e), e.decidedAt || e.history.at(-1).at, now - (e.decidedAt || now) > 2 * DAY));
  tiers.filter(x => x.t.tier === 3).forEach((x, i) => put(tierMessages(state, x.s, 3), now - (4 + i) * DAY, true));
  students.forEach(s => studentStandings(state, s.id, now).filter(x => x.status === 'BARRED').forEach(x => put(barredMessages(state, s, x), now - 2 * DAY - s.id * HOUR, s.id !== 3)));
  state.outbox.sort((a, b) => a.at - b.at).forEach((m, i) => { m.id = i + 1; });

  // ---------- Administrative history ----------
  addAudit(termStart - 7 * DAY, 1, 'TERM_UPDATED', settings.termName, 'Term calendar published with 3 holidays; meetings generated from the timetable');
  addAudit(now - 9 * DAY, 1, 'SESSION_CREATED', 'EXM-0001', 'CS-210 · Hall C · midterm timetable published');
  addAudit(now - 8 * DAY, 1, 'STUDENT_SUSPENDED', students[6].studentNo, 'Active → Suspended');
  addAudit(now - 6 * DAY, 1, 'STUDENT_SUSPENDED', students[19].studentNo, 'Active → Suspended');
  addAudit(now - 5 * DAY, 1, 'TEMPLATE_REENROLLED', students[10].studentNo, 'Quality 0.81 from 5 of 8 frames (sample face)');
  addAudit(now - 4 * DAY, 7, 'SEATS_ALLOCATED', 'EXM-0010', 'Seat plans generated for this week\'s tests (alternate seats where the hall allows)');
  addAudit(now - 3 * DAY, 1, 'SESSION_CREATED', 'EXM-0010', 'Test timetable published (10 sessions)');
  addAudit(now - 2 * DAY, 1, 'SESSION_CANCELLED', 'EXM-0017', 'IS-305: Hall unavailable; make-up exam moves to next term');
  addAudit(now - 2 * DAY + 2 * HOUR, 1, 'STUDENT_SUSPENDED', students[31].studentNo, 'Active → Suspended');
  addAudit(now - 2 * DAY + 4 * HOUR, 1, 'STUDENT_SUSPENDED', students[44].studentNo, 'Active → Suspended');
  addAudit(now - DAY, 7, 'REGISTER_CHANGED_AFTER_LOCK', 'SE-320-A', 'STU-1004 A→E · Reason: Registrar received a late medical certificate');
  addAudit(now - DAY + HOUR, 1, 'STUDENT_REGISTERED', students[38].studentNo, `${students[38].first} ${students[38].last}, IS year ${students[38].year}`);
  state.audit.sort((a, b) => a.at - b.at).forEach((a, i) => { a.id = i + 1; });

  baselineAlerts(state, now);
  state.__ids = { student: students.length + 1, session: sid + 1, record: rid + 1, attempt: aid + 1, audit: state.audit.length + 1, meeting: state.meetings.length + 1, excuse: eid + 1, intervention: ivid + 1, msg: state.outbox.length + 1, incident: iid + 1, waiver: state.waivers.length + 1 };
  return state;
}
