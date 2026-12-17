// Member pages: my loans and history, my holds, my fines.
import { h } from '../../kit/dom.js';
import { pageHeader, card, statCards, button, linkButton, badge } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { date, plural } from '../../kit/format.js';
import { memberSummary, settingsOf, renew, loanRef, holdRef, fineRef, loanStatus, daysOverdue, PAYMENT_METHODS } from '../rules.js';
import { frag, cash, bookLink, bookTitle, barcode, loanBadge, holdBadge, fineBadge, dueCell, bookOf } from './common.js';
import { renewLoan, borrowBook, cancelHoldAction, payFineDialog } from './actions.js';

const browse = () => linkButton('Browse the catalogue', '#/catalogue', 'primary', 'sm');

export function myLoans(ctx) {
  const state = ctx.state, now = Date.now(), me = ctx.user.id;
  const m = memberSummary(state, me, now), s = settingsOf(state);
  const history = m.loans.filter(l => l.returned);
  return frag(
    pageHeader({ title: 'My loans', subtitle: `${m.active.length} of ${s.maxLoans} loans in use. Return books at the circulation desk or the drop box.` }),
    m.overdue.length ? h('div', { class: 'k-callout warn', role: 'note' }, `${plural(m.overdue.length, 'book is', 'books are')} overdue and ${m.overdue.length === 1 ? 'is' : 'are'} adding ${cash(s.finePerDay)} a day each (${cash(m.accruing)} so far). The fine is charged when the book is returned.`) : null,
    card({ title: 'On loan now', body: dataTable({
      id: 'my-loans', caption: 'Books on loan', rows: m.active, sort: { key: 'due', dir: 'asc' }, pageSize: 10,
      columns: [
        { key: 'title', label: 'Book', primary: true, sort: l => bookTitle(state, l.bookId), render: l => bookLink(state, l.bookId) },
        { key: 'copy', label: 'Copy', render: l => h('span', { class: 'k-mono' }, barcode(state, l.copyId)), hideSm: true },
        { key: 'out', label: 'Borrowed', sort: true, render: l => date(l.out) },
        { key: 'due', label: 'Due', sort: true, render: l => dueCell(l, now) },
        { key: 'status', label: 'Status', render: l => loanBadge(l, now) },
        { key: 'renewals', label: 'Renewed', render: l => `${l.renewals} of ${s.renewalLimit}`, hideSm: true }
      ],
      actions: l => { const r = renew(state, { loanId: l.id, userId: me }, now); return [h('span', { title: r.ok ? '' : r.error }, button('Renew', () => renewLoan(ctx, l, { self: true }), 'ghost', { size: 'xs', disabled: !r.ok, aria: `Renew ${bookTitle(state, l.bookId)}${r.ok ? '' : ': ' + r.error}` }))]; },
      empty: { title: 'Nothing on loan', text: 'Find something to read in the catalogue.', action: browse() }
    }) }),
    card({ title: 'Loan history', body: dataTable({
      id: 'my-history', caption: 'Returned loans', rows: history, sort: { key: 'returned', dir: 'desc' }, pageSize: 8,
      search: { placeholder: 'Search history', fields: [l => bookTitle(state, l.bookId), l => bookOf(state, l.bookId)?.author || ''] },
      columns: [
        { key: 'ref', label: 'Loan', render: l => h('span', { class: 'k-mono' }, loanRef(l.id)), hideSm: true },
        { key: 'title', label: 'Book', primary: true, sort: l => bookTitle(state, l.bookId), render: l => bookLink(state, l.bookId) },
        { key: 'out', label: 'Borrowed', sort: true, render: l => date(l.out) },
        { key: 'returned', label: 'Returned', sort: true, render: l => date(l.returned) },
        { key: 'status', label: 'Status', render: l => loanStatus(l, now) === 'RETURNED_LATE' ? badge(`${plural(daysOverdue(l.due, l.returned), 'day')} late`, 'warn') : badge('On time', 'ok') },
        { key: 'fine', label: 'Fine', align: 'right', sort: true, render: l => l.fine ? cash(l.fine) : '—' }
      ],
      empty: { title: 'No history yet', text: 'Returned books will appear here.' }
    }) }));
}

