// Absence excuse requests: review queue and decision page (attendance office, lecturers for their own classes),
// and the student side (list, new request with the affected classes listed, answer a request for more info, withdraw).
import { h, clear } from '../../kit/dom.js';
import { formDialog, confirmDialog, toast, createForm } from '../../kit/ui.js';
import { pageHeader, statCards, card, details, button, linkButton, emptyState } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { date, dateTime, isoDay, num, relative } from '../../kit/format.js';
import {
  EXCUSE_CATEGORIES, EXCUSE_CODE, DOC_MAX_BYTES, MAX_RANGE_DAYS, findExcuse, excuseRef, affectedMeetings, affectedCourses, submitExcuse, respondExcuse, withdrawExcuse,
  canDecide, canSeeExcuse, decideExcuse, reviewQueue, findStudent, fullName, findUser, findSection, meetingTitle, meetingWhen, codeOf, excusesCsv, csvFilename, studentOf, daysBetween
} from '../rules.js';
import { frag, commit, asForm, excuseBadge, codeChip, downloadCsv, notFound } from './common.js';

const fmtSize = b => b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
const range = e => e.from === e.to ? date(e.from) : `${date(e.from)} to ${date(e.to)}`;
const docText = d => d ? `${d.name} (${fmtSize(d.size)})` : 'None attached';
const docLine = d => h('span', null, docText(d), d ? h('small', { class: 'ec-note' }, 'Only the file name and size are kept in this browser version; the file itself is not stored.') : null);

function affectedList(state, e, { showMarks = true } = {}) {
  const ms = affectedMeetings(state, e.studentId, e.from, e.to);
  if (!ms.length) return h('p', { class: 'k-muted' }, 'No classes on these days.');
  return h('ul', { class: 'ec-feed' }, ms.map(m => {
    const k = m.marks[e.studentId];
    return h('li', null, h('span', { class: 'ec-feed-when' }, meetingWhen(m)), h('span', null, meetingTitle(state, m), showMarks ? [' · ', k ? codeChip(state, k.c, { long: true }) : h('span', { class: 'k-muted' }, m.takenAt ? 'not marked' : 'register not taken yet')] : null, ` · ${findUser(state, findSection(state, m.sectionId).lecturerId)?.name}`));
  }));
}
function historyList(state, e) {
  return h('ol', { class: 'ec-timeline' }, e.history.map(x => h('li', null, h('span', { class: 'ec-feed-when' }, dateTime(x.at)), h('span', null, excuseBadge(x.status), ' ', x.by ? findUser(state, x.by)?.name : 'Student', x.note ? `: ${x.note}` : ''))));
}

