// Seat plans: allocate seats for an exam (rows x columns of the hall, spare seats, alternate spacing),
// show the hall grid, and print the seat plan and the door list.
import { h } from '../../kit/dom.js';
import { formDialog, toast } from '../../kit/ui.js';
import { pageHeader, card, button, emptyState, linkButton } from '../../kit/shell.js';
import { dateTime, label } from '../../kit/format.js';
import {
  HALL_LAYOUTS, SEAT_ORDERS, seatLabel, usableSeats, allocateSeats, unseated, doorList, doorListCsv, findSession, findStudent, fullName, sessionStatus, sessionRef, csvFilename
} from '../rules.js';
import { frag, commit, asForm, downloadCsv, printPreview, fieldBox, picked, sessionTitle, sessionWhen, statusBadge } from './common.js';

export async function allocateDialog(ctx, s) {
  const layout = HALL_LAYOUTS[s.hall], plan = s.seatPlan || {};
  let res = null;
  const v = await formDialog({ title: `Allocate seats · ${sessionRef(s)}`, submitLabel: 'Allocate seats',
    intro: h('p', { class: 'k-muted' }, `${s.hall}: ${layout.rows} rows × ${layout.cols} seats (${layout.rows * layout.cols} seats). ${s.roster.length} students on the roster. Re-allocating replaces the current plan.`),
    fields: [
      { name: 'spacing', label: 'Spacing', type: 'select', value: plan.spacing || 'alternate', options: [['alternate', `Every other seat (${usableSeats(layout, 'alternate').length} usable)`], ['none', `Every seat (${usableSeats(layout).length} usable)`]], width: 'half' },
      { name: 'spare', label: 'Spare seats kept free at the back', type: 'number', value: plan.spare ?? 2, min: 0, max: 20, width: 'half', hint: 'For late moves, e.g. a broken desk.' },
      { name: 'order', label: 'Order', type: 'select', value: plan.order || 'name', options: Object.entries(SEAT_ORDERS) }
    ],
    onSubmit: values => { const r = commit(ctx.store, x => allocateSeats(x, { sessionId: s.id, spacing: values.spacing, spare: Number(values.spare), order: values.order, user: ctx.user, now: Date.now() })); res = r; return asForm(r); } });
  if (v && res?.ok) toast(`${res.used} seats allocated in ${s.hall}.`);
}

/** The hall as a grid: seat label, and the student's surname when taken. Scrolls inside its own box on small screens. */
export function seatGrid(state, s, { compact = false } = {}) {
  const layout = HALL_LAYOUTS[s.hall];
  const bySeat = Object.fromEntries(Object.entries(s.seats || {}).map(([sid, seat]) => [seat, findStudent(state, Number(sid))]));
  const spares = new Set(s.seatPlan?.spares || []);
  const usable = new Set(usableSeats(layout, s.seatPlan?.spacing || 'none'));
  const rows = [];
  for (let r = 0; r < layout.rows; r++) {
    rows.push(h('tr', null, h('th', { scope: 'row' }, String.fromCharCode(65 + r)), Array.from({ length: layout.cols }, (_, c) => {
      const lab = seatLabel(r, c), st = bySeat[lab];
      const cls = st ? 'taken' : spares.has(lab) ? 'spare' : usable.has(lab) ? 'free' : 'gap';
      return h('td', { class: `ec-seat-${cls}`, title: st ? `${lab}: ${fullName(st)} (${st.studentNo})` : `${lab}: ${cls === 'spare' ? 'spare' : cls === 'gap' ? 'kept empty' : 'free'}` },
        h('span', { class: 'ec-seat-l' }, lab), compact ? null : h('span', { class: 'ec-seat-n' }, st ? st.last : cls === 'spare' ? 'spare' : ''));
    })));
  }
  return h('div', { class: 'ec-hall-wrap', tabindex: '0', role: 'region', 'aria-label': `Seat plan of ${s.hall}, front at the top` },
    h('p', { class: 'ec-hall-front', 'aria-hidden': 'true' }, 'Front · invigilator desk'),
    h('table', { class: 'ec-hall' }, h('caption', { class: 'sr-only' }, `Seat plan of ${s.hall}`), h('thead', null, h('tr', null, h('th', null, ''), Array.from({ length: layout.cols }, (_, c) => h('th', { scope: 'col' }, String(c + 1))))), h('tbody', null, rows)));
}

