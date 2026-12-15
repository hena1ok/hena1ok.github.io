// Class attendance: register state and lock, taking a register, per-course standing and projection, self check-in codes.
import { dateTime, time } from '../../kit/format.js';
import { fail, round, addAudit, findSection, findMeeting, findStudent, fullName, dayStart, MIN, HOUR } from './core.js';
import { codeOf, classify, isUnexcusedAbsence } from './codes.js';
import { sectionCode, sectionFor, meetingWhen } from './calendar.js';
import { absenceMessages, queueMessages, syncAlerts } from './notify.js';
import { EXCUSE_CODE } from './excuses.js';

export const OPEN_BEFORE_MIN = 15;   // a register can be taken from 15 minutes before the class
export const NOTE_MAX = 200;
export const LATE_MAX_MIN = 240;

export const lockTime = (state, m) => m.end + state.settings.lockHours * HOUR;
/** CANCELLED, UPCOMING, OPEN (about to start or running), NOT_TAKEN (ended, nothing submitted), TAKEN, LOCKED (taken, past the lock time). */
export function registerState(state, m, now) {
  if (m.cancelled) return 'CANCELLED';
  if (m.takenAt) return now > lockTime(state, m) ? 'LOCKED' : 'TAKEN';
  if (now < m.start - OPEN_BEFORE_MIN * MIN) return 'UPCOMING';
  if (now <= m.end) return 'OPEN';
  return 'NOT_TAKEN';
}
/** Past meetings without a register (the compliance list). */
export const registersNotTaken = (state, now, sections = null) => state.meetings.filter(m => (!sections || sections.includes(m.sectionId)) && registerState(state, m, now) === 'NOT_TAKEN');

/** Roster of a meeting: the section's students, except withdrawn (inactive) ones. */
export function rosterOf(state, m) {
  const sec = findSection(state, m.sectionId);
  return sec ? sec.studentIds.filter(id => { const s = findStudent(state, id); return s && s.status !== 'INACTIVE'; }) : [];
}

/** Who may take or change this register now. needsReason: an administrator changing a locked register. */
export function canTakeRegister(state, user, m, now) {
  if (!m) return fail('Meeting not found.');
  const sec = findSection(state, m.sectionId);
  if (!user || !['LECTURER', 'ADMINISTRATOR'].includes(user.role)) return fail('Only the lecturer or the attendance office can take this register.');
  if (user.role === 'LECTURER' && sec.lecturerId !== user.id) return fail('You can only take registers for your own sections.');
  const st = registerState(state, m, now);
  if (st === 'CANCELLED') return fail('This meeting was cancelled.');
  if (st === 'UPCOMING') return fail(`The register opens ${OPEN_BEFORE_MIN} minutes before the class (${time(m.start - OPEN_BEFORE_MIN * MIN)}).`);
  if (st === 'LOCKED' && user.role === 'LECTURER') return fail(`This register locked at ${dateTime(lockTime(state, m))}. Ask the attendance office to change it.`);
  return { ok: true, needsReason: st === 'LOCKED', state: st };
}

/** The approved excuse covering this student on this day, if any. */
export function approvedExcuseFor(state, sid, t) {
  const d = dayStart(t);
  return state.excuses.find(e => e.studentId === Number(sid) && e.status === 'APPROVED' && e.from <= d && d <= e.to) || null;
}

/** Marks to start the register with: what is recorded, else the approved excuse code, else unmarked (''). */
export function draftMarks(state, m) {
  const out = {};
  rosterOf(state, m).forEach(id => {
    const k = m.marks[id];
    if (k) out[id] = { c: k.c, m: k.m ?? '', n: k.n || '', src: k.src };
    else { const ex = approvedExcuseFor(state, id, m.start); out[id] = { c: ex ? EXCUSE_CODE[ex.category] : '', m: '', n: ex ? `Approved excuse #${ex.id}` : '', src: ex ? 'EXCUSE' : null }; }
  });
  return out;
}