// ---------- Review (attendance office / lecturer) ----------
export function excusesPage(ctx) {
  const st = ctx.state, now = Date.now(), lec = ctx.user.role === 'LECTURER';
  const rows = reviewQueue(st, ctx.user).map(e => ({ e, s: findStudent(st, e.studentId), mine: canDecide(st, ctx.user, e), courses: affectedCourses(st, e) }));
  const c = k => rows.filter(r => r.e.status === k).length;
  const decidable = rows.filter(r => r.e.status === 'PENDING' && r.mine).length;
  const oldest = rows.filter(r => r.e.status === 'PENDING').sort((a, b) => a.e.submittedAt - b.e.submittedAt)[0];
  return frag(
    pageHeader({ title: 'Excuse requests', subtitle: lec ? 'Requests that touch your classes. You decide requests where every affected class is yours; the attendance office decides the rest.' : 'All absence excuse requests. Approving converts unexcused absences on those days to the excuse code.',
      actions: [button('Export CSV', () => downloadCsv(csvFilename('excuse_requests', Date.now()), excusesCsv(ctx.state, rows.map(r => r.e))), 'ghost')] }),
    statCards([
      { label: 'Pending', value: num(c('PENDING')), tone: c('PENDING') ? 'warn' : 'ok', hint: oldest ? `Oldest ${relative(oldest.e.submittedAt, now)}` : 'None waiting' },
      lec ? { label: 'You can decide', value: num(decidable), tone: decidable ? 'info' : '' } : { label: 'Waiting for student', value: num(c('MORE_INFO')), tone: 'info' },
      { label: 'Approved', value: num(c('APPROVED')), tone: 'ok' },
      { label: 'Rejected', value: num(c('REJECTED')) }
    ]),
    card({ body: dataTable({
      id: lec ? 'exc-lec' : 'exc-all', caption: 'Excuse requests', rows, pageSize: 12,
      search: { placeholder: 'Search student or reference', fields: [r => fullName(r.s), r => r.s.studentNo, r => excuseRef(r.e)] },
      filters: [
        { key: 'st', label: 'Statuses', options: [['PENDING', 'Pending'], ['MORE_INFO', 'More info needed'], ['APPROVED', 'Approved'], ['REJECTED', 'Rejected']], test: (r, v) => r.e.status === v },
        { key: 'cat', label: 'Reasons', options: Object.entries(EXCUSE_CATEGORIES), test: (r, v) => r.e.category === v },
        lec ? { key: 'mine', label: 'Who decides', options: [['me', 'I can decide'], ['office', 'Attendance office']], test: (r, v) => (v === 'me') === r.mine } : null
      ].filter(Boolean),
      sort: { key: 'sub', dir: 'asc' },
      columns: [
        { key: 'ref', label: 'Ref', sort: r => r.e.id, render: r => h('a', { href: `#/excuses/${r.e.id}`, class: 'k-mono' }, excuseRef(r.e)) },
        { key: 'stu', label: 'Student', primary: true, sort: r => fullName(r.s), render: r => h('span', null, fullName(r.s), h('small', { class: 'ec-note' }, r.s.studentNo)) },
        { key: 'days', label: 'Days', sort: r => r.e.from, render: r => range(r.e) },
        { key: 'cat', label: 'Reason', hideSm: true, render: r => `${EXCUSE_CATEGORIES[r.e.category]} → ${EXCUSE_CODE[r.e.category]}` },
        { key: 'courses', label: 'Courses', hideSm: true, render: r => r.courses.join(', ') || '—' },
        { key: 'sub', label: 'Submitted', sort: r => (r.e.status === 'PENDING' ? 0 : 1e15) + r.e.submittedAt, render: r => date(r.e.submittedAt) },
        { key: 'st', label: 'Status', sort: r => r.e.status, render: r => h('span', { class: 'ec-status' }, excuseBadge(r.e.status), lec && r.e.status === 'PENDING' && !r.mine ? h('small', { class: 'ec-note' }, 'Attendance office decides') : null) }
      ],
      actions: r => [linkButton(r.e.status === 'PENDING' && r.mine ? 'Review' : 'View', `#/excuses/${r.e.id}`, r.e.status === 'PENDING' && r.mine ? 'primary' : 'ghost', 'xs')],
      empty: { title: 'No excuse requests', text: lec ? 'No requests touch your classes.' : 'Students submit requests from their portal.' }
    }) })
  );
}

async function decide(ctx, e, decision) {
  const titles = { APPROVED: 'Approve request', REJECTED: 'Reject request', MORE_INFO: 'Ask for more information' };
  let res = null;
  const v = await formDialog({ title: `${titles[decision]} · ${excuseRef(e)}`, submitLabel: titles[decision],
    intro: decision === 'APPROVED' ? h('p', { class: 'k-muted' }, `Unexcused absences on ${range(e)} become ${EXCUSE_CODE[e.category]} (${codeOf(ctx.state, EXCUSE_CODE[e.category])?.label}). Registers taken later for these days will default to that code. The student is notified (simulated).`) : null,
    fields: [{ name: 'note', label: decision === 'APPROVED' ? 'Note (optional)' : decision === 'REJECTED' ? 'Reason for rejection' : 'What is needed', type: 'textarea', required: decision !== 'APPROVED', maxlength: 300, rows: 3 }],
    onSubmit: values => { const r = commit(ctx.store, s => decideExcuse(s, { id: e.id, decision, note: values.note, user: ctx.user, now: Date.now() })); res = r; return asForm(r); } });
  if (v && res?.ok) toast(decision === 'APPROVED' ? `Approved. ${res.converted} absence${res.converted === 1 ? '' : 's'} converted to ${EXCUSE_CODE[e.category]}.` : decision === 'REJECTED' ? 'Request rejected.' : 'Sent back to the student for more information.');
}