function planDoc(state, s) {
  return h('div', { class: 'ec-doc ec-doc-wide' }, h('h2', null, `Seat plan · ${sessionTitle(state, s)}`), h('p', null, `${sessionRef(s)} · ${s.type} · ${s.hall} · ${sessionWhen(s)}`),
    seatGrid(state, s), h('p', { class: 'ec-doc-foot' }, `Printed ${dateTime(Date.now())} from ExamCheck (sample data). Front of the hall at the top.`));
}
export function doorDoc(state, s) {
  const list = doorList(state, s);
  return h('div', { class: 'ec-doc' }, h('h2', null, `Door list · ${sessionTitle(state, s)}`), h('p', null, `${sessionRef(s)} · ${s.hall} · ${sessionWhen(s)} · ${list.length} students`),
    h('table', { class: 'ec-doc-table' }, h('thead', null, h('tr', null, ['Surname, first name', 'Student ID', 'Seat', 'Checked'].map(t => h('th', null, t)))),
      h('tbody', null, list.map(r => h('tr', null, h('td', null, `${r.student.last}, ${r.student.first}`), h('td', null, r.student.studentNo), h('td', null, r.seat || 'Free seating'), h('td', null, '☐'))))),
    h('p', { class: 'ec-doc-foot' }, `Printed ${dateTime(Date.now())} from ExamCheck (sample data).`));
}

/** Seat plan card for an exam session (used on the exam page and on the Seat plans page). */
export function seatPlanCard(ctx, s) {
  const st = ctx.state, now = Date.now();
  const status = sessionStatus(s, now);
  const canPlan = status === 'SCHEDULED' && (ctx.user.role === 'ADMINISTRATOR' || (ctx.user.role === 'INVIGILATOR' && s.invigilatorId === ctx.user.id));
  const seated = Object.keys(s.seats || {}).length, missing = unseated(s);
  const actions = [];
  if (canPlan) actions.push(button(seated ? 'Re-allocate' : 'Allocate seats', () => allocateDialog(ctx, s), seated ? 'ghost' : 'primary', { size: 'sm' }));
  if (seated) actions.push(button('Print seat plan', () => printPreview('Print seat plan', planDoc(ctx.state, s)), 'ghost', { size: 'sm' }));
  actions.push(button('Print door list', () => printPreview('Print door list', doorDoc(ctx.state, s)), 'ghost', { size: 'sm' }), button('Door list CSV', () => downloadCsv(csvFilename(`door_list_${s.course}`, Date.now()), doorListCsv(ctx.state, s)), 'ghost', { size: 'sm' }));
  const plan = s.seatPlan;
  return card({ title: 'Seat plan', subtitle: plan ? `${seated} seated · ${plan.spacing === 'alternate' ? 'every other seat' : 'every seat'} · ${plan.spare} spare · ${SEAT_ORDERS[plan.order]} · allocated ${dateTime(plan.at)}` : 'No seats allocated: students sit anywhere.', actions,
    body: h('div', null,
      missing.length && seated ? h('p', { class: 'k-callout warn' }, `${missing.length} student${missing.length === 1 ? '' : 's'} on the roster ha${missing.length === 1 ? 's' : 've'} no seat (added after allocation). ${canPlan ? 'Re-allocate to seat them.' : 'Use a spare seat.'}`) : null,
      status !== 'SCHEDULED' && !s.cancelled ? h('p', { class: 'k-hint' }, 'Seats are fixed once the exam starts.') : null,
      seated ? seatGrid(st, s) : emptyState({ title: 'No seat plan', text: canPlan ? `Allocate seats in ${s.hall} from the roster.` : 'Seats can be allocated until the exam starts.' })) });
}

export function seatsPage(ctx) {
  const st = ctx.state, now = Date.now(), inv = ctx.user.role === 'INVIGILATOR';
  const list = st.sessions.filter(s => !s.cancelled && s.end > now - 864e5 && (!inv || s.invigilatorId === ctx.user.id)).sort((a, b) => a.start - b.start);
  if (!list.length) return frag(pageHeader({ title: 'Seat plans' }), emptyState({ title: 'No exams to plan', text: 'Exams you invigilate appear here until a day after they finish.', action: linkButton('Go to dashboard', '#/', 'primary') }));
  if (!list.some(s => s.id === picked.seats)) picked.seats = (list.find(s => sessionStatus(s, now) === 'SCHEDULED') || list[0]).id;
  const s = findSession(st, picked.seats);
  const sel = h('select', { class: 'k-input', onchange: e => { picked.seats = Number(e.target.value); ctx.rerender(); } },
    list.map(x => h('option', { value: x.id, selected: x.id === s.id }, `${x.course} · ${x.hall} · ${dateTime(x.start)} (${label(sessionStatus(x, now)).toLowerCase()})`)));
  return frag(
    pageHeader({ title: 'Seat plans', subtitle: `${sessionTitle(st, s)} · ${s.hall} · ${sessionWhen(s)}`, actions: [linkButton('Exam details', `#/exams/${s.id}`, 'ghost')] }),
    h('div', { class: 'ec-picker' }, fieldBox("Exam session", sel, `${s.roster.length} on the roster`), statusBadge(sessionStatus(s, now))),
    seatPlanCard(ctx, s)
  );
}
