// Term calendar: sections and their weekly timetable, meetings generated from it (holidays skipped), term and holiday changes.
import { date, time } from '../../kit/format.js';
import { fail, nextId, addAudit, findSection, findUser, findCourse, addDays, dayStart, weekStart, hmToMin, parseDay, MIN, DAY } from './core.js';
import { isHoliday, validateTerm, validateHoliday } from './settings.js';

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const ROOMS = ['R101', 'R102', 'R103', 'R104', 'R105', 'R201', 'Lab 1', 'Lab 2'];

export const sectionCode = (sec) => `${sec.course}-${sec.code}`;
export const sectionsOfCourse = (state, course) => state.sections.filter(s => s.course === course);
export const sectionsOfLecturer = (state, userId) => state.sections.filter(s => s.lecturerId === Number(userId));
export const sectionsOfStudent = (state, sid) => state.sections.filter(s => s.studentIds.includes(Number(sid)));
export const sectionFor = (state, sid, course) => state.sections.find(s => s.course === course && s.studentIds.includes(Number(sid))) || null;
export const coursesOfLecturer = (state, userId) => [...new Set(sectionsOfLecturer(state, userId).map(s => s.course))];
/** Students taught by a lecturer (any of their sections). */
export const studentsOfLecturer = (state, userId) => [...new Set(sectionsOfLecturer(state, userId).flatMap(s => s.studentIds))];
/** Exam roster for a course: every student enrolled in one of its sections, except withdrawn (inactive) students. */
export const courseRoster = (state, course) => [...new Set(sectionsOfCourse(state, course).flatMap(s => s.studentIds))]
  .filter(id => { const st = state.students.find(x => x.id === id); return st && st.status !== 'INACTIVE'; });

export const meetingsOfSection = (state, sectionId) => state.meetings.filter(m => m.sectionId === Number(sectionId)).sort((a, b) => a.start - b.start);
export const meetingsOn = (state, day) => { const d0 = dayStart(day), d1 = addDays(d0, 1); return state.meetings.filter(m => m.start >= d0 && m.start < d1).sort((a, b) => a.start - b.start); };
export const meetingTitle = (state, m) => { const sec = findSection(state, m.sectionId); return sec ? `${sectionCode(sec)} · ${findCourse(state, sec.course)?.name || ''}` : 'Meeting'; };
export const meetingWhen = m => `${DAY_SHORT[new Date(m.start).getDay()]} ${date(m.start)}, ${time(m.start)}–${time(m.end)}`;
export const slotText = s => `${DAY_SHORT[s.day]} ${s.start}–${s.end} · ${s.room}`;

/** Week number of the term (1-based) and the number of weeks. */
export function termWeek(settings, t) {
  const weeks = Math.ceil((weekStart(settings.termEnd) - weekStart(settings.termStart)) / (7 * DAY)) + 1;
  const week = Math.floor((weekStart(t) - weekStart(settings.termStart)) / (7 * DAY)) + 1;
  return { week: Math.max(0, Math.min(week, weeks + 1)), weeks };
}

const at = (day, hm) => day + hmToMin(hm) * MIN;
/** Meetings for one section between two days (inclusive), skipping holidays. Ids are not assigned. */
export function meetingsFor(settings, sec, fromDay, toDay) {
  const out = [];
  for (let d = dayStart(fromDay); d <= toDay; d = addDays(d, 1)) {
    if (isHoliday(settings, d)) continue;
    const dow = new Date(d).getDay();
    sec.slots.forEach(s => { if (s.day === dow) out.push({ sectionId: sec.id, start: at(d, s.start), end: at(d, s.end), room: s.room, cancelled: false, takenAt: null, takenBy: null, marks: {}, checkin: null }); });
  }
  return out;
}
/** All meetings of the term for every section (used by the seed). */
export function generateMeetings(state) {
  const out = [];
  state.sections.forEach(sec => meetingsFor(state.settings, sec, state.settings.termStart, state.settings.termEnd).forEach(m => out.push({ id: nextId(state, 'meeting'), ...m })));
  return out.sort((a, b) => a.start - b.start || a.sectionId - b.sectionId);
}
/**
 * After a timetable, term or holiday change: future meetings with nothing recorded are replaced by fresh ones from
 * the timetable; anything recorded (or in the past) is kept. Returns { removed, added }.
 */
