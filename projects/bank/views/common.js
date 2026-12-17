// Helpers shared by the OBMS views.
import { h } from '../../kit/dom.js';
import { badge, details } from '../../kit/shell.js';
import { openModal } from '../../kit/ui.js';
import { dataTable } from '../../kit/table.js';
import { dateTime, date, label } from '../../kit/format.js';
import { cur, TXN_TYPES, CHANNELS, ROLE_LABELS, LOAN_PRODUCTS, formatAccountNumber, shortNumber, findAccount, findUser, fullName, txnRef, operation } from '../rules.js';

export { cur };

/** Put several nodes into one fragment (a view returns one Node). */
export const frag = (...nodes) => { const f = document.createDocumentFragment(); nodes.flat().forEach(n => n && f.append(n)); return f; };

/**
 * Run a mutating rule against the live state; save and re-render only when it succeeded.
 * Rules never change state when they fail, so a failed call leaves nothing behind.
 */
export function commit(store, fn) {
  const r = fn(store.state);
  if (r && r.ok === false) return r;
  store.update(() => {});
  return r;
}
/** Turn a rule failure into the createForm/formDialog result shape. `map` renames rule fields to form fields. */
export const asForm = (r, map = {}) => (r && r.ok === false ? (r.field ? { errors: { [map[r.field] || r.field]: r.error } } : { error: r.error }) : undefined);

export const accountStatusBadge = s => badge(label(s), s === 'ACTIVE' ? 'ok' : s === 'FROZEN' ? 'warn' : '');
export const loanStatusBadge = s => badge(label(s), { PENDING: 'warn', APPROVED: 'ok', REJECTED: 'bad', COMPLETED: 'info' }[s] || '');
export const userStatusBadge = active => badge(active ? 'Active' : 'Deactivated', active ? 'ok' : 'bad');
export const atmStatusBadge = s => badge(label(s), { ONLINE: 'ok', OFFLINE: 'bad', MAINTENANCE: 'warn' }[s] || '');
export const roleBadge = r => badge(ROLE_LABELS[r] || r, r === 'ADMIN' ? 'info' : '');
export const loanLabel = t => LOAN_PRODUCTS[t]?.label || label(t);
export const txnLabel = t => TXN_TYPES[t]?.label || label(t);
export const acctNo = n => h('span', { class: 'k-mono' }, formatAccountNumber(n));

/** Signed amount; the sign and the word in the label carry the meaning, colour only reinforces it. */
export const amountCell = e => h('span', { class: `k-amount ${e.dir === 'CR' ? 'pos' : 'neg'}` }, (e.dir === 'CR' ? '+' : '−') + cur(e.amount));

export function counterpartyLine(state, e) {
  if (!e.counterpartyId) return null;
  const a = findAccount(state, e.counterpartyId);
  return a ? h('small', { class: 'bk-sub' }, `${e.dir === 'DR' ? 'To' : 'From'} ${shortNumber(a.number)}`) : null;
}

/**
 * Transaction table for one or more accounts. Rows are posting legs.
 * opts: { id, state, rows, caption, showAccount, accountHref, pageSize, empty, runningBalance }
 */
export function txnTable({ id, state, rows, caption = 'Transactions', showAccount = false, accountHref, pageSize = 12, empty, runningBalance = true }) {
  const typeOptions = Object.entries(TXN_TYPES).map(([k, v]) => [k, v.label]);
  return dataTable({
    id, caption, rows, pageSize,
    sort: { key: 'at', dir: 'desc' },
    search: { placeholder: 'Search description or reference', fields: [r => r.description, r => txnRef(r.no), r => showAccount ? findAccount(state, r.accountId)?.number : ''] },
    filters: [
      { key: 'type', label: 'Types', options: typeOptions, test: (r, v) => r.type === v },
      { key: 'dir', label: 'Directions', options: [['CR', 'Money in'], ['DR', 'Money out']], test: (r, v) => r.dir === v }
    ],
    columns: [
      { key: 'at', label: 'Date', sort: r => r.at * 1000 + (r.id % 1000), render: r => dateTime(r.at) },
      { key: 'description', label: 'Description', primary: true, sort: true, render: r => h('span', { class: 'bk-desc' }, r.description, counterpartyLine(state, r)) },
      { key: 'no', label: 'Reference', sort: true, hideSm: true, render: r => h('span', { class: 'k-mono bk-ref' }, txnRef(r.no)) },
      showAccount ? { key: 'accountId', label: 'Account', render: r => { const a = findAccount(state, r.accountId); return a ? (accountHref ? h('a', { href: accountHref(a) }, shortNumber(a.number)) : shortNumber(a.number)) : '—'; } } : null,
      { key: 'type', label: 'Type', sort: true, render: r => txnLabel(r.type) },
      { key: 'amount', label: 'Amount', align: 'right', sort: r => (r.dir === 'CR' ? 1 : -1) * r.amount, render: amountCell },
      runningBalance ? { key: 'balanceAfter', label: 'Balance', align: 'right', render: r => h('span', { class: 'k-amount' }, cur(r.balanceAfter)) } : null
    ].filter(Boolean),
    empty: empty || { title: 'No transactions yet', text: 'Deposits, withdrawals and transfers will appear here.' }
  });
}

