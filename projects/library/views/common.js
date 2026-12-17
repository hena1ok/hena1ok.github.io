// Small helpers shared by the library views.
import { h } from '../../kit/dom.js';
import { badge } from '../../kit/shell.js';
import { money, date, relative, plural } from '../../kit/format.js';
import { CURRENCY, loanStatus, daysOverdue, queuePosition, barcodeFor } from '../rules.js';

export const ALL = ['ADMIN', 'LIBRARIAN', 'MEMBER'];
export const STAFF = ['ADMIN', 'LIBRARIAN'];
export const isStaff = user => user && user.role !== 'MEMBER';
export const cash = n => money(n, CURRENCY);

/** Build a fragment from nodes (null/false are skipped). */
export function frag(...nodes) { const f = document.createDocumentFragment(); nodes.flat().forEach(n => { if (n) f.append(n); }); return f; }

/** Apply a successful rules result to the store. */
export const commit = (ctx, r) => ctx.store.update(s => { Object.assign(s, r.state); });

/** Convert a rules failure into the createForm/formDialog return contract. */
export function formResult(r) {
  if (r.errors) return { errors: r.errors };
  if (r.field) return { errors: { [r.field]: r.error } };
  return { error: r.error };
}

export const bookOf = (state, id) => state.books.find(b => b.id === id) || null;
export const userOf = (state, id) => state.users.find(u => u.id === id) || null;
export const copyOf = (state, id) => state.copies.find(c => c.id === id) || null;
export const bookTitle = (state, id) => bookOf(state, id)?.title || 'Removed title';
export const userName = (state, id) => userOf(state, id)?.name || 'Removed account';
export const barcode = (state, copyId) => copyOf(state, copyId)?.barcode || barcodeFor(copyId);

export const bookLink = (state, id) => bookOf(state, id) ? h('a', { href: `#/catalogue/${id}`, class: 'lib-link' }, bookTitle(state, id)) : h('span', { class: 'k-muted' }, 'Removed title');
export const memberLink = (state, id) => userOf(state, id) ? h('a', { href: `#/members/${id}`, class: 'lib-link' }, userName(state, id)) : h('span', { class: 'k-muted' }, 'Removed account');

/** A small CSS book cover (decorative). */
export function cover(book, size = '') {
  return h('div', { class: `lib-cover ${size}`, style: `--cover:${book.color || '#3F51B5'}`,'aria-hidden': 'true' },
    h('span', { class: 'lib-cover-title' }, book.title), h('span', { class: 'lib-cover-author' }, book.author));
}

const LOAN_BADGE = {
  ON_LOAN: ['On loan', 'info'], DUE_SOON: ['Due soon', 'warn'], DUE_TODAY: ['Due today', 'warn'], OVERDUE: ['Overdue', 'bad'],
  RETURNED: ['Returned', 'ok'], RETURNED_LATE: ['Returned late', 'warn']
};
export function loanBadge(loan, now) {
  const st = loanStatus(loan, now);
  const [text, tone] = LOAN_BADGE[st];
  return badge(st === 'OVERDUE' ? `Overdue ${plural(daysOverdue(loan.due, now), 'day')}` : text, tone);
}
export function holdBadge(state, hold) {
  if (hold.status === 'WAITING') return badge(`Waiting · #${queuePosition(state, hold)} in queue`, 'info');
  if (hold.status === 'READY') return badge('Ready for pickup', 'ok');
  if (hold.status === 'FULFILLED') return badge('Collected', '');
  if (hold.status === 'EXPIRED') return badge('Expired', 'warn');
  return badge('Cancelled', '');
}
export function fineBadge(fine) {
  return fine.status === 'UNPAID' ? badge('Unpaid', 'bad') : fine.status === 'PAID' ? badge('Paid', 'ok') : badge('Waived', '');
}
export function availabilityBadge(av) {
  if (av.reservedForUser) return badge('Held for you', 'ok');
  if (av.available > 0) return badge(`Available · ${av.available} of ${av.total}`, 'ok');
  if (!av.total) return badge('No copies', '');
  return badge(av.waiting ? `On loan · ${av.waiting} waiting` : `On loan · back ${date(av.nextDue || Date.now())}`, 'warn');
}

/** Due-date cell: "18 Dec 2026" plus a relative hint. */
export const dueCell = (loan, now) => h('span', { class: 'lib-due' }, date(loan.due), h('small', null, loan.returned ? '' : relative(loan.due, now)));

/** A compact list of rows: [{ main, meta, side }]. */
export function miniList(rows, label) {
  return h('ul', { class: 'lib-list', 'aria-label': label || null }, rows.map(r => h('li', null,
    r.lead || null,
    h('div', { class: 'lib-list-main' }, r.main, r.meta ? h('small', null, r.meta) : null),
    r.side ? h('div', { class: 'lib-list-side' }, r.side) : null)));
}

export const memberOptions = state => state.users.filter(u => u.role === 'MEMBER').slice().sort((a, b) => a.name.localeCompare(b.name))
  .map(u => [u.id, `${u.name}${u.blocked ? ' (blocked)' : ''}`]);

/** Download rows as a CSV file generated in the browser. */
export function downloadCsv(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function notFound(what, href, label) {
  return h('div', { class: 'k-empty' }, h('h3', null, `${what} not found`), h('p', null, 'It may have been removed, or the link is out of date.'), h('a', { class: 'k-btn ghost sm', href }, label));
}
