// Today (attendance office: every class today and its register) and My classes (lecturer: today + weekly timetable).
import { h } from '../../kit/dom.js';
import { pageHeader, statCards, card, button, linkButton, emptyState } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { date, time, num } from '../../kit/format.js';
import {
  meetingsOn, findSection, findUser, sectionCode, meetingTitle, registerState, rosterOf, markSummary, registersNotTaken,
  sectionsOfLecturer, termWeek, DAYS, DAY_SHORT, hmToMin, findCourse, checkinOpen, addDays, dayStart, isHoliday
} from '../rules.js';
import { frag, registerBadge, statLink, feed, feedItem } from './common.js';
import { checkinDialog } from './register.js';

const view = { offset: 0 };
const recorded = (st, m) => { if (!m.takenAt) return null; const s = markSummary(st, Object.fromEntries(rosterOf(st, m).map(id => [id, m.marks[id] || {}]))); return s; };

/** Weekly timetable as one list per weekday (wraps on small screens). */
export function timetable(state, sections, { link = true } = {}) {
  return h('div', { class: 'ec-tt' }, [1, 2, 3, 4, 5, 6].map(d => {
    const items = sections.flatMap(sec => sec.slots.filter(s => s.day === d).map(s => ({ sec, s }))).sort((a, b) => hmToMin(a.s.start) - hmToMin(b.s.start));
    return h('section', { class: 'ec-tt-day', 'aria-label': DAYS[d] }, h('h3', null, DAYS[d]),
      items.length ? h('ul', null, items.map(({ sec, s }) => h('li', null, h('span', { class: 'k-mono' }, `${s.start}–${s.end}`),
        link ? h('a', { href: `#/courses/${sec.course}` }, sectionCode(sec)) : h('b', null, sectionCode(sec)), h('small', null, `${findCourse(state, sec.course)?.name} · ${s.room}`)))) : h('p', { class: 'k-muted' }, 'No classes'));
  }));
}

function meetingsTable(ctx, id, meetings, { showLecturer = true } = {}) {
  const st = ctx.state, now = Date.now();
  return dataTable({
    id, caption: 'Classes', rows: meetings.map(m => ({ m, sec: findSection(st, m.sectionId), state: registerState(st, m, now), sum: recorded(st, m) })), pageSize: 20,
    filters: [{ key: 'st', label: 'Registers', options: [['NOT_TAKEN', 'Not taken'], ['OPEN', 'Open now'], ['TAKEN', 'Taken'], ['UPCOMING', 'Upcoming']], test: (r, v) => r.state === v }],
    sort: { key: 'when', dir: 'asc' },
    columns: [
      { key: 'when', label: 'Time', sort: r => r.m.start, render: r => `${time(r.m.start)}–${time(r.m.end)}` },
      { key: 'sec', label: 'Class', primary: true, render: r => h('a', { href: `#/registers/${r.m.id}` }, meetingTitle(st, r.m)) },
      { key: 'room', label: 'Room', render: r => r.m.room },
      showLecturer ? { key: 'lec', label: 'Lecturer', hideSm: true, render: r => findUser(st, r.sec.lecturerId)?.name } : null,
      { key: 'sum', label: 'Present / held', align: 'right', render: r => r.sum ? `${r.sum.present + r.sum.late} / ${r.sum.total - r.sum.excused}` : (checkinOpen(r.m, now) ? `${Object.values(r.m.marks).filter(k => k.src === 'SELF').length} self check-ins` : '—') },
      { key: 'state', label: 'Register', sort: r => r.state, render: r => registerBadge(r.state) }
    ].filter(Boolean),
    actions: r => [linkButton(['OPEN', 'NOT_TAKEN'].includes(r.state) ? 'Take register' : 'Open', `#/registers/${r.m.id}`, ['OPEN', 'NOT_TAKEN'].includes(r.state) ? 'primary' : 'ghost', 'xs')],
    empty: { title: 'No classes on this day', text: 'Nothing is timetabled, or it is a holiday.' }
  });
}

