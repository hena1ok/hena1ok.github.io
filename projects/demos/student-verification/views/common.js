// Small view helpers shared by the ExamCheck screens.
import { h } from '../../kit/dom.js';
import { badge, emptyState, linkButton } from '../../kit/shell.js';
import { toast } from '../../kit/ui.js';
import { label, pct, time, date } from '../../kit/format.js';
import { findCourse, findUser, sessionRef } from '../rules.js';

const TONE = {
  PRESENT: 'ok', LATE: 'warn', ABSENT: 'bad', EXCUSED: 'info', PENDING_VERIFICATION: 'warn', NOT_CHECKED_IN: '', UPCOMING: '',
  IN_PROGRESS: 'ok', SCHEDULED: 'info', COMPLETED: '', CANCELLED: 'bad', ACTIVE: 'ok', SUSPENDED: 'bad', INACTIVE: ''
};
export const statusBadge = s => badge(label(s), TONE[s] ?? '');
export const templateBadge = st => st.template ? badge('Enrolled', 'ok') : badge('Not enrolled', 'warn');
export const simBadge = (title = 'Simulated in this browser build') => h('span', { class: 'ec-sim', title }, 'Simulated');

/** Wraps nodes in a fragment so a view can return several top-level nodes. */
export function frag(...nodes) {
  const f = document.createDocumentFragment();
  nodes.flat().forEach(n => { if (n) f.append(n); });
  return f;
}
/** rules.js result -> createForm/formDialog return value. */
export const toFormResult = r => r.ok ? undefined : (r.field ? { errors: { [r.field]: r.error } } : { error: r.error });

export function downloadCsv(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = h('a', { href: url, download: filename, hidden: true });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`Exported ${filename}.`);
}

export const courseName = (state, code) => findCourse(state, code)?.name || code;
export const sessionTitle = (state, s) => `${s.course} · ${courseName(state, s.course)}`;
export const sessionWhen = s => `${date(s.start)}, ${time(s.start)}–${time(s.end)}`;
export const invigilatorName = (state, s) => findUser(state, s.invigilatorId)?.name || '—';
export const refCell = s => h('span', { class: 'k-mono' }, sessionRef(s));
export const rateText = r => r == null ? '—' : pct(r);
/** Horizontal bar + percentage (text carries the value, the bar is decorative). */
export const rateBar = r => r == null ? '—' : h('span', { class: 'ec-rate' }, h('i', { 'aria-hidden': 'true', style: { width: `${Math.round(r * 100)}%` }, class: r < 0.75 ? 'low' : '' }), h('b', null, pct(r)));

/** Segmented control: buttons with aria-pressed. */
export function segmented({ label: groupLabel, items, current, onChange }) {
  return h('div', { class: 'ec-seg', role: 'group', 'aria-label': groupLabel },
    items.map(([key, text]) => h('button', { type: 'button', class: 'k-btn sm' + (key === current ? ' primary' : ' ghost'), 'aria-pressed': key === current ? 'true' : 'false', onclick: () => onChange(key) }, text)));
}

/** A labelled control in kit form styling, for screens that are not createForm forms. */
export function fieldBox(labelText, control, hint) {
  const id = control.id || ('ec-' + Math.random().toString(36).slice(2, 8));
  control.id = id;
  return h('div', { class: 'k-field' }, h('label', { for: id }, labelText), control, hint ? h('p', { class: 'k-hint' }, hint) : null);
}

export function notFound(what, href, back) {
  return emptyState({ title: `${what} not found`, text: 'It may have been removed, or you may not have access to it.', action: linkButton(back, href, 'primary') });
}

/** Remembered selections shared between screens (e.g. "Open check-in" from the dashboard picks that session). */
export const picked = { checkin: null, board: null };
