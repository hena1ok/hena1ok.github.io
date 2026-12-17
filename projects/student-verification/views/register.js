// Registers: the list of a lecturer's meetings, the register screen (fast keyboard and one-handed marking),
// and the simulated rotating self check-in code.
import { h, clear } from '../../kit/dom.js';
import { toast, openModal, formDialog } from '../../kit/ui.js';
import { pageHeader, card, button, linkButton, emptyState } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { time, dateTime, date, initials, isoDay } from '../../kit/format.js';
import {
  findMeeting, findSection, findStudent, findUser, fullName, sectionCode, meetingTitle, meetingWhen, registerState, canTakeRegister, rosterOf,
  draftMarks, markSummary, submitRegister, activeCodes, codeOf, lockTime, openCheckin, closeCheckin, checkinOpen, codeAt, secondsLeft,
  CHECKIN_WINDOWS, sectionsOfLecturer, cancelMeeting, registerCsv, standing, LATE_MAX_MIN, NOTE_MAX, dayStart, addDays
} from '../rules.js';
import { frag, commit, asForm, registerBadge, codeChip, downloadCsv, printPreview, notFound, standingBadge, simLine } from './common.js';

const drafts = {};   // meetingId -> { marks, open: Set of rows with the note field open }
const keyFor = code => code.length === 1 ? code.toLowerCase() : code === 'LX' ? 'x' : null;

// ---------- List ----------
export function registersPage(ctx) {
  const st = ctx.state, now = Date.now(), lec = ctx.user.role === 'LECTURER';
  const secIds = lec ? sectionsOfLecturer(st, ctx.user.id).map(s => s.id) : null;
  const end = addDays(dayStart(now), 1);
  const rows = st.meetings.filter(m => (!secIds || secIds.includes(m.sectionId)) && m.start < end && m.start >= st.settings.termStart)
    .map(m => ({ m, sec: findSection(st, m.sectionId), state: registerState(st, m, now) }));
  const needs = rows.filter(r => r.state === 'OPEN' || r.state === 'NOT_TAKEN').length;
  const lecturers = st.users.filter(u => u.role === 'LECTURER');
  return frag(
    pageHeader({ title: 'Registers', subtitle: lec ? `Registers for your ${secIds.length} sections this term. Registers can be changed until ${st.settings.lockHours} hours after the class; after that only the attendance office can change them, with a reason.` : 'Every register this term. Locked registers can be changed here with a reason.',
      crumbs: lec ? null : [{ label: 'Today', href: '#/today' }, { label: 'Registers' }] }),
    needs ? h('p', { class: 'k-callout warn' }, `${needs} register${needs === 1 ? '' : 's'} need${needs === 1 ? 's' : ''} attention: open now or not taken.`) : null,
    card({ body: dataTable({
      id: lec ? 'reg-list-lec' : 'reg-list-all', caption: 'Registers', rows, pageSize: 12,
      search: { placeholder: 'Search section or course', fields: [r => sectionCode(r.sec), r => meetingTitle(st, r.m)] },
      filters: [
        { key: 'st', label: 'Statuses', options: [['ACTION', 'Needs action'], ['OPEN', 'Open now'], ['NOT_TAKEN', 'Not taken'], ['TAKEN', 'Taken'], ['LOCKED', 'Locked'], ['CANCELLED', 'Cancelled']], test: (r, v) => v === 'ACTION' ? ['OPEN', 'NOT_TAKEN'].includes(r.state) : r.state === v },
        { key: 'sec', label: 'Sections', options: [...new Set(rows.map(r => r.sec.id))].map(id => [String(id), sectionCode(findSection(st, id))]), test: (r, v) => String(r.sec.id) === v },
        lec ? null : { key: 'lec', label: 'Lecturers', options: lecturers.map(u => [String(u.id), u.name]), test: (r, v) => String(r.sec.lecturerId) === v }
      ].filter(Boolean),
      sort: { key: 'when', dir: 'desc' },
      columns: [
        { key: 'when', label: 'Class', sort: r => r.m.start, render: r => meetingWhen(r.m) },
        { key: 'sec', label: 'Section', primary: true, sort: r => sectionCode(r.sec), render: r => h('a', { href: `#/registers/${r.m.id}` }, meetingTitle(st, r.m)) },
        { key: 'room', label: 'Room', hideSm: true, render: r => r.m.room },
        lec ? null : { key: 'lec', label: 'Lecturer', hideSm: true, render: r => findUser(st, r.sec.lecturerId)?.name },
        { key: 'sum', label: 'Recorded', align: 'right', render: r => { if (!r.m.takenAt) return '—'; const s = markSummary(st, Object.fromEntries(rosterOf(st, r.m).map(id => [id, r.m.marks[id] || {}]))); return `${s.present + s.late} / ${s.total - s.excused}`; } },
        { key: 'state', label: 'Register', sort: r => r.state, render: r => registerBadge(r.state) }
      ].filter(Boolean),
      actions: r => [linkButton(['OPEN', 'NOT_TAKEN'].includes(r.state) ? 'Take register' : r.state === 'CANCELLED' ? 'View' : 'Open', `#/registers/${r.m.id}`, ['OPEN', 'NOT_TAKEN'].includes(r.state) ? 'primary' : 'ghost', 'xs')],
      empty: { title: 'No registers yet', text: 'Registers appear from the first class of the term.' }
    }) })
  );
}

