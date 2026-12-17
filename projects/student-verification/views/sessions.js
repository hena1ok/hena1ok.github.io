// Exams: list (administrator: create/edit/cancel; lecturer: own courses, read-only), roster editor and the exam page
// (details, eligibility of the roster, seat plan, attendance board, incidents).
import { h, clear } from '../../kit/dom.js';
import { formDialog, openModal, toast } from '../../kit/ui.js';
import { pageHeader, card, details, button } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { isoDay, time, dateTime, label, num } from '../../kit/format.js';
import { RULES, EXAM_TYPES, HALLS, saveSession, cancelSession, setRoster, sessionStatus, sessionStats, sessionRef, findSession, fullName, windowText, checkInWindow, sectionsOfLecturer, examEligibility, courseRoster } from '../rules.js';
import { frag, commit, asForm, statusBadge, sessionTitle, sessionWhen, invigilatorName, refCell, courseName, notFound, picked } from './common.js';
import { attendanceBoard } from './attendance.js';
import { seatPlanCard } from './seats.js';
import { incidentTable, incidentDialog, canLogIncident } from './incidents.js';
import { standingBadge, meter } from './common.js';

const lecturerCourses = (state, user) => [...new Set([...state.courses.filter(c => c.lecturerId === user.id).map(c => c.code), ...sectionsOfLecturer(state, user.id).map(x => x.course)])];
/** Whether the user may open this session at all. */
export function canSeeSession(state, user, s) {
  if (user.role === 'ADMINISTRATOR') return true;
  if (user.role === 'INVIGILATOR') return s.invigilatorId === user.id;
  return lecturerCourses(state, user).includes(s.course);
}

function sessionFields(state, s, isNew) {
  const start = s ? new Date(s.start) : new Date(Date.now() + 864e5);
  if (!s) start.setHours(9, 0, 0, 0);
  const end = s ? new Date(s.end) : new Date(start.getTime() + 2 * 36e5);
  const invigilators = state.users.filter(u => u.role === 'INVIGILATOR');
  return [
    { name: 'course', label: 'Course', type: 'select', required: true, value: s ? s.course : '', placeholderOption: 'Choose a course', options: state.courses.map(c => [c.code, `${c.code} · ${c.name}`]), width: 'half' },
    { name: 'type', label: 'Exam type', type: 'select', required: true, value: s ? s.type : 'Final', options: EXAM_TYPES, width: 'half' },
    { name: 'date', label: 'Date', type: 'date', required: true, value: isoDay(start), width: 'third' },
    { name: 'start', label: 'Start', type: 'time', required: true, value: time(start), width: 'third' },
    { name: 'end', label: 'End', type: 'time', required: true, value: time(end), width: 'third', hint: `At most ${RULES.maxSessionHours} hours.` },
    { name: 'hall', label: 'Exam hall', type: 'select', required: true, value: s ? s.hall : '', placeholderOption: 'Choose a hall', options: HALLS, width: 'half' },
    { name: 'invigilatorId', label: 'Invigilator', type: 'select', required: true, value: s ? String(s.invigilatorId) : '', placeholderOption: 'Choose an invigilator', options: invigilators.map(u => [String(u.id), u.name]), width: 'half' },
    isNew ? { name: 'rosterMode', label: 'Roster', type: 'select', value: 'course', options: [['course', 'Everyone enrolled in the course'], ['empty', 'Start empty and pick students']], hint: 'You can change the roster and allocate seats from the exam page until the exam starts.' } : null
  ].filter(Boolean);
}

export async function sessionDialog(ctx, s = null) {
  let saved = null;
  const v = await formDialog({
    title: s ? `Edit ${sessionRef(s)}` : 'New exam session', submitLabel: s ? 'Save changes' : 'Create session', size: 'lg',
    fields: sessionFields(ctx.state, s, !s),
    onSubmit: values => {
      const r = commit(ctx.store, st => saveSession(st, { values, editingId: s ? s.id : null, rosterMode: values.rosterMode, user: ctx.user, now: Date.now() }));
      if (r.ok) saved = r.session;
      return asForm(r);
    }
  });
  if (v && saved) {
    toast(s ? 'Session updated.' : `Session ${sessionRef(saved)} created with ${saved.roster.length} students on the roster.`);
    if (!s) ctx.go(`/exams/${saved.id}`);
  }
}

