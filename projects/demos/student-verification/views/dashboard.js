// Role dashboards: administrator (operations), invigilator (today's sessions), faculty (own courses).
import { h } from '../../kit/dom.js';
import { pageHeader, statCards, card, button, linkButton, emptyState } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { num, pct, time, date, relative, label } from '../../kit/format.js';
import { adminMetrics, unenrolledOnRosters, sessionStatus, sessionStats, sameDay, findStudent, fullName, studentReport, sessionReport, rate, windowText } from '../rules.js';
import { frag, statusBadge, sessionTitle, sessionWhen, invigilatorName, rateText, rateBar, picked } from './common.js';
import { checkinSessions } from './checkin.js';
import { coursesFor } from './reports.js';

const feed = items => items.length ? h('ul', { class: 'ec-feed' }, items) : h('p', { class: 'k-muted' }, 'Nothing yet.');
const feedItem = (when, ...content) => h('li', null, h('span', { class: 'ec-feed-when' }, when), h('span', null, content));

function sessionsTable(ctx, id, caption, sessions, { showInvigilator = true, actions } = {}) {
  const now = Date.now();
  return dataTable({
    id, caption, rows: sessions.map(s => ({ s, status: sessionStatus(s, now), stats: sessionStats(ctx.state, s, now) })), pageSize: 6,
    sort: { key: 'start', dir: 'asc' },
    columns: [
      { key: 'course', label: 'Exam', primary: true, render: r => h('a', { href: `#/sessions/${r.s.id}` }, sessionTitle(ctx.state, r.s)) },
      { key: 'start', label: 'Time', sort: r => r.s.start, render: r => `${time(r.s.start)}–${time(r.s.end)}` },
      { key: 'hall', label: 'Hall', render: r => r.s.hall },
      showInvigilator ? { key: 'inv', label: 'Invigilator', hideSm: true, render: r => invigilatorName(ctx.state, r.s) } : null,
      { key: 'att', label: 'Checked in', align: 'right', render: r => `${r.stats.checkedIn} / ${r.stats.roster}` },
      { key: 'status', label: 'Status', render: r => statusBadge(r.status) }
    ].filter(Boolean),
    actions, empty: { title: 'No sessions today', text: 'Nothing is scheduled for today.' }
  });
}

