// Face enrolment: the enrolment dialog (sample face or camera, with consent) and the enrolment overview page.
import { h, clear } from '../../kit/dom.js';
import { openModal, toast, confirmDialog } from '../../kit/ui.js';
import { pageHeader, statCards, card, button, badge } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { date, pct, num } from '../../kit/format.js';
import { RULES, aggregateEnrolment, sampleFrameQualities, enrolStudent, deleteTemplate, validateEnrolment, fullName, nextSessionFor, sessionStatus } from '../rules.js';
import { startCamera, stopCamera, measureVideo, cameraError, cameraSupported } from '../camera.js';
import { sampleFace, stage as makeStage, cameraVideo } from './face.js';
import { frag, templateBadge, simBadge } from './common.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const randomRef = () => {
  const b = new Uint8Array(16);
  (globalThis.crypto && crypto.getRandomValues) ? crypto.getRandomValues(b) : b.forEach((_, i) => { b[i] = Math.floor(Math.random() * 256); });
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
};

/** Opens the enrolment dialog for one student. */
export function openEnrolment(ctx, student) {
  const pre = validateEnrolment({ student, consent: true, aggregate: { ok: true } });
  if (!pre.ok) { toast(pre.error, 'error'); return; }
  let result = null, source = null, busy = false;
  const stageEl = makeStage(sampleFace(student.studentNo));
  const log = h('div', { class: 'ec-log', role: 'status', 'aria-live': 'polite' },
    `Tick the consent box, then choose a source. ${RULES.enrolFrames} frames are captured; frames under quality ${RULES.frameQuality} are dropped and the best ${RULES.enrolTopFrames} are averaged into one template.`);
  const err = h('p', { class: 'k-form-error', role: 'alert', hidden: true });
  const consent = h('input', { type: 'checkbox', id: 'ec-consent', onchange: () => { syncButtons(); err.hidden = true; } });
  const btnSample = button('Use sample face', () => capture('sample'), 'primary', { size: 'sm' });
  const btnCam = button('Use my camera', () => capture('camera'), 'ghost', { size: 'sm' });
  const syncButtons = () => { btnSample.disabled = btnCam.disabled = busy || !consent.checked; if (!cameraSupported()) btnCam.disabled = true; };
  syncButtons();

  async function capture(src) {
    busy = true; syncButtons(); err.hidden = true; result = null;
    let video = null;
    if (src === 'camera') {
      video = cameraVideo(); clear(stageEl).append(video);
      try { await startCamera(video); }
      catch (e) { clear(stageEl).append(sampleFace(student.studentNo)); log.textContent = `${cameraError(e)} Use the sample face instead.`; busy = false; syncButtons(); return; }
      await wait(400);
    } else clear(stageEl).append(sampleFace(student.studentNo));
    const made = sampleFrameQualities(Math.random);
    const frames = [];
    for (let i = 0; i < RULES.enrolFrames; i++) {
      await wait(170);
      const q = video ? (measureVideo(video)?.quality ?? 0) : made[i];
      frames.push(q);
      log.textContent = `Frame ${i + 1} of ${RULES.enrolFrames}: quality ${q.toFixed(2)}`;
    }
    stopCamera();
    if (video) { video.srcObject = null; clear(stageEl).append(sampleFace(student.studentNo)); }
    result = aggregateEnrolment(frames); source = src;
    clear(log).append(h('div', null,
      h('ul', { class: 'ec-frames', 'aria-label': 'Frame qualities' }, frames.map((q, i) => {
        const use = result.keptIdx.includes(i), drop = q < RULES.frameQuality;
        return h('li', { class: 'ec-fq ' + (use ? 'use' : drop ? 'drop' : '') }, q.toFixed(2), h('span', { class: 'sr-only' }, use ? ' used' : drop ? ' dropped' : ' not used'));
      })),
      h('p', null, result.ok
        ? `Kept the best ${result.used} frames at or above ${RULES.frameQuality}; template quality ${result.quality.toFixed(2)}. Ready to save.`
        : result.error),
      src === 'camera' ? h('p', { class: 'k-muted' }, 'Brightness, contrast and sharpness were measured from your camera frames; face size, pose and symmetry are fixed estimates because no face detector runs here. The frames were discarded.') : null));
    busy = false; syncButtons();
  }

  openModal({
    title: `Enrol face: ${fullName(student)}`, size: 'lg',
    onClose: () => stopCamera(),
    body: h('div', { class: 'ec-enrol' },
      h('p', { class: 'k-callout' }, simBadge(), ' No face is detected or encoded in this browser build: the saved template is a placeholder. Only image quality is really measured when you use the camera, and nothing leaves the browser.'),
      h('div', { class: 'ec-enrol-grid' },
        h('div', null, stageEl, h('div', { class: 'ec-row' }, btnSample, btnCam)),
        h('div', { class: 'k-form' },
          h('div', { class: 'k-field check' }, h('label', { for: 'ec-consent', class: 'k-check' }, consent, h('span', null, `${student.first} consents to the processing of their face image for exam identity checks`)),
            h('p', { class: 'k-hint' }, 'Required before capture. The camera starts only when you press "Use my camera".')),
          log, err))),
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      { label: student.template ? 'Replace template' : 'Save template', kind: 'primary', onClick: close => {
        if (busy) return;
        const r = ctx.store.update(s => enrolStudent(s, { studentId: student.id, consent: consent.checked, aggregate: result, source, ref: randomRef(), user: ctx.user, now: Date.now() }));
        if (!r.ok) { err.textContent = r.error; err.hidden = false; return; }
        close(true);
        toast(`Face template saved for ${fullName(student)}.`);
      } }
    ]
  });
}