async function cancelDialog(ctx, s) {
  let ok = false;
  await formDialog({
    title: `Cancel ${sessionRef(s)}?`, submitLabel: 'Cancel session',
    intro: h('p', { class: 'k-muted' }, `${sessionTitle(ctx.state, s)} on ${sessionWhen(s)} will be closed for check-in. Existing records are kept. This cannot be undone.`),
    fields: [{ name: 'reason', label: 'Reason', type: 'textarea', required: true, maxlength: RULES.reasonMax, rows: 2, hint: 'Shown on the session and in the audit log.' }],
    onSubmit: values => { const r = commit(ctx.store, st => cancelSession(st, { id: s.id, reason: values.reason, user: ctx.user, now: Date.now() })); ok = r.ok; return asForm(r); }
  });
  if (ok) toast(`${sessionRef(s)} cancelled.`);
}

function rosterDialog(ctx, s) {
  const st = ctx.state;
  const chosen = new Set(s.roster);
  const hasRecord = id => st.records.some(r => r.sessionId === s.id && r.studentId === id);
  let q = '', prog = '', onlyCourse = true;
  const enrolled = new Set(courseRoster(st, s.course));
  const list = h('ul', { class: 'ec-pick-list', 'aria-label': 'Students' });
  const countEl = h('p', { class: 'k-table-count', 'aria-live': 'polite' });
  const err = h('p', { class: 'k-form-error', role: 'alert', hidden: true });
  const candidates = st.students.filter(x => x.status !== 'INACTIVE');
  function paint() {
    clear(list);
    const shown = candidates.filter(x => (!onlyCourse || enrolled.has(x.id)) && (!prog || x.programme === prog) && (!q || `${x.studentNo} ${fullName(x)}`.toLowerCase().includes(q)));
    shown.forEach(x => {
      const id = `ec-r-${x.id}`, locked = hasRecord(x.id);
      list.append(h('li', null, h('label', { for: id, class: 'k-check' },
        h('input', { type: 'checkbox', id, checked: chosen.has(x.id), disabled: locked, onchange: e => { e.target.checked ? chosen.add(x.id) : chosen.delete(x.id); countEl.textContent = `${chosen.size} selected`; } }),
        h('span', null, h('span', { class: 'k-mono' }, x.studentNo), ` ${fullName(x)} · ${x.programme}`, x.status !== 'ACTIVE' ? ` (${label(x.status).toLowerCase()})` : '', locked ? ' (has a record)' : ''))));
    });
    if (!shown.length) list.append(h('li', { class: 'k-muted' }, 'No students match.'));
    countEl.textContent = `${chosen.size} selected`;
  }
  const search = h('input', { type: 'search', class: 'k-input', id: 'ec-roster-q', placeholder: 'Search name or student ID', oninput: e => { q = e.target.value.trim().toLowerCase(); paint(); } });
  const progSel = h('select', { class: 'k-input', id: 'ec-roster-prog', onchange: e => { prog = e.target.value; paint(); } },
    h('option', { value: '' }, 'All programmes'), st.programmes.map(p => h('option', { value: p.code, selected: p.code === prog }, p.name)));
  paint();
  openModal({
    title: `Roster: ${sessionTitle(st, s)}`, size: 'lg',
    body: h('div', { class: 'k-form' },
      h('div', { class: 'ec-row' }, h('div', { class: 'k-field' }, h('label', { for: 'ec-roster-q' }, 'Search'), search), h('div', { class: 'k-field' }, h('label', { for: 'ec-roster-prog' }, 'Programme'), progSel)),
      h('label', { class: 'k-check', for: 'ec-roster-only' }, h('input', { type: 'checkbox', id: 'ec-roster-only', checked: true, onchange: e => { onlyCourse = e.target.checked; paint(); } }), h('span', null, `Only students enrolled in ${s.course}`)),
      h('div', { class: 'ec-row' }, button('Select all shown', () => { list.querySelectorAll('input:not(:disabled)').forEach(i => { i.checked = true; chosen.add(Number(i.id.slice(5))); }); countEl.textContent = `${chosen.size} selected`; }, 'ghost', { size: 'xs' }),
        button('Clear shown', () => { list.querySelectorAll('input:not(:disabled)').forEach(i => { i.checked = false; chosen.delete(Number(i.id.slice(5))); }); countEl.textContent = `${chosen.size} selected`; }, 'ghost', { size: 'xs' })),
      countEl, list, err),
    actions: [{ label: 'Cancel', kind: 'ghost' }, { label: 'Save roster', kind: 'primary', onClick: close => {
      const r = commit(ctx.store, x => setRoster(x, { id: s.id, studentIds: [...chosen], user: ctx.user, now: Date.now() }));
      if (!r.ok) { err.textContent = r.error; err.hidden = false; return; }
      close(true);
      toast(r.added || r.removed ? `Roster saved: ${r.added} added, ${r.removed} removed.` : 'Roster unchanged.', r.added || r.removed ? 'ok' : 'info');
    } }]
  });
}