// ---------- Register screen ----------
export function registerPage(ctx) {
  const st = ctx.state, now = Date.now();
  const m = findMeeting(st, ctx.params.id);
  const sec = m && findSection(st, m.sectionId);
  const lec = ctx.user.role === 'LECTURER';
  const crumbs = [lec ? { label: 'Registers', href: '#/registers' } : { label: 'Today', href: '#/today' }, { label: m ? sectionCode(sec) : 'Not found' }];
  if (!m || (lec && sec.lecturerId !== ctx.user.id)) return frag(pageHeader({ title: 'Register not found', crumbs }), notFound('Register', lec ? '#/registers' : '#/today', 'Back'));
  const state = registerState(st, m, now);
  const can = canTakeRegister(st, ctx.user, m, now);
  const roster = rosterOf(st, m).map(id => findStudent(st, id)).sort((a, b) => a.last.localeCompare(b.last) || a.first.localeCompare(b.first));
  const editable = can.ok;
  const actions = [];
  if (state === 'OPEN' && editable) actions.push(button(checkinOpen(m, now) ? 'Show check-in code' : 'Open self check-in', () => checkinDialog(ctx, m.id), checkinOpen(m, now) ? 'primary' : 'ghost'));
  if (state === 'UPCOMING' && (ctx.user.role === 'ADMINISTRATOR' || sec.lecturerId === ctx.user.id)) actions.push(button('Cancel class', () => cancelDialog(ctx, m), 'danger'));
  if (m.takenAt) actions.push(button('Export CSV', () => downloadCsv(`register_${sectionCode(sec)}_${isoDay(m.start)}.csv`, registerCsv(ctx.state, m)), 'ghost'), button('Print', () => printPreview('Print register', registerSheet(ctx.state, m)), 'ghost'));
  const head = pageHeader({ title: `Register · ${meetingTitle(st, m)}`, subtitle: `${meetingWhen(m)} · ${m.room} · ${findUser(st, sec.lecturerId)?.name} · ${roster.length} students`, crumbs, actions });

  const info = [];
  if (m.extra) info.push(h('p', { class: 'k-callout' }, `${m.extra}: added to the timetable for this week only.`));
  if (state === 'CANCELLED') info.push(h('p', { class: 'k-callout warn' }, `This class was cancelled: ${m.cancelReason || 'no reason given'}. It does not count as held.`));
  if (state === 'UPCOMING') info.push(h('p', { class: 'k-callout' }, `The register opens 15 minutes before the class, at ${time(m.start - 15 * 6e4)} on ${date(m.start)}. Approved excuses already fill in for the students they cover.`));
  if (m.takenAt) info.push(h('p', { class: 'k-callout' }, `Taken ${dateTime(m.takenAt)} by ${findUser(st, m.takenBy)?.name || '—'}${m.editedAt ? `; last changed ${dateTime(m.editedAt)} by ${findUser(st, m.editedBy)?.name || '—'}` : ''}. ${state === 'LOCKED' ? `Locked since ${dateTime(lockTime(st, m))}.` : `You can change it until ${dateTime(lockTime(st, m))}.`}`));
  if (state === 'LOCKED' && !lec) info.push(h('p', { class: 'k-callout warn' }, 'Locked register: as the attendance office you can still change it; a reason is required and the change is audited.'));
  if (!editable && state !== 'UPCOMING' && state !== 'CANCELLED') info.push(h('p', { class: 'k-callout warn' }, can.error));
  if (checkinOpen(m, now)) info.push(simLine(`Self check-in is open until ${time(m.checkin.closesAt)}. Students who enter the rotating code appear below as present or late. No device or location check is made, so a code can be passed on: confirm the room count before submitting.`));

  if (state === 'CANCELLED' || (!editable && !m.takenAt)) return frag(head, info, card({ title: 'Students', body: readOnlyList(ctx, m, roster) }));
  if (!editable) return frag(head, info, card({ title: 'Recorded marks', body: readOnlyList(ctx, m, roster) }));
  return frag(head, info, registerEditor(ctx, m, roster, can));
}

