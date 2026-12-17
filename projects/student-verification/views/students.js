// Student registry (attendance office) and the student record (attendance per course, tier, interventions,
// excuses, guardian contact, waivers, face template, exam history).
import { h } from '../../kit/dom.js';
import { formDialog, confirmDialog, toast } from '../../kit/ui.js';
import { pageHeader, statCards, card, details, button, linkButton, badge } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { date, dateTime, time, num, label } from '../../kit/format.js';
import {
  registerStudent, updateStudent, setStudentStatus, saveGuardian, setGuardianOptIn, fullName, findStudent, studentHistory, studentSummary, sessionStatus,
  studentStandings, overallStanding, studentTier, projectionText, findSection, sectionCode, findWaiver, grantWaiver, revokeWaiver, canManageStudent,
  INTERVENTION_TYPES, EXCUSE_CATEGORIES, excuseRef, TIER_LABEL, studentsOfLecturer
} from '../rules.js';
import { frag, commit, asForm, statusBadge, templateBadge, rateText, courseName, notFound, meter, standingBadge, excuseBadge, sparkline, mono } from './common.js';
import { openEnrolment, removeTemplate } from './enrolment.js';
import { interventionDialog, completeDialog, letterPreview } from './watchlist.js';

function studentFields(state, s = {}) {
  return [
    { name: 'studentNo', label: 'Student ID', required: true, value: s.studentNo || '', maxlength: 20, width: 'half', hint: 'Up to 20 letters, digits or hyphens, e.g. STU-1061.', autocomplete: 'off' },
    { name: 'programme', label: 'Programme', type: 'select', required: true, value: s.programme || '', placeholderOption: 'Choose a programme', options: state.programmes.map(p => [p.code, p.name]), width: 'half' },
    { name: 'first', label: 'First name', required: true, value: s.first || '', maxlength: 50, width: 'half', autocomplete: 'off' },
    { name: 'last', label: 'Last name', required: true, value: s.last || '', maxlength: 50, width: 'half', autocomplete: 'off' },
    { name: 'email', label: 'Email', type: 'email', required: true, value: s.email || '', width: 'half', autocomplete: 'off', hint: 'Use an address on students.example.' },
    { name: 'year', label: 'Year of study', type: 'number', required: true, value: s.year || 1, min: 1, max: 5, width: 'half' }
  ];
}
export async function registerDialog(ctx) {
  let created = null;
  const v = await formDialog({ title: 'Register student', submitLabel: 'Register student', fields: studentFields(ctx.state, { studentNo: `STU-${1001 + ctx.state.students.length}` }),
    onSubmit: values => { const r = commit(ctx.store, s => registerStudent(s, values, ctx.user, Date.now())); if (r.ok) created = r.student; return asForm(r); } });
  if (v && created) { toast(`${fullName(created)} registered. Add them to sections from Courses & timetable, then enrol their face.`); ctx.go(`/students/${created.id}`); }
}
async function editDialog(ctx, st) {
  let res = null;
  const v = await formDialog({ title: `Edit ${fullName(st)}`, submitLabel: 'Save changes', fields: studentFields(ctx.state, st),
    onSubmit: values => { const r = commit(ctx.store, s => updateStudent(s, st.id, values, ctx.user, Date.now())); res = r; return asForm(r); } });
  if (v && res) toast(res.unchanged ? 'No changes to save.' : 'Student details saved.', res.unchanged ? 'info' : 'ok');
}
async function toggleStatus(ctx, st) {
  const suspend = st.status === 'ACTIVE';
  const ok = await confirmDialog(suspend
    ? { title: 'Suspend student?', message: `${fullName(st)} will be refused at every exam check-in and left out of the watchlist until reactivated. Records are kept.`, confirmLabel: 'Suspend student', danger: true }
    : { title: 'Reactivate student?', message: `${fullName(st)} will be able to check in to exams again.`, confirmLabel: 'Reactivate' });
  if (!ok) return;
  const r = commit(ctx.store, s => setStudentStatus(s, st.id, suspend ? 'SUSPENDED' : 'ACTIVE', ctx.user, Date.now()));
  r.ok ? toast(suspend ? `${fullName(st)} suspended.` : `${fullName(st)} reactivated.`) : toast(r.error, 'error');
}
async function guardianDialog(ctx, st) {
  const g = st.guardian || {};
  const v = await formDialog({ title: `Guardian contact · ${fullName(st)}`, submitLabel: 'Save contact',
    intro: h('p', { class: 'k-muted' }, 'Used for absence and early-warning alerts when the student opts in. Alerts are simulated: they are written to the outbox and never sent. Sample build: example.com addresses and 0900000xxx numbers only.'),
    fields: [
      { name: 'name', label: 'Name', required: true, value: g.name || '', width: 'half' },
      { name: 'relation', label: 'Relationship', value: g.relation || 'Guardian', width: 'half' },
      { name: 'email', label: 'Email', type: 'email', required: true, value: g.email || '', width: 'half', placeholder: 'name@example.com' },
      { name: 'phone', label: 'Phone', type: 'tel', required: true, value: g.phone || '', width: 'half', placeholder: '0900000123' },
      { name: 'optIn', label: 'The student agrees that alerts also go to this contact', type: 'checkbox', value: !!g.optIn }
    ],
    onSubmit: values => asForm(commit(ctx.store, s => saveGuardian(s, { studentId: st.id, values, user: ctx.user, now: Date.now() })))
  });
  if (v) toast('Guardian contact saved.');
}
async function waiverDialog(ctx, st, course) {
  const v = await formDialog({ title: `Grant waiver · ${course}`, submitLabel: 'Grant waiver',
    intro: h('p', { class: 'k-muted' }, `${fullName(st)} is below the minimum in ${course}. A waiver lets them pass the class-attendance check at the exam door. It is audited.`),
    fields: [{ name: 'reason', label: 'Reason', type: 'textarea', required: true, maxlength: 200, rows: 3, placeholder: 'e.g. Long-term illness documented by the campus clinic' }],
    onSubmit: values => asForm(commit(ctx.store, s => grantWaiver(s, { studentId: st.id, course, reason: values.reason, user: ctx.user, now: Date.now() })))
  });
  if (v) toast(`Waiver granted for ${course}.`);
}

