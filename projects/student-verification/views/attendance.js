// Live attendance board for one session (roster + records), manual override, CSV export; and the board page with a session picker.
import { h } from '../../kit/dom.js';
import { formDialog, toast } from '../../kit/ui.js';
import { pageHeader, statCards, card, button, emptyState, linkButton } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { time, dateTime, label, num, pct } from '../../kit/format.js';
import { RULES, ATTENDANCE_STATUSES, sessionStats, sessionStatus, effectiveStatus, canOverrideSession, applyOverride, attendanceCsv, csvFilename, findStudent, fullName, windowText, findSession } from '../rules.js';
import { frag, commit, statusBadge, downloadCsv, asForm, sessionTitle, sessionWhen, rateText, fieldBox, picked } from './common.js';

async function overrideDialog(ctx, session, student, record) {
  let done = null;
  const v = await formDialog({
    title: 'Manual override',
    intro: h('p', { class: 'k-muted' }, `Override the attendance status of ${fullName(student)} (${student.studentNo}) for ${session.course}. Current status: ${label(record ? record.status : effectiveStatus(ctx.state, session, student.id, Date.now()))}. The change and reason are kept in the audit log.`),
    submitLabel: 'Apply override',
    fields: [
      { name: 'status', label: 'New status', type: 'select', required: true, value: record && record.status === 'PRESENT' ? 'EXCUSED' : 'PRESENT', options: ATTENDANCE_STATUSES.map(s => [s, label(s)]) },
      { name: 'reason', label: 'Reason', type: 'textarea', required: true, maxlength: RULES.reasonMax, rows: 3, placeholder: 'e.g. Identity checked against the student ID card', hint: `Required, up to ${RULES.reasonMax} characters.`,
        validate: v => v.length > RULES.reasonMax ? `Override reason must not exceed ${RULES.reasonMax} characters.` : null }
    ],
    onSubmit: values => { const r = commit(ctx.store, s => applyOverride(s, { user: ctx.user, sessionId: session.id, studentId: student.id, status: values.status, reason: values.reason, now: Date.now() })); if (r.ok) done = r.record; return asForm(r); }
  });
  if (v && done) toast(`${fullName(student)}: status set to ${label(done.status)}.`);
}