function readOnlyList(ctx, m, roster) {
  const st = ctx.state;
  return dataTable({
    id: `reg-ro-${m.id}`, caption: 'Register', rows: roster, pageSize: 40,
    columns: [
      { key: 'name', label: 'Student', primary: true, render: s => h('span', null, fullName(s), ' ', h('small', { class: 'k-mono k-muted' }, s.studentNo)) },
      { key: 'code', label: 'Mark', render: s => codeChip(st, m.marks[s.id]?.c, { long: true }) },
      { key: 'min', label: 'Minutes late', align: 'right', render: s => m.marks[s.id]?.m ?? '—' },
      { key: 'note', label: 'Note', render: s => m.marks[s.id]?.n || (m.marks[s.id]?.src === 'SELF' ? 'Self check-in' : '—') }
    ],
    empty: { title: 'No students', text: 'This section has no students.' }
  });
}

function registerEditor(ctx, m, roster, can) {
  const st = ctx.state;
  const codes = activeCodes(st);
  // keep the draft across re-renders; adopt self check-ins that arrived meanwhile
  if (!drafts[m.id]) drafts[m.id] = { marks: draftMarks(st, m), notes: new Set() };
  const d = drafts[m.id];
  roster.forEach(s => { if (!d.marks[s.id]) d.marks[s.id] = { c: '', m: '', n: '' }; const k = m.marks[s.id]; if (k && !d.marks[s.id].c) d.marks[s.id] = { c: k.c, m: k.m ?? '', n: k.n || '', src: k.src }; });
  const rows = new Map();
  const summary = h('p', { class: 'ec-sum-text', 'aria-live': 'polite' });
  const err = h('p', { class: 'k-form-error', role: 'alert', hidden: true });

  function paintSummary() {
    const s = markSummary(st, Object.fromEntries(roster.map(x => [x.id, d.marks[x.id]])));
    clear(summary).append(h('span', null, h('b', null, `${s.present} present`), ' · ', h('b', null, `${s.late} late`), ' · ', h('b', null, `${s.absent} absent`), s.excused ? [' · ', h('b', null, `${s.excused} excused`)] : null, ' · ', h('b', { class: s.unmarked ? 'ec-unmarked' : '' }, `${s.unmarked} unmarked`)));
  }
  function setCode(sid, code) {
    const k = d.marks[sid];
    if (k.c !== code) { k.c = code; if (codeOf(st, code)?.category !== 'LATE') k.m = ''; if (k.src === 'SELF' || k.src === 'EXCUSE') k.src = null; }
    paintRow(sid); paintSummary(); err.hidden = true;
  }
  function paintRow(sid) {
    const r = rows.get(sid), k = d.marks[sid], def = codeOf(st, k.c);
    r.el.classList.toggle('unmarked', !k.c);
    r.btns.forEach((b, code) => { const on = code === k.c; b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.className = `ec-cbtn ${codeOf(st, code).tone}${on ? ' on' : ''}`; });
    r.late.hidden = !(def && def.category === 'LATE');
    r.note.hidden = !(d.notes.has(sid) || k.n);
  }
  const focusRow = (i, code) => { const s = roster[Math.max(0, Math.min(roster.length - 1, i))]; const r = rows.get(s.id); (r.btns.get(code || d.marks[s.id].c) || r.btns.values().next().value).focus(); };

  const list = h('ol', { class: 'ec-reg', 'aria-label': 'Students on the register' });
  roster.forEach((s, i) => {
    const btns = new Map();
    const group = h('div', { class: 'ec-codes', role: 'group', 'aria-label': `Mark for ${fullName(s)}` }, codes.map(c => {
      const key = keyFor(c.code);
      const b = h('button', { type: 'button', class: 'ec-cbtn', 'aria-pressed': 'false', title: `${c.label}${key ? ` (key ${key.toUpperCase()})` : ''}`, onclick: () => setCode(s.id, c.code) }, c.code, h('span', { class: 'sr-only' }, ` ${c.label}`));
      btns.set(c.code, b); return b;
    }));
    const lateIn = h('input', { type: 'number', class: 'k-input ec-mins', min: 1, max: LATE_MAX_MIN, inputmode: 'numeric', value: d.marks[s.id].m, id: `ec-m-${s.id}`, 'aria-label': `Minutes late for ${fullName(s)}`, placeholder: 'min',
      oninput: e => { d.marks[s.id].m = e.target.value === '' ? '' : Number(e.target.value); } });
    const late = h('label', { class: 'ec-late', for: `ec-m-${s.id}` }, 'Minutes late ', lateIn);
    const noteIn = h('input', { type: 'text', class: 'k-input', maxlength: NOTE_MAX, value: d.marks[s.id].n, id: `ec-n-${s.id}`, 'aria-label': `Note for ${fullName(s)}`, placeholder: 'Note (optional)', oninput: e => { d.marks[s.id].n = e.target.value; } });
    const note = h('div', { class: 'ec-note-in' }, noteIn);
    const noteBtn = h('button', { type: 'button', class: 'k-btn ghost xs', 'aria-label': `Add a note for ${fullName(s)}`, onclick: () => { d.notes.add(s.id); paintRow(s.id); noteIn.focus(); } }, 'Note');
    const k0 = d.marks[s.id];
    const sd = standing(st, s.id, findSection(st, m.sectionId).course, Date.now());
    const hint = k0.src === 'SELF' ? 'Self check-in' : k0.src === 'EXCUSE' ? (k0.n || 'Approved excuse') : null;
    const el = h('li', { class: 'ec-reg-row', dataset: { sid: String(s.id) } },
      h('div', { class: 'ec-reg-who' }, h('span', { class: 'k-avatar', 'aria-hidden': 'true' }, initials(fullName(s))),
        h('span', null, h('b', null, fullName(s)), h('small', null, s.studentNo, sd.status === 'BARRED' || sd.status === 'AT_RISK' ? [' · ', standingBadge(sd.status)] : null, hint ? ` · ${hint}` : null, s.status !== 'ACTIVE' ? ' · suspended' : null))),
      group, h('div', { class: 'ec-reg-extra' }, late, noteBtn), note);
    el.addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT') { if (e.key === 'Enter') { e.preventDefault(); submit(); } return; }
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowDown') { e.preventDefault(); focusRow(i + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); focusRow(i - 1); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault(); const arr = [...btns.values()]; const at = arr.indexOf(document.activeElement); arr[(at + (e.key === 'ArrowRight' ? 1 : arr.length - 1)) % arr.length].focus();
      } else if (e.key === 'Enter') { e.preventDefault(); submit(); }
      else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const c = codes.find(x => keyFor(x.code) === k);
        if (c) { e.preventDefault(); setCode(s.id, c.code); if (c.category === 'LATE') lateIn.focus(); else if (i < roster.length - 1) focusRow(i + 1); }
      }
    });
    rows.set(s.id, { el, btns, late, note });
    list.append(el);
  });
  roster.forEach(s => paintRow(s.id));
  paintSummary();

  function markAll() {
    let n = 0;
    roster.forEach(s => { const k = d.marks[s.id]; if (k.src === 'EXCUSE' || k.src === 'SELF') return; if (k.c !== 'P') { k.c = 'P'; k.m = ''; n++; } paintRow(s.id); });
    paintSummary();
    toast(`${n} students set to present. Students with an approved excuse or a self check-in kept their mark. Now change the exceptions.`, 'info');
    focusRow(0);
  }
  async function submit() {
    let reason = '';
    if (can.needsReason) {
      const v = await formDialog({ title: 'Reason for changing a locked register', submitLabel: 'Save changes', fields: [{ name: 'reason', label: 'Reason', type: 'textarea', required: true, maxlength: NOTE_MAX, rows: 2, hint: 'Kept in the audit log.' }] });
      if (!v) return;
      reason = v.reason;
    }
    const r = submitRegister(ctx.store.state, { meetingId: m.id, marks: d.marks, user: ctx.user, now: Date.now(), reason });
    if (!r.ok) {
      err.textContent = r.error; err.hidden = false;
      const sid = r.field && Number(r.field.slice(1));
      if (sid && rows.get(sid)) { const row = rows.get(sid); row.el.scrollIntoView?.({ block: 'center' }); (r.field[0] === 'm' ? row.late.querySelector('input') : r.field[0] === 'n' ? row.note.querySelector('input') : row.btns.values().next().value).focus(); }
      return;
    }
    delete drafts[m.id];          // drop the draft before the re-render so the screen shows the saved register
    ctx.store.update(() => {});
    toast(`${r.first ? 'Register submitted' : 'Register updated'}.${r.newlyAbsent ? ` ${r.newlyAbsent} absence alert${r.newlyAbsent === 1 ? '' : 's'} written to the outbox (simulated).` : ''}`);
  }
  const bar = h('div', { class: 'ec-sumbar' }, summary, h('div', { class: 'ec-sumbar-actions' }, button(can.state === 'OPEN' || can.state === 'NOT_TAKEN' ? 'Submit register' : 'Save changes', submit, 'primary')));
  return card({ title: 'Mark attendance', subtitle: `Keys: ↑ ↓ move between students, ← → between codes, ${codes.filter(c => keyFor(c.code)).map(c => keyFor(c.code).toUpperCase()).join(' / ')} set a code, Enter submits.`,
    actions: [button('Mark all present', markAll, 'ghost', { size: 'sm' })],
    body: h('div', { class: 'ec-reg-wrap' }, roster.length ? list : emptyState({ title: 'No students', text: 'This section has no students on its list.' }), err, bar) });
}