export function sessionsPage(ctx) {
  const now = Date.now(), st = ctx.state, admin = ctx.user.role === 'ADMINISTRATOR';
  const mine = admin ? null : lecturerCourses(st, ctx.user);
  const rows = st.sessions.filter(s => !mine || mine.includes(s.course)).map(s => ({ s, status: sessionStatus(s, now), stats: sessionStats(st, s, now) }));
  const courses = st.courses.filter(c => !mine || mine.includes(c.code));
  return frag(
    pageHeader({ title: admin ? 'Exams' : 'Exam schedule', subtitle: admin ? 'Schedule exams, assign halls and invigilators, manage rosters and seat plans. Status follows the clock.' : 'Exams for the courses you teach (read-only).',
      actions: admin ? [button('New session', () => sessionDialog(ctx), 'primary')] : [] }),
    card({ body: dataTable({
      id: admin ? 'sessions' : 'lecturer-sessions', caption: 'Exam sessions', rows,
      search: { placeholder: 'Search course, hall or invigilator', fields: [r => r.s.course, r => courseName(st, r.s.course), r => r.s.hall, r => invigilatorName(st, r.s), r => sessionRef(r.s)] },
      filters: [
        { key: 'status', label: 'Statuses', options: ['IN_PROGRESS', 'SCHEDULED', 'COMPLETED', 'CANCELLED'].map(x => [x, label(x)]), test: (r, v) => r.status === v },
        { key: 'course', label: 'Courses', options: courses.map(c => [c.code, `${c.code} · ${c.name}`]), test: (r, v) => r.s.course === v },
        { key: 'when', label: 'Dates', options: [['today', 'Today'], ['upcoming', 'Upcoming'], ['past', 'Past']], test: (r, v) => v === 'today' ? isoDay(r.s.start) === isoDay(now) : v === 'upcoming' ? r.s.start > now : r.s.end < now }
      ],
      sort: { key: 'when', dir: 'desc' },
      columns: [
        { key: 'ref', label: 'Ref', sort: r => r.s.id, render: r => refCell(r.s) },
        { key: 'course', label: 'Course', primary: true, sort: r => r.s.course, render: r => h('a', { href: `#/exams/${r.s.id}` }, `${sessionTitle(st, r.s)}`) },
        { key: 'type', label: 'Type', hideSm: true, render: r => r.s.type },
        { key: 'when', label: 'Date and time', sort: r => r.s.start, render: r => sessionWhen(r.s) },
        { key: 'hall', label: 'Hall', sort: r => r.s.hall, render: r => r.s.hall },
        { key: 'inv', label: 'Invigilator', hideSm: true, sort: r => invigilatorName(st, r.s), render: r => invigilatorName(st, r.s) },
        { key: 'att', label: 'Checked in', align: 'right', sort: r => r.stats.checkedIn, render: r => r.status === 'SCHEDULED' && !r.stats.checkedIn ? `— / ${r.stats.roster}` : `${r.stats.checkedIn} / ${r.stats.roster}` },
        { key: 'status', label: 'Status', sort: r => r.status, render: r => statusBadge(r.status) }
      ],
      actions: r => {
        const out = [h('a', { class: 'k-btn ghost xs', href: `#/exams/${r.s.id}`, 'aria-label': `View ${sessionRef(r.s)}` }, 'View')];
        if (admin && (r.status === 'SCHEDULED' || r.status === 'IN_PROGRESS')) out.push(button('Edit', () => sessionDialog(ctx, r.s), 'ghost', { size: 'xs', aria: `Edit ${sessionRef(r.s)}` }));
        return out;
      },
      empty: admin ? { title: 'No exam sessions', text: 'Create the first session to start checking students in.', action: button('New session', () => sessionDialog(ctx), 'primary') } : { title: 'No exams scheduled', text: 'No sessions are scheduled for your courses.' }
    }) })
  );
}

