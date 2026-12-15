// Invigilator check-in station: pick session and student, run the verification pipeline step by step, see the decision
// (with the seat), and admit a student after a manual ID check when the face check fails.
import { h, clear } from '../../kit/dom.js';
import { toast, formDialog } from '../../kit/ui.js';
import { pageHeader, card, button, emptyState, linkButton, badge } from '../../kit/shell.js';
import { time, label } from '../../kit/format.js';
import { SCENARIOS, CHECKIN_STEPS, simulateFace, evaluateCheckIn, recordCheckIn, sessionStatus, findSession, findStudent, fullName, windowText, sessionStats, faceFailedFor, manualAdmit, RULES } from '../rules.js';
import { startCamera, stopCamera, measureVideo, cameraError, cameraSupported } from '../camera.js';
import { sampleFace, stage as makeStage, placeholder, cameraVideo } from './face.js';
import { frag, commit, asForm, simBadge, sessionTitle, fieldBox, picked, statusBadge } from './common.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const ci = { studentId: null, scenario: 'GENUINE', last: null, running: false };

/** Sessions an invigilator can check students into: their own, not cancelled or finished, starting within 24 hours. */
export function checkinSessions(state, user, now) {
  return state.sessions.filter(s => s.invigilatorId === user.id && !s.cancelled && s.end > now && s.start - now < 864e5).sort((a, b) => a.start - b.start);
}

function stepItem(step, state) {
  // state: 'run' | 'ok' | 'bad' | 'skip'
  const verdict = { run: 'Checking…', ok: 'Pass', bad: 'Fail', skip: 'Not run' }[state];
  return h('li', { class: `ec-step ${state}` },
    h('span', { class: 'ec-step-ico', 'aria-hidden': 'true' }, { run: '…', ok: '✓', bad: '✗', skip: '–' }[state]),
    h('div', { class: 'ec-step-body' },
      h('div', { class: 'ec-step-head' }, h('b', null, step.title), step.simulated ? simBadge() : null, h('span', { class: 'ec-verdict' }, verdict)),
      state === 'run' ? null : h('p', null, step.detail)));
}
const stepState = st => st.ok === true ? 'ok' : st.ok === false ? 'bad' : 'skip';

function banner(last, state) {
  const s = findStudent(state, last.studentId);
  if (last.result.ok) return h('div', { class: `ec-banner ok ${last.result.status === 'LATE' ? 'late' : ''}`, role: 'status' },
    h('span', { class: 'ec-banner-big' }, last.result.status), h('span', null, `${fullName(s)} checked in at ${time(last.at)}${last.manual ? ' after a manual ID check' : ` (confidence ${last.result.confidence.toFixed(4)})`}.`),
    h('span', { class: 'ec-seat' }, last.result.seat ? ['Seat ', h('b', null, last.result.seat)] : 'No seat allocated: free seating'));
  return h('div', { class: 'ec-banner bad', role: 'status' }, h('span', { class: 'ec-banner-big' }, 'REFUSED'), h('span', null, `${fullName(s)}: ${last.result.reason} No attendance record was created.`));
}

