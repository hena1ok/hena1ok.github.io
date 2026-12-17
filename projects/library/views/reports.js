// Staff: hold queue and overdue report.
import { h } from '../../kit/dom.js';
import { pageHeader, card, statCards, button } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { toast } from '../../kit/ui.js';
import { date, plural, csv, isoDay } from '../../kit/format.js';
import { settingsOf, daysOverdue, fineFor, loanRef, holdRef, queuePosition } from '../rules.js';
import { frag, cash, bookLink, memberLink, bookTitle, userName, userOf, barcode, holdBadge, downloadCsv } from './common.js';
import { checkoutDialog, cancelHoldAction, checkinLoan } from './actions.js';

export function holdsQueue(ctx) {
  const state = ctx.state, now = Date.now();
  const rows = state.holds.slice();
  const waiting = rows.filter(x => x.status === 'WAITING'), ready = rows.filter(x => x.status === 'READY');
  const soon = ready.filter(x => x.expires - now < 864e5);
  return frag(
    pageHeader({ title: 'Holds', subtitle: 'Returned copies are routed to the oldest waiting hold automatically at check-in.' }),
    statCards([
      { label: 'Waiting', value: waiting.length, tone: 'info', hint: `${plural(new Set(waiting.map(x => x.bookId)).size, 'title')}` },
      { label: 'On the hold shelf', value: ready.length, tone: 'ok' },
      { label: 'Pickup ends within a day', value: soon.length, tone: soon.length ? 'warn' : '' }
    ]),
    card({ body: dataTable({
      id: 'holds-staff', caption: 'Holds', rows, pageSize: 10, sort: { key: 'placed', dir: 'desc' },
      search: { placeholder: 'Search book, member or hold', fields: [x => bookTitle(state, x.bookId), x => userName(state, x.userId), x => holdRef(x.id)] },
      filters: [{ key: 'status', label: 'Statuses', options: [['WAITING', 'Waiting'], ['READY', 'Ready for pickup'], ['FULFILLED', 'Collected'], ['EXPIRED', 'Expired'], ['CANCELLED', 'Cancelled']], test: (x, v) => x.status === v }],
      columns: [
        { key: 'ref', label: 'Hold', sort: x => x.id, render: x => h('span', { class: 'k-mono' }, holdRef(x.id)), hideSm: true },
        { key: 'book', label: 'Book', primary: true, sort: x => bookTitle(state, x.bookId), render: x => bookLink(state, x.bookId) },
        { key: 'member', label: 'Member', sort: x => userName(state, x.userId), render: x => memberLink(state, x.userId) },
        { key: 'placed', label: 'Placed', sort: true, render: x => date(x.placed) },
        { key: 'status', label: 'Status', sort: x => x.status === 'READY' ? 0 : x.status === 'WAITING' ? queuePosition(state, x) : 99, render: x => holdBadge(state, x) },
        { key: 'shelf', label: 'Copy / pickup by', render: x => x.status === 'READY' ? h('span', { class: 'lib-cell2' }, h('span', { class: 'k-mono' }, barcode(state, x.copyId)), h('small', null, `by ${date(x.expires)}`)) : '—' }
      ],
      actions: x => x.status === 'READY' ? [button('Check out', () => checkoutDialog(ctx, { userId: x.userId, bookId: x.bookId }), 'primary', { size: 'xs' }), button('Cancel', () => cancelHoldAction(ctx, x), 'ghost', { size: 'xs' })]
        : x.status === 'WAITING' ? [button('Cancel', () => cancelHoldAction(ctx, x), 'ghost', { size: 'xs', aria: `Cancel ${userName(state, x.userId)}’s hold` })] : [],
      empty: { title: 'No holds', text: 'Members place holds on books when every copy is out.' }
    }) }));
}

export function overdue(ctx) {
  const state = ctx.state, now = Date.now(), s = settingsOf(state);
  const rows = state.loans.filter(l => !l.returned && now > l.due).map(l => ({ ...l, days: daysOverdue(l.due, now), accruing: fineFor(l.due, now, s.finePerDay) }));
  const total = rows.reduce((a, r) => a + r.accruing, 0);
  const exportCsv = () => {
    const lines = [['Loan', 'Book', 'Copy', 'Member', 'Email', 'Due', 'Days overdue', 'Fine so far']].concat(rows.slice().sort((a, b) => b.days - a.days).map(r =>
      [loanRef(r.id), bookTitle(state, r.bookId), barcode(state, r.copyId), userName(state, r.userId), userOf(state, r.userId)?.email || '', isoDay(r.due), r.days, r.accruing.toFixed(2)]));
    downloadCsv(`overdue-${isoDay(now)}.csv`, csv(lines));
    toast(`Exported ${plural(rows.length, 'overdue loan')}.`, 'info');
  };
  return frag(
    pageHeader({ title: 'Overdue report', subtitle: `Fines build up at ${cash(s.finePerDay)} a day and are charged when the book is returned.`,
      actions: [button('Export CSV', exportCsv, 'ghost', { disabled: !rows.length })] }),
    statCards([
      { label: 'Overdue loans', value: rows.length, tone: rows.length ? 'bad' : 'ok' },
      { label: 'Members affected', value: new Set(rows.map(r => r.userId)).size, tone: 'warn' },
      { label: 'Fines building up', value: cash(total), tone: 'warn' },
      { label: 'Longest overdue', value: rows.length ? plural(Math.max(...rows.map(r => r.days)), 'day') : '—', tone: '' }
    ]),
    card({ body: dataTable({
      id: 'overdue', caption: 'Overdue loans', rows, pageSize: 10, sort: { key: 'days', dir: 'desc' },
      search: { placeholder: 'Search book or member', fields: [r => bookTitle(state, r.bookId), r => userName(state, r.userId)] },
      filters: [{ key: 'age', label: 'Ages', options: [['1', '1–7 days'], ['8', '8–21 days'], ['22', 'Over 3 weeks']], test: (r, v) => v === '1' ? r.days <= 7 : v === '8' ? r.days > 7 && r.days <= 21 : r.days > 21 }],
      columns: [
        { key: 'ref', label: 'Loan', render: r => h('span', { class: 'k-mono' }, loanRef(r.id)), hideSm: true },
        { key: 'book', label: 'Book', primary: true, sort: r => bookTitle(state, r.bookId), render: r => h('span', { class: 'lib-cell2' }, bookLink(state, r.bookId), h('small', { class: 'k-mono' }, barcode(state, r.copyId))) },
        { key: 'member', label: 'Member', sort: r => userName(state, r.userId), render: r => h('span', { class: 'lib-cell2' }, memberLink(state, r.userId), h('small', null, userOf(state, r.userId)?.email || '')) },
        { key: 'due', label: 'Was due', sort: true, render: r => date(r.due) },
        { key: 'days', label: 'Days overdue', align: 'right', sort: true },
        { key: 'accruing', label: 'Fine so far', align: 'right', sort: true, render: r => h('span', { class: 'k-amount neg' }, cash(r.accruing)) }
      ],
      actions: r => [button('Check in', () => checkinLoan(ctx, r), 'primary', { size: 'xs', aria: `Check in ${bookTitle(state, r.bookId)}` })],
      empty: { title: 'Nothing is overdue', text: 'Every book on loan is within its due date.' }
    }) }));
}