/** Counts for the sticky summary: present, late, absent (unexcused), excused, unmarked. */
export function markSummary(state, marks) {
  const s = { present: 0, late: 0, absent: 0, excused: 0, unmarked: 0, total: 0 };
  Object.values(marks).forEach(k => {
    s.total++;
    const def = k && k.c ? codeOf(state, k.c) : null;
    if (!def) s.unmarked++;
    else if (def.category === 'PRESENT') s.present++;
    else if (def.category === 'LATE') s.late++;
    else if (def.excused) s.excused++;
    else s.absent++;
  });
  return s;
}

export function validateRegister(state, m, marks, { needsReason = false, reason = '' } = {}) {
  for (const id of rosterOf(state, m)) {
    const k = marks[id], st = findStudent(state, id);
    const def = k && k.c ? codeOf(state, k.c) : null;
    if (!def) return fail(`Mark ${fullName(st)} before submitting.`, `s${id}`);
    if (!def.active && (m.marks[id]?.c !== def.code)) return fail(`${def.code} is no longer an active code.`, `s${id}`);
    if (def.category === 'LATE' && k.m !== '' && k.m != null) {
      const n = Number(k.m);
      if (!Number.isInteger(n) || n < 1 || n > LATE_MAX_MIN) return fail(`Minutes late for ${fullName(st)} must be a whole number from 1 to ${LATE_MAX_MIN}.`, `m${id}`);
    }
    if (String(k.n || '').length > NOTE_MAX) return fail(`The note for ${fullName(st)} must be at most ${NOTE_MAX} characters.`, `n${id}`);
  }
  if (needsReason) {
    const r = String(reason || '').trim();
    if (!r) return fail('This register is locked: enter a reason for the change.', 'reason');
    if (r.length > NOTE_MAX) return fail(`The reason must be at most ${NOTE_MAX} characters.`, 'reason');
  }
  return { ok: true };
}

/**
 * Submits (or edits) a register. Saves every mark, stamps the register as taken, audits edits after submission,
 * queues absence alerts for students newly marked absent, and re-checks tiers and exam eligibility.
 */
export function submitRegister(state, { meetingId, marks, user, now, reason = '' }) {
  const m = findMeeting(state, meetingId);
  const can = canTakeRegister(state, user, m, now);
  if (!can.ok) return can;
  const v = validateRegister(state, m, marks, { needsReason: can.needsReason, reason });
  if (!v.ok) return v;
  const sec = findSection(state, m.sectionId);
  const wasTaken = !!m.takenAt;
  const changed = [], newlyAbsent = [];
  rosterOf(state, m).forEach(id => {
    const k = marks[id], old = m.marks[id];
    const def = codeOf(state, k.c);
    const mins = def.category === 'LATE' && k.m !== '' && k.m != null ? Number(k.m) : null;
    const note = String(k.n || '').trim();
    if (old && old.c === k.c && (old.m ?? null) === mins && (old.n || '') === note) return;
    if (isUnexcusedAbsence(def) && !(old && isUnexcusedAbsence(codeOf(state, old.c)))) newlyAbsent.push(id);
    if (old) changed.push(`${findStudent(state, id).studentNo} ${old.c}→${k.c}`);
    m.marks[id] = { c: k.c, ...(mins != null ? { m: mins } : {}), ...(note ? { n: note } : {}), by: user.id, at: now, src: old && old.c === k.c ? old.src : (k.src === 'EXCUSE' ? 'EXCUSE' : 'REGISTER') };
  });
  if (!wasTaken) { m.takenAt = now; m.takenBy = user.id; }
  else { m.editedAt = now; m.editedBy = user.id; }
  if (m.checkin && m.checkin.closesAt > now) m.checkin.closesAt = now;   // submitting closes self check-in
  if (wasTaken && (changed.length || can.needsReason)) addAudit(state, user, can.needsReason ? 'REGISTER_CHANGED_AFTER_LOCK' : 'REGISTER_EDITED', `${sectionCode(sec)} · ${meetingWhen(m)}`, `${changed.length ? changed.join(', ') : 'No mark changes'}${can.needsReason ? ` · Reason: ${String(reason).trim()}` : ''}`, now);
  else if (!wasTaken && user.role === 'ADMINISTRATOR') addAudit(state, user, 'REGISTER_TAKEN_BY_OFFICE', `${sectionCode(sec)} · ${meetingWhen(m)}`, `Submitted for ${rosterOf(state, m).length} students${can.needsReason ? ` · Reason: ${String(reason).trim()}` : ''}`, now);
  const msgs = newlyAbsent.flatMap(id => absenceMessages(state, findStudent(state, id), m));
  queueMessages(state, msgs, now);
  const alerts = syncAlerts(state, now);
  return { ok: true, meeting: m, first: !wasTaken, changed: changed.length, newlyAbsent: newlyAbsent.length, messages: msgs.length + alerts.messages };
}

