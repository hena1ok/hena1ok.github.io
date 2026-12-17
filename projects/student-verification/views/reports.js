// Reports: class attendance analytics (rate by course and week, weekday strip, chronic absence, register compliance,
// excuse turnaround) with a period filter, and exam attendance by session, student and course. CSV for every table.
// Lecturers see their own courses only.
import { h } from '../../kit/dom.js';
import { pageHeader, card, button, statCards } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { num, date, pct } from '../../kit/format.js';
import {
  sessionReport, studentReport, courseReport, sessionReportCsv, studentReportCsv, courseReportCsv, csvFilename, sessionRef, fullName, sectionsOfLecturer, coursesOfLecturer,
  PERIODS, periodStart, rateByCourse, rateByWeek, rateByWeekday, chronicAbsence, registerCompliance, excuseTurnaround, rateByCourseCsv, rateByWeekCsv, rateByWeekdayCsv,
  chronicCsv, complianceCsv, turnaroundCsv, reviewQueue, studentsOfLecturer
} from '../rules.js';
import { frag, statusBadge, sessionTitle, sessionWhen, rateBar, segmented, downloadCsv, courseName, barChart, heatStrip, fieldBox } from './common.js';

const view = { tab: 'classes', period: 'term' };
export const coursesFor = (state, user) => user.role === 'LECTURER' ? coursesOfLecturer(state, user.id) : null;