export function studentsPage(ctx) {
  const st = ctx.state, now = Date.now();
  const count = x => st.students.filter(s => s.status === x).length;
  const rows = st.students.map(s => ({ s, o: s.status === 'INACTIVE' ? null : overallStanding(st, s.id, now) }));
  return frag(
    pageHeader({ title: 'Students', subtitle: 'Registered students with their class attendance, status and face enrolment.', actions: [button('Register student', () => registerDialog(ctx), 'primary')] }),
    statCards([
      { label: 'Registered', value: num(st.students.length) },
      { label: 'Active', value: num(count('ACTIVE')), tone: 'ok' },
      { label: 'Suspended', value: num(count('SUSPENDED')), tone: count('SUSPENDED') ? 'bad' : '' },
      { label: 'Barred in a course', value: num(rows.filter(r => r.o && r.o.worst === 'BARRED' && r.s.status === 'ACTIVE').length), tone: 'bad' },
      { label: 'Not enrolled (face)', value: num(st.students.filter(s => s.status === 'ACTIVE' && !s.template).length), tone: 'warn' }
    ]),
    card({ title: 'Student registry', body: dataTable({
      id: 'students', caption: 'Students', rows,
      search: { placeholder: 'Search name, student ID or email', fields: [r => r.s.studentNo, r => r.s.email, r => fullName(r.s)] },
      filters: [
        { key: 'prog', label: 'Programmes', options: st.programmes.map(p => [p.code, p.name]), test: (r, v) => r.s.programme === v },
        { key: 'status', label: 'Statuses', options: [['ACTIVE', 'Active'], ['SUSPENDED', 'Suspended'], ['INACTIVE', 'Inactive']], test: (r, v) => r.s.status === v },
        { key: 'att', label: 'Attendance', options: [['BARRED', 'Barred in a course'], ['AT_RISK', 'At risk'], ['OK', 'OK']], test: (r, v) => r.o && r.o.worst === v },
        { key: 'tpl', label: 'Face enrolment', options: [['yes', 'Enrolled'], ['no', 'Not enrolled']], test: (r, v) => (v === 'yes') === !!r.s.template }
      ],
      sort: { key: 'no', dir: 'asc' },
      columns: [
        { key: 'no', label: 'Student ID', sort: r => r.s.studentNo, render: r => h('a', { href: `#/students/${r.s.id}`, class: 'k-mono' }, r.s.studentNo) },
        { key: 'name', label: 'Name', primary: true, sort: r => fullName(r.s), render: r => fullName(r.s) },
        { key: 'prog', label: 'Programme', sort: r => r.s.programme, render: r => `${r.s.programme} · year ${r.s.year}` },
        { key: 'pct', label: 'Class attendance', sort: r => r.o?.pct ?? 2, render: r => r.o ? meter(r.o.pct, st.settings.minAttendancePct, { compact: true }) : '—' },
        { key: 'worst', label: 'Standing', sort: r => r.o?.worst || '', render: r => r.o ? standingBadge(r.o.worst) : '—' },
        { key: 'status', label: 'Status', hideSm: true, sort: r => r.s.status, render: r => statusBadge(r.s.status) },
        { key: 'tpl', label: 'Face', hideSm: true, sort: r => r.s.template ? 1 : 0, render: r => templateBadge(r.s) }
      ],
      actions: r => [linkButton('View', `#/students/${r.s.id}`, 'ghost', 'xs'), button('Edit', () => editDialog(ctx, r.s), 'ghost', { size: 'xs', aria: `Edit ${fullName(r.s)}` })],
      empty: { title: 'No students yet', text: 'Register the first student.', action: button('Register student', () => registerDialog(ctx), 'primary') }
    }) })
  );
}

