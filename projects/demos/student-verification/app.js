// Student Verification & Exam Attendance — in-browser recreation.
// The real system: Spring Boot services (auth, attendance), React frontends, PostgreSQL, and a Python Flask
// face service. Here face matching and liveness are SIMULATED: no face recognition runs in the browser.
// The thresholds and check-in rules shown are the ones the real services use.
(() => {
  'use strict';
  const { h, clear, store, toast, modal, confirmBox, field, input, select, values, table, dt, initials, chrome, onReset } = Demo;
  const root = document.getElementById('app');
  const APP = 'Exam Attendance';
  const RULES = { enrolQuality: 0.45, frameQuality: 0.35, verifyQuality: 0.35, similarity: 0.55, uniqOther: 0.70, uniqMargin: 0.10, confidence: 0.80, earlyMin: 30, lateMin: 15 };
  const MIN = 60000;

  const seed = () => {
    const t = Date.now();
    const stu = (id, f, l, status = 'ACTIVE') => ({ id, first: f, last: l, email: `${f.toLowerCase()}.${l.toLowerCase()}@uni.example`, status, template: null });
    const s = [stu('STU-1001', 'Abebe', 'Sample'), stu('STU-1002', 'Bethel', 'Example'), stu('STU-1003', 'Chala', 'Demo'), stu('STU-1004', 'Dina', 'Placeholder'),
      stu('STU-1005', 'Elias', 'Testcase'), stu('STU-1006', 'Feven', 'Mockdata'), stu('STU-1007', 'Girma', 'Fixture', 'SUSPENDED'), stu('STU-1008', 'Hiwot', 'Specimen')];
    // Pre-enrol most students so check-in can be tried straight away
    s.forEach((x, i) => { if (i < 7) x.template = fakeTemplate(x.id, 0.62 + (i % 3) * 0.08, 'sample', t - (10 - i) * 864e5); });
    return {
      anchor: t,
      students: s,
      sessions: [
        { id: 'S1', code: 'SE-401', name: 'Software Architecture', hall: 'Hall A', start: t - 5 * MIN, dur: 120, cap: 6, invigilator: 'Invigilator Demo', type: 'Final' },
        { id: 'S2', code: 'SE-412', name: 'Distributed Systems', hall: 'Hall B', start: t - 25 * MIN, dur: 90, cap: 6, invigilator: 'Invigilator Demo', type: 'Midterm' },
        { id: 'S3', code: 'CS-330', name: 'Database Systems', hall: 'Hall A', start: t + 3 * 60 * MIN, dur: 120, cap: 8, invigilator: 'Invigilator Demo', type: 'Final' },
        { id: 'S4', code: 'CS-210', name: 'Data Structures', hall: 'Hall C', start: t - 26 * 60 * MIN, dur: 120, cap: 8, invigilator: 'Invigilator Demo', type: 'Final' }
      ],
      records: [
        { session: 'S2', student: 'STU-1001', time: t - 27 * MIN, method: 'FACIAL_RECOGNITION', confidence: 0.9132, status: 'PRESENT', override: null },
        { session: 'S2', student: 'STU-1003', time: t - 8 * MIN, method: 'FACIAL_RECOGNITION', confidence: 0.8841, status: 'LATE', override: null },
        ...['STU-1001', 'STU-1002', 'STU-1003', 'STU-1005', 'STU-1006'].map((id, i) => ({ session: 'S4', student: id, time: t - 26 * 60 * MIN - (20 - i * 6) * MIN, method: 'FACIAL_RECOGNITION', confidence: 0.86 + i * 0.015, status: i === 4 ? 'LATE' : 'PRESENT', override: null })),
        { session: 'S4', student: 'STU-1004', time: t - 26 * 60 * MIN, method: 'MANUAL_VERIFICATION', confidence: null, status: 'EXCUSED', override: { by: 'Admin Demo', reason: 'Medical certificate' } }
      ]
    };
  };
  // A stand-in for an encrypted face template: an opaque id plus the enrolment metadata the real service stores.
  function fakeTemplate(studentId, quality, mode, when = Date.now(), frames = 5) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return { ref: [...bytes].map(b => b.toString(16).padStart(2, '0')).join(''), quality: Math.round(quality * 1000) / 1000, mode, frames, at: when, dims: 512 };
  }
  const db = store('student-verification', seed);
  const D = () => db.data;
  // Keep the sample timetable around "now": shift every time by how long ago the data was anchored.
  (function reanchor() {
    const delta = Date.now() - D().anchor;
    if (delta < MIN) return;
    D().sessions.forEach(s => s.start += delta); D().records.forEach(r => r.time += delta);
    D().students.forEach(s => { if (s.template) s.template.at += delta; });
    D().anchor += delta; db.save();
  })();

  const stu = id => D().students.find(s => s.id === id);
  const ses = id => D().sessions.find(s => s.id === id);
  const sesStatus = s => { const n = Date.now(); return n < s.start ? 'SCHEDULED' : n < s.start + s.dur * MIN ? 'IN_PROGRESS' : 'COMPLETED'; };
  const statusChip = st => h('span', { class: 'chip ' + ({ PRESENT: 'ok', LATE: 'warn', ABSENT: 'bad', EXCUSED: 'info', IN_PROGRESS: 'ok', SCHEDULED: 'info', COMPLETED: '', CANCELLED: 'bad' }[st] || '') }, st.replace('_', ' '));
  const hm = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const recFor = sid => D().records.filter(r => r.session === sid);

  let me = null, tab = 'dash';
  const ACCOUNTS = [
    { name: 'Admin Demo', username: 'admin', role: 'ADMINISTRATOR' },
    { name: 'Invigilator Demo', username: 'invigilator', role: 'INVIGILATOR' }
  ];
  function render() {
    if (!me) return renderLogin();
    const tabs = me.role === 'ADMINISTRATOR'
      ? [['dash', 'Dashboard'], ['students', 'Students & enrolment'], ['sessions', 'Exam sessions'], ['checkin', 'Check-in'], ['attendance', 'Attendance'], ['reports', 'Reports']]
      : [['dash', 'Dashboard'], ['checkin', 'Check-in'], ['attendance', 'Live attendance'], ['sessions', 'Exam sessions']];
    const body = chrome({ root, appName: APP, mark: 'EA', user: me.name, role: me.role === 'ADMINISTRATOR' ? 'Administrator' : 'Invigilator',
      tabs: tabs.map(([id, label]) => ({ id, label })), current: tab, onTab: t => { stopCam(); tab = t; render(); document.getElementById('app-body').focus(); },
      onSignOut: () => { stopCam(); me = null; tab = 'dash'; render(); } });
    ({ dash: dashView, students: studentsView, sessions: sessionsView, checkin: checkinView, attendance: attendanceView, reports: reportsView })[tab](body);
  }
  function renderLogin() {
    clear(root);
    root.append(h('div', { class: 'app-bar' }, h('div', { class: 'app-name' }, h('i', { 'aria-hidden': 'true' }, 'EA'), 'Student Verification & Exam Attendance')),
      h('div', { class: 'app-body' }, h('div', { class: 'signin' },
        h('div', { class: 'panel2' }, h('h2', null, 'How this demo works'),
          h('ol', { class: 'steps2' },
            h('li', null, h('b', null, 'Enrol'), ' a student’s face (administrator). Use your webcam, or a sample face if you prefer not to.'),
            h('li', null, h('b', null, 'Check in'), ' at the exam door (invigilator): a liveness step, then a face match against the enrolled template.'),
            h('li', null, h('b', null, 'Attendance'), ' updates live as PRESENT or LATE, with overrides, reports and a CSV export.')),
          h('p', { class: 'note2' }, 'The camera is optional and only starts when you press a camera button. Frames are analysed in this page and never stored or sent anywhere. The face match itself is simulated.')),
        h('div', null, h('h2', null, 'Demo accounts'), h('p', { class: 'sub-h' }, 'Pick a role. The real system also has faculty and student roles.'),
          h('div', { class: 'accounts' }, ACCOUNTS.map(a => h('button', { type: 'button', class: 'acct', onclick: () => { me = a; tab = 'dash'; render(); } },
            h('span', { class: 'av', 'aria-hidden': 'true' }, initials(a.name)), h('b', null, a.name), h('small', null, a.role), h('span', { class: 'go' }, 'Sign in →'))))))));
  }

  // ---------- Dashboard (monitoring) ----------
  function dashView(body) {
    const active = D().sessions.filter(s => sesStatus(s) !== 'COMPLETED').sort((a, b) => a.start - b.start);
    const live = D().sessions.filter(s => sesStatus(s) === 'IN_PROGRESS');
    const liveRecs = D().records.filter(r => live.some(s => s.id === r.session));
    body.append(h('h2', null, `Welcome, ${me.name}`), h('p', { class: 'sub-h' }, 'Live view of today’s exam sessions.'),
      h('dl', { class: 'stats' },
        [['Active sessions', live.length], ['Students present', liveRecs.filter(r => r.status === 'PRESENT').length], ['Students late', liveRecs.filter(r => r.status === 'LATE').length],
          ['Enrolled faces', D().students.filter(s => s.template).length + ' / ' + D().students.length], ['Manual overrides', D().records.filter(r => r.override).length]]
          .map(([k, v]) => h('div', { class: 'stat' }, h('dt', null, k), h('dd', null, String(v))))),
      h('h3', null, 'Sessions'),
      table([
        { label: 'Course', get: s => `${s.code} · ${s.name}` }, { label: 'Hall', get: s => s.hall },
        { label: 'Time', get: s => `${dt(s.start).slice(5)} – ${hm(s.start + s.dur * MIN)}` },
        { label: 'Status', get: s => statusChip(sesStatus(s)) },
        { label: 'Present / late', cls: 'num', get: s => { const r = recFor(s.id); return `${r.filter(x => x.status === 'PRESENT').length} / ${r.filter(x => x.status === 'LATE').length}`; } },
        { label: 'Attendance rate', cls: 'num', get: s => { const r = recFor(s.id).filter(x => x.status === 'PRESENT' || x.status === 'LATE').length; return Math.round(r / s.cap * 1000) / 10 + '%'; } },
        { label: '', cls: 'acts', get: s => sesStatus(s) === 'COMPLETED' ? null : h('button', { class: 'btn xs acc', type: 'button', onclick: () => { checkState.session = s.id; tab = 'checkin'; render(); } }, 'Check in students') }
      ], active, { caption: 'Sessions', empty: 'No upcoming sessions.' }));
  }

  // ---------- Camera + image quality (real measurements on real frames; no face detection) ----------
  let stream = null;
  async function startCam(video) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser has no camera support.');
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
    video.srcObject = stream; await video.play();
  }
  function stopCam() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } }
  // Brightness, contrast and sharpness are computed from the pixels, using the real service's weights.
  // Size, pose and symmetry need a face detector, so they are fixed estimates here.
  function frameQuality(src) {
    const c = document.createElement('canvas'); c.width = 160; c.height = 120;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, 160, 120);
    const px = g.getImageData(0, 0, 160, 120).data; const n = 160 * 120; const L = new Float32Array(n);
    let sum = 0; for (let i = 0; i < n; i++) { L[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]; sum += L[i]; }
    const mean = sum / n; let v = 0; for (let i = 0; i < n; i++) v += (L[i] - mean) ** 2; const sd = Math.sqrt(v / n);
    let lap = 0, cnt = 0;
    for (let y = 1; y < 119; y++) for (let x = 1; x < 159; x++) { const i = y * 160 + x; const l = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - 160] - L[i + 160]; lap += l * l; cnt++; }
    const sharp = Math.min(1, (lap / cnt) / 400), bright = Math.max(0, 1 - Math.abs(mean - 128) / 128), contrast = Math.min(1, sd / 64);
    const size = 0.8, pose = 0.8, sym = 0.8;
    const q = 0.22 * sharp + 0.20 * bright + 0.18 * contrast + 0.13 * size + 0.20 * pose + 0.07 * sym;
    return { q: Math.round(q * 1000) / 1000, sharp, bright, contrast };
  }
  // Sample face: a drawn avatar, so the demo works with no camera at all.
  function sampleFace(seedStr, blink = false) {
    const hh = [...seedStr].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 3);
    const eye = blink ? '<rect x="-9" y="-1" width="18" height="2.5" rx="1.2" fill="#1f2937"/>' : '<ellipse rx="7" ry="5" fill="#fff"/><circle r="3.2" fill="#1f2937"/>';
    const svg = h('div', { class: 'face', 'aria-hidden': 'true' });
    svg.innerHTML = `<svg viewBox="0 0 200 200" width="100%" height="100%"><rect width="200" height="200" fill="hsl(${hh} 30% 18%)"/>
      <ellipse cx="100" cy="196" rx="70" ry="40" fill="hsl(${(hh + 180) % 360} 35% 40%)"/><rect x="88" y="132" width="24" height="26" fill="#8d5a3b"/>
      <ellipse cx="100" cy="98" rx="46" ry="54" fill="#a86b45"/><path d="M54 92 Q58 38 100 40 Q144 38 146 92 Q140 62 100 60 Q62 62 54 92Z" fill="#1c1410"/>
      <g transform="translate(82 98)">${eye}</g><g transform="translate(118 98)">${eye}</g>
      <path d="M98 104 Q94 118 100 120" stroke="#6b3f26" stroke-width="2.5" fill="none"/><path d="M86 132 Q100 140 114 132" stroke="#5b2a1a" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;
    return svg;
  }

  // ---------- Students & enrolment ----------
  function studentsView(body) {
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Students'), h('p', { class: 'sub-h' }, 'Register students and enrol their face templates. Only ACTIVE students can check in.')),
      h('button', { class: 'btn sm acc', type: 'button', onclick: addStudent }, '+ Register student')),
      table([
        { label: 'Student ID', get: s => h('span', { class: 'mono' }, s.id) }, { label: 'Name', get: s => `${s.first} ${s.last}` }, { label: 'Email', get: s => s.email },
        { label: 'Status', get: s => h('span', { class: 'chip ' + (s.status === 'ACTIVE' ? 'ok' : 'bad') }, s.status) },
        { label: 'Face template', get: s => s.template ? h('span', null, h('span', { class: 'chip ok' }, 'Enrolled'), ' ', h('small', { class: 'muted' }, `quality ${s.template.quality.toFixed(2)} · ${s.template.frames} frame${s.template.frames > 1 ? 's' : ''}`)) : h('span', { class: 'chip warn' }, 'Not enrolled') },
        { label: 'Actions', cls: 'acts', get: s => [h('button', { class: 'btn xs acc', type: 'button', onclick: () => enrol(s) }, s.template ? 'Re-enrol' : 'Enrol face'),
          s.template ? h('button', { class: 'btn xs', type: 'button', onclick: async () => { if (await confirmBox('Delete template?', `Delete the face template for ${s.first} ${s.last}? They will need to enrol again before checking in.`, 'Delete', true)) { s.template = null; db.save(); render(); } } }, 'Delete template') : null,
          h('button', { class: 'btn xs', type: 'button', onclick: () => { s.status = s.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'; db.save(); render(); } }, s.status === 'ACTIVE' ? 'Suspend' : 'Activate')] }
      ], D().students, { caption: 'Students' }),
      h('p', { class: 'foot-note' }, 'In the real system the template is a 512-number face embedding, encrypted at rest and stored per student. Here it is an opaque placeholder; no face data is kept.'));
  }
  async function addStudent() {
    const next = 'STU-' + (1001 + D().students.length + Math.floor(Math.random() * 10) * 0);
    const body = h('div', { class: 'form' }, field('Student ID', input('id', { value: next, class: 'mono' })),
      h('div', { class: 'grid2' }, field('First name', input('first')), field('Last name', input('last'))), field('Email', input('email', { type: 'email' })),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'consent' }), 'Student consents to biometric processing'));
    const r = await modal({ title: 'Register student', body, actions: [{ label: 'Cancel', value: null }, { label: 'Register', value: 'ok', cls: 'acc', submit: true }],
      validate: f => { const v = values(f);
        if (!v.id.trim() || v.id.trim().length > 20) return 'Student ID is required (up to 20 characters).';
        if (stu(v.id.trim())) return 'That student ID already exists.';
        if (!v.first.trim() || !v.last.trim()) return 'First and last name are required.';
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) return 'Enter a valid email.';
        if (D().students.some(s => s.email.toLowerCase() === v.email.trim().toLowerCase())) return 'That email is already registered.';
        if (!v.consent) return 'Consent to biometric processing is required before enrolment.';
        return null; } });
    if (!r) return; const v = values(r.form);
    D().students.push({ id: v.id.trim(), first: v.first.trim(), last: v.last.trim(), email: v.email.trim(), status: 'ACTIVE', template: null }); db.save();
    toast('Student registered. Enrol their face next.', 'ok'); render();
  }
  async function enrol(s) {
    const stage = h('div', { class: 'cam' }, sampleFace(s.id));
    const log = h('div', { class: 'qlog', role: 'status', 'aria-live': 'polite' }, 'Choose a source. Eight frames are captured; frames under quality 0.35 are dropped and the best five are averaged into one template.');
    const btnCam = h('button', { type: 'button', class: 'btn sm' }, 'Use my camera');
    const btnSample = h('button', { type: 'button', class: 'btn sm acc' }, 'Use sample face');
    let result = null;
    const r = modal({ title: `Enrol face: ${s.first} ${s.last}`, body: h('div', { class: 'form' }, stage, h('div', { class: 'btn-row' }, btnSample, btnCam), log),
      actions: [{ label: 'Cancel', value: null }, { label: 'Save template', value: 'ok', cls: 'acc', submit: true }],
      validate: () => result ? (result.ok ? null : 'Quality too low to enrol. Improve lighting and try again.') : 'Capture frames first.' });
    async function capture(source) {
      btnCam.disabled = btnSample.disabled = true;
      const frames = [];
      for (let i = 0; i < 8; i++) {
        await new Promise(res => setTimeout(res, 180));
        let q = source === 'cam' ? frameQuality(stage.querySelector('video')).q : (i === 2 ? 0.31 : 0.6 + Math.random() * 0.3);
        frames.push(Math.round(q * 1000) / 1000);
        log.textContent = `Frame ${i + 1}/8 · quality ${q.toFixed(2)}`;
      }
      stopCam();
      const kept = frames.filter(q => q >= RULES.frameQuality).sort((a, b) => b - a).slice(0, 5);
      const avg = kept.length ? kept.reduce((a, b) => a + b, 0) / kept.length : 0;
      result = { ok: kept.length > 0 && avg >= RULES.frameQuality, avg, kept, frames, source };
      clear(log).append(h('div', { class: 'frames' }, frames.map(q => h('span', { class: 'fq ' + (q >= RULES.frameQuality ? (kept.includes(q) ? 'use' : '') : 'drop'), title: 'frame quality ' + q }, q.toFixed(2)))),
        h('p', null, result.ok ? `Kept ${kept.length} frames (quality ≥ 0.35), averaged quality ${avg.toFixed(2)}. Ready to save.` : 'No frame reached quality 0.35. Try better lighting or hold still.'),
        ...(source === 'cam' ? [h('p', { class: 'muted' }, 'Quality here is measured from real brightness, contrast and sharpness. This demo does not detect faces.')] : []));
      btnCam.disabled = btnSample.disabled = false;
    }
    btnSample.addEventListener('click', () => { clear(stage).append(sampleFace(s.id)); capture('sample'); });
    btnCam.addEventListener('click', async () => {
      const video = h('video', { playsinline: true, muted: true, 'aria-label': 'Camera preview' });
      clear(stage).append(video);
      try { await startCam(video); capture('cam'); }
      catch (e) { clear(stage).append(sampleFace(s.id)); log.textContent = 'Camera not available or permission denied (' + (e.message || e.name) + '). Use the sample face instead.'; }
    });
    const res = await r; stopCam();
    if (!res) return;
    s.template = fakeTemplate(s.id, result.avg, result.source, Date.now(), result.kept.length); db.save();
    toast(`Face template saved for ${s.first} ${s.last}.`, 'ok'); render();
  }

  // ---------- Exam sessions ----------
  function sessionsView(body) {
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Exam sessions'), h('p', { class: 'sub-h' }, 'Status moves from SCHEDULED to IN PROGRESS to COMPLETED with the clock, as the real scheduler does. Sample times follow the current time.'))),
      table([
        { label: 'Course Code', get: s => h('span', { class: 'mono' }, s.code) }, { label: 'Course Name', get: s => s.name },
        { label: 'Date', get: s => dt(s.start).slice(0, 10) }, { label: 'Time', get: s => `${hm(s.start)} – ${hm(s.start + s.dur * MIN)}` },
        { label: 'Hall', get: s => s.hall }, { label: 'Status', get: s => statusChip(sesStatus(s)) },
        { label: 'Capacity', cls: 'num', get: s => `${recFor(s.id).length} / ${s.cap}` },
        { label: 'Attendance', get: s => `${recFor(s.id).filter(r => r.status === 'PRESENT' || r.status === 'LATE').length} present` },
        { label: '', cls: 'acts', get: s => h('button', { class: 'btn xs', type: 'button', onclick: () => { attState.session = s.id; tab = 'attendance'; render(); } }, 'Attendance') }
      ], D().sessions.slice().sort((a, b) => a.start - b.start), { caption: 'Exam sessions' }));
  }

  // ---------- Check-in: liveness + face match + attendance rules ----------
  const checkState = { session: null, student: '', source: 'sample', impostor: false };
  function checkinView(body) {
    const open = D().sessions.filter(s => sesStatus(s) !== 'COMPLETED').sort((a, b) => a.start - b.start);
    if (!checkState.session || !open.some(s => s.id === checkState.session)) checkState.session = (open.filter(s => sesStatus(s) === 'IN_PROGRESS').sort((a, b) => b.start - a.start)[0] || open[0])?.id || null;
    const sSel = select('session', open.map(s => [s.id, `${s.code} · ${s.name} · ${s.hall} · ${hm(s.start)} (${sesStatus(s).replace('_', ' ').toLowerCase()})`]), checkState.session, { id: 'ci-ses', class: 'inp' });
    sSel.addEventListener('change', () => { checkState.session = sSel.value; render(); });
    const stSel = select('student', [['', 'Select student'], ...D().students.map(s => [s.id, `${s.id} · ${s.first} ${s.last}${s.template ? '' : ' (not enrolled)'}`])], checkState.student, { id: 'ci-stu', class: 'inp' });
    stSel.addEventListener('change', () => { checkState.student = stSel.value; });
    const imp = h('input', { type: 'checkbox', checked: checkState.impostor });
    imp.addEventListener('change', () => { checkState.impostor = imp.checked; });
    const stage = h('div', { class: 'cam big' }, h('p', { class: 'muted' }, 'The face appears here during verification.'));
    const steps = h('ol', { class: 'pipeline', 'aria-label': 'Verification steps' });
    const go1 = h('button', { type: 'button', class: 'btn acc' }, 'Verify with sample face');
    const go2 = h('button', { type: 'button', class: 'btn' }, 'Verify with my camera');
    go1.addEventListener('click', () => run('sample'));
    go2.addEventListener('click', () => run('cam'));
    const s = ses(checkState.session);
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Exam check-in'), h('p', { class: 'sub-h' }, 'Liveness check, face match, then the attendance rules. Each step shows its result.'))),
      open.length ? h('div', { class: 'ci' },
        h('div', { class: 'panel2 form' },
          field('Exam session', sSel), field('Student', stSel),
          s ? h('p', { class: 'muted', style: 'font-size:13px;margin:0' }, `Check-in opens ${hm(s.start - RULES.earlyMin * MIN)} · on time until ${hm(s.start + RULES.lateMin * MIN)} · late after that.`) : null,
          h('label', { class: 'check' }, imp, 'Simulate an impostor (someone else’s face)'),
          h('div', { class: 'btn-row' }, go1, go2),
          h('p', { class: 'note2' }, 'Nothing leaves your browser. With the camera, frames are checked for image quality only; the match score is simulated.')),
        h('div', { class: 'panel2' }, stage, steps)) : h('div', { class: 'empty' }, 'No open exam sessions.'));

    async function run(source) {
      const sid = checkState.session, student = stu(checkState.student), session = ses(sid);
      clear(steps);
      if (!student) return toast('Select a student first.', 'bad');
      go1.disabled = go2.disabled = true;
      const step = (label) => { const li = h('li', { class: 'run' }, h('b', null, label), h('span', null, '…')); steps.append(li); return (ok, text) => { li.className = ok === null ? 'skip' : ok ? 'ok' : 'bad'; li.lastChild.textContent = text; return ok; }; };
      const wait = ms => new Promise(r => setTimeout(r, ms));
      let video = null;
      try {
        // 0. Camera or sample
        if (source === 'cam') {
          video = h('video', { playsinline: true, muted: true, 'aria-label': 'Camera preview' }); clear(stage).append(video);
          try { await startCam(video); } catch (e) { clear(stage).append(sampleFace(student.id)); toast('Camera unavailable or not allowed; using the sample face.', 'bad'); source = 'sample'; video = null; }
        }
        if (source === 'sample') clear(stage).append(sampleFace(checkState.impostor ? 'someone-else' : student.id));
        // 1. Liveness: blink detection by eye aspect ratio (from the earlier version of the face service)
        const live = step('Liveness: blink twice');
        const ear = h('div', { class: 'ear', 'aria-hidden': 'true' }); stage.append(ear);
        let blinks = 0, prevClosed = false;
        for (let i = 0; i < 28; i++) {
          const closed = (i >= 9 && i <= 10) || (i >= 19 && i <= 20);
          const val = closed ? 0.12 + Math.random() * 0.06 : 0.29 + Math.random() * 0.05;
          ear.append(h('i', { style: `height:${Math.round(val * 160)}px`, class: val < 0.25 ? 'lo' : '' }));
          if (val < 0.25 && !prevClosed) blinks++; prevClosed = val < 0.25;
          if (source === 'sample' && (i === 9 || i === 19)) { const f = stage.querySelector('.face'); if (f) f.replaceWith(sampleFace(checkState.impostor ? 'someone-else' : student.id, true)); }
          if (source === 'sample' && (i === 11 || i === 21)) { const f = stage.querySelector('.face'); if (f) f.replaceWith(sampleFace(checkState.impostor ? 'someone-else' : student.id)); }
          await wait(55);
        }
        live(true, `${blinks} blinks detected (eye aspect ratio below 0.25). Simulated.`);
        // 2. Image quality
        const qs = step('Image quality ≥ 0.35');
        const q = video ? frameQuality(video).q : 0.62 + Math.random() * 0.25;
        await wait(250);
        if (!qs(q >= RULES.verifyQuality, `quality ${q.toFixed(2)}${video ? ' (measured from your camera)' : ''}`)) throw 'stop';
        // 3. Template exists
        const tp = step('Enrolled template');
        await wait(200);
        if (!tp(!!student.template, student.template ? `found, enrolled ${dt(student.template.at)}` : 'no template: enrol this student first')) throw 'stop';
        // 4. Similarity (simulated) and 1:N uniqueness
        const sm = step('Face match: similarity ≥ 0.55');
        const sim = checkState.impostor ? 0.22 + Math.random() * 0.2 : 0.83 + Math.random() * 0.12;
        const others = D().students.filter(x => x.template && x.id !== student.id).length;
        const maxOther = checkState.impostor ? sim + 0.15 + Math.random() * 0.2 : 0.18 + Math.random() * 0.25;
        await wait(450);
        if (!sm(sim >= RULES.similarity, `similarity ${sim.toFixed(3)} (simulated)`)) throw 'stop';
        const un = step('Uniqueness against other enrolled faces');
        await wait(250);
        const uniq = maxOther < RULES.uniqOther || sim > maxOther + RULES.uniqMargin;
        if (!un(uniq, `closest of ${others} other templates: ${maxOther.toFixed(3)}`)) throw 'stop';
        // 5. Attendance rules (as in the attendance service)
        const ar = step('Attendance rules');
        await wait(250);
        const now = Date.now();
        const fail = m => { ar(false, m); throw 'stop'; };
        if (student.status !== 'ACTIVE') fail(`student is ${student.status}; only ACTIVE students can check in`);
        if (sesStatus(session) === 'COMPLETED') fail('session is completed');
        if (D().records.some(r => r.session === sid && r.student === student.id)) fail('already checked in to this session');
        if (now < session.start - RULES.earlyMin * MIN) fail(`too early: check-in opens at ${hm(session.start - RULES.earlyMin * MIN)}`);
        const conf = Math.round(sim * 10000) / 10000;
        if (conf < RULES.confidence) fail(`confidence ${conf} is below 0.8`);
        const status = now > session.start + RULES.lateMin * MIN ? 'LATE' : 'PRESENT';
        ar(true, `${status} · confidence ${conf} · within the hall geofence (simulated)`);
        D().records.push({ session: sid, student: student.id, time: now, method: 'FACIAL_RECOGNITION', confidence: conf, status, override: null }); db.save();
        stage.append(h('p', { class: 'verdict ok' }, `✓ ${student.first} ${student.last} checked in: ${status}`));
        toast(`Welcome ${student.first} ${student.last}: ${status}`, 'ok');
      } catch (e) {
        if (e !== 'stop') throw e;
        stage.append(h('p', { class: 'verdict bad' }, '✗ Not checked in. The invigilator can verify identity manually and override on the Attendance page.'));
      } finally { stopCam(); if (video) video.srcObject = null; go1.disabled = go2.disabled = false; }
    }
  }

  // ---------- Attendance (live board, override, CSV) ----------
  const attState = { session: null };
  function attendanceView(body) {
    const list = D().sessions.slice().sort((a, b) => a.start - b.start);
    if (!attState.session) attState.session = (list.find(s => sesStatus(s) === 'IN_PROGRESS') || list[0])?.id;
    const s = ses(attState.session);
    const sel = select('s', list.map(x => [x.id, `${x.code} · ${x.name} · ${dt(x.start)}`]), attState.session, { id: 'at-ses', class: 'inp' });
    sel.addEventListener('change', () => { attState.session = sel.value; render(); });
    const recs = recFor(s.id);
    // Students without a record count as absent once the session is over
    const rows = D().students.map(st => ({ st, r: recs.find(r => r.student === st.id) })).filter(x => x.r || sesStatus(s) === 'COMPLETED');
    const canOverride = me.role === 'ADMINISTRATOR' || me.role === 'INVIGILATOR';
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Attendance'), h('p', { class: 'sub-h' }, `${s.hall} · ${statusChipText(s)}`)),
      h('button', { class: 'btn sm', type: 'button', onclick: () => exportCsv(s) }, 'Export CSV')),
      h('div', { class: 'toolbar' }, h('div', { class: 'field' }, h('label', { for: 'at-ses' }, 'Session'), sel)),
      h('dl', { class: 'stats' }, [['Checked in', recs.length + ' / ' + s.cap], ['Present', recs.filter(r => r.status === 'PRESENT').length], ['Late', recs.filter(r => r.status === 'LATE').length],
        ['Absent', recs.filter(r => r.status === 'ABSENT').length + (sesStatus(s) === 'COMPLETED' ? rows.filter(x => !x.r).length : 0)]].map(([k, v]) => h('div', { class: 'stat' }, h('dt', null, k), h('dd', null, String(v))))),
      table([
        { label: 'Student ID', get: x => h('span', { class: 'mono' }, x.st.id) }, { label: 'Name', get: x => `${x.st.first} ${x.st.last}` },
        { label: 'Check-in Time', get: x => x.r ? dt(x.r.time) : '—' },
        { label: 'Method', get: x => x.r ? x.r.method.replace('_', ' ').toLowerCase() : '—' },
        { label: 'Confidence', cls: 'num', get: x => x.r && x.r.confidence != null ? (x.r.confidence * 100).toFixed(1) + '%' : '—' },
        { label: 'Status', get: x => [statusChip(x.r ? x.r.status : 'ABSENT'), x.r && x.r.override ? h('small', { class: 'muted' }, ` override: ${x.r.override.reason}`) : null] },
        canOverride ? { label: 'Actions', cls: 'acts', get: x => h('button', { class: 'btn xs', type: 'button', onclick: () => override(s, x.st, x.r) }, 'Override') } : null
      ].filter(Boolean), rows, { caption: 'Attendance', empty: sesStatus(s) === 'SCHEDULED' ? 'No one has checked in yet. Check-in opens 30 minutes before the start.' : 'No one has checked in yet.' }));
  }
  const statusChipText = s => `${dt(s.start)} – ${hm(s.start + s.dur * MIN)} · ${sesStatus(s).replace('_', ' ').toLowerCase()}`;
  async function override(s, st, r) {
    const body = h('div', { class: 'form' }, h('p', { class: 'muted' }, `Override attendance status for ${st.first} ${st.last}?`),
      field('New status', select('status', ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'], r ? r.status : 'PRESENT')), field('Reason', input('reason', { placeholder: 'e.g. identity checked against ID card' })));
    const res = await modal({ title: 'Manual override', body, actions: [{ label: 'Cancel', value: null }, { label: 'Override', value: 'ok', cls: 'acc', submit: true }],
      validate: f => values(f).reason.trim() ? null : 'A reason is required for an override.' });
    if (!res) return; const v = values(res.form);
    const ov = { by: me.name, reason: v.reason.trim() };
    if (r) Object.assign(r, { status: v.status, override: ov });
    else D().records.push({ session: s.id, student: st.id, time: Date.now(), method: 'MANUAL_VERIFICATION', confidence: null, status: v.status, override: ov });
    db.save(); toast('Attendance overridden.', 'ok'); render();
  }
  function exportCsv(s) {
    const q = v => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [['Student ID', 'Student Name', 'Course', 'Date', 'Status', 'Check-in Time', 'Method'].map(q).join(',')];
    D().students.forEach(st => { const r = recFor(s.id).find(x => x.student === st.id); if (!r && sesStatus(s) !== 'COMPLETED') return;
      lines.push([st.id, `${st.first} ${st.last}`, `${s.code} - ${s.name}`, dt(s.start).slice(0, 10), r ? r.status : 'ABSENT', r ? dt(r.time) : 'N/A', r ? r.method : 'N/A'].map(q).join(',')); });
    const a = h('a', { href: URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })), download: `attendance_${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.append(a); a.click(); a.remove(); toast('CSV exported.', 'ok');
  }

  // ---------- Reports ----------
  function reportsView(body) {
    const done = D().sessions.filter(s => sesStatus(s) !== 'SCHEDULED');
    const stats = D().students.map(st => {
      const att = done.filter(s => recFor(s.id).some(r => r.student === st.id && (r.status === 'PRESENT' || r.status === 'LATE'))).length;
      return { st, att, total: done.length, rate: done.length ? Math.round(att / done.length * 1000) / 10 : 0 };
    }).sort((a, b) => b.rate - a.rate);
    body.append(h('h2', null, 'Reports'), h('p', { class: 'sub-h' }, 'Per-session summary and each student’s attendance rate over sessions that have started.'),
      h('h3', null, 'Sessions'),
      table([
        { label: 'Course', get: s => `${s.code} · ${s.name}` }, { label: 'Date', get: s => dt(s.start).slice(0, 10) },
        { label: 'Present', cls: 'num', get: s => String(recFor(s.id).filter(r => r.status === 'PRESENT').length) },
        { label: 'Late', cls: 'num', get: s => String(recFor(s.id).filter(r => r.status === 'LATE').length) },
        { label: 'Overrides', cls: 'num', get: s => String(recFor(s.id).filter(r => r.override).length) },
        { label: 'Rate', cls: 'num', get: s => Math.round(recFor(s.id).filter(r => r.status === 'PRESENT' || r.status === 'LATE').length / s.cap * 1000) / 10 + '%' }
      ], done, { caption: 'Session summary', empty: 'No session has started yet.' }),
      h('h3', { style: 'margin-top:22px' }, 'Students'),
      table([
        { label: 'Student ID', get: x => h('span', { class: 'mono' }, x.st.id) }, { label: 'Name', get: x => `${x.st.first} ${x.st.last}` },
        { label: 'Sessions attended', cls: 'num', get: x => `${x.att} / ${x.total}` },
        { label: 'Attendance rate', get: x => h('span', { class: 'rate' }, h('i', { style: `width:${Math.max(2, x.rate)}px`}), h('b', null, x.rate + '%')) }
      ], stats, { caption: 'Student attendance' }));
  }

  onReset(() => { stopCam(); db.reset(); me = null; tab = 'dash'; checkState.session = null; checkState.student = ''; attState.session = null; render(); });
  window.addEventListener('pagehide', stopCam);
  render();
})();
