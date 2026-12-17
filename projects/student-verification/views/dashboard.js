// Role dashboards: attendance office, lecturer, invigilator, and the student home. Stat cards link to the screen
// behind the number; "needs attention" lists the work waiting.
import { h } from '../../kit/dom.js';
import { pageHeader, statCards, card, button, linkButton, emptyState } from '../../kit/shell.js';
import { num, pct, time, date, relative, label } from '../../kit/format.js';
import {
  examMetrics, unenrolledOnRosters, sessionStatus, sessionStats, sameDay, findStudent, fullName, windowText, meetingsOn, registerState, registersNotTaken,
  pendingFor, watchlist, followUpsDue, barredWithExam, sectionsOfLecturer, studentsOfLecturer, findSection, sectionCode, meetingTitle, termWeek, studentOf,
  overallStanding, inbox, unreadCount, nextSessionFor, seatOf, examEligibility, excuseRef, checkinOpen, INTERVENTION_TYPES, rateByCourse, periodStart
} from '../rules.js';
import { frag, statusBadge, sessionTitle, picked, statLink, attention, feed, feedItem, registerBadge, meter, standingBadge, excuseBadge, courseName } from './common.js';
import { checkinSessions } from './checkin.js';
import { checkinDialog } from './register.js';
import { openCheckins, selfCheckinDialog } from './student.js';
import { incidentDialog, canLogIncident } from './incidents.js';

const sum = arr => arr.reduce((a, b) => a + b, 0);