export function checkinPage(ctx) {
  const now = Date.now(), st = ctx.state;
  const sessions = checkinSessions(st, ctx.user, now);
  const simLine = h('p', { class: 'k-callout ec-simline' }, simBadge(), ' Face matching, liveness and the geofence are simulated in this browser build: no face recognition runs and no location is read. With the camera, only image quality is really measured, and frames never leave the browser.');
  if (!sessions.length) return frag(pageHeader({ title: 'Check-in station', subtitle: 'Verify each student at the exam door.' }), simLine,
    emptyState({ title: 'No sessions to check in', text: 'You have no open sessions in the next 24 hours. Sessions open for check-in 30 minutes before they start.', action: linkButton('Go to dashboard', '#/', 'primary') }));
  if (!sessions.some(s => s.id === picked.checkin)) { picked.checkin = (sessions.find(s => sessionStatus(s, now) === 'IN_PROGRESS') || sessions[0]).id; ci.studentId = null; }
  const session = findSession(st, picked.checkin);
  const head = pageHeader({ title: 'Check-in station', subtitle: `${sessionTitle(st, session)} · ${session.hall}. Every verification step and the final decision are shown.` });
  const roster = session.roster.map(id => findStudent(st, id)).filter(Boolean).sort((a, b) => a.studentNo.localeCompare(b.studentNo));
  const recOf = id => st.records.find(r => r.sessionId === session.id && r.studentId === id);
  const selected = ci.studentId ? findStudent(st, ci.studentId) : null;

  // ----- Candidate panel -----
  const sessionSel = h('select', { class: 'k-input', id: 'ec-ci-session', onchange: e => { picked.checkin = Number(e.target.value); ci.studentId = null; ci.last = null; ctx.rerender(); } },
    sessions.map(s => h('option', { value: s.id, selected: s.id === session.id }, `${s.course} · ${s.hall} · ${time(s.start)}–${time(s.end)} (${label(sessionStatus(s, now)).toLowerCase()})`)));
  const studentOpts = roster.map(s => [s.id, `${s.studentNo} · ${fullName(s)}${recOf(s.id) ? ' (checked in)' : !s.template ? ' (not enrolled)' : ''}${s.status !== 'ACTIVE' ? ` (${label(s.status).toLowerCase()})` : ''}`]);
  if (selected && !session.roster.includes(selected.id)) studentOpts.unshift([selected.id, `${selected.studentNo} · ${fullName(selected)} (not on roster)`]);
  const studentSel = h('select', { class: 'k-input', id: 'ec-ci-student', onchange: e => { ci.studentId = e.target.value ? Number(e.target.value) : null; const s = ci.studentId && findStudent(ctx.state, ci.studentId); clear(stageEl).append(s ? sampleFace(s.studentNo) : placeholder('Choose a student, then start verification.')); } },
    h('option', { value: '' }, 'Choose a student'), studentOpts.map(([v, l]) => h('option', { value: v, selected: v === ci.studentId }, l)));
  const scanMsg = h('p', { class: 'k-field-error', id: 'ec-scan-msg', 'aria-live': 'polite', hidden: true });
  const scanInput = h('input', { type: 'text', class: 'k-input', id: 'ec-scan', placeholder: 'e.g. STU-1004', autocomplete: 'off', 'aria-describedby': 'ec-scan-msg' });
  const scanForm = h('form', { class: 'ec-scan', novalidate: true, onsubmit: e => {
    e.preventDefault();
    const q = scanInput.value.trim().toUpperCase();
    const found = q && st.students.find(s => s.studentNo.toUpperCase() === q || s.studentNo.toUpperCase() === `STU-${q}`);
    if (!found) { scanMsg.textContent = q ? `No student with ID ${q}.` : 'Enter or scan a student ID.'; scanMsg.hidden = false; scanInput.focus(); return; }
    ci.studentId = found.id; ci.last = null;
    toast(session.roster.includes(found.id) ? `${fullName(found)} selected.` : `${fullName(found)} is not on this roster; verification will refuse them.`, session.roster.includes(found.id) ? 'info' : 'error');
    ctx.rerender();
  } }, h('div', { class: 'k-field' }, h('label', { for: 'ec-scan' }, 'Scan or type student ID'), h('div', { class: 'ec-row nowrap' }, scanInput, h('button', { type: 'submit', class: 'k-btn' }, 'Find')), scanMsg));
  const scenarioSel = h('select', { class: 'k-input', id: 'ec-ci-scenario', onchange: e => { ci.scenario = e.target.value; } },
    Object.entries(SCENARIOS).map(([k, v]) => h('option', { value: k, selected: k === ci.scenario }, v)));
  const btnSample = button('Verify with sample face', () => run('sample'), 'primary');
  const btnCam = button('Verify with camera', () => run('camera'), 'ghost', { disabled: !cameraSupported() });

  // ----- Verification panel -----
  const stageEl = makeStage(selected ? sampleFace(selected.studentNo) : placeholder('Choose a student, then start verification.'), true);
  const steps = h('ol', { class: 'ec-steps', 'aria-label': 'Verification steps' });
  const bannerBox = h('div', { class: 'ec-banner-box' });
  if (ci.last && ci.last.sessionId === session.id) {
    ci.last.result.steps.forEach(s => steps.append(stepItem(s, stepState(s))));
    bannerBox.append(banner(ci.last, st));
  } else CHECKIN_STEPS.forEach(s => steps.append(h('li', { class: 'ec-step idle' }, h('span', { class: 'ec-step-ico', 'aria-hidden': 'true' }, '○'),
    h('div', { class: 'ec-step-body' }, h('div', { class: 'ec-step-head' }, h('b', null, s.title), s.simulated ? simBadge() : null)))));

  async function run(source) {
    if (ci.running) return;
    const student = ci.studentId ? findStudent(ctx.state, ci.studentId) : null;
    if (!student) { toast('Choose a student first.', 'error'); studentSel.focus(); return; }
    ci.running = true; btnSample.disabled = btnCam.disabled = true;
    clear(bannerBox); clear(steps);
    const face = simulateFace(Math.random, ci.scenario);
    const faceSeed = ci.scenario === 'IMPOSTOR' ? `${student.studentNo}-other` : student.studentNo;
    let video = null;
    try {
      if (source === 'camera') {
        video = cameraVideo(); clear(stageEl).append(video);
        try { await startCamera(video); await wait(300); }
        catch (e) { video = null; toast(`${cameraError(e)} Using the sample face.`, 'error'); }
      }
      if (!video) clear(stageEl).append(sampleFace(faceSeed));
      // Liveness (simulated): eye aspect ratio trace with two blinks
      const liveLi = stepItem(CHECKIN_STEPS[0], 'run'); steps.append(liveLi);
      const ear = h('div', { class: 'ec-ear', 'aria-hidden': 'true' }); stageEl.append(ear);
      for (let i = 0; i < face.ear.length; i++) {
        const v = face.ear[i];
        ear.append(h('i', { class: v < 0.25 ? 'lo' : '', style: { height: `${Math.round(v * 140)}px` } }));
        if (!video && ci.scenario !== 'SPOOF' && (i === 9 || i === 19 || i === 11 || i === 21)) { const f = stageEl.querySelector('.ec-face'); if (f) f.replaceWith(sampleFace(faceSeed, i === 9 || i === 19)); }
        await wait(50);
      }
      const measured = video ? measureVideo(video) : null;
      stopCamera();
      if (video) { video.srcObject = null; clear(stageEl).append(placeholder('Camera stopped. The frame was measured for quality and discarded.')); }
      const t = Date.now();
      const result = evaluateCheckIn({ state: ctx.state, sessionId: session.id, studentId: student.id, now: t,
        face: { blinks: face.blinks, quality: measured ? measured.quality : face.sampleQuality, qualitySource: measured ? 'camera' : 'sample', similarity: face.similarity, maxOther: face.maxOther },
        location: { distanceM: face.distanceM } });
      clear(steps);
      for (let i = 0; i < result.steps.length; i++) {
        const s = result.steps[i];
        if (s.ok === null) { steps.append(stepItem(s, 'skip')); continue; }
        const li = stepItem(s, 'run'); steps.append(li);
        await wait(i === 0 ? 60 : 240);
        li.replaceWith(stepItem(s, stepState(s)));
      }
      ci.last = { result, studentId: student.id, sessionId: session.id, at: t };
      ci.studentId = result.ok ? null : student.id;
      ci.running = false;
      ctx.store.update(x => recordCheckIn(x, { result, sessionId: session.id, studentId: student.id, user: ctx.user, now: t, source: measured ? 'camera' : 'sample' }));
      result.ok ? toast(`${fullName(student)} checked in: ${result.status}.`) : toast(`${fullName(student)} refused: ${result.reason}`, 'error');
    } finally {
      stopCamera();
      ci.running = false; btnSample.disabled = false; btnCam.disabled = !cameraSupported();
    }
  }

  async function admitDialog(student) {
    let ok = false;
    await formDialog({ title: `Admit after ID check · ${fullName(student)}`, submitLabel: 'Admit student',
      intro: h('div', null, h('p', { class: 'k-muted' }, 'Use this when the face check fails but the student shows a valid physical ID card. Eligibility and the check-in window still apply. The admission is marked MANUAL on the board and kept in the audit log.')),
      fields: [
        { name: 'idChecked', label: `I compared ${student.first}'s ID card photo and number (${student.studentNo}) with the person in front of me`, type: 'checkbox', value: false },
        { name: 'reason', label: 'What you checked', type: 'textarea', required: true, maxlength: RULES.reasonMax, rows: 2, placeholder: 'e.g. Student card checked, photo matches; face check failed in poor light' }
      ],
      onSubmit: v => { const r = commit(ctx.store, x => manualAdmit(x, { sessionId: session.id, studentId: student.id, reason: v.reason, idChecked: v.idChecked, user: ctx.user, now: Date.now() })); if (r.ok) { ok = true; ci.last = { result: { ok: true, status: r.record.status, seat: session.seats?.[student.id] || null, steps: [] }, manual: true, studentId: student.id, sessionId: session.id, at: r.record.time }; ci.studentId = null; } return asForm(r); } });
    if (ok) toast(`${fullName(student)} admitted after a manual ID check.`);
  }
  const failedFace = selected && faceFailedFor(st, session.id, selected.id) && !recOf(selected.id);
  if (failedFace) bannerBox.append(h('div', { class: 'ec-manual' }, h('p', null, 'The face check failed. If the student has a valid ID card, you can admit them manually.'), button('Admit after ID check', () => admitDialog(selected), 'ghost', { size: 'sm' })));

  // ----- Recent activity for this session -----
  const stats = sessionStats(st, session, now);
  const recent = st.records.filter(r => r.sessionId === session.id).sort((a, b) => b.time - a.time).slice(0, 6);
  const refused = st.attempts.filter(a => a.sessionId === session.id).sort((a, b) => b.time - a.time).slice(0, 3);

  return frag(head, simLine,
    h('div', { class: 'k-grid side ec-ci' },
      card({ title: 'Verification', subtitle: selected ? `${fullName(selected)} · ${selected.studentNo}` : 'No student selected', body: h('div', { class: 'ec-verify' }, stageEl, bannerBox, steps) }),
      card({ title: 'Candidate', body: h('div', { class: 'k-form' },
        fieldBox('Exam session', sessionSel, windowText(session, now, st.settings)),
        scanForm,
        fieldBox('Student on roster', studentSel, `${stats.checkedIn} of ${stats.roster} checked in.`),
        fieldBox('Simulation scenario', scenarioSel, 'Demo control: choose what the simulated face, liveness and location steps return.'),
        h('div', { class: 'ec-row' }, btnSample, btnCam),
        !cameraSupported() ? h('p', { class: 'k-hint' }, 'This browser has no camera support; use the sample face.') : h('p', { class: 'k-hint' }, 'The camera starts only when you press "Verify with camera" and stops as soon as the frame is measured.')) })),
    card({ title: 'Latest at this session', actions: [linkButton('Attendance board', '#/attendance', 'ghost', 'sm')], body: recent.length || refused.length
      ? h('ul', { class: 'ec-feed' },
        recent.map(r => { const s = findStudent(st, r.studentId); return h('li', null, h('span', { class: 'ec-feed-when' }, time(r.time)), h('span', null, h('b', null, fullName(s)), ' ', statusBadge(r.status), r.method === 'MANUAL_ID' ? [' ', h('span', { class: 'k-badge info' }, 'MANUAL')] : '', r.override ? ' (override)' : '', session.seats?.[r.studentId] ? ` · seat ${session.seats[r.studentId]}` : '')); }),
        refused.map(a => { const s = findStudent(st, a.studentId); return h('li', null, h('span', { class: 'ec-feed-when' }, time(a.time)), h('span', null, h('b', null, fullName(s)), ' ', badge('Refused', 'bad'), ` ${a.reason}`)); }))
      : h('p', { class: 'k-muted' }, `No one has checked in yet. ${windowText(session, now, st.settings)}`) })
  );
}
