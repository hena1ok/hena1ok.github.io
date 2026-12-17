// Student registry, guardian contact, and face enrolment (templates are placeholders in this build).
import { label } from '../../kit/format.js';
import { fail, round, clamp01, nextId, addAudit, fullName, findStudent, STUDENT_STATUSES } from './core.js';

/** Thresholds of the original face service. */
export const FACE = Object.freeze({ frameQuality: 0.35, enrolTopFrames: 5, enrolFrames: 8 });

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function validateStudent(state, v, editingId = null) {
  const no = String(v.studentNo || '').trim();
  if (!no) return fail('Enter the student ID.', 'studentNo');
  if (no.length > 20) return fail('Student ID must be at most 20 characters.', 'studentNo');
  if (!/^[A-Za-z0-9-]+$/.test(no)) return fail('Use letters, digits and hyphens only.', 'studentNo');
  if (state.students.some(s => s.id !== editingId && s.studentNo.toLowerCase() === no.toLowerCase())) return fail('That student ID is already registered.', 'studentNo');
  for (const [k, l] of [['first', 'first name'], ['last', 'last name']]) {
    const t = String(v[k] || '').trim();
    if (!t) return fail(`Enter the ${l}.`, k);
    if (t.length > 50) return fail(`The ${l} must be at most 50 characters.`, k);
  }
  const email = String(v.email || '').trim();
  if (!EMAIL.test(email)) return fail('Enter a valid email address.', 'email');
  if (state.students.some(s => s.id !== editingId && s.email.toLowerCase() === email.toLowerCase())) return fail('That email is already registered.', 'email');
  if (!state.programmes.some(p => p.code === v.programme)) return fail('Choose a programme.', 'programme');
  const year = Number(v.year);
  if (!Number.isInteger(year) || year < 1 || year > 5) return fail('Year must be between 1 and 5.', 'year');
  return { ok: true, value: { studentNo: no.toUpperCase(), first: String(v.first).trim(), last: String(v.last).trim(), email: email.toLowerCase(), programme: v.programme, year } };
}
export function registerStudent(state, v, user, now) {
  const r = validateStudent(state, v);
  if (!r.ok) return r;
  const s = { id: nextId(state, 'student'), ...r.value, status: 'ACTIVE', template: null, registeredAt: now, guardian: null };
  state.students.push(s);
  addAudit(state, user, 'STUDENT_REGISTERED', s.studentNo, `${fullName(s)}, ${s.programme} year ${s.year}`, now);
  return { ok: true, student: s };
}
export function updateStudent(state, id, v, user, now) {
  const s = findStudent(state, id);
  if (!s) return fail('Student not found.');
  const r = validateStudent(state, v, s.id);
  if (!r.ok) return r;
  const changed = Object.keys(r.value).filter(k => s[k] !== r.value[k]);
  if (!changed.length) return { ok: true, student: s, unchanged: true };
  Object.assign(s, r.value);
  addAudit(state, user, 'STUDENT_UPDATED', s.studentNo, `Changed ${changed.map(k => ({ studentNo: 'student ID', first: 'first name', last: 'last name' }[k] || k)).join(', ')}`, now);
  return { ok: true, student: s };
}
export function setStudentStatus(state, id, status, user, now) {
  const s = findStudent(state, id);
  if (!s) return fail('Student not found.');
  if (!STUDENT_STATUSES.includes(status)) return fail('Unknown status.');
  if (s.status === status) return fail(`The student is already ${label(status).toLowerCase()}.`);
  const from = s.status;
  s.status = status;
  addAudit(state, user, status === 'SUSPENDED' ? 'STUDENT_SUSPENDED' : 'STUDENT_REACTIVATED', s.studentNo, `${label(from)} → ${label(status)}`, now);
  return { ok: true, student: s };
}
/** Guardian contact for alerts: example.com emails and 0900000xxx sample numbers only in this build. */
export function validateGuardian(v) {
  const name = String(v.name || '').trim();
  if (!name) return fail('Enter the guardian name.', 'name');
  if (name.length > 60) return fail('At most 60 characters.', 'name');
  const email = String(v.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@example\.com$/.test(email)) return fail('Use an address on example.com in this sample build.', 'email');
  const phone = String(v.phone || '').replace(/\s/g, '');
  if (!/^0900000\d{3}$/.test(phone)) return fail('Use a sample number 0900000xxx.', 'phone');
  return { ok: true, value: { name, email, phone, relation: String(v.relation || 'Guardian').trim().slice(0, 30) || 'Guardian', optIn: !!v.optIn } };
}
export function saveGuardian(state, { studentId, values, user, now }) {
  const s = findStudent(state, studentId);
  if (!s) return fail('Student not found.');
  const r = validateGuardian(values);
  if (!r.ok) return r;
  s.guardian = r.value;
  addAudit(state, user, 'GUARDIAN_UPDATED', s.studentNo, `${r.value.relation}: ${r.value.name}, alerts ${r.value.optIn ? 'on' : 'off'}`, now);
  return { ok: true };
}
export function setGuardianOptIn(state, { studentId, optIn }) {
  const s = findStudent(state, studentId);
  if (!s || !s.guardian) return fail('No guardian contact on file.');
  s.guardian.optIn = !!optIn;
  return { ok: true };
}