function adminDashboard(ctx) {
  const now = Date.now(), st = ctx.state, m = examMetrics(st, now);
  const today = meetingsOn(st, now);
  const states = today.map(x => registerState(st, x, now));
  const backlog = registersNotTaken(st, now);
  const pending = pendingFor(st, ctx.user);
  const wl = watchlist(st, now);
  const t3 = wl.filter(r => r.tier === 3), t2 = wl.filter(r => r.tier === 2);
  const due = followUpsDue(st, now);
  const barred = barredWithExam(st, now, 7);
  const missing = unenrolledOnRosters(st, now);
  const examsToday = st.sessions.filter(s => sameDay(s.start, now) && !s.cancelled);
  const wk = termWeek(st.settings, now);
  const week = rateByCourse(st, { from: periodStart(st, 'week', now), now });
  const wAtt = sum(week.map(r => r.attended)), wHeld = sum(week.map(r => r.held));
  const oldest = pending.slice().sort((a, b) => a.submittedAt - b.submittedAt)[0];
  return frag(
    pageHeader({ title: 'Attendance office', subtitle: `${date(now)} · ${st.settings.termName}, week ${wk.week} of ${wk.weeks}.`, actions: [linkButton('Today', '#/today', 'primary'), linkButton('Watchlist', '#/watchlist', 'ghost')] }),
    statCards([
      statLink('Classes today', today.length, '#/today', 'info', `${states.filter(s => s === 'TAKEN' || s === 'LOCKED').length} registers taken`),
      statLink('Registers not taken', backlog.length, '#/registers', backlog.length ? 'bad' : 'ok', 'Past classes, whole term'),
      statLink('Excuses pending', pending.length, '#/excuses', pending.length ? 'warn' : 'ok', oldest ? `Oldest ${relative(oldest.submittedAt, now)}` : null),
      statLink('Tier 3 students', t3.length, '#/watchlist', t3.length ? 'bad' : 'ok', `${t2.length} in Tier 2`),
      { label: 'Attendance this week', value: wHeld ? pct(wAtt / wHeld) : '—', hint: `${num(wAtt)} of ${num(wHeld)} student-classes`, tone: wHeld && wAtt / wHeld * 100 < st.settings.minAttendancePct ? 'bad' : 'ok' },
      statLink('Exams today', examsToday.length, '#/exams', 'info', `${m.checkedInToday} checked in · ${m.refusedToday} refused`)
    ]),
    h('div', { class: 'k-grid side' },
      card({ title: 'Needs attention', body: attention([
        barred.length ? { tone: 'bad', title: `${barred.length} barred student${barred.length === 1 ? '' : 's'} with an exam in the next 7 days`, text: barred.slice(0, 3).map(b => `${fullName(b.student)} (${b.session.course}, ${date(b.session.start)})`).join('; ') + (barred.length > 3 ? '…' : '') + '. Decide on waivers before exam day.', action: linkButton('Review first student', `#/students/${barred[0].student.id}`, 'ghost', 'xs') } : null,
        backlog.length ? { tone: 'warn', title: `${backlog.length} register${backlog.length === 1 ? '' : 's'} not taken`, text: 'Chase the lecturers before the registers lock.', action: linkButton('Open registers', '#/registers', 'ghost', 'xs') } : null,
        pending.length ? { tone: 'warn', title: `${pending.length} excuse request${pending.length === 1 ? '' : 's'} waiting`, text: oldest ? `Oldest: ${excuseRef(oldest)} from ${fullName(findStudent(st, oldest.studentId))}, ${relative(oldest.submittedAt, now)}.` : null, action: linkButton('Review excuses', '#/excuses', 'ghost', 'xs') } : null,
        due.length ? { title: `${due.length} follow-up${due.length === 1 ? '' : 's'} due`, text: due.slice(0, 3).map(i => `${fullName(findStudent(st, i.studentId))} (${INTERVENTION_TYPES[i.type]}, ${date(i.followUp)})`).join('; '), action: linkButton('Watchlist', '#/watchlist', 'ghost', 'xs') } : null,
        missing.length ? { title: `${missing.length} students on exam rosters without a face template`, text: 'They will need a manual ID check at the door.', action: linkButton('Face enrolment', '#/enrolment', 'ghost', 'xs') } : null
      ]) }),
      card({ title: 'Classes today', actions: [linkButton('All', '#/today', 'ghost', 'sm')], body: feed(today.map((x, i) => feedItem(time(x.start), h('a', { href: `#/registers/${x.id}` }, sectionCode(findSection(st, x.sectionId))), ' ', registerBadge(states[i]))), 'No classes today.') })),
    h('div', { class: 'k-grid two' },
      card({ title: 'Newly in Tier 3', subtitle: 'Students whose tier rose since the last alert.', body: feed(wl.filter(r => r.newTier && r.tier > r.newTier).slice(0, 6).map(r => feedItem(`Tier ${r.tier}`, h('a', { href: `#/students/${r.student.id}` }, fullName(r.student)), ` · ${r.reasons.join('; ')}`)), 'No tier changes since the last alert.') }),
      card({ title: 'Recent activity', actions: [linkButton('Audit log', '#/audit', 'ghost', 'sm')],
        body: feed(st.audit.slice().sort((a, b) => b.at - a.at).slice(0, 6).map(a => feedItem(relative(a.at, now), h('b', null, a.actorName), ` · ${label(a.action)} · `, h('span', { class: 'k-mono' }, a.target)))) }))
  );
}

