// Reports per session, per student and per course, with CSV export. Faculty see their own courses only.
import { h } from '../../kit/dom.js';
import { pageHeader, card, button } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { num } from '../../kit/format.js';
import { sessionReport, studentReport, courseReport, sessionReportCsv, studentReportCsv, courseReportCsv, csvFilename, sessionRef, fullName } from '../rules.js';
import { frag, statusBadge, sessionTitle, sessionWhen, rateBar, segmented, downloadCsv, courseName } from './common.js';

const view = { tab: 'sessions' };
export const coursesFor = (state, user) => user.role === 'FACULTY' ? state.courses.filter(c => c.facultyId === user.id).map(c => c.code) : null;

export function reportsPage(ctx) {
  const now = Date.now(), st = ctx.state, admin = ctx.user.role === 'ADMINISTRATOR';
  const courses = coursesFor(st, ctx.user);
  const courseOpts = st.courses.filter(c => !courses || courses.includes(c.code)).map(c => [c.code, `${c.code} · ${c.name}`]);
  const tabs = segmented({ label: 'Report', current: view.tab, onChange: k => { view.tab = k; ctx.rerender(); },
    items: [['sessions', 'By session'], ['students', 'By student'], ['courses', 'By course']] });
  const exportBtn = (fn) => button('Export CSV', fn, 'ghost', { size: 'sm' });
  let body;

  if (view.tab === 'sessions') {
    const rows = sessionReport(st, now, { courses });
    body = card({ title: 'Attendance by session', subtitle: 'Sessions that have started. Rate = present + late, divided by the roster less excused students.', body: dataTable({
      id: 'rep-sessions', caption: 'Attendance by session', rows,
      toolbar: exportBtn(() => downloadCsv(csvFilename('report-sessions', Date.now()), sessionReportCsv(ctx.state, rows))),
      search: { placeholder: 'Search course or hall', fields: [r => r.session.course, r => courseName(st, r.session.course), r => r.session.hall, r => sessionRef(r.session)] },
      filters: [{ key: 'course', label: 'Courses', options: courseOpts, test: (r, v) => r.session.course === v },
        { key: 'status', label: 'Statuses', options: [['IN_PROGRESS', 'In progress'], ['COMPLETED', 'Completed']], test: (r, v) => r.status === v }],
      sort: { key: 'when', dir: 'desc' },
      columns: [
        { key: 'course', label: 'Exam', primary: true, sort: r => r.session.course, render: r => h('a', { href: `#/sessions/${r.session.id}` }, `${sessionTitle(st, r.session)} (${r.session.type})`) },
        { key: 'when', label: 'Date', sort: r => r.session.start, render: r => sessionWhen(r.session) },
        { key: 'status', label: 'Status', hideSm: true, render: r => statusBadge(r.status) },
        { key: 'roster', label: 'Roster', align: 'right', sort: true },
        { key: 'present', label: 'Present', align: 'right', sort: true },
        { key: 'late', label: 'Late', align: 'right', sort: true },
        { key: 'absent', label: 'Absent', align: 'right', sort: true },
        { key: 'excused', label: 'Excused', align: 'right', hideSm: true, sort: true },
        { key: 'overrides', label: 'Overrides', align: 'right', hideSm: true, sort: true },
        { key: 'rate', label: 'Rate', sort: r => r.rate ?? -1, render: r => rateBar(r.rate) }
      ],
      empty: { title: 'No sessions yet', text: 'Figures appear once a session has started.' }
    }) });
  } else if (view.tab === 'students') {
    const rows = studentReport(st, now, { courses });
    body = card({ title: 'Attendance by student', subtitle: courses ? 'Completed sessions in your courses.' : 'Completed sessions across all courses. Below 75% is highlighted.', body: dataTable({
      id: 'rep-students', caption: 'Attendance by student', rows,
      toolbar: exportBtn(() => downloadCsv(csvFilename('report-students', Date.now()), studentReportCsv(rows))),
      search: { placeholder: 'Search name or student ID', fields: [r => r.student.studentNo, r => fullName(r.student)] },
      filters: [{ key: 'prog', label: 'Programmes', options: st.programmes.map(p => [p.code, p.name]), test: (r, v) => r.student.programme === v },
        { key: 'low', label: 'Rates', options: [['low', 'Below 75%'], ['ok', '75% or more']], test: (r, v) => r.rate != null && (v === 'low' ? r.rate < 0.75 : r.rate >= 0.75) }],
      sort: { key: 'rate', dir: 'asc' },
      columns: [
        { key: 'no', label: 'Student ID', sort: r => r.student.studentNo, render: r => admin ? h('a', { href: `#/students/${r.student.id}`, class: 'k-mono' }, r.student.studentNo) : h('span', { class: 'k-mono' }, r.student.studentNo) },
        { key: 'name', label: 'Name', primary: true, sort: r => fullName(r.student), render: r => fullName(r.student) },
        { key: 'prog', label: 'Programme', hideSm: true, render: r => r.student.programme },
        { key: 'status', label: 'Status', hideSm: true, render: r => r.student.status === 'ACTIVE' ? 'Active' : statusBadge(r.student.status) },
        { key: 'sessions', label: 'Exams', align: 'right', sort: true },
        { key: 'attended', label: 'Attended', align: 'right', sort: true },
        { key: 'late', label: 'Late', align: 'right', sort: true },
        { key: 'absent', label: 'Absent', align: 'right', sort: true },
        { key: 'rate', label: 'Rate', sort: r => r.rate ?? 2, render: r => rateBar(r.rate) }
      ],
      empty: { title: 'No completed exams', text: 'Student figures appear after the first completed session.' }
    }) });
  } else {
    const rows = courseReport(st, now, { courses });
    body = card({ title: 'Attendance by course', subtitle: 'Totals over completed sessions; upcoming sessions are counted separately.', body: dataTable({
      id: 'rep-courses', caption: 'Attendance by course', rows,
      toolbar: exportBtn(() => downloadCsv(csvFilename('report-courses', Date.now()), courseReportCsv(rows))),
      search: { placeholder: 'Search course', fields: [r => r.course.code, r => r.course.name] },
      filters: [{ key: 'prog', label: 'Programmes', options: st.programmes.map(p => [p.code, p.name]), test: (r, v) => r.course.programme === v }],
      sort: { key: 'code', dir: 'asc' },
      columns: [
        { key: 'code', label: 'Course', primary: true, sort: r => r.course.code, render: r => `${r.course.code} · ${r.course.name}` },
        { key: 'prog', label: 'Programme', hideSm: true, render: r => r.course.programme },
        { key: 'sessions', label: 'Completed', align: 'right', sort: true },
        { key: 'upcoming', label: 'Upcoming', align: 'right', sort: true },
        { key: 'roster', label: 'Roster places', align: 'right', hideSm: true, sort: true },
        { key: 'attended', label: 'Attended', align: 'right', sort: true },
        { key: 'overrides', label: 'Overrides', align: 'right', hideSm: true, sort: true },
        { key: 'lowStudents', label: 'Below 75%', align: 'right', sort: true, render: r => num(r.lowStudents) },
        { key: 'rate', label: 'Rate', sort: r => r.rate ?? -1, render: r => rateBar(r.rate) }
      ],
      empty: { title: 'No courses', text: courses ? 'No courses are assigned to you.' : 'No courses are set up.' }
    }) });
  }
  return frag(
    pageHeader({ title: 'Reports', subtitle: courses ? `Attendance for your ${courses.length} courses. Read-only.` : 'Attendance figures computed from the check-in records. Export any view as CSV.' }),
    h('div', { class: 'ec-tabs' }, tabs),
    body
  );
}
