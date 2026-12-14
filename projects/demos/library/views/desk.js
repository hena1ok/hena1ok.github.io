// Staff: circulation desk (check out, check in, renew) and the loans list.
import { h } from '../../kit/dom.js';
import { pageHeader, card, button, details, badge } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { createForm, toast } from '../../kit/ui.js';
import { date, time, plural } from '../../kit/format.js';
import { checkout, checkin, bookAvailability, settingsOf, dueDate, loanRef, holdRef, fineRef, loanStatus } from '../rules.js';
import { frag, commit, formResult, cash, bookLink, memberLink, bookTitle, userName, barcode, loanBadge, dueCell, memberOptions, userOf } from './common.js';
import { describe, checkinLoan, renewLoan } from './actions.js';

let lastTx = null; // the most recent desk transaction, shown as a slip

export function desk(ctx) {
  const state = ctx.state, now = Date.now(), s = settingsOf(state);
  const books = state.books.slice().sort((a, b) => a.title.localeCompare(b.title)).map(b => {
    const av = bookAvailability(state, b.id);
    return [b.id, `${b.title} (${av.shelf} on shelf${av.reserved ? `, ${av.reserved} held` : ''})`];
  });
  const outForm = createForm({
    id: 'desk-out', submitLabel: 'Check out',
    fields: [
      { name: 'userId', label: 'Member', type: 'select', required: true, placeholderOption: 'Choose a member', options: memberOptions(state) },
      { name: 'bookId', label: 'Book', type: 'select', required: true, placeholderOption: 'Choose a book', options: books, hint: `Due back ${date(dueDate(now, s.loanDays))} (${s.loanDays} days). A copy held for this member is used first.` }
    ],
    onSubmit: v => {
      const r = checkout(ctx.state, { userId: Number(v.userId), bookId: Number(v.bookId), actorId: ctx.user.id }, Date.now());
      if (!r.ok) return formResult(r);
      lastTx = { kind: 'out', at: Date.now(), loanId: r.loan.id, holdId: r.hold?.id };
      commit(ctx, r);
      toast(describe(ctx.state, 'out', r));
    }
  });
  const sample = state.loans.find(l => !l.returned);
  const inForm = createForm({
    id: 'desk-in', submitLabel: 'Check in',
    fields: [{ name: 'barcode', label: 'Copy barcode', required: true, autocomplete: 'off', placeholder: 'C-00000', hint: sample ? `Scan or type the barcode on the copy, for example ${barcode(state, sample.copyId)}.` : 'Scan or type the barcode on the copy.' }],
    onSubmit: v => {
      const r = checkin(ctx.state, { barcode: v.barcode, actorId: ctx.user.id }, Date.now());
      if (!r.ok) return formResult(r);
      lastTx = { kind: 'in', at: Date.now(), loanId: r.loan.id, fineId: r.fine?.id, holdId: r.hold?.id };
      commit(ctx, r);
      toast(describe(ctx.state, 'in', r), r.fine || r.hold ? 'info' : 'ok');
    }
  });

  const active = state.loans.filter(l => !l.returned);
  return frag(
    pageHeader({ title: 'Circulation desk', subtitle: `${plural(active.length, 'loan')} out · ${active.filter(l => now > l.due).length} overdue.` }),
    h('div', { class: 'k-grid two' }, card({ title: 'Check out', body: outForm.el }), card({ title: 'Check in', body: inForm.el })),
    lastTx ? slip(ctx, lastTx) : null,
    card({ title: 'Loans out', body: loansTable(ctx, active, 'desk-loans', now) }));
}