export function regenerateFuture(state, now, sectionIds = null) {
  const touch = sec => !sectionIds || sectionIds.includes(sec.id);
  const blank = m => !m.takenAt && !Object.keys(m.marks || {}).length && !m.checkin;
  const before = state.meetings.length;
  state.meetings = state.meetings.filter(m => { const sec = findSection(state, m.sectionId); return !(sec && touch(sec) && m.start > now && blank(m)); });
  const removed = before - state.meetings.length;
  let added = 0;
  const from = Math.max(state.settings.termStart, dayStart(now));
  state.sections.filter(touch).forEach(sec => meetingsFor(state.settings, sec, from, state.settings.termEnd).forEach(m => {
    if (m.start <= now || state.meetings.some(x => x.sectionId === sec.id && x.start === m.start)) return;
    state.meetings.push({ id: nextId(state, 'meeting'), ...m }); added++;
  }));
  state.meetings.sort((a, b) => a.start - b.start || a.sectionId - b.sectionId);
  return { removed, added };
}

// ---------- Timetable editing ----------
const overlap = (a, b) => a.day === b.day && hmToMin(a.start) < hmToMin(b.end) && hmToMin(b.start) < hmToMin(a.end);
/** A slot must be valid and clash with nothing: room, lecturer, or the students of the section. */
export function validateSlot(state, sectionId, v, editIdx = null) {
  const sec = findSection(state, sectionId);
  if (!sec) return fail('Section not found.');
  const day = Number(v.day);
  if (!Number.isInteger(day) || day < 1 || day > 6) return fail('Choose a day (Monday to Saturday).', 'day');
  const s = hmToMin(v.start), e = hmToMin(v.end);
  if (isNaN(s)) return fail('Enter a start time.', 'start');
  if (isNaN(e)) return fail('Enter an end time.', 'end');
  if (e <= s) return fail('The end time must be after the start time.', 'end');
  if (e - s < 45 || e - s > 240) return fail('A class lasts between 45 minutes and 4 hours.', 'end');
  if (s < 7 * 60 || e > 21 * 60) return fail('Classes run between 07:00 and 21:00.', 'start');
  if (!ROOMS.includes(v.room)) return fail('Choose a room.', 'room');
  const slot = { day, start: v.start, end: v.end, room: v.room };
  for (const other of state.sections) {
    for (let i = 0; i < other.slots.length; i++) {
      const o = other.slots[i];
      if ((other.id === sec.id && i === editIdx) || !overlap(slot, o)) continue;
      if (other.id === sec.id) return fail('This section already meets at that time.', 'start');
      if (o.room === slot.room) return fail(`${slot.room} is used by ${sectionCode(other)} at that time.`, 'room');
      if (other.lecturerId === sec.lecturerId) return fail(`${findUser(state, sec.lecturerId)?.name} teaches ${sectionCode(other)} at that time.`, 'start');
      if (other.studentIds.some(x => sec.studentIds.includes(x))) return fail(`Students of this section have ${sectionCode(other)} at that time.`, 'start');
    }
  }
  return { ok: true, value: slot };
}
export function saveSlot(state, { sectionId, values, editIdx = null, user, now }) {
  const r = validateSlot(state, sectionId, values, editIdx);
  if (!r.ok) return r;
  const sec = findSection(state, sectionId);
  if (editIdx == null) sec.slots.push(r.value); else sec.slots[editIdx] = r.value;
  sec.slots.sort((a, b) => a.day - b.day || hmToMin(a.start) - hmToMin(b.start));
  const g = regenerateFuture(state, now, [sec.id]);
  addAudit(state, user, 'TIMETABLE_UPDATED', sectionCode(sec), `${editIdx == null ? 'Added' : 'Changed'} ${slotText(r.value)}; ${g.added} future meetings generated`, now);
  return { ok: true, section: sec, ...g };
}
export function removeSlot(state, { sectionId, idx, user, now }) {
  const sec = findSection(state, sectionId);
  if (!sec || !sec.slots[idx]) return fail('Slot not found.');
  if (sec.slots.length === 1) return fail('A section needs at least one weekly slot.');
  const [gone] = sec.slots.splice(idx, 1);
  const g = regenerateFuture(state, now, [sec.id]);
  addAudit(state, user, 'TIMETABLE_UPDATED', sectionCode(sec), `Removed ${slotText(gone)}; ${g.removed} future meetings removed`, now);
  return { ok: true, ...g };
}
export function setSectionLecturer(state, { sectionId, lecturerId, user, now }) {
  const sec = findSection(state, sectionId);
  if (!sec) return fail('Section not found.');
  const lec = findUser(state, lecturerId);
  if (!lec || lec.role !== 'LECTURER') return fail('Choose a lecturer.', 'lecturerId');
  if (lec.id === sec.lecturerId) return fail('That lecturer already teaches this section.', 'lecturerId');
  for (const s of sec.slots) for (const other of sectionsOfLecturer(state, lec.id)) {
    const c = other.slots.find(o => overlap(s, o));
    if (c) return fail(`${lec.name} teaches ${sectionCode(other)} on ${DAYS[c.day]} at ${c.start}.`, 'lecturerId');
  }
  const from = findUser(state, sec.lecturerId)?.name || '—';
  sec.lecturerId = lec.id;
  addAudit(state, user, 'SECTION_LECTURER_CHANGED', sectionCode(sec), `${from} → ${lec.name}`, now);
  return { ok: true, section: sec };
}
/** Cancels one future meeting (e.g. lecturer ill); it no longer counts as held. */
export function cancelMeeting(state, { meetingId, reason, user, now }) {
  const m = state.meetings.find(x => x.id === Number(meetingId));
  if (!m) return fail('Meeting not found.');
  if (m.cancelled) return fail('This meeting is already cancelled.');
  if (m.takenAt) return fail('The register has been taken; the meeting cannot be cancelled.');
  const r = String(reason || '').trim();
  if (!r) return fail('Enter a reason.', 'reason');
  if (r.length > 200) return fail('At most 200 characters.', 'reason');
  m.cancelled = true; m.cancelReason = r; m.marks = {}; m.checkin = null;
  const sec = findSection(state, m.sectionId);
  addAudit(state, user, 'MEETING_CANCELLED', sectionCode(sec), `${meetingWhen(m)}: ${r}`, now);
  return { ok: true, meeting: m };
}