export function sessionDetail(ctx) {
  const st = ctx.state, now = Date.now(), role = ctx.user.role;
  const s = findSession(st, ctx.params.id);
  const back = role === 'INVIGILATOR' ? { label: 'Live exam attendance', href: '#/attendance' } : { label: role === 'ADMINISTRATOR' ? 'Exams' : 'Exam schedule', href: '#/exams' };
  if (!s || !canSeeSession(st, ctx.user, s)) return frag(pageHeader({ title: 'Session not found', crumbs: [back, { label: 'Not found' }] }), notFound('Session', back.href, `Back to ${back.label.toLowerCase()}`));
  const status = sessionStatus(s, now), w = checkInWindow(s, now, st.settings);
  const open = status === 'SCHEDULED' || status === 'IN_PROGRESS';
  const actions = [];
  if (role === 'INVIGILATOR' && open && s.invigilatorId === ctx.user.id) actions.push(button('Open check-in', () => { picked.checkin = s.id; ctx.go('/checkin'); }, 'primary'));
  if (canLogIncident(ctx, s, now)) actions.push(button('Log incident', () => incidentDialog(ctx, s), 'ghost'));
  if (role === 'ADMINISTRATOR' && open) actions.push(button('Edit roster', () => rosterDialog(ctx, s)), button('Edit', () => sessionDialog(ctx, s)), button('Cancel session', () => cancelDialog(ctx, s), 'danger'));
  return frag(
    pageHeader({ title: `${sessionTitle(st, s)}`, subtitle: `${sessionRef(s)} · ${s.type} · ${s.hall} · ${sessionWhen(s)}`, crumbs: [back, { label: sessionRef(s) }], actions }),
    s.cancelled ? h('p', { class: 'k-callout warn' }, `Cancelled ${dateTime(s.cancelledAt)}: ${s.cancelReason}`) : null,
    card({ title: 'Session', body: details([
      ['Status', statusBadge(status)], ['Course', `${s.course} · ${courseName(st, s.course)}`], ['Exam hall', s.hall], ['Date and time', sessionWhen(s)],
      ['Invigilator', invigilatorName(st, s)],
      ['Check-in', s.cancelled ? 'Closed' : `Opens ${time(w.opensAt)} · late after ${time(w.lateAfter)} · closes ${time(w.endsAt)}`],
      ['Now', s.cancelled ? '—' : windowText(s, now, st.settings)], ['Roster', `${num(s.roster.length)} students`]
    ]) }),
    eligibilityCard(ctx, s, now),
    s.cancelled ? null : seatPlanCard(ctx, s),
    attendanceBoard(ctx, s),
    card({ title: 'Incidents', body: incidentTable(ctx, s) })
  );
}

/** Roster students who fail the class-attendance minimum for this course (and any waivers). */
function eligibilityCard(ctx, s, now) {
  const st = ctx.state;
  if (s.cancelled || sessionStatus(s, now) === 'COMPLETED') return null;
  const rows = s.roster.map(id => ({ id, el: examEligibility(st, id, s.course, now) })).filter(r => !r.el.eligible || r.el.waiver || r.el.standing.status === 'AT_RISK');
  if (!rows.length) return card({ title: 'Eligibility', body: h('p', { class: 'k-muted' }, `Everyone on the roster meets the ${st.settings.minAttendancePct}% class-attendance minimum for ${s.course}.`) });
  return card({ title: 'Eligibility', subtitle: `Students below ${st.settings.minAttendancePct}% class attendance in ${s.course} are refused at the door unless the attendance office grants a waiver.`,
    body: dataTable({ id: `elig-${s.id}`, caption: 'Eligibility', rows, pageSize: 8,
      columns: [
        { key: 'name', label: 'Student', primary: true, render: r => { const x = st.students.find(y => y.id === r.id); return ctx.user.role === 'INVIGILATOR' ? fullName(x) : h('a', { href: `#/students/${x.id}` }, fullName(x)); } },
        { key: 'pct', label: 'Class attendance', render: r => meter(r.el.standing.pct, r.el.standing.min, { compact: true }) },
        { key: 'st', label: 'Standing', render: r => standingBadge(r.el.standing.status) },
        { key: 'door', label: 'At the door', render: r => r.el.waiver ? `Admitted: waiver by ${r.el.waiver.byName}` : r.el.eligible ? 'Admitted (at risk)' : 'Refused' }
      ] }) });
}