function slip(ctx, tx) {
  const state = ctx.state;
  const loan = state.loans.find(l => l.id === tx.loanId);
  if (!loan) return null;
  const fine = tx.fineId ? state.fines.find(f => f.id === tx.fineId) : null;
  const hold = tx.holdId ? state.holds.find(x => x.id === tx.holdId) : null;
  return card({ title: tx.kind === 'out' ? 'Last check-out' : 'Last check-in', subtitle: `${date(tx.at)} at ${time(tx.at)}`, className: 'lib-slip',
    actions: button('Dismiss', () => { lastTx = null; ctx.rerender(); }, 'ghost', { size: 'xs' }),
    body: details([
      ['Loan', h('span', { class: 'k-mono' }, loanRef(loan.id))],
      ['Book', bookLink(state, loan.bookId)], ['Copy', h('span', { class: 'k-mono' }, barcode(state, loan.copyId))],
      ['Member', memberLink(state, loan.userId)],
      tx.kind === 'out' ? ['Due back', date(loan.due)] : ['Returned', loanStatus(loan, Date.now()) === 'RETURNED_LATE' ? badge('Late', 'warn') : badge('On time', 'ok')],
      fine ? ['Fine charged', `${cash(fine.amount)} (${fineRef(fine.id)})`] : null,
      hold && tx.kind === 'in' ? ['Next step', h('span', null, `Put on the hold shelf for ${userName(state, hold.userId)} (${holdRef(hold.id)}), pickup by ${date(hold.expires)}.`)] : null,
      hold && tx.kind === 'out' ? ['Hold', `${holdRef(hold.id)} collected`] : null
    ]) });
}

/** Loans table with check-in and renew actions; used by the desk and the loans page. */
export function loansTable(ctx, rows, id, now, { history = false } = {}) {
  const state = ctx.state;
  const statusFilter = [['ACTIVE', 'Out now'], ['OVERDUE', 'Overdue'], ['DUE_TODAY', 'Due today'], ['DUE_SOON', 'Due in 3 days'], ...(history ? [['RETURNED', 'Returned'], ['RETURNED_LATE', 'Returned late']] : [])];
  return dataTable({
    id, caption: history ? 'All loans' : 'Loans out', rows, pageSize: 10, sort: history ? { key: 'out', dir: 'desc' } : { key: 'due', dir: 'asc' },
    search: { placeholder: 'Search book, member, barcode or loan', fields: [l => bookTitle(state, l.bookId), l => userName(state, l.userId), l => barcode(state, l.copyId), l => loanRef(l.id), l => userOf(state, l.userId)?.email || ''] },
    filters: [{ key: 'status', label: 'Statuses', options: statusFilter, test: (l, v) => v === 'ACTIVE' ? !l.returned : loanStatus(l, now) === v }],
    columns: [
      { key: 'ref', label: 'Loan', sort: l => l.id, render: l => h('span', { class: 'k-mono' }, loanRef(l.id)), hideSm: true },
      { key: 'title', label: 'Book', primary: true, sort: l => bookTitle(state, l.bookId), render: l => h('span', { class: 'lib-cell2' }, bookLink(state, l.bookId), h('small', { class: 'k-mono' }, barcode(state, l.copyId))) },
      { key: 'member', label: 'Member', sort: l => userName(state, l.userId), render: l => memberLink(state, l.userId) },
      { key: 'out', label: 'Borrowed', sort: true, render: l => date(l.out) },
      { key: 'due', label: history ? 'Due / returned' : 'Due', sort: true, render: l => l.returned ? h('span', { class: 'lib-due' }, date(l.due), h('small', null, `back ${date(l.returned)}`)) : dueCell(l, now) },
      { key: 'status', label: 'Status', sort: l => loanStatus(l, now), render: l => loanBadge(l, now) }
    ],
    actions: l => l.returned ? (l.fine ? [h('span', { class: 'k-amount' }, cash(l.fine))] : []) : [
      button('Check in', () => {
        const r = checkinLoan(ctx, l);
        if (r?.ok && id === 'desk-loans') { lastTx = { kind: 'in', at: Date.now(), loanId: r.loan.id, fineId: r.fine?.id, holdId: r.hold?.id }; ctx.rerender(); }
      }, 'primary', { size: 'xs', aria: `Check in ${bookTitle(state, l.bookId)} from ${userName(state, l.userId)}` }),
      button('Renew', () => renewLoan(ctx, l), 'ghost', { size: 'xs', aria: `Renew ${bookTitle(state, l.bookId)} for ${userName(state, l.userId)}` })],
    empty: { title: history ? 'No loans yet' : 'Nothing is out', text: 'Loans appear here when books are checked out.' }
  });
}

export function loans(ctx) {
  const state = ctx.state, now = Date.now();
  const rows = state.loans.slice();
  return frag(
    pageHeader({ title: 'Loans', subtitle: `${plural(rows.length, 'loan')} on record. Filter by status or search for a member, book or barcode.` }),
    card({ body: loansTable(ctx, rows, 'loans-all', now, { history: true }) }));
}

