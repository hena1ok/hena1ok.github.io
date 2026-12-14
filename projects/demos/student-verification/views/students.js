// Student registry: list, register, edit, suspend/reactivate, and the student detail page.
import { h } from '../../kit/dom.js';
import { formDialog, confirmDialog, toast } from '../../kit/ui.js';
import { pageHeader, statCards, card, details, button, badge } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { date, dateTime, time, num, label } from '../../kit/format.js';
import { registerStudent, updateStudent, setStudentStatus, fullName, findStudent, studentHistory, studentSummary, sessionStatus } from '../rules.js';
import { frag, toFormResult, statusBadge, templateBadge, rateText, courseName, notFound } from './common.js';
import { openEnrolment, removeTemplate } from './enrolment.js';

function studentFields(state, s = {}) {
  return [
    { name: 'studentNo', label: 'Student ID', required: true, value: s.studentNo || '', maxlength: 20, width: 'half', hint: 'Up to 20 letters, digits or hyphens, e.g. STU-1041.', autocomplete: 'off' },
    { name: 'programme', label: 'Programme', type: 'select', required: true, value: s.programme || '', placeholderOption: 'Choose a programme', options: state.programmes.map(p => [p.code, p.name]), width: 'half' },
    { name: 'first', label: 'First name', required: true, value: s.first || '', maxlength: 50, width: 'half', autocomplete: 'off' },
    { name: 'last', label: 'Last name', required: true, value: s.last || '', maxlength: 50, width: 'half', autocomplete: 'off' },
    { name: 'email', label: 'Email', type: 'email', required: true, value: s.email || '', width: 'half', autocomplete: 'off', hint: 'Use an address on students.example.' },
    { name: 'year', label: 'Year of study', type: 'number', required: true, value: s.year || 1, min: 1, max: 5, width: 'half' }
  ];
}

export async function registerDialog(ctx) {
  const next = `STU-${1001 + ctx.state.students.length}`;
  let created = null;
  const v = await formDialog({
    title: 'Register student', submitLabel: 'Register student',
    fields: studentFields(ctx.state, { studentNo: next }),
    onSubmit: values => { const r = ctx.store.update(s => registerStudent(s, values, ctx.user, Date.now())); if (r.ok) created = r.student; return toFormResult(r); }
  });
  if (v && created) { toast(`${fullName(created)} registered. Enrol their face next.`); ctx.go(`/students/${created.id}`); }
}
async function editDialog(ctx, st) {
  let res = null;
  const v = await formDialog({
    title: `Edit ${fullName(st)}`, submitLabel: 'Save changes',
    fields: studentFields(ctx.state, st),
    onSubmit: values => { const r = ctx.store.update(s => updateStudent(s, st.id, values, ctx.user, Date.now())); res = r; return toFormResult(r); }
  });
  if (v && res) toast(res.unchanged ? 'No changes to save.' : 'Student details saved.', res.unchanged ? 'info' : 'ok');
}
async function toggleStatus(ctx, st) {
  const suspend = st.status === 'ACTIVE';
  const ok = await confirmDialog(suspend
    ? { title: 'Suspend student?', message: `${fullName(st)} will be refused at every exam check-in until reactivated. Existing attendance records are kept.`, confirmLabel: 'Suspend student', danger: true }
    : { title: 'Reactivate student?', message: `${fullName(st)} will be able to check in to exams on their rosters again.`, confirmLabel: 'Reactivate' });
  if (!ok) return;
  const r = ctx.store.update(s => setStudentStatus(s, st.id, suspend ? 'SUSPENDED' : 'ACTIVE', ctx.user, Date.now()));
  r.ok ? toast(suspend ? `${fullName(st)} suspended.` : `${fullName(st)} reactivated.`) : toast(r.error, 'error');
}

export function studentsPage(ctx) {
  const st = ctx.state;
  const count = x => st.students.filter(s => s.status === x).length;
  return frag(
    pageHeader({ title: 'Students', subtitle: 'Registered students, their status and face enrolment. Only active students can check in.',
      actions: [button('Register student', () => registerDialog(ctx), 'primary')] }),
    statCards([
      { label: 'Registered', value: num(st.students.length) },
      { label: 'Active', value: num(count('ACTIVE')), tone: 'ok' },
      { label: 'Suspended', value: num(count('SUSPENDED')), tone: count('SUSPENDED') ? 'bad' : '' },
      { label: 'Not enrolled (active)', value: num(st.students.filter(s => s.status === 'ACTIVE' && !s.template).length), tone: 'warn' }
    ]),
    card({ title: 'Student registry', body: dataTable({
      id: 'students', caption: 'Students', rows: st.students,
      search: { placeholder: 'Search name, student ID or email', fields: ['studentNo', 'email', s => fullName(s)] },
      filters: [
        { key: 'prog', label: 'Programmes', options: st.programmes.map(p => [p.code, p.name]), test: (s, v) => s.programme === v },
        { key: 'status', label: 'Statuses', options: [['ACTIVE', 'Active'], ['SUSPENDED', 'Suspended'], ['INACTIVE', 'Inactive']], test: (s, v) => s.status === v },
        { key: 'tpl', label: 'Enrolment', options: [['yes', 'Enrolled'], ['no', 'Not enrolled']], test: (s, v) => (v === 'yes') === !!s.template }
      ],
      sort: { key: 'studentNo', dir: 'asc' },
      columns: [
        { key: 'studentNo', label: 'Student ID', sort: true, render: s => h('a', { href: `#/students/${s.id}`, class: 'k-mono' }, s.studentNo) },
        { key: 'name', label: 'Name', primary: true, sort: s => fullName(s), render: s => fullName(s) },
        { key: 'email', label: 'Email', hideSm: true, sort: true },
        { key: 'programme', label: 'Programme', sort: true },
        { key: 'year', label: 'Year', align: 'right', sort: true },
        { key: 'status', label: 'Status', sort: true, render: s => statusBadge(s.status) },
        { key: 'tpl', label: 'Face template', sort: s => s.template ? 1 : 0, render: s => templateBadge(s) }
      ],
      actions: s => [h('a', { class: 'k-btn ghost xs', href: `#/students/${s.id}`, 'aria-label': `View ${fullName(s)}` }, 'View'),
        button('Edit', () => editDialog(ctx, s), 'ghost', { size: 'xs', aria: `Edit ${fullName(s)}` })],
      empty: { title: 'No students yet', text: 'Register the first student to start enrolling faces.', action: button('Register student', () => registerDialog(ctx), 'primary') }
    }) })
  );
}