// ---------- Image quality and enrolment ----------
export const QUALITY_WEIGHTS = Object.freeze({ sharpness: 0.22, brightness: 0.20, contrast: 0.18, size: 0.13, pose: 0.20, symmetry: 0.07 });
/** Weighted quality score 0–1 from the six factors the face service uses. */
export function qualityScore(f) {
  return round(Object.entries(QUALITY_WEIGHTS).reduce((sum, [k, w]) => sum + w * clamp01(f[k]), 0));
}
/** Brightness, contrast and Laplacian sharpness from RGBA pixels (e.g. canvas ImageData.data). */
export function measureFrame(rgba, w, h) {
  const n = w * h, L = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) { L[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]; sum += L[i]; }
  const mean = sum / n;
  let v = 0; for (let i = 0; i < n; i++) v += (L[i] - mean) ** 2;
  const sd = Math.sqrt(v / n);
  let lap = 0, cnt = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; const l = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - w] - L[i + w]; lap += l * l; cnt++;
  }
  return { brightness: round(Math.max(0, 1 - Math.abs(mean - 128) / 128)), contrast: round(Math.min(1, sd / 64)), sharpness: round(Math.min(1, cnt ? (lap / cnt) / 400 : 0)) };
}
/** Quality of a camera frame. Size, pose and symmetry need a face detector, so they are fixed estimates (0.8). */
export function cameraFrameQuality(rgba, w, h) {
  const m = measureFrame(rgba, w, h);
  const f = { ...m, size: 0.8, pose: 0.8, symmetry: 0.8 };
  return { ...f, quality: qualityScore(f) };
}
/** Made-up frame qualities for the sample face (one deliberately poor frame so the drop rule is visible). */
export function sampleFrameQualities(rnd, count = FACE.enrolFrames) {
  return Array.from({ length: count }, (_, i) => round(i === 2 ? 0.28 + rnd() * 0.05 : 0.58 + rnd() * 0.32));
}
/** Keep frames with quality >= 0.35, take the best five, average their quality. */
export function aggregateEnrolment(frames) {
  const idx = frames.map((q, i) => i).filter(i => frames[i] >= FACE.frameQuality).sort((a, b) => frames[b] - frames[a]).slice(0, FACE.enrolTopFrames);
  const kept = idx.map(i => frames[i]);
  if (!kept.length) return { ok: false, error: `No frame reached quality ${FACE.frameQuality}. Improve the lighting, hold still and try again.`, keptIdx: [], kept, processed: frames.length, dropped: frames.length, quality: 0 };
  return { ok: true, keptIdx: idx, kept, used: kept.length, processed: frames.length, dropped: frames.filter(q => q < FACE.frameQuality).length, quality: round(kept.reduce((a, b) => a + b, 0) / kept.length), max: Math.max(...kept), min: Math.min(...kept) };
}
export function validateEnrolment({ student, consent, aggregate }) {
  if (!student) return fail('Student not found.');
  if (student.status !== 'ACTIVE') return fail(`Only active students can be enrolled. This student is ${label(student.status).toLowerCase()}.`);
  if (!consent) return fail('The student must consent to biometric processing before enrolment.', 'consent');
  if (!aggregate) return fail('Capture frames first.');
  if (!aggregate.ok) return fail(aggregate.error);
  return { ok: true };
}
export function enrolStudent(state, { studentId, consent, aggregate, source, ref, user, now }) {
  const student = findStudent(state, studentId);
  const v = validateEnrolment({ student, consent, aggregate });
  if (!v.ok) return v;
  const again = !!student.template;
  student.template = { ref, quality: aggregate.quality, frames: aggregate.used, processed: aggregate.processed, mode: source, at: now, dims: 512, consentAt: now };
  addAudit(state, user, again ? 'TEMPLATE_REENROLLED' : 'TEMPLATE_ENROLLED', student.studentNo, `Quality ${aggregate.quality.toFixed(2)} from ${aggregate.used} of ${aggregate.processed} frames (${source === 'camera' ? 'camera' : 'sample face'})`, now);
  return { ok: true, student };
}
export function deleteTemplate(state, { studentId, user, now }) {
  const s = findStudent(state, studentId);
  if (!s) return fail('Student not found.');
  if (!s.template) return fail('This student has no face template.');
  s.template = null;
  addAudit(state, user, 'TEMPLATE_DELETED', s.studentNo, 'Face template removed; the student must enrol again before checking in', now);
  return { ok: true };
}