export async function removeTemplate(ctx, student) {
  const ok = await confirmDialog({ title: 'Delete face template?', message: `${fullName(student)} will not be able to check in with face verification until they enrol again.`, confirmLabel: 'Delete template', danger: true });
  if (!ok) return;
  const r = ctx.store.update(s => deleteTemplate(s, { studentId: student.id, user: ctx.user, now: Date.now() }));
  r.ok ? toast('Face template deleted.') : toast(r.error, 'error');
}

export function enrolmentPage(ctx) {
  const now = Date.now(), st = ctx.state;
  const active = st.students.filter(s => s.status === 'ACTIVE');
  const enrolled = active.filter(s => s.template);
  const rows = active.map(s => ({ s, next: nextSessionFor(st, s.id, now) }));
  const soon = rows.filter(r => !r.s.template && r.next).length;
  return frag(
    pageHeader({ title: 'Face enrolment', subtitle: 'Every active student needs a face template before they can check in with face verification. Enrolment here is simulated: the template is a placeholder and only image quality is measured.' }),
    statCards([
      { label: 'Active students', value: num(active.length) },
      { label: 'Enrolled', value: num(enrolled.length), tone: 'ok' },
      { label: 'Not enrolled', value: num(active.length - enrolled.length), tone: active.length - enrolled.length ? 'warn' : 'ok', hint: soon ? `${soon} with an exam coming up` : null },
      { label: 'Coverage', value: pct(active.length ? enrolled.length / active.length : 0), tone: 'info' }
    ]),
    card({ title: 'Active students', body: dataTable({
      id: 'enrolment', caption: 'Enrolment status of active students', rows,
      search: { placeholder: 'Search by name or student ID', fields: [r => r.s.studentNo, r => fullName(r.s)] },
      filters: [
        { key: 'tpl', label: 'Enrolment', options: [['no', 'Not enrolled'], ['yes', 'Enrolled']], test: (r, v) => (v === 'yes') === !!r.s.template },
        { key: 'prog', label: 'Programmes', options: st.programmes.map(p => [p.code, p.name]), test: (r, v) => r.s.programme === v }
      ],
      sort: { key: 'tpl', dir: 'asc' },
      columns: [
        { key: 'no', label: 'Student ID', sort: r => r.s.studentNo, render: r => h('a', { href: `#/students/${r.s.id}`, class: 'k-mono' }, r.s.studentNo) },
        { key: 'name', label: 'Name', primary: true, sort: r => fullName(r.s), render: r => fullName(r.s) },
        { key: 'prog', label: 'Programme', sort: r => r.s.programme, render: r => r.s.programme },
        { key: 'tpl', label: 'Template', sort: r => r.s.template ? 1 : 0, render: r => templateBadge(r.s) },
        { key: 'q', label: 'Quality', align: 'right', sort: r => r.s.template ? r.s.template.quality : -1, render: r => r.s.template ? r.s.template.quality.toFixed(2) : '—' },
        { key: 'at', label: 'Enrolled on', hideSm: true, sort: r => r.s.template ? r.s.template.at : 0, render: r => r.s.template ? date(r.s.template.at) : '—' },
        { key: 'next', label: 'Next exam', sort: r => r.next ? r.next.start : Infinity, render: r => r.next ? h('span', null, `${r.next.course} · ${date(r.next.start)}`, sessionStatus(r.next, now) === 'IN_PROGRESS' ? [' ', badge('Now', 'ok')] : null) : '—' }
      ],
      actions: r => [button(r.s.template ? 'Re-enrol' : 'Enrol face', () => openEnrolment(ctx, r.s), r.s.template ? 'ghost' : 'primary', { size: 'xs', aria: `${r.s.template ? 'Re-enrol' : 'Enrol'} ${fullName(r.s)}` })],
      empty: { title: 'No active students', text: 'Register students first, then enrol their faces.' }
    }) })
  );
}