export function excuseDetail(ctx) {
  const st = ctx.state, e = findExcuse(st, ctx.params.id);
  const crumbs = [{ label: 'Excuse requests', href: '#/excuses' }, { label: e ? excuseRef(e) : 'Not found' }];
  if (!e || !canSeeExcuse(st, ctx.user, e)) return frag(pageHeader({ title: 'Request not found', crumbs }), notFound('Request', '#/excuses', 'Back to excuse requests'));
  const s = findStudent(st, e.studentId), open = ['PENDING', 'MORE_INFO'].includes(e.status), mine = canDecide(st, ctx.user, e);
  const actions = open && mine ? [button('Approve', () => decide(ctx, e, 'APPROVED'), 'primary'), button('Ask for more info', () => decide(ctx, e, 'MORE_INFO'), 'ghost'), button('Reject', () => decide(ctx, e, 'REJECTED'), 'danger')] : [];
  return frag(
    pageHeader({ title: `${excuseRef(e)} · ${fullName(s)}`, subtitle: `${EXCUSE_CATEGORIES[e.category]} · ${range(e)} · submitted ${dateTime(e.submittedAt)}`, crumbs, actions }),
    open && !mine ? h('p', { class: 'k-callout' }, 'This request covers classes taught by other lecturers, so the attendance office decides it. You can see it because one of your classes is affected.') : null,
    e.status === 'MORE_INFO' ? h('p', { class: 'k-callout' }, `Waiting for the student: ${e.decisionNote}`) : null,
    h('div', { class: 'k-grid two' },
      card({ title: 'Request', body: details([
        ['Status', excuseBadge(e.status)], ['Student', ctx.user.role === 'ADMINISTRATOR' || ctx.user.role === 'LECTURER' ? h('a', { href: `#/students/${s.id}` }, `${fullName(s)} · ${s.studentNo}`) : fullName(s)],
        ['Days', `${range(e)} (${daysBetween(e.from, e.to) + 1} day${e.from === e.to ? '' : 's'})`], ['Reason', `${EXCUSE_CATEGORIES[e.category]} → code ${EXCUSE_CODE[e.category]}`],
        ['Description', e.description], ['Supporting document', docLine(e.document)],
        e.decidedAt ? ['Decided', `${dateTime(e.decidedAt)} by ${findUser(st, e.decidedBy)?.name}${e.decisionNote ? `: ${e.decisionNote}` : ''}`] : null
      ].filter(Boolean)) }),
      card({ title: 'Affected classes', subtitle: 'Classes on these days in the student\'s sections, with the current mark.', body: affectedList(st, e) })),
    card({ title: 'History', body: historyList(st, e) })
  );
}