export function myHolds(ctx) {
  const state = ctx.state, me = ctx.user.id, s = settingsOf(state);
  const mine = state.holds.filter(x => x.userId === me);
  const active = mine.filter(x => x.status === 'WAITING' || x.status === 'READY');
  const past = mine.filter(x => !(x.status === 'WAITING' || x.status === 'READY'));
  const ready = active.filter(x => x.status === 'READY');
  return frag(
    pageHeader({ title: 'Holds', subtitle: `You can have up to ${s.maxHolds} holds. Ready holds wait on the hold shelf for ${plural(s.holdPickupDays, 'day')}.`, actions: [browse()] }),
    ready.length ? h('div', { class: 'k-callout', role: 'note' }, `${plural(ready.length, 'hold is', 'holds are')} ready to collect. Borrow ${ready.length === 1 ? 'it' : 'them'} here, then pick up at the hold shelf.`) : null,
    card({ title: 'Active holds', body: dataTable({
      id: 'my-holds', caption: 'Active holds', rows: active, sort: { key: 'placed', dir: 'asc' },
      columns: [
        { key: 'ref', label: 'Hold', render: x => h('span', { class: 'k-mono' }, holdRef(x.id)), hideSm: true },
        { key: 'title', label: 'Book', primary: true, render: x => bookLink(state, x.bookId) },
        { key: 'placed', label: 'Placed', sort: true, render: x => date(x.placed) },
        { key: 'status', label: 'Status', render: x => holdBadge(state, x) },
        { key: 'expires', label: 'Collect by', render: x => x.status === 'READY' ? date(x.expires) : '—' }
      ],
      actions: x => [x.status === 'READY' ? button('Borrow', () => { const b = bookOf(state, x.bookId); if (b) borrowBook(ctx, b); }, 'primary', { size: 'xs' }) : null,
        button('Cancel', () => cancelHoldAction(ctx, x, { self: true }), 'ghost', { size: 'xs', aria: `Cancel hold on ${bookTitle(state, x.bookId)}` })],
      empty: { title: 'No holds', text: 'When every copy of a book is out, place a hold from its page and we will keep the next copy for you.', action: browse() }
    }) }),
    past.length ? card({ title: 'Past holds', body: dataTable({
      id: 'my-holds-past', caption: 'Past holds', rows: past, sort: { key: 'placed', dir: 'desc' }, pageSize: 6,
      columns: [
        { key: 'title', label: 'Book', primary: true, render: x => bookLink(state, x.bookId) },
        { key: 'placed', label: 'Placed', sort: true, render: x => date(x.placed) },
        { key: 'status', label: 'Outcome', render: x => holdBadge(state, x) }
      ]
    }) }) : null);
}

export function myFines(ctx) {
  const state = ctx.state, now = Date.now(), me = ctx.user.id, s = settingsOf(state);
  const m = memberSummary(state, me, now);
  const paid = m.fines.filter(f => f.status === 'PAID').reduce((a, f) => a + f.amount, 0);
  return frag(
    pageHeader({ title: 'Fines', subtitle: `Late returns cost ${cash(s.finePerDay)} per day per book.${s.fineLimit ? ` Borrowing pauses when unpaid fines reach ${cash(s.fineLimit)}.` : ''}` }),
    statCards([
      { label: 'Outstanding', value: cash(m.owed), tone: m.owed ? 'bad' : 'ok', hint: m.owed ? 'Pay online (simulated) or at the desk' : 'Nothing to pay' },
      { label: 'Building up on overdue books', value: cash(m.accruing), tone: m.accruing ? 'warn' : '', hint: 'Charged when the book comes back' },
      { label: 'Paid to date', value: cash(paid), tone: 'info' }
    ]),
    card({ title: 'Fine history', body: dataTable({
      id: 'my-fines', caption: 'Fines', rows: m.fines, sort: { key: 'created', dir: 'desc' }, pageSize: 8,
      filters: [{ key: 'status', label: 'Statuses', options: [['UNPAID', 'Unpaid'], ['PAID', 'Paid'], ['WAIVED', 'Waived']], test: (f, v) => f.status === v }],
      columns: [
        { key: 'ref', label: 'Fine', render: f => h('span', { class: 'k-mono' }, fineRef(f.id)) },
        { key: 'book', label: 'Book', primary: true, render: f => bookLink(state, f.bookId) },
        { key: 'days', label: 'Days late', align: 'right', sort: true },
        { key: 'created', label: 'Charged', sort: true, render: f => date(f.created) },
        { key: 'amount', label: 'Amount', align: 'right', sort: true, render: f => h('span', { class: 'k-amount' }, cash(f.amount)) },
        { key: 'status', label: 'Status', render: f => h('span', null, fineBadge(f), f.method ? h('small', { class: 'lib-sub' }, PAYMENT_METHODS[f.method]) : null) }
      ],
      actions: f => f.status === 'UNPAID' ? [button('Pay', () => payFineDialog(ctx, f, { self: true }), 'primary', { size: 'xs', aria: `Pay ${fineRef(f.id)}` })] : [],
      empty: { title: 'No fines', text: 'Return books on time and this stays empty.' }
    }) }));
}