async function cancelDialog(ctx, m) {
  let ok = false;
  await formDialog({ title: 'Cancel this class?', submitLabel: 'Cancel class', intro: h('p', { class: 'k-muted' }, `${meetingTitle(ctx.state, m)} on ${meetingWhen(m)} will not count as held. Students are not marked.`),
    fields: [{ name: 'reason', label: 'Reason', type: 'textarea', required: true, maxlength: 200, rows: 2 }],
    onSubmit: v => { const r = commit(ctx.store, s => cancelMeeting(s, { meetingId: m.id, reason: v.reason, user: ctx.user, now: Date.now() })); ok = r.ok; return asForm(r); } });
  if (ok) toast('Class cancelled.');
}

function registerSheet(state, m) {
  const sec = findSection(state, m.sectionId);
  const roster = rosterOf(state, m).map(id => findStudent(state, id)).sort((a, b) => a.last.localeCompare(b.last));
  const s = markSummary(state, Object.fromEntries(roster.map(x => [x.id, m.marks[x.id] || {}])));
  return h('div', { class: 'ec-doc' },
    h('h2', null, `Class register · ${meetingTitle(state, m)}`),
    h('p', null, `${meetingWhen(m)} · ${m.room} · Lecturer: ${findUser(state, sec.lecturerId)?.name}`),
    h('p', null, `${s.present} present · ${s.late} late · ${s.absent} absent · ${s.excused} excused`),
    h('table', { class: 'ec-doc-table' }, h('thead', null, h('tr', null, ['Student', 'ID', 'Code', 'Minutes late', 'Note'].map(t => h('th', null, t)))),
      h('tbody', null, roster.map(x => { const k = m.marks[x.id] || {}; return h('tr', null, h('td', null, `${x.last}, ${x.first}`), h('td', null, x.studentNo), h('td', null, k.c ? `${k.c} · ${codeOf(state, k.c)?.label || ''}` : '—'), h('td', null, k.m ?? ''), h('td', null, k.n || '')); }))),
    h('p', { class: 'ec-doc-foot' }, `Printed ${dateTime(Date.now())} from ExamCheck (sample data).`));
}