// ---------- Student side ----------
export function myExcusesPage(ctx) {
  const st = ctx.state, me = studentOf(st, ctx.user);
  if (ctx.params.id === 'new') return newExcuse(ctx, me);
  if (ctx.params.id) return myExcuseDetail(ctx, me);
  const list = st.excuses.filter(e => e.studentId === me.id).sort((a, b) => b.submittedAt - a.submittedAt);
  const waiting = list.filter(e => e.status === 'MORE_INFO');
  return frag(
    pageHeader({ title: 'Excuse requests', subtitle: `Tell us why you missed classes. Approved requests change those absences to an excused code. You can ask up to 30 days after the absence or plan ahead for official activities.`, actions: [linkButton('New request', '#/my/excuses/new', 'primary')] }),
    waiting.length ? h('p', { class: 'k-callout warn' }, `${waiting.length} request${waiting.length === 1 ? ' needs' : 's need'} more information from you. `, h('a', { href: `#/my/excuses/${waiting[0].id}` }, 'Open it')) : null,
    list.length ? card({ body: dataTable({
      id: 'my-exc', caption: 'My excuse requests', rows: list, pageSize: 10, sort: { key: 'sub', dir: 'desc' },
      columns: [
        { key: 'ref', label: 'Ref', render: e => h('a', { href: `#/my/excuses/${e.id}`, class: 'k-mono' }, excuseRef(e)) },
        { key: 'days', label: 'Days', primary: true, sort: e => e.from, render: e => range(e) },
        { key: 'cat', label: 'Reason', render: e => EXCUSE_CATEGORIES[e.category] },
        { key: 'sub', label: 'Submitted', sort: e => e.submittedAt, render: e => date(e.submittedAt) },
        { key: 'st', label: 'Status', render: e => excuseBadge(e.status) }
      ],
      actions: e => [linkButton(e.status === 'MORE_INFO' ? 'Answer' : 'View', `#/my/excuses/${e.id}`, e.status === 'MORE_INFO' ? 'primary' : 'ghost', 'xs')]
    }) }) : card({ body: emptyState({ title: 'No requests yet', text: 'If you miss a class for a good reason, send a request here.', action: linkButton('New request', '#/my/excuses/new', 'primary') }) })
  );
}

/** Excuse form (new request or answer to "more info"). The file picker reads only the name and size. */
function excuseForm(ctx, me, e) {
  const st = ctx.state, today = isoDay(Date.now());
  let doc = e?.document || null;
  const docErr = h('p', { class: 'k-field-error', id: 'ec-doc-err', hidden: true });
  const docInfo = h('p', { class: 'k-hint', id: 'ec-doc-hint' }, doc ? `Attached: ${docText(doc)}` : `PDF, JPG, PNG or Word, up to ${fmtSize(DOC_MAX_BYTES)}. Only the name and size are kept: this browser version does not store files.`);
  const file = h('input', { type: 'file', id: 'ec-doc', class: 'k-input', accept: '.pdf,.jpg,.jpeg,.png,.doc,.docx', 'aria-describedby': 'ec-doc-hint ec-doc-err',
    onchange: ev => { const f = ev.target.files && ev.target.files[0]; doc = f ? { name: f.name, size: f.size } : null; docErr.hidden = true; docInfo.textContent = doc ? `Selected: ${docText(doc)}. Only the name and size are kept.` : 'No file selected.'; } });
  const docField = h('div', { class: 'k-field' }, h('label', { for: 'ec-doc' }, 'Supporting document (optional)'), file, docInfo, docErr,
    doc ? button('Remove attachment', () => { doc = null; file.value = ''; docInfo.textContent = 'No file attached.'; }, 'ghost', { size: 'xs' }) : null);
  const preview = h('div', { class: 'ec-affected', 'aria-live': 'polite' });
  const form = createForm({
    submitLabel: e ? 'Send update' : 'Submit request',
    fields: [
      { name: 'from', label: 'First day', type: 'date', required: true, value: e ? isoDay(e.from) : today, width: 'half' },
      { name: 'to', label: 'Last day', type: 'date', required: true, value: e ? isoDay(e.to) : today, width: 'half', hint: `At most ${MAX_RANGE_DAYS} days per request.` },
      { name: 'category', label: 'Reason', type: 'select', required: true, value: e ? e.category : '', placeholderOption: 'Choose a reason', options: Object.entries(EXCUSE_CATEGORIES) },
      { name: 'description', label: 'Description', type: 'textarea', required: true, value: e ? e.description : '', maxlength: 500, rows: 4, hint: 'At least 10 characters. Say what happened; do not include medical details you would not want a lecturer to read.' },
      docField,
      h('div', { class: 'k-field' }, h('p', { class: 'k-label' }, 'Classes this request covers'), preview)
    ],
    onSubmit: values => {
      const vals = { ...values, docName: doc ? doc.name : '', docSize: doc ? doc.size : 0 };
      const r = commit(ctx.store, s => e ? respondExcuse(s, { id: e.id, studentId: me.id, values: vals, now: Date.now() }) : submitExcuse(s, { studentId: me.id, values: vals, now: Date.now() }));
      if (!r.ok) { if (r.field === 'doc') { docErr.textContent = r.error; docErr.hidden = false; file.focus(); return { error: r.error }; } return asForm(r); }
      toast(e ? 'Update sent. Your request is back in the review queue.' : `Request ${excuseRef(r.excuse)} submitted. You will be notified when it is decided.`);
      ctx.go(`/my/excuses/${r.excuse.id}`);
    }
  });
  const paint = () => {
    const v = form.values(); const from = Date.parse(`${v.from}T00:00`), to = Date.parse(`${v.to}T00:00`);
    clear(preview);
    if (isNaN(from) || isNaN(to) || to < from) { preview.append(h('p', { class: 'k-muted' }, 'Choose the days to see your classes.')); return; }
    const ms = affectedMeetings(st, me.id, from, to);
    preview.append(h('div', null, ms.length ? h('ul', { class: 'ec-feed' }, ms.slice(0, 20).map(m => h('li', null, h('span', { class: 'ec-feed-when' }, meetingWhen(m)), h('span', null, meetingTitle(st, m), m.marks[me.id] ? [' · ', codeChip(st, m.marks[me.id].c, { long: true })] : '')))) : h('p', { class: 'k-muted' }, 'You have no classes on those days.'),
      ms.length > 20 ? h('p', { class: 'k-hint' }, `and ${ms.length - 20} more`) : null));
  };
  form.el.addEventListener('input', paint); form.el.addEventListener('change', paint);
  paint();
  return form.el;
}