// ---------- Term and holidays ----------
export function saveTerm(state, v, user, now) {
  const r = validateTerm(state, v);
  if (!r.ok) return r;
  const s = state.settings;
  if (s.termName === r.value.termName && s.termStart === r.value.termStart && s.termEnd === r.value.termEnd) return { ok: true, unchanged: true };
  Object.assign(s, r.value);
  state.meetings = state.meetings.filter(m => m.start >= s.termStart && m.start < addDays(s.termEnd, 1) || m.takenAt);
  const g = regenerateFuture(state, now);
  addAudit(state, user, 'TERM_UPDATED', s.termName, `${date(s.termStart)} to ${date(s.termEnd)}; ${g.added} meetings generated, ${g.removed} removed`, now);
  return { ok: true, ...g };
}
export function addHoliday(state, v, user, now) {
  const r = validateHoliday(state, v);
  if (!r.ok) return r;
  state.settings.holidays.push(r.value);
  state.settings.holidays.sort((a, b) => a.date - b.date);
  let cancelled = 0;
  if (r.value.date + DAY > now) {
    const day = state.meetings.filter(m => dayStart(m.start) === dayStart(r.value.date) && m.start > now && !m.takenAt);
    state.meetings = state.meetings.filter(m => !day.includes(m));
    cancelled = day.length;
  }
  addAudit(state, user, 'HOLIDAY_ADDED', date(r.value.date), `${r.value.name}${cancelled ? `; ${cancelled} meetings removed` : ''}`, now);
  return { ok: true, removed: cancelled };
}
export function removeHoliday(state, isoDate, user, now) {
  const d = parseDay(isoDate);
  const h = state.settings.holidays.find(x => x.date === d);
  if (!h) return fail('Holiday not found.');
  state.settings.holidays = state.settings.holidays.filter(x => x !== h);
  const g = h.date + DAY > now ? regenerateFuture(state, now) : { added: 0 };
  addAudit(state, user, 'HOLIDAY_REMOVED', date(h.date), `${h.name}${g.added ? `; ${g.added} meetings generated` : ''}`, now);
  return { ok: true, ...g };
}