// ---------- Self check-in code (simulated) ----------
const randomSecret = () => { const b = new Uint8Array(8); (globalThis.crypto && crypto.getRandomValues) ? crypto.getRandomValues(b) : b.forEach((_, i) => { b[i] = Math.floor(Math.random() * 256); }); return [...b].map(x => x.toString(16).padStart(2, '0')).join(''); };

/** Decorative QR-like grid derived from the code (not a real QR code; nothing scans it). */
export function codeGrid(code, size = 21) {
  let h0 = 2166136261; for (const ch of code) { h0 ^= ch.charCodeAt(0); h0 = Math.imul(h0, 16777619) >>> 0; }
  const rnd = () => { h0 ^= h0 << 13; h0 >>>= 0; h0 ^= h0 >> 17; h0 ^= h0 << 5; h0 >>>= 0; return h0 / 4294967296; };
  const cells = [];
  const finder = (x, y) => [[x, y, 7, 7, true], [x + 1, y + 1, 5, 5, false], [x + 2, y + 2, 3, 3, true]];
  const inFinder = (x, y) => (x < 8 && y < 8) || (x >= size - 8 && y < 8) || (x < 8 && y >= size - 8);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!inFinder(x, y) && rnd() < 0.48) cells.push(h('rect', { x, y, width: 1, height: 1 }));
  [finder(0, 0), finder(size - 7, 0), finder(0, size - 7)].flat().forEach(([x, y, w, hh, on]) => cells.push(h('rect', { x, y, width: w, height: hh, class: on ? '' : 'off' })));
  return h('svg', { viewBox: `-1 -1 ${size + 2} ${size + 2}`, class: 'ec-qr', 'aria-hidden': 'true', focusable: 'false' }, cells);
}

