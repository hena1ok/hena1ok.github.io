// View helpers shared by the ExamCheck screens: state commits, badges with text and shape, meters, small charts, print.
import { h } from '../../kit/dom.js';
import { badge, emptyState, linkButton } from '../../kit/shell.js';
import { toast, openModal } from '../../kit/ui.js';
import { label, pct, time, date } from '../../kit/format.js';
import { findCourse, findUser, sessionRef, codeOf, TIER_SHORT } from '../rules.js';

/** Several nodes as one fragment (a view returns one Node). */
export const frag = (...nodes) => { const f = document.createDocumentFragment(); nodes.flat().forEach(n => { if (n) f.append(n); }); return f; };

/** Runs a rule against the live state; saves and re-renders only when it succeeded (rules change nothing when they fail). */
export function commit(store, fn) {
  const r = fn(store.state);
  if (r && r.ok === false) return r;
  store.update(() => {});
  return r;
}
/** Rule failure -> createForm/formDialog result. map renames rule fields to form fields. */
export const asForm = (r, map = {}) => (r && r.ok === false ? (r.field ? { errors: { [map[r.field] || r.field]: r.error } } : { error: r.error }) : undefined);

export function downloadCsv(filename, text) {
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
  const a = h('a', { href: url, download: filename, hidden: true });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  toast(`Exported ${filename}.`);
}
/** Prints only `el` (print styles in app.css hide everything else). */
export function printElement(el) {
  const done = () => { el.classList.remove('ec-print-target'); document.body.classList.remove('ec-printing'); };
  el.classList.add('ec-print-target');
  document.body.classList.add('ec-printing');
  addEventListener('afterprint', done, { once: true });
  window.print();
  setTimeout(done, 1500);
}

// ---------- Badges: the text carries the meaning; a glyph adds shape; colour only reinforces ----------
const glyphBadge = (text, tone, glyph) => h('span', { class: `k-badge ${tone} ec-b` }, h('span', { class: 'ec-glyph', 'aria-hidden': 'true' }, glyph), text);
const TONE = {
  PRESENT: 'ok', LATE: 'warn', ABSENT: 'bad', EXCUSED: 'info', PENDING_VERIFICATION: 'warn', NOT_CHECKED_IN: '', UPCOMING: '',
  IN_PROGRESS: 'ok', SCHEDULED: 'info', COMPLETED: '', CANCELLED: 'bad', ACTIVE: 'ok', SUSPENDED: 'bad', INACTIVE: ''
};
export const statusBadge = s => badge(label(s), TONE[s] ?? '');
export const templateBadge = st => st.template ? badge('Enrolled', 'ok') : badge('Not enrolled', 'warn');
export const simBadge = (title = 'Simulated in this browser build') => h('span', { class: 'ec-sim', title }, 'Simulated');
export const STANDING = { OK: ['OK', 'ok', '✓'], AT_RISK: ['At risk', 'warn', '▲'], BARRED: ['Barred', 'bad', '✕'], NO_DATA: ['No data', '', '○'] };
export const standingBadge = s => { const [t, tone, g] = STANDING[s] || STANDING.NO_DATA; return glyphBadge(t, tone, g); };
export const tierBadge = t => glyphBadge(TIER_SHORT[t], t === 3 ? 'bad' : t === 2 ? 'warn' : 'ok', t === 3 ? '■' : t === 2 ? '▲' : '●');
const REG = { CANCELLED: ['Cancelled', '', '–'], UPCOMING: ['Upcoming', '', '○'], OPEN: ['Open now', 'info', '◐'], NOT_TAKEN: ['Not taken', 'bad', '!'], TAKEN: ['Taken', 'ok', '✓'], LOCKED: ['Locked', '', '■'] };
export const registerBadge = s => { const [t, tone, g] = REG[s]; return glyphBadge(t, tone, g); };
const EXC = { PENDING: ['Pending', 'warn', '◷'], MORE_INFO: ['More info needed', 'info', '?'], APPROVED: ['Approved', 'ok', '✓'], REJECTED: ['Rejected', 'bad', '✕'], WITHDRAWN: ['Withdrawn', '', '–'] };
export const excuseBadge = s => { const [t, tone, g] = EXC[s] || [label(s), '', '•']; return glyphBadge(t, tone, g); };
/** Attendance code chip: the code letters plus the label for screen readers / tooltips. */
export function codeChip(state, code, { long = false } = {}) {
  if (!code) return h('span', { class: 'ec-code none', title: 'Not marked' }, '—', h('span', { class: 'sr-only' }, ' not marked'));
  const def = codeOf(state, code);
  return h('span', { class: `ec-code ${def ? def.tone : ''}`, title: def ? def.label : code }, code, long && def ? h('span', { class: 'ec-code-l' }, ` ${def.label}`) : h('span', { class: 'sr-only' }, def ? ` ${def.label}` : ''));
}