function lecturerDashboard(ctx) {
  const now = Date.now(), st = ctx.state;
  const secs = sectionsOfLecturer(st, ctx.user.id), ids = secs.map(s => s.id);
  const today = meetingsOn(st, now).filter(m => ids.includes(m.sectionId));
  const backlog = registersNotTaken(st, now, ids);
  const pending = pendingFor(st, ctx.user);
  const decidable = pending.filter(e => e.status === 'PENDING');
  const wl = watchlist(st, now, { studentIds: studentsOfLecturer(st, ctx.user.id) });
  const risk = wl.filter(r => r.tier > 1);
  const due = followUpsDue(st, now, studentsOfLecturer(st, ctx.user.id));
  const live = today.find(m => registerState(st, m, now) === 'OPEN');
  const rates = rateByCourse(st, { sections: ids, from: st.settings.termStart, now }).filter(r => r.held);
  return frag(
    pageHeader({ title: `Good to see you, ${ctx.user.name.split(' ')[0]}`, subtitle: `${date(now)} · ${secs.length} sections this term.`,
      actions: [live ? linkButton(`Take register: ${sectionCode(findSection(st, live.sectionId))}`, `#/registers/${live.id}`, 'primary') : linkButton('My classes', '#/classes', 'primary')] }),
    statCards([
      statLink('Classes today', today.length, '#/classes', 'info'),
      statLink('Registers not taken', backlog.length, '#/registers', backlog.length ? 'bad' : 'ok'),
      statLink('Excuses to review', decidable.length, '#/excuses', decidable.length ? 'warn' : 'ok'),
      statLink('Students at risk', risk.length, '#/watchlist', risk.length ? 'warn' : 'ok', 'Tier 2 or 3')
    ]),
    h('div', { class: 'k-grid side' },
      card({ title: 'Needs attention', body: attention([
        live ? { tone: 'info', title: `${meetingTitle(st, live)} is on now`, text: checkinOpen(live, now) ? `Self check-in is open until ${time(live.checkin.closesAt)}.` : 'Take the register, or open self check-in for the class.', action: h('div', { class: 'ec-row' }, linkButton('Take register', `#/registers/${live.id}`, 'primary', 'xs'), button(checkinOpen(live, now) ? 'Show code' : 'Open self check-in', () => checkinDialog(ctx, live.id), 'ghost', { size: 'xs' })) } : null,
        backlog.length ? { tone: 'bad', title: `${backlog.length} register${backlog.length === 1 ? '' : 's'} not taken`, text: `Registers lock ${st.settings.lockHours} hours after the class.`, action: linkButton('Take them now', `#/registers/${backlog.sort((a, b) => b.start - a.start)[0].id}`, 'ghost', 'xs') } : null,
        decidable.length ? { tone: 'warn', title: `${decidable.length} excuse request${decidable.length === 1 ? '' : 's'} touch your classes`, action: linkButton('Review', '#/excuses', 'ghost', 'xs') } : null,
        due.length ? { title: `${due.length} follow-up${due.length === 1 ? '' : 's'} due`, action: linkButton('Watchlist', '#/watchlist', 'ghost', 'xs') } : null
      ]) }),
      card({ title: 'Today', body: feed(today.map(m => feedItem(time(m.start), h('a', { href: `#/registers/${m.id}` }, meetingTitle(st, m)), ` · ${m.room} `, registerBadge(registerState(st, m, now)))), 'No classes today.') })),
    card({ title: 'Attendance in your sections', subtitle: `Term to date. Minimum ${st.settings.minAttendancePct}%.`, body: h('ul', { class: 'ec-meter-list' }, rates.map(r => h('li', null, h('a', { href: `#/courses/${r.course.code}` }, `${r.course.code} · ${r.course.name}`), meter(r.rate, st.settings.minAttendancePct)))) })
  );
}

