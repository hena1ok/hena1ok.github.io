// Student portal: my attendance per course (with projection and history), self check-in with the class code,
// and exam slips with seat, eligibility and a decorative barcode.
import { h } from '../../kit/dom.js';
import { formDialog, toast } from '../../kit/ui.js';
import { pageHeader, card, button, linkButton, emptyState, details } from '../../kit/shell.js';
import { date, time, dateTime } from '../../kit/format.js';
import {
  studentOf, studentStandings, overallStanding, projectionText, meetingHistory, findSection, sectionCode, meetingsOn, checkinOpen, selfCheckIn, codeAt, rosterOf,
  sessionStatus, sessionRef, examEligibility, studentHistory, seatOf, findUser, windowText, registerState
} from '../rules.js';
import { frag, commit, asForm, meter, standingBadge, codeChip, courseName, printPreview, simLine, statusBadge } from './common.js';

const open = {};   // course -> history expanded

/** Classes of this student with self check-in open right now. */
export const openCheckins = (state, sid, now) => meetingsOn(state, now).filter(m => checkinOpen(m, now) && rosterOf(state, m).includes(sid) && !m.marks[sid]);

export async function selfCheckinDialog(ctx, m) {
  const me = studentOf(ctx.state, ctx.user);
  let res = null;
  const v = await formDialog({ title: `Check in · ${sectionCode(findSection(ctx.state, m.sectionId))}`, submitLabel: 'Check in',
    intro: h('div', null, h('p', { class: 'k-muted' }, `Enter the 6-digit code shown in the classroom. It changes every 30 seconds. After ${ctx.state.settings.lateThresholdMin} minutes past the start you are marked late.`),
      simLine('Simulated: there is no device or location check in this browser version.'),
      h('details', { class: 'ec-shortcut' }, h('summary', null, 'Shortcut: show the current code'), h('p', null, 'In a real class you would read this from the screen. Current code: ', h('b', { class: 'k-mono' }, codeAt(m.checkin.secret, Date.now())), ' (it may change while you type; the previous code is still accepted).'))),
    fields: [{ name: 'code', label: 'Code', required: true, inputmode: 'numeric', autocomplete: 'off', maxlength: 7, placeholder: '000000' }],
    onSubmit: values => { const r = commit(ctx.store, s => selfCheckIn(s, { meetingId: m.id, studentId: me.id, code: values.code, now: Date.now() })); res = r; return asForm(r); } });
  if (v && res?.ok) toast(res.code === 'L' ? `Checked in: late by ${res.minutesLate} minutes.` : 'Checked in: present.');
}

export function myAttendancePage(ctx) {
  const st = ctx.state, now = Date.now(), me = studentOf(st, ctx.user);
  const list = studentStandings(st, me.id, now);
  const overall = overallStanding(st, me.id, now);
  const checkins = openCheckins(st, me.id, now);
  return frag(
    pageHeader({ title: 'My attendance', subtitle: `${st.settings.termName}. You need at least ${st.settings.minAttendancePct}% in each course to sit its exam. Approved excuses are left out of the percentage.`,
      actions: [linkButton('Request an excuse', '#/my/excuses/new', 'ghost')] }),
    checkins.map(m => h('div', { class: 'k-callout ec-checkin-cta' }, h('b', null, `Self check-in is open for ${sectionCode(findSection(st, m.sectionId))}`), ` until ${time(m.checkin.closesAt)}. `, button('Check in with code', () => selfCheckinDialog(ctx, m), 'primary', { size: 'sm' }))),
    card({ title: 'All courses', body: h('div', { class: 'ec-overall' }, meter(overall.pct, st.settings.minAttendancePct), h('p', null, `${overall.attended} of ${overall.held} classes attended. `, standingBadge(overall.worst))) }),
    h('div', { class: 'ec-course-cards' }, list.map(sd => {
      const hist = meetingHistory(st, me.id, sd.course).filter(x => x.meeting.start <= now || x.mark);
      const expanded = !!open[sd.course];
      return card({ title: `${sd.course} · ${courseName(st, sd.course)}`, subtitle: `Section ${sectionCode(findSection(st, sd.sectionId))} · ${findUser(st, findSection(st, sd.sectionId).lecturerId)?.name}`, actions: [standingBadge(sd.status)],
        body: h('div', null,
          meter(sd.pct, sd.min),
          h('p', { class: 'ec-proj' }, projectionText(sd)),
          h('p', { class: 'k-muted' }, `${sd.attended} attended of ${sd.held} held · ${sd.late} late · ${sd.absent} absent · ${sd.excused} excused · ${sd.remaining} still to come`),
          sd.status === 'BARRED' ? h('p', { class: 'k-callout warn' }, 'You are below the minimum for this course and will be refused at the exam door unless the attendance office grants a waiver. If you missed classes for a good reason, submit an excuse request.') : null,
          h('button', { type: 'button', class: 'k-btn ghost sm', 'aria-expanded': String(expanded), onclick: () => { open[sd.course] = !expanded; ctx.rerender(); } }, expanded ? 'Hide classes' : `Show classes (${hist.length})`),
          expanded ? h('ul', { class: 'ec-feed' }, hist.map(x => h('li', null, h('span', { class: 'ec-feed-when' }, `${date(x.meeting.start)} ${time(x.meeting.start)}`),
            h('span', null, x.meeting.cancelled ? 'Cancelled' : x.mark ? [codeChip(st, x.mark.c, { long: true }), x.mark.m ? ` · ${x.mark.m} min late` : '', x.mark.src === 'SELF' ? ' · self check-in' : '', x.mark.n ? ` · ${x.mark.n}` : ''] : registerState(st, x.meeting, now) === 'NOT_TAKEN' ? 'Register not taken yet' : 'Not recorded')))) : null) });
    }))
  );
}

