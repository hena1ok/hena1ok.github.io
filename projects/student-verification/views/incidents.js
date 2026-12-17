// Exam incident log: late arrivals, early leavers, illness, suspected malpractice, ID problems.
import { h } from '../../kit/dom.js';
import { formDialog, toast } from '../../kit/ui.js';
import { pageHeader, card, button, emptyState, linkButton, badge } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { time, dateTime, label } from '../../kit/format.js';
import { INCIDENT_TYPES, addIncident, incidentsOf, findSession, findStudent, fullName, sessionStatus, sessionRef, checkInWindow } from '../rules.js';
import { frag, commit, asForm, fieldBox, picked, sessionTitle, sessionWhen } from './common.js';

const TONE = { MALPRACTICE: 'bad', ILLNESS: 'warn', LATE_ARRIVAL: 'warn', LEFT_EARLY: 'warn', ID_PROBLEM: 'info', OTHER: '' };
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

export function canLogIncident(ctx, s, now) {
  return !s.cancelled && (ctx.user.role === 'ADMINISTRATOR' || (ctx.user.role === 'INVIGILATOR' && s.invigilatorId === ctx.user.id)) && now >= checkInWindow(s, now, ctx.state.settings).opensAt;
}

export async function incidentDialog(ctx, s) {
  const st = ctx.state, now = Date.now();
  const roster = s.roster.map(id => findStudent(st, id)).filter(Boolean).sort((a, b) => a.last.localeCompare(b.last));
  const v = await formDialog({ title: `Log incident · ${sessionRef(s)}`, submitLabel: 'Log incident',
    fields: [
      { name: 'type', label: 'Type', type: 'select', required: true, value: 'LATE_ARRIVAL', options: Object.entries(INCIDENT_TYPES), width: 'half' },
      { name: 'time', label: 'Time', type: 'time', required: true, value: hm(Math.min(Math.max(now, s.start), s.end)), width: 'half' },
      { name: 'studentId', label: 'Student', type: 'select', value: '', placeholderOption: 'No specific student', options: roster.map(x => [String(x.id), `${x.last}, ${x.first} · ${x.studentNo}${s.seats?.[x.id] ? ` · seat ${s.seats[x.id]}` : ''}`]), hint: 'Required for late arrival, leaving early and suspected malpractice.' },
      { name: 'minutes', label: 'Minutes late', type: 'number', value: '', min: 1, max: 240, width: 'half', hint: 'Late arrivals only.' },
      { name: 'description', label: 'What happened', type: 'textarea', required: true, maxlength: 500, rows: 3 }
    ],
    onSubmit: values => asForm(commit(ctx.store, x => addIncident(x, { sessionId: s.id, values, user: ctx.user, now: Date.now() })))
  });
  if (v) toast('Incident logged.');
}

export function incidentTable(ctx, s) {
  const st = ctx.state;
  return dataTable({
    id: `incidents-${s.id}`, caption: 'Incidents', rows: incidentsOf(st, s.id), pageSize: 10,
    sort: { key: 'at', dir: 'asc' },
    columns: [
      { key: 'at', label: 'Time', sort: true, render: r => time(r.at) },
      { key: 'type', label: 'Type', sort: true, render: r => badge(INCIDENT_TYPES[r.type], TONE[r.type]) },
      { key: 'student', label: 'Student', render: r => { const x = r.studentId && findStudent(st, r.studentId); return x ? `${fullName(x)}${s.seats?.[x.id] ? ` · seat ${s.seats[x.id]}` : ''}` : '—'; } },
      { key: 'desc', label: 'What happened', primary: true, render: r => h('span', null, r.description, r.minutes ? h('small', { class: 'ec-note' }, `${r.minutes} minutes late`) : null) },
      { key: 'by', label: 'Logged by', hideSm: true, render: r => h('span', null, r.byName, h('small', { class: 'ec-note' }, dateTime(r.loggedAt))) }
    ],
    empty: { title: 'No incidents', text: 'Nothing has been logged for this exam.' }
  });
}

export function incidentsPage(ctx) {
  const st = ctx.state, now = Date.now(), inv = ctx.user.role === 'INVIGILATOR';
  const list = st.sessions.filter(s => !s.cancelled && s.start < now + 864e5 && (!inv || s.invigilatorId === ctx.user.id)).sort((a, b) => b.start - a.start);
  if (!list.length) return frag(pageHeader({ title: 'Incidents' }), emptyState({ title: 'No exams yet', text: 'Exams you invigilate appear here.', action: linkButton('Go to dashboard', '#/', 'primary') }));
  if (!list.some(s => s.id === picked.incidents)) picked.incidents = (list.find(s => sessionStatus(s, now) === 'IN_PROGRESS') || list.find(s => s.start < now) || list[0]).id;
  const s = findSession(st, picked.incidents);
  const sel = h('select', { class: 'k-input', onchange: e => { picked.incidents = Number(e.target.value); ctx.rerender(); } },
    list.map(x => h('option', { value: x.id, selected: x.id === s.id }, `${x.course} · ${x.hall} · ${dateTime(x.start)} (${label(sessionStatus(x, now)).toLowerCase()}) · ${incidentsOf(st, x.id).length} incidents`)));
  const can = canLogIncident(ctx, s, now);
  return frag(
    pageHeader({ title: 'Incidents', subtitle: `${sessionTitle(st, s)} · ${s.hall} · ${sessionWhen(s)}`, actions: [can ? button('Log incident', () => incidentDialog(ctx, s), 'primary') : null, linkButton('Exam details', `#/exams/${s.id}`, 'ghost')].filter(Boolean) }),
    h('div', { class: 'ec-picker' }, fieldBox('Exam session', sel, can ? null : 'Incidents can be logged from when check-in opens.')),
    card({ title: 'Incident log', body: incidentTable(ctx, s) })
  );
}