// ---------- Standing per student per course ----------
/**
 * attended / held over taken registers. Codes that count present are attended; excused codes that do not count present
 * leave the denominator; unexcused absences stay in it. remaining = meetings not yet recorded (not cancelled).
 * status: NO_DATA, BARRED (below the minimum), AT_RISK (within the margin, or cannot miss any more), OK.
 */
export function standing(state, sid, course, now) {
  const sec = sectionFor(state, sid, course);
  const s = state.settings, min = s.minAttendancePct / 100;
  const out = { course, sectionId: sec ? sec.id : null, attended: 0, held: 0, excused: 0, absent: 0, late: 0, remaining: 0, pct: null, canMiss: null, best: null, status: 'NO_DATA', min: s.minAttendancePct };
  if (!sec) return out;
  for (const m of state.meetings) {
    if (m.sectionId !== sec.id || m.cancelled) continue;
    const k = m.takenAt ? m.marks[sid] : null;
    if (!k) { if (!m.takenAt && m.start <= s.termEnd + 864e5) out.remaining++; continue; }
    const def = codeOf(state, k.c);
    const kind = classify(def);
    if (kind === 'ATTENDED') { out.attended++; out.held++; if (def.category === 'LATE') out.late++; }
    else if (kind === 'EXCLUDED') out.excused++;
    else if (kind === 'MISSED') { out.held++; out.absent++; }
  }
  return finishStanding(out, min, s.atRiskMargin / 100);
}
export function finishStanding(out, min, margin) {
  if (!out.held) { out.pct = null; out.status = 'NO_DATA'; out.canMiss = out.remaining; return out; }
  out.pct = round(out.attended / out.held, 4);
  const total = out.held + out.remaining;
  out.best = round((out.attended + out.remaining) / total, 4);
  const miss = Math.floor(out.attended + out.remaining - min * total + 1e-9);
  out.canMiss = miss < 0 ? -1 : Math.min(miss, out.remaining);
  if (out.pct < min - 1e-9) out.status = 'BARRED';
  else if (out.pct < min + margin - 1e-9 || (out.remaining > 0 && out.canMiss === 0)) out.status = 'AT_RISK';
  else out.status = 'OK';
  return out;
}
/** Plain-language projection shown to the student and staff. */
export function projectionText(st) {
  const min = `${st.min}%`;
  if (st.status === 'NO_DATA') return st.remaining ? `No classes recorded yet; ${st.remaining} to come.` : 'No classes recorded yet.';
  if (st.remaining === 0) return `All classes recorded: ${(st.pct * 100).toFixed(1)}%.`;
  if (st.canMiss < 0) return `Even attending all ${st.remaining} remaining classes reaches only ${(st.best * 100).toFixed(1)}%, below ${min}.`;
  if (st.canMiss === 0) return `You need to attend all ${st.remaining} remaining classes to ${st.status === 'BARRED' ? 'get back to' : 'stay at'} ${min}.`;
  return `You can miss ${st.canMiss} more of the ${st.remaining} remaining classes and stay at or above ${min}.`;
}
export const studentStandings = (state, sid, now) => state.sections.filter(s => s.studentIds.includes(Number(sid))).map(sec => standing(state, sid, sec.course, now));
export function overallStanding(state, sid, now) {
  const list = studentStandings(state, sid, now);
  const attended = list.reduce((a, s) => a + s.attended, 0), held = list.reduce((a, s) => a + s.held, 0);
  return { attended, held, pct: held ? round(attended / held, 4) : null, courses: list, worst: list.find(s => s.status === 'BARRED') ? 'BARRED' : list.find(s => s.status === 'AT_RISK') ? 'AT_RISK' : held ? 'OK' : 'NO_DATA' };
}
/** A student's meetings in one course with their mark, newest first. */
export function meetingHistory(state, sid, course) {
  const sec = sectionFor(state, sid, course);
  if (!sec) return [];
  return state.meetings.filter(m => m.sectionId === sec.id).sort((a, b) => b.start - a.start).map(m => ({ meeting: m, mark: m.takenAt || m.marks[sid] ? m.marks[sid] || null : null }));
}