/** Stats + roster table for a session. opts.canOverride is checked again by the rules when saving. */
export function attendanceBoard(ctx, session) {
  const now = Date.now(), st = ctx.state;
  const stats = sessionStats(st, session, now);
  const status = sessionStatus(session, now);
  const canOverride = canOverrideSession(ctx.user, session, now, st.settings);
  const rows = session.roster.map(id => findStudent(st, id)).filter(Boolean).map(s => {
    const record = st.records.find(r => r.sessionId === session.id && r.studentId === s.id) || null;
    return { s, record, status: effectiveStatus(st, session, s.id, now) };
  });
  const refused = st.attempts.filter(a => a.sessionId === session.id).sort((a, b) => b.time - a.time);
  const exportBtn = button('Export CSV', () => downloadCsv(csvFilename('attendance', Date.now()), attendanceCsv(ctx.state, session, Date.now())), 'ghost', { size: 'sm' });
  return frag(
    statCards([
      { label: 'On roster', value: num(stats.roster) },
      { label: 'Present', value: num(stats.present), tone: 'ok' },
      { label: 'Late', value: num(stats.late), tone: stats.late ? 'warn' : '' },
      status === 'COMPLETED' ? { label: 'Absent', value: num(stats.absent), tone: stats.absent ? 'bad' : '' } : { label: 'Not checked in', value: num(stats.notCheckedIn) },
      { label: 'Attendance rate', value: rateText(stats.rate), tone: 'info', hint: `${stats.overrides} override${stats.overrides === 1 ? '' : 's'} · ${stats.manual} manual ID · ${stats.refused} refused` }
    ]),
    card({ title: 'Roster and attendance', subtitle: session.cancelled ? 'This session was cancelled.' : windowText(session, now, st.settings), actions: [exportBtn], body: dataTable({
      id: `board-${session.id}`, caption: `Attendance for ${sessionTitle(st, session)}`, rows, pageSize: 12,
      search: { placeholder: 'Search name or student ID', fields: [r => r.s.studentNo, r => fullName(r.s)] },
      filters: [{ key: 'st', label: 'Statuses', options: ['PRESENT', 'LATE', 'NOT_CHECKED_IN', 'ABSENT', 'EXCUSED', 'PENDING_VERIFICATION', 'UPCOMING'].map(x => [x, label(x)]), test: (r, v) => r.status === v }],
      sort: { key: 'in', dir: 'desc' },
      columns: [
        { key: 'no', label: 'Student ID', sort: r => r.s.studentNo, render: r => ctx.user.role === 'ADMINISTRATOR' ? h('a', { href: `#/students/${r.s.id}`, class: 'k-mono' }, r.s.studentNo) : h('span', { class: 'k-mono' }, r.s.studentNo) },
        { key: 'name', label: 'Name', primary: true, sort: r => fullName(r.s), render: r => fullName(r.s) },
        { key: 'seat', label: 'Seat', sort: r => session.seats?.[r.s.id] || 'ZZZ', render: r => session.seats?.[r.s.id] || '—' },
        { key: 'in', label: 'Check-in', sort: r => r.record ? r.record.time : 0, render: r => r.record ? time(r.record.time) : '—' },
        { key: 'method', label: 'Method', hideSm: true, render: r => r.record ? (r.record.method === 'MANUAL_ID' ? h('span', { class: 'k-badge info', title: r.record.manual?.reason }, 'MANUAL ID') : label(r.record.method)) : '—' },
        { key: 'conf', label: 'Confidence', align: 'right', hideSm: true, sort: r => r.record?.confidence ?? -1, render: r => r.record && r.record.confidence != null ? pct(r.record.confidence) : '—' },
        { key: 'status', label: 'Status', sort: r => r.status, render: r => h('span', { class: 'ec-status' }, statusBadge(r.status),
          r.record && r.record.override ? h('small', { class: 'ec-note' }, `Override by ${r.record.override.byName}: ${r.record.override.reason}`) : null,
          r.record && r.record.manual ? h('small', { class: 'ec-note' }, `Admitted by ${r.record.manual.byName} after ID check: ${r.record.manual.reason}`) : null,
          r.s.status !== 'ACTIVE' ? h('small', { class: 'ec-note' }, `Student ${label(r.s.status).toLowerCase()}`) : null) }
      ],
      actions: canOverride ? r => [button('Override', () => overrideDialog(ctx, session, r.s, r.record), 'ghost', { size: 'xs', aria: `Override attendance for ${fullName(r.s)}` })] : null,
      empty: { title: 'Empty roster', text: 'No students are on this session roster yet.' }
    }) }),
    card({ title: 'Refused check-in attempts', subtitle: 'Attempts that failed a verification step. They do not create attendance records.', body: refused.length
      ? h('ul', { class: 'ec-feed' }, refused.slice(0, 8).map(a => { const s = findStudent(st, a.studentId); return h('li', null,
        h('span', { class: 'ec-feed-when' }, time(a.time)), h('span', null, h('b', null, s ? fullName(s) : 'Unknown'), ` refused at "${a.stepTitle}": ${a.reason}`)); }))
      : h('p', { class: 'k-muted' }, 'No refused attempts for this session.') })
  );
}

// ---------- Board page with session picker ----------

/** Sessions the user may see on the board: invigilators their own, administrators all; not cancelled. */
export function boardSessions(state, user) {
  return state.sessions.filter(s => !s.cancelled && (user.role !== 'INVIGILATOR' || s.invigilatorId === user.id)).sort((a, b) => b.start - a.start);
}

export function attendancePage(ctx) {
  const now = Date.now(), st = ctx.state;
  const list = boardSessions(st, ctx.user).filter(s => s.start - 2 * 864e5 < now);   // started, or within the next two days
  if (!list.length) return frag(pageHeader({ title: 'Live exam attendance' }), emptyState({ title: 'No sessions yet', text: 'Sessions you invigilate appear here from 30 minutes before they start.' }));
  if (!list.some(s => s.id === picked.board)) picked.board = (list.find(s => sessionStatus(s, now) === 'IN_PROGRESS') || list.find(s => sessionStatus(s, now) === 'SCHEDULED') || list[0]).id;
  const session = findSession(st, picked.board);
  const sel = h('select', { class: 'k-input', id: 'ec-board-session', onchange: e => { picked.board = Number(e.target.value); ctx.rerender(); } },
    list.map(s => h('option', { value: s.id, selected: s.id === session.id }, `${s.course} · ${s.hall} · ${dateTime(s.start)} (${label(sessionStatus(s, now)).toLowerCase()})`)));
  return frag(
    pageHeader({ title: 'Live exam attendance', subtitle: `${sessionTitle(st, session)} · ${session.hall} · ${sessionWhen(session)}`,
      actions: [linkButton('Session details', `#/exams/${session.id}`, 'ghost'), ctx.user.role === 'INVIGILATOR' && sessionStatus(session, now) !== 'COMPLETED' ? button('Open check-in', () => { picked.checkin = session.id; ctx.go('/checkin'); }, 'primary') : null].filter(Boolean) }),
    h('div', { class: 'ec-picker' }, fieldBox('Exam session', sel)),
    attendanceBoard(ctx, session)
  );
}