export function todayPage(ctx) {
  const st = ctx.state, now = Date.now();
  const day = addDays(dayStart(now), view.offset);
  const list = meetingsOn(st, day);
  const states = list.map(m => registerState(st, m, now));
  const c = k => states.filter(x => x === k).length;
  const backlog = registersNotTaken(st, now);
  const wk = termWeek(st.settings, day);
  const holiday = isHoliday(st.settings, day) ? st.settings.holidays.find(x => dayStart(x.date) === day) : null;
  const shift = n => { view.offset += n; ctx.rerender(); };
  return frag(
    pageHeader({ title: view.offset === 0 ? 'Today' : DAYS[new Date(day).getDay()], subtitle: `${DAYS[new Date(day).getDay()]} ${date(day)} · ${st.settings.termName}, week ${wk.week} of ${wk.weeks}`,
      actions: [button('← Previous day', () => shift(-1), 'ghost', { size: 'sm' }), view.offset ? button('Today', () => { view.offset = 0; ctx.rerender(); }, 'ghost', { size: 'sm' }) : null, button('Next day →', () => shift(1), 'ghost', { size: 'sm' })].filter(Boolean) }),
    holiday ? h('p', { class: 'k-callout' }, `Holiday: ${holiday.name}. No classes are generated for this day.`) : null,
    statCards([
      { label: 'Classes', value: num(list.length), hint: `${c('CANCELLED')} cancelled` },
      { label: 'Registers taken', value: num(c('TAKEN') + c('LOCKED')), tone: 'ok' },
      { label: 'Open now', value: num(c('OPEN')), tone: c('OPEN') ? 'info' : '' },
      { label: 'Not taken (this day)', value: num(c('NOT_TAKEN')), tone: c('NOT_TAKEN') ? 'bad' : 'ok' },
      statLink('Not taken (term)', backlog.length, '#/registers', backlog.length ? 'bad' : 'ok', 'All past classes without a register')
    ]),
    card({ title: 'Classes and registers', body: meetingsTable(ctx, 'today-all', list) }),
    card({ title: 'Oldest registers not taken', actions: [linkButton('All registers', '#/registers', 'ghost', 'sm')],
      body: feed(backlog.sort((a, b) => a.start - b.start).slice(0, 8).map(m => feedItem(date(m.start), h('a', { href: `#/registers/${m.id}` }, meetingTitle(st, m)), ` · ${findUser(st, findSection(st, m.sectionId).lecturerId)?.name}`)), 'Every past class has a register.') })
  );
}

export function classesPage(ctx) {
  const st = ctx.state, now = Date.now();
  const secs = sectionsOfLecturer(st, ctx.user.id);
  const ids = secs.map(s => s.id);
  const today = meetingsOn(st, now).filter(m => ids.includes(m.sectionId));
  const backlog = registersNotTaken(st, now, ids);
  const wk = termWeek(st.settings, now);
  return frag(
    pageHeader({ title: 'My classes', subtitle: `${date(now)} · ${st.settings.termName}, week ${wk.week} of ${wk.weeks} · ${secs.length} sections`, actions: [linkButton('All registers', '#/registers', 'ghost')] }),
    today.length ? h('div', { class: 'ec-sessions' }, today.map(m => {
      const s = registerState(st, m, now), sum = recorded(st, m);
      return card({ title: `${time(m.start)}–${time(m.end)} · ${sectionCode(findSection(st, m.sectionId))}`, subtitle: `${findCourse(st, findSection(st, m.sectionId).course)?.name} · ${m.room} · ${rosterOf(st, m).length} students`, actions: [registerBadge(s)],
        body: h('div', null,
          sum ? h('p', { class: 'ec-big' }, h('b', null, String(sum.present + sum.late)), ` of ${sum.total - sum.excused} present`, sum.absent ? ` · ${sum.absent} absent` : '') : h('p', { class: 'k-muted' }, s === 'UPCOMING' ? `Register opens at ${time(m.start - 15 * 6e4)}.` : s === 'CANCELLED' ? 'Cancelled.' : 'Register not taken yet.'),
          h('div', { class: 'ec-row' },
            ['OPEN', 'NOT_TAKEN'].includes(s) ? linkButton('Take register', `#/registers/${m.id}`, 'primary', 'sm') : linkButton('Open register', `#/registers/${m.id}`, 'ghost', 'sm'),
            s === 'OPEN' ? button(checkinOpen(m, now) ? 'Show check-in code' : 'Open self check-in', () => checkinDialog(ctx, m.id), 'ghost', { size: 'sm' }) : null)) });
    })) : card({ body: emptyState({ title: 'No classes today', text: 'Your weekly timetable is below.' }) }),
    backlog.length ? card({ title: `Registers not taken (${backlog.length})`, subtitle: 'Past classes with no register. Take them now; they lock after the lock period.', body: feed(backlog.sort((a, b) => b.start - a.start).map(m => feedItem(DAY_SHORT[new Date(m.start).getDay()] + ' ' + date(m.start), h('a', { href: `#/registers/${m.id}` }, meetingTitle(st, m)), ` · ${time(m.start)}`))) }) : null,
    card({ title: 'Weekly timetable', body: timetable(st, secs) })
  );
}