// ---------- Self check-in with a rotating code (simulated: no device or location check) ----------
export const CODE_PERIOD_MS = 30000;
export const CHECKIN_WINDOWS = [5, 10, 15, 20];
/** Six digits from the secret and the 30-second step (FNV-1a hash). Same inputs, same code. */
export function codeAt(secret, t) {
  const step = Math.floor(t / CODE_PERIOD_MS);
  let h = 0x811c9dc5;
  for (const ch of `${secret}:${step}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return String(h % 1000000).padStart(6, '0');
}
export const secondsLeft = t => Math.ceil((CODE_PERIOD_MS - (t % CODE_PERIOD_MS)) / 1000);

export function openCheckin(state, { meetingId, minutes, secret, user, now }) {
  const m = findMeeting(state, meetingId);
  const can = canTakeRegister(state, user, m, now);
  if (!can.ok) return can;
  if (can.state !== 'OPEN') return fail('Self check-in can only be opened while the class is running (from 15 minutes before the start to the end).');
  if (!CHECKIN_WINDOWS.includes(Number(minutes))) return fail('Choose how long check-in stays open.', 'minutes');
  m.checkin = { secret: String(secret), openedAt: now, closesAt: Math.min(m.end, now + Number(minutes) * MIN), by: user.id };
  return { ok: true, meeting: m };
}
export function closeCheckin(state, { meetingId, now }) {
  const m = findMeeting(state, meetingId);
  if (!m || !m.checkin) return fail('Self check-in is not open.');
  m.checkin.closesAt = Math.min(m.checkin.closesAt, now);
  return { ok: true };
}
export const checkinOpen = (m, now) => !!(m && m.checkin && !m.cancelled && now >= m.checkin.openedAt && now < m.checkin.closesAt);

/** Accepts the current code or the previous one (one step of grace for slow typing). */
export function validateCheckinCode(m, entered, now) {
  const code = String(entered || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) return fail('Enter the 6-digit code shown in the classroom.', 'code');
  if (!m || !m.checkin || now < m.checkin.openedAt) return fail('Self check-in is not open for this class.', 'code');
  if (now >= m.checkin.closesAt) return fail(`Self check-in closed at ${time(m.checkin.closesAt)}. Ask your lecturer to mark you.`, 'code');
  if (code === codeAt(m.checkin.secret, now) || code === codeAt(m.checkin.secret, now - CODE_PERIOD_MS)) return { ok: true };
  for (let t = now - 2 * CODE_PERIOD_MS; t >= m.checkin.openedAt - CODE_PERIOD_MS; t -= CODE_PERIOD_MS) if (codeAt(m.checkin.secret, t) === code) return fail('That code has expired. Enter the code shown now.', 'code');
  return fail('That code is not right. Check the code on the screen and try again.', 'code');
}
/** Student self check-in: present, or late after start + the late threshold. */
export function selfCheckIn(state, { meetingId, studentId, code, now }) {
  const m = findMeeting(state, meetingId);
  if (!m) return fail('Class not found.');
  const st = findStudent(state, studentId);
  if (!st || !rosterOf(state, m).includes(st.id)) return fail('You are not on the register for this class.');
  if (st.status !== 'ACTIVE') return fail('Only active students can check in.');
  if (m.marks[st.id]) return fail(`You are already marked ${m.marks[st.id].c} for this class.`);
  const v = validateCheckinCode(m, code, now);
  if (!v.ok) return v;
  const lateBy = Math.floor((now - m.start) / MIN);
  const late = lateBy > state.settings.lateThresholdMin;
  m.marks[st.id] = { c: late ? 'L' : 'P', ...(late ? { m: lateBy } : {}), by: null, at: now, src: 'SELF' };
  return { ok: true, code: late ? 'L' : 'P', minutesLate: late ? lateBy : 0 };
}