function adminDashboard(ctx) {
  const now = Date.now(), st = ctx.state, m = adminMetrics(st, now);
  const today = st.sessions.filter(s => sameDay(s.start, now) || sessionStatus(s, now) === 'IN_PROGRESS');
  const missing = unenrolledOnRosters(st, now);
  const refused = st.attempts.filter(a => a.time <= now).sort((a, b) => b.time - a.time).slice(0, 5);
  const suspendedOnRosters = st.students.filter(s => s.status === 'SUSPENDED' && st.sessions.some(x => ['SCHEDULED', 'IN_PROGRESS'].includes(sessionStatus(x, now)) && x.roster.includes(s.id)));
  const activity = st.audit.slice().sort((a, b) => b.at - a.at).slice(0, 6);
  return frag(
    pageHeader({ title: 'Operations dashboard', subtitle: `Today, ${date(now)}. Figures are computed from the attendance records.`, actions: [linkButton('Exam sessions', '#/sessions', 'ghost'), linkButton('Live attendance', '#/attendance', 'primary')] }),
    statCards([
      { label: 'Sessions in progress', value: num(m.activeSessions), tone: 'info' },
      { label: 'Checked in today', value: num(m.checkedInToday), tone: 'ok' },
      { label: 'Late today', value: num(m.lateToday), tone: m.lateToday ? 'warn' : '' },
      { label: 'Refused attempts today', value: num(m.refusedToday), tone: m.refusedToday ? 'bad' : '' },
      { label: 'Overrides (7 days)', value: num(m.overrides7d), tone: 'warn' },
      { label: 'Enrolment coverage', value: pct(m.coverage), hint: `${m.enrolled} of ${m.activeStudents} active students`, tone: m.coverage < 0.9 ? 'warn' : 'ok' }
    ]),
    h('div', { class: 'k-grid side' },
      card({ title: 'Sessions today', actions: [linkButton('All sessions', '#/sessions', 'ghost', 'sm')], body: sessionsTable(ctx, 'dash-admin-today', 'Sessions today', today) }),
      card({ title: 'Needs attention', body: h('ul', { class: 'ec-attn' },
        h('li', null, h('b', null, missing.length ? `${missing.length} students without a face template` : 'Everyone on upcoming rosters is enrolled'),
          missing.length ? h('p', null, `${missing.slice(0, 3).map(fullName).join(', ')}${missing.length > 3 ? '…' : ''} will be refused at the template step.`) : null,
          missing.length ? linkButton('Open enrolment', '#/enrolment', 'ghost', 'xs') : null),
        suspendedOnRosters.length ? h('li', null, h('b', null, `${suspendedOnRosters.length} suspended students on open rosters`), h('p', null, `${suspendedOnRosters.map(fullName).join(', ')} will be refused at check-in.`), linkButton('Review students', '#/students', 'ghost', 'xs')) : null,
        h('li', null, h('b', null, 'Recent refused attempts'), feed(refused.map(a => { const s = findStudent(st, a.studentId); return feedItem(relative(a.time, now), h('span', null, `${fullName(s)}: ${a.reason}`)); })))) })),
    card({ title: 'Recent administrative activity', actions: [linkButton('Audit log', '#/audit', 'ghost', 'sm')],
      body: feed(activity.map(a => feedItem(relative(a.at, now), h('b', null, a.actorName), ` · ${label(a.action)} · `, h('span', { class: 'k-mono' }, a.target), ` — ${a.detail}`))) })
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
  const latest = recs.slice().sort((a, b) => b.time - a.time).slice(0, 6);
  const openCheckin = s => { picked.checkin = s.id; ctx.go('/checkin'); };
  return frag(
    pageHeader({ title: `Good to see you, ${ctx.user.name.split(' ')[0]}`, subtitle: `Your exam sessions for ${date(now)}.`,
      actions: open.length ? [button('Open check-in station', () => openCheckin(open.find(s => sessionStatus(s, now) === 'IN_PROGRESS') || open[0]), 'primary')] : [] }),
    statCards([
      { label: 'My sessions today', value: num(today.length), tone: 'info' },
      { label: 'Checked in', value: num(recs.filter(r => r.status === 'PRESENT' || r.status === 'LATE').length), tone: 'ok' },
      { label: 'Late', value: num(recs.filter(r => r.status === 'LATE').length), tone: 'warn' },
      { label: 'Refused attempts', value: num(refused.length), tone: refused.length ? 'bad' : '' }
    ]),
    today.length ? h('div', { class: 'ec-sessions' }, today.sort((a, b) => a.start - b.start).map(s => {
      const status = sessionStatus(s, now), x = sessionStats(st, s, now);
      const canCheck = open.some(o => o.id === s.id);
      return card({ title: sessionTitle(st, s), subtitle: `${s.hall} · ${time(s.start)}–${time(s.end)} · ${s.type}`, actions: [statusBadge(status)], body: h('div', null,
        h('p', { class: 'ec-big' }, h('b', null, `${x.checkedIn}`), ` of ${x.roster} checked in`, x.late ? ` · ${x.late} late` : ''),
        h('p', { class: 'k-muted' }, s.cancelled ? 'Cancelled.' : windowText(s, now)),
        h('div', { class: 'ec-row' }, canCheck ? button('Check in students', () => openCheckin(s), 'primary', { size: 'sm' }) : null, linkButton('Attendance board', `#/sessions/${s.id}`, 'ghost', 'sm'))) });
    })) : card({ body: emptyState({ title: 'No sessions today', text: upcoming.length ? `Your next session is ${sessionTitle(st, upcoming[0])} on ${sessionWhen(upcoming[0])}.` : 'You have no sessions scheduled.' }) }),
    h('div', { class: 'k-grid two' },
      card({ title: 'Latest check-ins', body: feed(latest.map(r => { const s = findStudent(st, r.studentId); return feedItem(time(r.time), h('b', null, fullName(s)), ' ', statusBadge(r.status)); })) }),
      card({ title: 'Coming up', body: upcoming.length ? h('ul', { class: 'ec-feed' }, upcoming.map(s => feedItem(date(s.start), h('a', { href: `#/sessions/${s.id}` }, sessionTitle(st, s)), ` · ${s.hall} · ${time(s.start)}`))) : h('p', { class: 'k-muted' }, 'No upcoming sessions.') }))
  );
}

function facultyDashboard(ctx) {
  const now = Date.now(), st = ctx.state;
  const courses = coursesFor(st, ctx.user);
  const mySessions = st.sessions.filter(s => courses.includes(s.course));
  const done = sessionReport(st, now, { courses }).filter(r => r.status === 'COMPLETED');
  const tot = done.reduce((a, r) => ({ att: a.att + r.present + r.late, roster: a.roster + r.roster, exc: a.exc + r.excused }), { att: 0, roster: 0, exc: 0 });
  const upcoming = mySessions.filter(s => ['SCHEDULED', 'IN_PROGRESS'].includes(sessionStatus(s, now))).sort((a, b) => a.start - b.start);
  const low = studentReport(st, now, { courses }).filter(r => r.rate != null && r.rate < 0.75).sort((a, b) => a.rate - b.rate);
  return frag(
    pageHeader({ title: 'Course attendance', subtitle: `Exam attendance for the ${courses.length} courses you teach.`, actions: [linkButton('Open reports', '#/reports', 'primary')] }),
    statCards([
      { label: 'My courses', value: num(courses.length) },
      { label: 'Exams completed', value: num(done.length), tone: 'info' },
      { label: 'Upcoming exams', value: num(upcoming.length) },
      { label: 'Average attendance', value: rateText(rate(tot.att, tot.roster, tot.exc)), tone: 'ok' },
      { label: 'Students below 75%', value: num(low.length), tone: low.length ? 'warn' : 'ok' }
    ]),
    h('div', { class: 'k-grid two' },
      card({ title: 'Upcoming and in-progress exams', actions: [linkButton('Exam schedule', '#/sessions', 'ghost', 'sm')], body: upcoming.length
        ? h('ul', { class: 'ec-feed' }, upcoming.map(s => feedItem(date(s.start), h('a', { href: `#/sessions/${s.id}` }, sessionTitle(st, s)), ` · ${s.type} · ${s.hall} · ${time(s.start)} `, statusBadge(sessionStatus(s, now)))))
        : h('p', { class: 'k-muted' }, 'No upcoming exams.') }),
      card({ title: 'Students needing attention', subtitle: 'Attendance below 75% in your courses.', body: low.length
        ? h('ul', { class: 'ec-feed' }, low.slice(0, 8).map(r => feedItem(r.student.studentNo, h('b', null, fullName(r.student)), ` · ${r.attended} of ${r.sessions - r.excused} exams `, rateBar(r.rate))))
        : h('p', { class: 'k-muted' }, 'Everyone is at 75% or above.') })),
    card({ title: 'Recent exam results', body: dataTable({
      id: 'dash-fac-recent', caption: 'Recent completed exams', rows: done, pageSize: 5, sort: { key: 'when', dir: 'desc' },
      columns: [
        { key: 'exam', label: 'Exam', primary: true, render: r => h('a', { href: `#/sessions/${r.session.id}` }, `${sessionTitle(st, r.session)} (${r.session.type})`) },
        { key: 'when', label: 'Date', sort: r => r.session.start, render: r => date(r.session.start) },
        { key: 'present', label: 'Present', align: 'right' }, { key: 'late', label: 'Late', align: 'right' }, { key: 'absent', label: 'Absent', align: 'right' },
        { key: 'rate', label: 'Rate', render: r => rateBar(r.rate) }
      ],
      empty: { title: 'No completed exams yet', text: 'Results appear after the first exam of your courses.' }
    }) })
  );
}

export function dashboardPage(ctx) {
  if (ctx.user.role === 'ADMINISTRATOR') return adminDashboard(ctx);
  if (ctx.user.role === 'INVIGILATOR') return invigilatorDashboard(ctx);
  return facultyDashboard(ctx);
}
