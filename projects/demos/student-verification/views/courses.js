// Courses & timetable: course list with sections, weekly timetable; course page with section slots (add/remove,
// clash-checked), lecturer per section, student standings and the meetings of each section.
import { h } from '../../kit/dom.js';
import { formDialog, confirmDialog, toast } from '../../kit/ui.js';
import { pageHeader, statCards, card, button, linkButton, badge } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { date, num, time } from '../../kit/format.js';
import {
  findCourse, sectionsOfCourse, sectionCode, findUser, slotText, DAYS, ROOMS, saveSlot, removeSlot, setSectionLecturer, meetingsOfSection, registerState,
  standing, findStudent, fullName, projectionText, termWeek, registersNotTaken
} from '../rules.js';
import { frag, commit, asForm, notFound, meter, standingBadge, registerBadge } from './common.js';
import { timetable } from './today.js';

const view = { section: null };

export function coursesPage(ctx) {
  const st = ctx.state, now = Date.now();
  const rows = st.courses.map(c => ({ c, secs: sectionsOfCourse(st, c.code) }));
  const wk = termWeek(st.settings, now);
  return frag(
    pageHeader({ title: 'Courses & timetable', subtitle: `${st.settings.termName}, week ${wk.week} of ${wk.weeks}. Classes are generated from each section's weekly slots, skipping holidays (Settings → Term & holidays).` }),
    statCards([
      { label: 'Courses', value: num(st.courses.length) },
      { label: 'Sections', value: num(st.sections.length) },
      { label: 'Classes this term', value: num(st.meetings.filter(m => !m.cancelled).length) },
      { label: 'Registers not taken', value: h('a', { href: '#/registers', class: 'ec-stat-link' }, String(registersNotTaken(st, now).length)), tone: 'warn' }
    ]),
    card({ title: 'Courses', body: dataTable({
      id: 'courses', caption: 'Courses', rows, pageSize: 20,
      search: { placeholder: 'Search course', fields: [r => r.c.code, r => r.c.name] },
      filters: [{ key: 'prog', label: 'Programmes', options: st.programmes.map(p => [p.code, p.name]), test: (r, v) => r.c.programme === v }],
      columns: [
        { key: 'code', label: 'Course', primary: true, sort: r => r.c.code, render: r => h('a', { href: `#/courses/${r.c.code}` }, `${r.c.code} · ${r.c.name}`) },
        { key: 'prog', label: 'Programme', render: r => r.c.programme },
        { key: 'secs', label: 'Sections', render: r => r.secs.map(s => `${s.code} (${findUser(st, s.lecturerId)?.name})`).join(', ') },
        { key: 'slots', label: 'Weekly slots', hideSm: true, render: r => r.secs[0] ? r.secs[0].slots.map(slotText).join('; ') : '—' },
        { key: 'stu', label: 'Students', align: 'right', render: r => num(r.secs.reduce((a, s) => a + s.studentIds.length, 0)) }
      ],
      actions: r => [linkButton('Open', `#/courses/${r.c.code}`, 'ghost', 'xs')]
    }) }),
    card({ title: 'Weekly timetable', body: timetable(st, st.sections) })
  );
}

async function slotDialog(ctx, sec, idx = null) {
  const s = idx != null ? sec.slots[idx] : { day: 1, start: '08:30', end: '10:30', room: ROOMS[0] };
  const v = await formDialog({ title: `${idx != null ? 'Edit' : 'Add'} weekly slot · ${sectionCode(sec)}`, submitLabel: 'Save slot',
    intro: h('p', { class: 'k-muted' }, 'Checked against the room, the lecturer and the students\' other sections. Future classes are regenerated; past registers are kept.'),
    fields: [
      { name: 'day', label: 'Day', type: 'select', value: String(s.day), options: [1, 2, 3, 4, 5, 6].map(d => [String(d), DAYS[d]]), width: 'half' },
      { name: 'room', label: 'Room', type: 'select', value: s.room, options: ROOMS, width: 'half' },
      { name: 'start', label: 'Start', type: 'time', required: true, value: s.start, width: 'half' },
      { name: 'end', label: 'End', type: 'time', required: true, value: s.end, width: 'half' }
    ],
    onSubmit: values => asForm(commit(ctx.store, x => saveSlot(x, { sectionId: sec.id, values, editIdx: idx, user: ctx.user, now: Date.now() })))
  });
  if (v) toast('Timetable saved; future classes regenerated.');
}
async function lecturerDialog(ctx, sec) {
  const v = await formDialog({ title: `Lecturer · ${sectionCode(sec)}`, submitLabel: 'Assign',
    fields: [{ name: 'lecturerId', label: 'Lecturer', type: 'select', value: String(sec.lecturerId), options: ctx.state.users.filter(u => u.role === 'LECTURER').map(u => [String(u.id), u.name]) }],
    onSubmit: values => asForm(commit(ctx.store, x => setSectionLecturer(x, { sectionId: sec.id, lecturerId: Number(values.lecturerId), user: ctx.user, now: Date.now() })))
  });
  if (v) toast('Lecturer assigned.');
}