function invigilatorDashboard(ctx) {
  const now = Date.now(), st = ctx.state;
  const mine = st.sessions.filter(s => s.invigilatorId === ctx.user.id && !s.cancelled);
  const today = mine.filter(s => sameDay(s.start, now) || sessionStatus(s, now) === 'IN_PROGRESS');
  const ids = today.map(s => s.id);
  const recs = st.records.filter(r => ids.includes(r.sessionId) && r.time <= now);
  const refused = st.attempts.filter(a => ids.includes(a.sessionId));
  const open = checkinSessions(st, ctx.user, now);
  const upcoming = mine.filter(s => s.start > now && !sameDay(s.start, now)).sort((a, b) => a.start - b.start).slice(0, 5);
  const openCheckin = s => { picked.checkin = s.id; ctx.go('/checkin'); };
  const noSeats = mine.filter(s => sessionStatus(s, now) === 'SCHEDULED' && !Object.keys(s.seats || {}).length);
  const barredHere = barredWithExam(st, now, 2).filter(b => b.session.invigilatorId === ctx.user.id);
  return frag(
    pageHeader({ title: `Good to see you, ${ctx.user.name.split(' ')[0]}`, subtitle: `Your exam sessions for ${date(now)}.`,
      actions: open.length ? [button('Open check-in station', () => openCheckin(open.find(s => sessionStatus(s, now) === 'IN_PROGRESS') || open[0]), 'primary')] : [] }),
    statCards([
      statLink('My exams today', today.length, '#/attendance', 'info'),
      { label: 'Checked in', value: num(recs.filter(r => r.status === 'PRESENT' || r.status === 'LATE').length), tone: 'ok', hint: `${recs.filter(r => r.method === 'MANUAL_ID').length} after manual ID check` },
      { label: 'Refused attempts', value: num(refused.length), tone: refused.length ? 'bad' : '' },
      statLink('Incidents today', st.incidents.filter(i => ids.includes(i.sessionId)).length, '#/incidents', '')
    ]),
    attention([
      noSeats.length ? { title: `${noSeats.length} upcoming exam${noSeats.length === 1 ? '' : 's'} without a seat plan`, text: noSeats.map(s => `${s.course} (${date(s.start)})`).join(', '), action: button('Plan seats', () => { picked.seats = noSeats[0].id; ctx.go('/seats'); }, 'ghost', { size: 'xs' }) } : null,
      barredHere.length ? { tone: 'warn', title: `${barredHere.length} student${barredHere.length === 1 ? '' : 's'} on your rosters below the attendance minimum`, text: 'They will be refused at the eligibility step unless the attendance office grants a waiver.' } : null
    ], 'Seat plans are ready and nothing else needs attention.'),
    today.length ? h('div', { class: 'ec-sessions' }, today.sort((a, b) => a.start - b.start).map(s => {
      const status = sessionStatus(s, now), x = sessionStats(st, s, now);
      const canCheck = open.some(o => o.id === s.id);
      return card({ title: sessionTitle(st, s), subtitle: `${s.hall} · ${time(s.start)}–${time(s.end)} · ${s.type}`, actions: [statusBadge(status)], body: h('div', null,
        h('p', { class: 'ec-big' }, h('b', null, `${x.checkedIn}`), ` of ${x.roster} checked in`, x.late ? ` · ${x.late} late` : ''),
        h('p', { class: 'k-muted' }, windowText(s, now, st.settings)),
        h('div', { class: 'ec-row' }, canCheck ? button('Check in students', () => openCheckin(s), 'primary', { size: 'sm' }) : null, linkButton('Exam page', `#/exams/${s.id}`, 'ghost', 'sm'),
          canLogIncident(ctx, s, now) ? button('Log incident', () => incidentDialog(ctx, s), 'ghost', { size: 'sm' }) : null)) });
    })) : card({ body: emptyState({ title: 'No exams today', text: upcoming.length ? `Your next exam is ${sessionTitle(st, upcoming[0])} on ${date(upcoming[0].start)}.` : 'You have no exams scheduled.' }) }),
    card({ title: 'Coming up', body: upcoming.length ? h('ul', { class: 'ec-feed' }, upcoming.map(s => feedItem(date(s.start), h('a', { href: `#/exams/${s.id}` }, sessionTitle(st, s)), ` · ${s.hall} · ${time(s.start)} · ${Object.keys(s.seats || {}).length ? 'seats allocated' : 'no seat plan'}`))) : h('p', { class: 'k-muted' }, 'No upcoming exams.') })
  );
}