/** A compact list of recent postings for dashboards. */
export function recentList(state, rows, hrefFor) {
  if (!rows.length) return h('p', { class: 'k-muted' }, 'No transactions yet.');
  return h('ul', { class: 'bk-recent' }, rows.map(e => h('li', null,
    h('span', { class: 'bk-recent-main' }, hrefFor ? h('a', { href: hrefFor(e) }, e.description) : h('b', null, e.description),
      h('small', null, `${dateTime(e.at)} · ${txnLabel(e.type)} · ${shortNumber(findAccount(state, e.accountId)?.number || '')}`)),
    amountCell(e))));
}

/** Download text as a file without any network request. */
export function downloadText(filename, text, mime = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: mime }));
  const a = h('a', { href: url, download: filename, hidden: true });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Print only `el` (print styles in app.css hide everything else). */
export function printElement(el) {
  const done = () => { el.classList.remove('bk-print-target'); document.body.classList.remove('bk-printing'); };
  el.classList.add('bk-print-target');
  document.body.classList.add('bk-printing');
  addEventListener('afterprint', done, { once: true });
  window.print();
}

/** Printable receipt for one operation (all legs that share a transaction number). */
export function receipt(state, no) {
  const op = operation(state, no);
  if (!op) return h('p', null, 'Receipt not found.');
  const acc = e => { const a = e && findAccount(state, e.accountId); return a ? `${formatAccountNumber(a.number)} · ${fullName(findUser(state, a.userId))}` : '—'; };
  const by = findUser(state, op.byUserId);
  const kind = op.kind === 'TRANSFER' ? 'Transfer' : txnLabel(op.kind);
  return h('div', { class: 'bk-receipt' },
    h('div', { class: 'bk-receipt-head' }, h('span', { class: 'bk-mark', 'aria-hidden': 'true' }, 'OB'), h('div', null, h('b', null, 'OBMS Online Banking'), h('small', null, `${kind} receipt`))),
    h('p', { class: 'bk-receipt-amount' }, cur(op.amount)),
    details([
      ['Reference', h('span', { class: 'k-mono' }, op.ref)],
      ['Date and time', dateTime(op.at)],
      ['Type', kind],
      op.from ? ['From account', acc(op.from)] : null,
      op.to ? ['To account', acc(op.to)] : null,
      ['Description', op.description],
      ['Channel', CHANNELS[op.channel] || op.channel],
      by && by.role !== 'CUSTOMER' ? ['Served by', `${fullName(by)} (${ROLE_LABELS[by.role]})`] : null,
      op.from && op.kind !== 'TRANSFER' ? ['Balance after', cur(op.from.balanceAfter)] : null,
      op.to && op.kind !== 'TRANSFER' ? ['Balance after', cur(op.to.balanceAfter)] : null
    ]),
    h('p', { class: 'bk-receipt-foot' }, `Printed ${date(Date.now())}. Keep this receipt for your records.`));
}

export function showReceipt(state, no, title = 'Receipt') {
  const body = receipt(state, no);
  openModal({ title, body, actions: [{ label: 'Print receipt', kind: 'ghost', onClick: () => printElement(body) }, { label: 'Done', kind: 'primary' }] });
}