export function courseDetail(ctx) {
  const st = ctx.state, now = Date.now(), admin = ctx.user.role === 'ADMINISTRATOR';
  const c = findCourse(st, ctx.params.code);
  const crumbs = admin ? [{ label: 'Courses & timetable', href: '#/courses' }, { label: c ? c.code : 'Not found' }] : [{ label: 'My classes', href: '#/classes' }, { label: c ? c.code : 'Not found' }];
  let secs = c ? sectionsOfCourse(st, c.code) : [];
  if (!admin) secs = secs.filter(s => s.lecturerId === ctx.user.id);
  if (!c || !secs.length) return frag(pageHeader({ title: 'Course not found', crumbs }), notFound('Course', admin ? '#/courses' : '#/classes', 'Back'));
  if (!secs.some(s => s.id === view.section)) view.section = secs[0].id;
  const sec = secs.find(s => s.id === view.section);
  const standings = sec.studentIds.map(id => ({ s: findStudent(st, id), sd: standing(st, id, c.code, now) })).filter(r => r.s);
  const meetings = meetingsOfSection(st, sec.id).filter(m => m.start < now + 7 * 864e5);
  const cnt = k => standings.filter(r => r.sd.status === k).length;
  return frag(
    pageHeader({ title: `${c.code} · ${c.name}`, subtitle: `${st.programmes.find(p => p.code === c.programme)?.name} · ${c.credits} credits · ${secs.length} section${secs.length === 1 ? '' : 's'}`, crumbs }),
    secs.length > 1 ? h('div', { class: 'ec-seg', role: 'group', 'aria-label': 'Section' }, secs.map(s => h('button', { type: 'button', class: 'k-btn sm ' + (s.id === sec.id ? 'primary' : 'ghost'), 'aria-pressed': String(s.id === sec.id), onclick: () => { view.section = s.id; ctx.rerender(); } }, `Section ${s.code}`))) : null,
    statCards([
      { label: 'Students', value: num(standings.length) },
      { label: 'OK', value: num(cnt('OK')), tone: 'ok' },
      { label: 'At risk', value: num(cnt('AT_RISK')), tone: cnt('AT_RISK') ? 'warn' : '' },
      { label: 'Barred', value: num(cnt('BARRED')), tone: cnt('BARRED') ? 'bad' : '' }
    ]),
    h('div', { class: 'k-grid two' },
      card({ title: `Section ${sectionCode(sec)}`, actions: admin ? [button('Change lecturer', () => lecturerDialog(ctx, sec), 'ghost', { size: 'sm' }), button('Add slot', () => slotDialog(ctx, sec), 'primary', { size: 'sm' })] : null,
        body: h('div', null, h('p', null, 'Lecturer: ', h('b', null, findUser(st, sec.lecturerId)?.name)),
          h('ul', { class: 'ec-slots' }, sec.slots.map((s, i) => h('li', null, h('span', null, slotText(s)), admin ? h('span', { class: 'ec-row' },
            button('Edit', () => slotDialog(ctx, sec, i), 'ghost', { size: 'xs', aria: `Edit slot ${slotText(s)}` }),
            button('Remove', async () => { if (await confirmDialog({ title: 'Remove weekly slot?', message: `${slotText(s)}. Future classes in this slot are removed; past registers are kept.`, confirmLabel: 'Remove', danger: true })) { const r = commit(ctx.store, x => removeSlot(x, { sectionId: sec.id, idx: i, user: ctx.user, now: Date.now() })); r.ok ? toast('Slot removed.') : toast(r.error, 'error'); } }, 'ghost', { size: 'xs', aria: `Remove slot ${slotText(s)}` })) : null)))) }),
      card({ title: 'Classes', subtitle: 'Past classes and the coming week.', body: dataTable({
        id: `course-meet-${sec.id}`, caption: 'Classes', rows: meetings, pageSize: 6, sort: { key: 'when', dir: 'desc' },
        columns: [
          { key: 'when', label: 'Class', sort: m => m.start, render: m => h('a', { href: `#/registers/${m.id}` }, `${date(m.start)} ${time(m.start)}`) },
          { key: 'room', label: 'Room', render: m => m.room },
          { key: 'st', label: 'Register', render: m => registerBadge(registerState(st, m, now)) }
        ] }) })),
    card({ title: 'Student standings', subtitle: `Minimum ${st.settings.minAttendancePct}% to sit the ${c.code} exam.`, body: dataTable({
      id: `course-stand-${sec.id}`, caption: 'Student standings', rows: standings, pageSize: 12,
      search: { placeholder: 'Search name or student ID', fields: [r => fullName(r.s), r => r.s.studentNo] },
      filters: [{ key: 'st', label: 'Standing', options: [['BARRED', 'Barred'], ['AT_RISK', 'At risk'], ['OK', 'OK']], test: (r, v) => r.sd.status === v }],
      sort: { key: 'pct', dir: 'asc' },
      columns: [
        { key: 'name', label: 'Student', primary: true, sort: r => fullName(r.s), render: r => h('a', { href: `#/students/${r.s.id}` }, fullName(r.s)) },
        { key: 'att', label: 'Attended / held', align: 'right', render: r => `${r.sd.attended} / ${r.sd.held}` },
        { key: 'exc', label: 'Excused', align: 'right', hideSm: true, render: r => num(r.sd.excused) },
        { key: 'pct', label: 'Rate', sort: r => r.sd.pct ?? 2, render: r => meter(r.sd.pct, r.sd.min, { compact: true }) },
        { key: 'st', label: 'Standing', render: r => standingBadge(r.sd.status) },
        { key: 'proj', label: 'Projection', hideSm: true, render: r => h('small', null, projectionText(r.sd)) },
        { key: 'status', label: 'Status', hideSm: true, render: r => r.s.status === 'ACTIVE' ? '' : badge(r.s.status.toLowerCase(), 'bad') }
      ]
    }) })
  );
}