function studentHome(ctx) {
  const now = Date.now(), st = ctx.state, me = studentOf(st, ctx.user);
  const o = overallStanding(st, me.id, now);
  const checkins = openCheckins(st, me.id, now);
  const next = nextSessionFor(st, me.id, now);
  const el = next ? examEligibility(st, me.id, next.course, now) : null;
  const msgs = inbox(st, me.id).slice(0, 4);
  const openExc = st.excuses.filter(e => e.studentId === me.id && ['PENDING', 'MORE_INFO'].includes(e.status));
  const low = o.courses.filter(c => c.status === 'BARRED' || c.status === 'AT_RISK');
  return frag(
    pageHeader({ title: `Hello, ${me.first}`, subtitle: `${me.studentNo} · ${st.programmes.find(p => p.code === me.programme)?.name}, year ${me.year}` }),
    checkins.map(m => h('div', { class: 'k-callout ec-checkin-cta' }, h('b', null, `${meetingTitle(st, m)} is on now.`), ` Self check-in is open until ${time(m.checkin.closesAt)}. `, button('Check in with code', () => selfCheckinDialog(ctx, m), 'primary', { size: 'sm' }))),
    statCards([
      { label: 'My attendance', value: h('a', { href: '#/my/attendance', class: 'ec-stat-link' }, o.pct == null ? '—' : `${(o.pct * 100).toFixed(1)}%`), hint: `${o.attended} of ${o.held} classes`, tone: o.worst === 'BARRED' ? 'bad' : o.worst === 'AT_RISK' ? 'warn' : 'ok' },
      statLink('Courses below target', low.length, '#/my/attendance', low.length ? 'warn' : 'ok', `Minimum ${st.settings.minAttendancePct}% per course`),
      statLink('Open excuse requests', openExc.length, '#/my/excuses', openExc.some(e => e.status === 'MORE_INFO') ? 'warn' : ''),
      statLink('Unread notifications', unreadCount(st, me.id), '#/my/notifications', unreadCount(st, me.id) ? 'info' : '')
    ]),
    h('div', { class: 'k-grid two' },
      card({ title: 'My courses', actions: [linkButton('Details', '#/my/attendance', 'ghost', 'sm')], body: h('ul', { class: 'ec-meter-list' }, o.courses.map(c => h('li', null, h('span', null, `${c.course} · ${courseName(st, c.course)} `, standingBadge(c.status)), meter(c.pct, c.min)))) }),
      card({ title: 'Next exam', actions: [linkButton('Exam slips', '#/my/exams', 'ghost', 'sm')], body: next ? h('div', null,
        h('p', { class: 'ec-big' }, h('b', null, `${next.course} · ${courseName(st, next.course)}`)),
        h('p', null, `${next.type} · ${date(next.start)}, ${time(next.start)} · ${next.hall} · seat ${seatOf(next, me.id) || 'not allocated yet'}`),
        el.eligible ? h('p', null, standingBadge(el.standing.status), el.waiver ? ' Admitted with a waiver.' : ' You meet the attendance minimum.') : h('p', { class: 'k-callout warn' }, el.reason)) : h('p', { class: 'k-muted' }, 'No exams scheduled.') })),
    h('div', { class: 'k-grid two' },
      card({ title: 'Notifications', actions: [linkButton('All', '#/my/notifications', 'ghost', 'sm')], body: feed(msgs.map(m => feedItem(relative(m.at, now), m.read ? m.subject : h('b', null, m.subject))), 'No notifications yet.') }),
      card({ title: 'Excuse requests', actions: [linkButton('New request', '#/my/excuses/new', 'primary', 'sm')], body: feed(openExc.map(e => feedItem(date(e.from), h('a', { href: `#/my/excuses/${e.id}` }, excuseRef(e)), ' ', excuseBadge(e.status))), 'No open requests.') }))
  );
}

export function dashboardPage(ctx) {
  if (ctx.user.role === 'ADMINISTRATOR') return adminDashboard(ctx);
  if (ctx.user.role === 'INVIGILATOR') return invigilatorDashboard(ctx);
  if (ctx.user.role === 'STUDENT') return studentHome(ctx);
  return lecturerDashboard(ctx);
}