export function studentDetail(ctx) {
  const state = ctx.state, now = Date.now();
  const st = findStudent(state, ctx.params.id);
  const admin = ctx.user.role === 'ADMINISTRATOR';
  const crumbs = admin ? [{ label: 'Students', href: '#/students' }, { label: st ? fullName(st) : 'Not found' }] : [{ label: 'Watchlist', href: '#/watchlist' }, { label: st ? fullName(st) : 'Not found' }];
  if (!st || (!admin && !studentsOfLecturer(state, ctx.user.id).includes(st.id))) return frag(pageHeader({ title: 'Student not found', crumbs }), notFound('Student', admin ? '#/students' : '#/watchlist', 'Back'));
  const prog = state.programmes.find(p => p.code === st.programme);
  const standings = studentStandings(state, st.id, now);
  const overall = overallStanding(state, st.id, now);
  const tier = studentTier(state, st.id, now);
  const sum = studentSummary(state, st.id, now);
  const manage = canManageStudent(state, ctx.user, st.id);
  const actions = [];
  if (manage) actions.push(button('Record intervention', () => interventionDialog(ctx, st), 'primary'), button('Warning letter', () => letterPreview(ctx, st), 'ghost'));
  if (admin) {
    actions.push(button('Edit', () => editDialog(ctx, st)));
    if (st.status !== 'INACTIVE') actions.push(button(st.status === 'ACTIVE' ? 'Suspend' : 'Reactivate', () => toggleStatus(ctx, st), st.status === 'ACTIVE' ? 'danger' : 'ghost'));
  }
  const myCourses = admin ? null : state.sections.filter(s => s.lecturerId === ctx.user.id).map(s => s.course);
  const ivs = state.interventions.filter(i => i.studentId === st.id).sort((a, b) => b.at - a.at);
  const excuses = state.excuses.filter(e => e.studentId === st.id).sort((a, b) => b.submittedAt - a.submittedAt);
  const t = st.template, g = st.guardian;

  return frag(
    pageHeader({ title: fullName(st), subtitle: `${st.studentNo} · ${prog ? prog.name : st.programme}, year ${st.year}`, crumbs, actions }),
    st.status !== 'ACTIVE' ? h('p', { class: 'k-callout warn' }, `This student is ${label(st.status).toLowerCase()} and will be refused at exam check-in.`) : null,
    statCards([
      { label: 'Class attendance (all courses)', value: overall.pct == null ? '—' : `${(overall.pct * 100).toFixed(1)}%`, hint: `${overall.attended} of ${overall.held} classes`, tone: overall.worst === 'BARRED' ? 'bad' : overall.worst === 'AT_RISK' ? 'warn' : 'ok' },
      { label: 'Early-warning tier', value: TIER_LABEL[tier.tier], hint: tier.reasons.join('; ') || 'No warning signs', tone: tier.tier === 3 ? 'bad' : tier.tier === 2 ? 'warn' : 'ok' },
      { label: 'Unexcused absences', value: num(tier.signals.unexcused), hint: `${tier.signals.recent14} in the last 14 days` },
      { label: 'Exams attended', value: `${sum.attended} / ${sum.sessions - sum.excused}`, hint: rateText(sum.rate) }
    ]),
    card({ title: 'Class attendance by course', subtitle: `Minimum ${state.settings.minAttendancePct}% to sit the exam. Excused absences that do not count as present are left out of the percentage.`,
      actions: [h('span', { class: 'ec-trend' }, 'Last 8 weeks ', sparkline(tier.signals.weekly))],
      body: dataTable({
        id: `stu-courses-${st.id}`, caption: 'Attendance by course', rows: standings, pageSize: 10,
        columns: [
          { key: 'course', label: 'Course', primary: true, render: r => h('span', null, admin || myCourses.includes(r.course) ? h('a', { href: `#/courses/${r.course}` }, `${r.course} · ${courseName(state, r.course)}`) : `${r.course} · ${courseName(state, r.course)}`, h('small', { class: 'ec-note' }, `Section ${sectionCode(findSection(state, r.sectionId))}`)) },
          { key: 'att', label: 'Attended / held', align: 'right', render: r => `${r.attended} / ${r.held}` },
          { key: 'exc', label: 'Excused', align: 'right', hideSm: true, render: r => num(r.excused) },
          { key: 'pct', label: 'Rate', render: r => meter(r.pct, r.min, { compact: true }) },
          { key: 'status', label: 'Standing', render: r => h('span', { class: 'ec-status' }, standingBadge(r.status), findWaiver(state, st.id, r.course) ? h('small', { class: 'ec-note' }, 'Waiver on file') : null) },
          { key: 'proj', label: 'Projection', render: r => h('small', null, projectionText(r)) }
        ],
        actions: admin ? r => {
          const w = findWaiver(state, st.id, r.course);
          if (w) return [button('Revoke waiver', async () => { if (await confirmDialog({ title: 'Revoke waiver?', message: `${fullName(st)} will be refused at the ${r.course} exam door while below the minimum.`, confirmLabel: 'Revoke', danger: true })) { const x = commit(ctx.store, s => revokeWaiver(s, { id: w.id, user: ctx.user, now: Date.now() })); x.ok ? toast('Waiver revoked.') : toast(x.error, 'error'); } }, 'ghost', { size: 'xs' })];
          return r.status === 'BARRED' ? [button('Grant waiver', () => waiverDialog(ctx, st, r.course), 'ghost', { size: 'xs' })] : [];
        } : null,
        empty: { title: 'No courses', text: 'This student is not in any section yet.' }
      }) }),
    h('div', { class: 'k-grid two' },
      card({ title: 'Interventions and case notes', actions: manage ? [button('Add', () => interventionDialog(ctx, st), 'ghost', { size: 'sm' })] : null,
        body: ivs.length ? h('ul', { class: 'ec-cases' }, ivs.map(i => h('li', null,
          h('div', { class: 'ec-case-head' }, h('b', null, INTERVENTION_TYPES[i.type]), h('small', null, `${dateTime(i.at)} · ${i.byName}`)),
          h('p', null, i.note),
          i.followUp ? h('p', { class: 'ec-note' }, i.doneAt ? `Follow-up done: ${i.outcome}` : [badge(i.followUp < now ? 'Overdue' : 'Follow-up', i.followUp < now ? 'bad' : 'warn'), ` due ${date(i.followUp)} `, manage ? button('Record outcome', () => completeDialog(ctx, i), 'ghost', { size: 'xs' }) : null]) : (i.outcome ? h('p', { class: 'ec-note' }, `Outcome: ${i.outcome}`) : null))))
          : h('p', { class: 'k-muted' }, 'No interventions recorded yet.') }),
      card({ title: 'Excuse requests', body: excuses.length ? h('ul', { class: 'ec-feed' }, excuses.map(e => h('li', null, h('span', { class: 'ec-feed-when' }, date(e.from)),
        h('span', null, h('a', { href: `#/excuses/${e.id}` }, excuseRef(e)), ` · ${EXCUSE_CATEGORIES[e.category]} `, excuseBadge(e.status)))))
        : h('p', { class: 'k-muted' }, 'No excuse requests.') })),
    h('div', { class: 'k-grid two' },
      card({ title: 'Profile', body: details([
        ['Student ID', mono(st.studentNo)], ['Email', st.email], ['Programme', prog ? prog.name : st.programme], ['Year', String(st.year)],
        ['Status', statusBadge(st.status)], ['Registered', date(st.registeredAt)]
      ]) }),
      card({ title: 'Guardian contact', actions: admin ? [button(g ? 'Edit' : 'Add', () => guardianDialog(ctx, st), 'ghost', { size: 'sm' })] : null,
        body: g ? h('div', null, details([['Name', `${g.name} (${g.relation})`], ['Email', g.email], ['Phone', g.phone], ['Alerts', g.optIn ? badge('Opted in', 'ok') : badge('Not opted in', '')]]),
          admin ? h('p', null, button(g.optIn ? 'Turn guardian alerts off' : 'Turn guardian alerts on', () => { commit(ctx.store, s => setGuardianOptIn(s, { studentId: st.id, optIn: !g.optIn })); toast(g.optIn ? 'Guardian alerts off.' : 'Guardian alerts on.'); }, 'ghost', { size: 'xs' })) : null)
          : h('p', { class: 'k-muted' }, 'No guardian contact on file.') })),
    admin ? card({ title: 'Face template', actions: t ? [button('Delete template', () => removeTemplate(ctx, st), 'danger', { size: 'sm' })] : (st.status === 'ACTIVE' ? [button('Enrol face', () => openEnrolment(ctx, st), 'primary', { size: 'sm' })] : null),
      body: t ? details([['Status', badge('Enrolled', 'ok')], ['Quality', t.quality.toFixed(2)], ['Frames used', `${t.frames} of ${t.processed || 8}`], ['Captured with', t.mode === 'camera' ? 'Camera' : 'Sample face'], ['Enrolled', dateTime(t.at)],
        ['Template', h('span', { class: 'k-muted' }, `Placeholder for a ${t.dims}-number face embedding (simulated)`)]]) : h('p', { class: 'k-muted' }, 'No face template yet. The student will be refused at the template step of exam check-in until enrolled, or admitted after a manual ID check.') }) : null,
    card({ title: 'Exam attendance history', body: dataTable({
      id: `student-hist-${st.id}`, caption: `Exam attendance history of ${fullName(st)}`, rows: studentHistory(state, st.id, now), pageSize: 6,
      sort: { key: 'when', dir: 'desc' },
      columns: [
        { key: 'when', label: 'Date', sort: r => r.session.start, render: r => date(r.session.start) },
        { key: 'course', label: 'Exam', primary: true, render: r => h('a', { href: `#/exams/${r.session.id}` }, `${r.session.course} · ${courseName(state, r.session.course)} (${r.session.type})`) },
        { key: 'seat', label: 'Seat', render: r => r.session.seats?.[st.id] || '—' },
        { key: 'in', label: 'Check-in', render: r => r.record ? time(r.record.time) : '—' },
        { key: 'method', label: 'Method', hideSm: true, render: r => r.record ? (r.record.method === 'MANUAL_ID' ? 'Manual ID check' : label(r.record.method)) : '—' },
        { key: 'status', label: 'Status', render: r => statusBadge(r.status) },
        { key: 'sess', label: 'Session', hideSm: true, render: r => statusBadge(sessionStatus(r.session, now)) }
      ],
      empty: { title: 'No exams yet', text: 'This student is not on any exam roster.' }
    }) })
  );
}