function newExcuse(ctx, me) {
  return frag(pageHeader({ title: 'New excuse request', crumbs: [{ label: 'Excuse requests', href: '#/my/excuses' }, { label: 'New' }] }),
    card({ body: excuseForm(ctx, me) }));
}

function myExcuseDetail(ctx, me) {
  const st = ctx.state, e = findExcuse(st, ctx.params.id);
  const crumbs = [{ label: 'Excuse requests', href: '#/my/excuses' }, { label: e ? excuseRef(e) : 'Not found' }];
  if (!e || e.studentId !== me.id) return frag(pageHeader({ title: 'Request not found', crumbs }), notFound('Request', '#/my/excuses', 'Back to my requests'));
  const open = ['PENDING', 'MORE_INFO'].includes(e.status);
  const withdraw = async () => {
    if (!await confirmDialog({ title: 'Withdraw this request?', message: 'It will not be reviewed. You can send a new request later if you are still within 30 days of the absence.', confirmLabel: 'Withdraw', danger: true })) return;
    const r = commit(ctx.store, s => withdrawExcuse(s, { id: e.id, studentId: me.id, now: Date.now() }));
    r.ok ? toast('Request withdrawn.') : toast(r.error, 'error');
  };
  return frag(
    pageHeader({ title: `${excuseRef(e)} · ${range(e)}`, subtitle: `${EXCUSE_CATEGORIES[e.category]} · submitted ${dateTime(e.submittedAt)}`, crumbs, actions: open ? [button('Withdraw', withdraw, 'ghost')] : [] }),
    e.status === 'MORE_INFO' ? card({ title: 'More information needed', subtitle: e.decisionNote, body: excuseForm(ctx, me, e) }) : null,
    h('div', { class: 'k-grid two' },
      card({ title: 'Request', body: details([['Status', excuseBadge(e.status)], ['Days', range(e)], ['Reason', EXCUSE_CATEGORIES[e.category]], ['Description', e.description], ['Supporting document', docLine(e.document)],
        e.decidedAt ? ['Decision', `${dateTime(e.decidedAt)}${e.decisionNote ? `: ${e.decisionNote}` : ''}`] : null].filter(Boolean)) }),
      card({ title: 'Classes covered', body: affectedList(st, e) })),
    card({ title: 'History', body: historyList(st, e) })
  );
}