// ---------- Meters and charts (values always written as text) ----------
/** Percentage meter with the minimum marked. value: 0..1 or null. */
export function meter(value, minPct = null, { compact = false } = {}) {
  if (value == null) return h('span', { class: 'k-muted' }, 'No data');
  const p = Math.max(0, Math.min(100, value * 100));
  const tone = minPct == null ? '' : p < minPct ? 'bad' : p < minPct + 5 ? 'warn' : 'ok';
  return h('span', { class: `ec-meter ${tone} ${compact ? 'compact' : ''}` },
    h('span', { class: 'ec-meter-bar', 'aria-hidden': 'true' }, h('i', { style: { width: `${p}%` } }), minPct != null ? h('b', { style: { left: `${minPct}%` } }) : null),
    h('span', { class: 'ec-meter-val' }, `${p.toFixed(1)}%`));
}
export const rateText = r => r == null ? '—' : pct(r);
export const rateBar = (r, min = null) => meter(r, min, { compact: true });

/** Tiny trend line; the values are given as text for screen readers. */
export function sparkline(values, { w = 84, hgt = 22 } = {}) {
  const pts = values.map((v, i) => v == null ? null : [i * (w / Math.max(1, values.length - 1)), hgt - 2 - v * (hgt - 4)]);
  let d = '', pen = false;
  pts.forEach(p => { if (!p) { pen = false; return; } d += `${pen ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)} `; pen = true; });
  const svg = h('svg', { viewBox: `0 0 ${w} ${hgt}`, width: w, height: hgt, class: 'ec-spark', 'aria-hidden': 'true', focusable: 'false' }, d ? h('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6' }) : null);
  return h('span', { class: 'ec-spark-wrap' }, svg, h('span', { class: 'sr-only' }, `Weekly rates: ${values.map(v => v == null ? 'no data' : pct(v, 0)).join(', ')}`));
}
/** Horizontal bar chart drawn with divs. rows: [{ label, value (0..1|null), text, href }]. A list with text values. */
export function barChart(rows, { min = null, caption } = {}) {
  return h('figure', { class: 'ec-bars' }, caption ? h('figcaption', { class: 'sr-only' }, caption) : null,
    h('ul', null, rows.map(r => h('li', null,
      h('span', { class: 'ec-bars-l' }, r.href ? h('a', { href: r.href }, r.label) : r.label),
      h('span', { class: 'ec-bars-track', 'aria-hidden': 'true' }, r.value != null ? h('i', { class: min != null && r.value * 100 < min ? 'low' : '', style: { width: `${Math.max(1, r.value * 100)}%` } }) : null, min != null ? h('b', { style: { left: `${min}%` } }) : null),
      h('span', { class: 'ec-bars-v' }, r.text ?? (r.value == null ? '—' : pct(r.value)))))));
}
/** Weekday heat strip: one cell per day, darker = lower attendance; the rate is printed in each cell. */
export function heatStrip(rows) {
  const vals = rows.map(r => r.rate).filter(v => v != null);
  const lo = Math.min(...vals, 1), hi = Math.max(...vals, 0);
  return h('ul', { class: 'ec-heat', 'aria-label': 'Attendance by weekday' }, rows.map(r => {
    const k = r.rate == null || hi === lo ? 0.5 : (r.rate - lo) / (hi - lo);
    return h('li', { style: `--k:${(1 - k).toFixed(2)}` }, h('b', null, r.name.slice(0, 3)), h('span', null, r.rate == null ? '—' : pct(r.rate)), h('small', null, `${r.held} held`));
  }));
}