export function reportsPage(ctx) {
  const now = Date.now(), st = ctx.state, admin = ctx.user.role === 'ADMINISTRATOR';
  const courses = coursesFor(st, ctx.user);
  const courseOpts = st.courses.filter(c => !courses || courses.includes(c.code)).map(c => [c.code, `${c.code} · ${c.name}`]);
  const tabs = segmented({ label: 'Report', current: view.tab, onChange: k => { view.tab = k; ctx.rerender(); },
    items: [['classes', 'Class attendance'], ['compliance', 'Registers & excuses'], ['sessions', 'Exams by session'], ['students', 'Exams by student'], ['courses', 'Exams by course']] });
  const exportBtn = (fn) => button('Export CSV', fn, 'ghost', { size: 'sm' });
  let body;

  if (view.tab === 'classes' || view.tab === 'compliance') body = classReports(ctx, courses, exportBtn);
  else if (view.tab === 'sessions') {
    const rows = sessionReport(st, now, { courses });
    body = card({ title: 'Attendance by session', subtitle: 'Sessions that have started. Rate = present + late, divided by the roster less excused students.', body: dataTable({
      id: 'rep-sessions', caption: 'Attendance by session', rows,
      toolbar: exportBtn(() => downloadCsv(csvFilename('report-sessions', Date.now()), sessionReportCsv(ctx.state, rows))),
      search: { placeholder: 'Search course or hall', fields: [r => r.session.course, r => courseName(st, r.session.course), r => r.session.hall, r => sessionRef(r.session)] },
      filters: [{ key: 'course', label: 'Courses', options: courseOpts, test: (r, v) => r.session.course === v },
        { key: 'status', label: 'Statuses', options: [['IN_PROGRESS', 'In progress'], ['COMPLETED', 'Completed']], test: (r, v) => r.status === v }],
      sort: { key: 'when', dir: 'desc' },
      columns: [
        { key: 'course', label: 'Exam', primary: true, sort: r => r.session.course, render: r => h('a', { href: `#/exams/${r.session.id}` }, `${sessionTitle(st, r.session)} (${r.session.type})`) },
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
    pageHeader({ title: 'Reports', subtitle: courses ? `Attendance for your ${courses.length} courses. Read-only.` : 'Class attendance from the registers, and exam attendance from check-in. Export any table as CSV.' }),
    h('div', { class: 'ec-tabs' }, tabs),
    body
  );
}

function classReports(ctx, courses, exportBtn) {
  const st = ctx.state, now = Date.now(), lec = ctx.user.role === 'LECTURER';
  const from = periodStart(st, view.period, now);
  const scope = { courses, sections: lec ? sectionsOfLecturer(st, ctx.user.id).map(x => x.id) : null, from, now };
  const periodSel = h('select', { class: 'k-input', onchange: e => { view.period = e.target.value; ctx.rerender(); } }, Object.entries(PERIODS).map(([k, v]) => h('option', { value: k, selected: k === view.period }, v)));
  const filterBar = h('div', { class: 'ec-picker' }, fieldBox('Period', periodSel, `${st.settings.termName}: from ${date(from)} to today`));
  const min = st.settings.minAttendancePct;
  if (view.tab === 'classes') {
    const byCourse = rateByCourse(st, scope), byWeek = rateByWeek(st, scope), byDay = rateByWeekday(st, scope);
    const chronic = chronicAbsence(st, scope, { studentIds: lec ? studentsOfLecturer(st, ctx.user.id) : null });
    const tot = byCourse.reduce((a, r) => ({ att: a.att + r.attended, held: a.held + r.held }), { att: 0, held: 0 });
    const worstDay = byDay.filter(d => d.rate != null).sort((a, b) => a.rate - b.rate)[0];
    return frag(filterBar,
      statCards([
        { label: 'Attendance rate', value: tot.held ? pct(tot.att / tot.held) : '—', hint: `${num(tot.att)} of ${num(tot.held)} student-classes`, tone: tot.held && tot.att / tot.held * 100 < min ? 'bad' : 'ok' },
        { label: 'Chronically absent', value: num(chronic.length), hint: `Below ${st.settings.tier2Pct}% in this period`, tone: chronic.length ? 'warn' : 'ok' },
        { label: 'Lowest weekday', value: worstDay ? worstDay.name : '—', hint: worstDay ? pct(worstDay.rate) : null }
      ]),
      h('div', { class: 'k-grid two' },
        card({ title: 'Rate by course', subtitle: `Line marks the ${min}% minimum. Excused absences are left out.`, actions: [exportBtn(() => downloadCsv(csvFilename('rate_by_course', Date.now()), rateByCourseCsv(byCourse)))],
          body: barChart(byCourse.map(r => ({ label: `${r.course.code}`, value: r.rate, text: r.rate == null ? 'No data' : `${pct(r.rate)} · ${r.attended}/${r.held}`, href: `#/courses/${r.course.code}` })), { min, caption: 'Attendance rate by course' }) }),
        card({ title: 'Rate by week', subtitle: 'Term weeks in the period.', actions: [exportBtn(() => downloadCsv(csvFilename('rate_by_week', Date.now()), rateByWeekCsv(byWeek)))],
          body: barChart(byWeek.map(r => ({ label: `Week ${r.week}`, value: r.rate, text: r.rate == null ? 'No classes' : `${pct(r.rate)} · ${r.held} marks` })), { min, caption: 'Attendance rate by week' }) })),
      card({ title: 'By weekday', subtitle: 'Darker cells mean lower attendance; the rate is written in each cell.', actions: [exportBtn(() => downloadCsv(csvFilename('rate_by_weekday', Date.now()), rateByWeekdayCsv(byDay)))], body: heatStrip(byDay) }),
      card({ title: 'Chronic absence', subtitle: `Students attending less than ${st.settings.tier2Pct}% of their classes in this period.`, body: dataTable({
        id: 'rep-chronic', caption: 'Chronic absence', rows: chronic, pageSize: 10,
        toolbar: exportBtn(() => downloadCsv(csvFilename('chronic_absence', Date.now()), chronicCsv(chronic))),
        search: { placeholder: 'Search name or student ID', fields: [r => fullName(r.student), r => r.student.studentNo] },
        sort: { key: 'rate', dir: 'asc' },
        columns: [
          { key: 'name', label: 'Student', primary: true, sort: r => fullName(r.student), render: r => h('a', { href: `#/students/${r.student.id}` }, fullName(r.student)) },
          { key: 'no', label: 'Student ID', render: r => h('span', { class: 'k-mono' }, r.student.studentNo) },
          { key: 'held', label: 'Attended / held', align: 'right', render: r => `${r.attended} / ${r.held}` },
          { key: 'absent', label: 'Unexcused', align: 'right', sort: true },
          { key: 'rate', label: 'Rate', sort: r => r.rate, render: r => rateBar(r.rate, min) }
        ],
        empty: { title: 'No chronic absence', text: 'Every student is above the line in this period.' }
      }) }));
  }
  const comp = registerCompliance(st, { from, now, lecturers: lec ? [ctx.user.id] : null });
  const turn = excuseTurnaround(st, now, { excuses: lec ? reviewQueue(st, ctx.user) : null });
  return frag(filterBar,
    card({ title: 'Register compliance', subtitle: 'Classes that have ended: registers taken, taken within 24 hours of the class, and not taken.', body: dataTable({
      id: 'rep-compliance', caption: 'Register compliance by lecturer', rows: comp, pageSize: 10,
      toolbar: exportBtn(() => downloadCsv(csvFilename('register_compliance', Date.now()), complianceCsv(comp))),
      sort: { key: 'rate', dir: 'asc' },
      columns: [
        { key: 'name', label: 'Lecturer', primary: true, render: r => r.lecturer?.name || '—' },
        { key: 'due', label: 'Due', align: 'right', sort: true },
        { key: 'taken', label: 'Taken', align: 'right', sort: true },
        { key: 'onTime', label: 'Within 24 h', align: 'right', hideSm: true, sort: true },
        { key: 'notTaken', label: 'Not taken', align: 'right', sort: true },
        { key: 'oldest', label: 'Oldest missing', hideSm: true, render: r => r.oldest ? date(r.oldest) : '—' },
        { key: 'rate', label: 'Compliance', sort: r => r.rate ?? 2, render: r => rateBar(r.rate) }
      ],
      empty: { title: 'No registers due', text: 'No classes have ended in this period.' }
    }) }),
    card({ title: 'Excuse turnaround', subtitle: 'Time from submission to decision, by reason. All requests this term.', body: dataTable({
      id: 'rep-turnaround', caption: 'Excuse turnaround', rows: turn, pageSize: 10,
      toolbar: exportBtn(() => downloadCsv(csvFilename('excuse_turnaround', Date.now()), turnaroundCsv(turn))),
      columns: [
        { key: 'label', label: 'Reason', primary: true },
        { key: 'total', label: 'Requests', align: 'right' },
        { key: 'decided', label: 'Decided', align: 'right' },
        { key: 'approved', label: 'Approved', align: 'right' },
        { key: 'open', label: 'Open', align: 'right' },
        { key: 'avg', label: 'Average to decision', align: 'right', render: r => r.avgHours == null ? '—' : r.avgHours < 48 ? `${r.avgHours} h` : `${(r.avgHours / 24).toFixed(1)} days` },
        { key: 'oldest', label: 'Oldest open', align: 'right', render: r => r.oldestOpenDays == null ? '—' : `${r.oldestOpenDays} days` }
      ]
    }) }));
}