/** Decorative barcode from the slip reference (not a scannable symbology). */
function barcode(text) {
  let x = 0; const bars = [];
  for (const ch of text) { const c = ch.charCodeAt(0); for (let b = 0; b < 4; b++) { const w = 1 + ((c >> b) & 1) + ((c >> (b + 3)) & 1); bars.push(h('rect', { x, y: 0, width: w, height: 40 })); x += w + 1 + ((c >> (b + 1)) & 1); } }
  return h('svg', { viewBox: `0 0 ${x} 40`, class: 'ec-barcode', 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'none' }, bars);
}
function slip(state, me, s, el, now) {
  const seat = seatOf(s, me.id);
  return h('div', { class: 'ec-doc ec-slip' },
    h('p', { class: 'ec-letter-head' }, h('b', null, 'ExamCheck sample university'), ' · Exam slip'),
    h('h2', null, `${s.course} · ${courseName(state, s.course)}`),
    details([['Exam', `${s.type} · ${sessionRef(s)}`], ['Date and time', `${date(s.start)}, ${time(s.start)}–${time(s.end)}`], ['Hall', s.hall], ['Seat', seat || 'Free seating'], ['Student', `${me.first} ${me.last} · ${me.studentNo}`],
      ['Class attendance', el.standing.pct == null ? '—' : `${(el.standing.pct * 100).toFixed(1)}% (minimum ${el.standing.min}%)`], ['Admission', el.eligible ? (el.waiver ? 'Admitted with a waiver' : 'Eligible') : 'Not eligible: below the attendance minimum']]),
    h('p', null, 'Bring your student ID card. Check-in opens 30 minutes before the start; your face is checked at the door.'),
    h('div', { class: 'ec-barcode-wrap' }, barcode(`${sessionRef(s)}-${me.studentNo}`), h('p', { class: 'k-mono' }, `${sessionRef(s)} · ${me.studentNo}`)),
    h('p', { class: 'ec-doc-foot' }, `Decorative barcode; nothing scans it in this browser version. Printed ${dateTime(now)}.`));
}

export function myExamsPage(ctx) {
  const st = ctx.state, now = Date.now(), me = studentOf(st, ctx.user);
  const hist = studentHistory(st, me.id, now);
  const upcoming = hist.filter(x => ['SCHEDULED', 'IN_PROGRESS'].includes(sessionStatus(x.session, now))).sort((a, b) => a.session.start - b.session.start);
  const past = hist.filter(x => sessionStatus(x.session, now) === 'COMPLETED');
  return frag(
    pageHeader({ title: 'Exams', subtitle: 'Your exam slips with hall and seat. Print a slip or show it on your phone.' }),
    upcoming.length ? h('div', { class: 'ec-course-cards' }, upcoming.map(x => {
      const s = x.session, el = examEligibility(st, me.id, s.course, now), seat = seatOf(s, me.id);
      return card({ title: `${s.course} · ${courseName(st, s.course)}`, subtitle: `${s.type} · ${date(s.start)}, ${time(s.start)}–${time(s.end)} · ${s.hall}`, actions: [statusBadge(sessionStatus(s, now))],
        body: h('div', null,
          h('p', { class: 'ec-big' }, 'Seat ', h('b', null, seat || '—'), seat ? null : h('small', { class: 'ec-note' }, 'Seats not allocated yet, or free seating')),
          el.eligible ? h('p', null, standingBadge(el.standing.status), el.waiver ? ' Admitted with a waiver.' : ` Class attendance ${el.standing.pct == null ? '—' : (el.standing.pct * 100).toFixed(1) + '%'}.`)
            : h('p', { class: 'k-callout warn' }, `${el.reason} Contact the attendance office.`),
          x.record ? h('p', null, `Checked in at ${time(x.record.time)}: `, statusBadge(x.record.status)) : h('p', { class: 'k-muted' }, windowText(s, now, st.settings)),
          button('View and print slip', () => printPreview(`Exam slip · ${s.course}`, slip(st, me, s, el, now), { printLabel: 'Print slip', size: 'md' }), 'ghost', { size: 'sm' })) });
    })) : card({ body: emptyState({ title: 'No upcoming exams', text: 'Exam slips appear here when exams are scheduled for your courses.' }) }),
    past.length ? card({ title: 'Past exams', body: h('ul', { class: 'ec-feed' }, past.map(x => h('li', null, h('span', { class: 'ec-feed-when' }, date(x.session.start)), h('span', null, `${x.session.course} · ${x.session.type} `, statusBadge(x.status), x.record ? ` · ${time(x.record.time)}` : '')))) }) : null
  );
}