/** statCards item whose value links somewhere. */
export const statLink = (labelText, value, href, tone = '', hint = null) => ({ label: labelText, value: href ? h('a', { href, class: 'ec-stat-link' }, String(value)) : String(value), tone, hint });

/** "Needs attention" list. items: [{ title, text, action, tone }] */
export function attention(items, emptyText = 'Nothing needs attention right now.') {
  const list = items.filter(Boolean);
  if (!list.length) return h('p', { class: 'k-muted ec-allclear' }, h('span', { 'aria-hidden': 'true' }, '✓ '), emptyText);
  return h('ul', { class: 'ec-attn' }, list.map(i => h('li', { class: i.tone || '' }, h('b', null, i.title), i.text ? h('p', null, i.text) : null, i.action || null)));
}
export const feed = (items, emptyText = 'Nothing yet.') => items.length ? h('ul', { class: 'ec-feed' }, items) : h('p', { class: 'k-muted' }, emptyText);
export const feedItem = (when, ...content) => h('li', null, h('span', { class: 'ec-feed-when' }, when), h('span', null, content));

/** Segmented control: buttons with aria-pressed. */
export function segmented({ label: groupLabel, items, current, onChange }) {
  return h('div', { class: 'ec-seg', role: 'group', 'aria-label': groupLabel },
    items.map(([key, text]) => h('button', { type: 'button', class: 'k-btn sm' + (key === current ? ' primary' : ' ghost'), 'aria-pressed': key === current ? 'true' : 'false', onclick: () => onChange(key) }, text)));
}
/** A labelled control in kit form styling, for screens that are not createForm forms. */
let fid = 0;
export function fieldBox(labelText, control, hint) {
  const id = control.id || `ec-f${++fid}`;
  control.id = id;
  return h('div', { class: 'k-field' }, h('label', { for: id }, labelText), control, hint ? h('p', { class: 'k-hint' }, hint) : null);
}
export function notFound(what, href, back) {
  return emptyState({ title: `${what} not found`, text: 'It may have been removed, or you may not have access to it.', action: linkButton(back, href, 'primary') });
}

/** Remembered selections shared between screens (e.g. "Open check-in" from the dashboard picks that session). */
export const picked = { checkin: null, board: null, seats: null, incidents: null };

export const courseName = (state, code) => findCourse(state, code)?.name || code;
export const sessionTitle = (state, s) => `${s.course} · ${courseName(state, s.course)}`;
export const sessionWhen = s => `${date(s.start)}, ${time(s.start)}–${time(s.end)}`;
export const invigilatorName = (state, s) => findUser(state, s.invigilatorId)?.name || '—';
export const refCell = s => h('span', { class: 'k-mono' }, sessionRef(s));
export const mono = t => h('span', { class: 'k-mono' }, t);
export const simLine = text => h('p', { class: 'k-callout ec-simline' }, simBadge(), ' ', text);

/** Print preview in a dialog: shows `el`, with Print and Close. onPrint runs after the print dialog (e.g. to record it). */
export function printPreview(title, el, { onPrint, printLabel = 'Print', size = 'lg' } = {}) {
  openModal({ title, size, body: h('div', { class: 'ec-preview' }, el), actions: [
    { label: 'Close', kind: 'ghost' },
    { label: printLabel, kind: 'primary', onClick: close => { printElement(el); if (onPrint) onPrint(); close(true); } }
  ] });
}