export function studentDetail(ctx) {
  const st = findStudent(ctx.state, ctx.params.id);
  const crumbs = [{ label: 'Students', href: '#/students' }, { label: st ? fullName(st) : 'Not found' }];
  if (!st) return frag(pageHeader({ title: 'Student not found', crumbs }), notFound('Student', '#/students', 'Back to students'));
  const now = Date.now();
  const hist = studentHistory(ctx.state, st.id, now);
  const sum = studentSummary(ctx.state, st.id, now);
  const prog = ctx.state.programmes.find(p => p.code === st.programme);
  const actions = [button('Edit', () => editDialog(ctx, st))];
  if (st.status !== 'INACTIVE') actions.push(button(st.status === 'ACTIVE' ? 'Suspend' : 'Reactivate', () => toggleStatus(ctx, st), st.status === 'ACTIVE' ? 'danger' : 'ghost'));
  if (st.status === 'ACTIVE') actions.push(button(st.template ? 'Re-enrol face' : 'Enrol face', () => openEnrolment(ctx, st), 'primary'));

  const t = st.template;
  return frag(
    pageHeader({ title: fullName(st), subtitle: `${st.studentNo} · ${prog ? prog.name : st.programme}, year ${st.year}`, crumbs, actions }),
    st.status !== 'ACTIVE' ? h('p', { class: 'k-callout warn' }, `This student is ${label(st.status).toLowerCase()} and will be refused at check-in.`) : null,
    statCards([
      { label: 'Exams sat (completed)', value: num(sum.sessions) },
      { label: 'Attended', value: num(sum.attended), tone: 'ok' },
      { label: 'Late', value: num(sum.late), tone: sum.late ? 'warn' : '' },
      { label: 'Absent', value: num(sum.absent), tone: sum.absent ? 'bad' : '' },
      { label: 'Attendance rate', value: rateText(sum.rate), tone: 'info', hint: sum.excused ? `${sum.excused} excused not counted` : null }
    ]),
    h('div', { class: 'k-grid two' },
      card({ title: 'Profile', body: details([
        ['Student ID', h('span', { class: 'k-mono' }, st.studentNo)], ['Email', st.email], ['Programme', prog ? prog.name : st.programme],
        ['Year', String(st.year)], ['Status', statusBadge(st.status)], ['Registered', date(st.registeredAt)]
      ]) }),
      card({ title: 'Face template', actions: t ? [button('Delete template', () => removeTemplate(ctx, st), 'danger', { size: 'sm' })] : null,
        body: t ? details([
          ['Status', badge('Enrolled', 'ok')], ['Quality', t.quality.toFixed(2)], ['Frames used', `${t.frames} of ${t.processed || 8}`],
          ['Captured with', t.mode === 'camera' ? 'Camera' : 'Sample face'], ['Enrolled', dateTime(t.at)],
          ['Template', h('span', { class: 'k-muted' }, `Placeholder for a ${t.dims}-number face embedding (simulated)`)]
        ]) : h('div', null, h('p', { class: 'k-muted' }, 'No face template yet. The student will be refused at the template step of check-in until enrolled.'),
          st.status === 'ACTIVE' ? button('Enrol face', () => openEnrolment(ctx, st), 'primary', { size: 'sm' }) : null) })),
    card({ title: 'Attendance history', body: dataTable({
      id: `student-hist-${st.id}`, caption: `Attendance history of ${fullName(st)}`, rows: hist, pageSize: 8,
      filters: [{ key: 'st', label: 'Statuses', options: [['PRESENT', 'Present'], ['LATE', 'Late'], ['ABSENT', 'Absent'], ['EXCUSED', 'Excused'], ['UPCOMING', 'Upcoming']], test: (r, v) => r.status === v }],
      sort: { key: 'when', dir: 'desc' },
      columns: [
        { key: 'when', label: 'Date', sort: r => r.session.start, render: r => date(r.session.start) },
        { key: 'course', label: 'Exam', primary: true, sort: r => r.session.course, render: r => h('a', { href: `#/sessions/${r.session.id}` }, `${r.session.course} · ${courseName(ctx.state, r.session.course)} (${r.session.type})`) },
        { key: 'hall', label: 'Hall', hideSm: true, render: r => r.session.hall },
        { key: 'in', label: 'Check-in', render: r => r.record ? time(r.record.time) : '—' },
        { key: 'method', label: 'Method', hideSm: true, render: r => r.record ? label(r.record.method) : '—' },
        { key: 'status', label: 'Status', sort: r => r.status, render: r => h('span', null, statusBadge(r.status), r.record && r.record.override ? h('small', { class: 'ec-note' }, ` Override: ${r.record.override.reason}`) : null) },
        { key: 'sess', label: 'Session', hideSm: true, render: r => statusBadge(sessionStatus(r.session, now)) }
      ],
      empty: { title: 'No exams yet', text: 'This student is not on any exam roster.' }
    }) })
  );
}