export function checkinDialog(ctx, meetingId) {
  const m = findMeeting(ctx.state, meetingId);
  if (!checkinOpen(m, Date.now())) {
    formDialog({ title: 'Open self check-in', submitLabel: 'Open check-in',
      intro: h('div', null, h('p', { class: 'k-muted' }, 'A 6-digit code is shown here and changes every 30 seconds. Students enter it in their portal while the window is open; late arrivals are marked late automatically.'),
        simLine('There is no device or location check in this build, so a code can be shared with someone outside the room. Count heads before you submit the register.')),
      fields: [{ name: 'minutes', label: 'Keep check-in open for', type: 'select', value: '10', options: CHECKIN_WINDOWS.map(n => [String(n), `${n} minutes`]) }],
      onSubmit: v => { const r = commit(ctx.store, s => openCheckin(s, { meetingId, minutes: Number(v.minutes), secret: randomSecret(), user: ctx.user, now: Date.now() })); return asForm(r); }
    }).then(v => { if (v) { toast('Self check-in is open.'); showCode(ctx, meetingId); } });
    return;
  }
  showCode(ctx, meetingId);
}
function showCode(ctx, meetingId) {
  const codeEl = h('p', { class: 'ec-bigcode', 'aria-live': 'off' });
  const countEl = h('p', { class: 'ec-count', 'aria-live': 'polite' });
  const ring = h('span', { class: 'ec-ring', 'aria-hidden': 'true' });
  const gridBox = h('div', { class: 'ec-qr-box' });
  const statusEl = h('p', { class: 'k-muted' });
  let last = '';
  function tick() {
    const now = Date.now(), m = findMeeting(ctx.state, meetingId);
    if (!checkinOpen(m, now)) { clear(codeEl).append('Closed'); countEl.textContent = 'Self check-in is closed.'; clear(gridBox); clearInterval(timer); return; }
    const code = codeAt(m.checkin.secret, now), left = secondsLeft(now);
    if (code !== last) { clear(codeEl).append(code.slice(0, 3), h('span', { 'aria-hidden': 'true' }, ' '), code.slice(3)); clear(gridBox).append(codeGrid(code)); last = code; }
    countEl.textContent = `New code in ${left} s · window closes at ${time(m.checkin.closesAt)}`;
    ring.style.setProperty('--p', String(left / 30));
    const selfs = Object.values(m.marks).filter(k => k.src === 'SELF').length;
    statusEl.textContent = `${selfs} of ${rosterOf(ctx.state, m).length} students checked in with the code so far.`;
  }
  const timer = setInterval(tick, 1000);
  openModal({ title: `Self check-in · ${meetingTitle(ctx.state, findMeeting(ctx.state, meetingId))}`, size: 'md', onClose: () => clearInterval(timer),
    body: h('div', { class: 'ec-codebox' }, simLine('Simulated: no device or location check. The code and grid are generated in this browser.'),
      h('div', { class: 'ec-code-row' }, h('div', null, h('p', { class: 'k-sub' }, 'Enter this code in the student portal'), codeEl, h('p', { class: 'ec-count-row' }, ring, countEl)), gridBox), statusEl),
    actions: [{ label: 'Close check-in now', kind: 'danger', onClick: close => { commit(ctx.store, s => closeCheckin(s, { meetingId, now: Date.now() })); toast('Self check-in closed.'); close(); } }, { label: 'Hide', kind: 'primary' }] });
  tick();
}
