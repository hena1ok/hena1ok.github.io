// Dashboards: one for members, one for librarians and administrators.
import { h } from '../../kit/dom.js';
import { pageHeader, card, statCards, details, button, linkButton, emptyState } from '../../kit/shell.js';
import { date, relative, plural } from '../../kit/format.js';
import { memberSummary, circulationStats, recommendations, recentActivity, settingsOf, renew, daysOverdue, fineFor, isDueToday, popularBooks, queuePosition } from '../rules.js';
import { frag, cash, cover, bookLink, memberLink, bookOf, loanBadge, holdBadge, miniList, isStaff, bookTitle } from './common.js';
import { renewLoan, borrowBook, checkoutDialog } from './actions.js';

export function dashboard(ctx) { return isStaff(ctx.user) ? staffDashboard(ctx) : memberDashboard(ctx); }

function memberDashboard(ctx) {
  const state = ctx.state, now = Date.now(), me = ctx.user.id, s = settingsOf(state);
  const m = memberSummary(state, me, now);
  const ready = m.holds.filter(x => x.status === 'READY'), waiting = m.holds.filter(x => x.status === 'WAITING');
  const recs = recommendations(state, me, now, 4);
  const first = ctx.user.name.split(' ')[0];

  const notes = [];
  if (ctx.user.blocked) notes.push(h('div', { class: 'k-callout warn', role: 'note' }, h('b', null, 'Your account is blocked. '), `${ctx.user.blockReason || 'Please speak to library staff.'} You can still return books.`));
  if (m.overdue.length) notes.push(h('div', { class: 'k-callout warn', role: 'note' }, h('b', null, `${plural(m.overdue.length, 'book is', 'books are')} overdue. `),
    m.overdue.map(l => `“${bookTitle(state, l.bookId)}” was due ${date(l.due)}`).join('; '), `. Fines are building up at ${cash(s.finePerDay)} a day per book (${cash(m.accruing)} so far).`));
  if (ready.length) notes.push(h('div', { class: 'k-callout', role: 'note' }, h('b', null, `${plural(ready.length, 'hold is', 'holds are')} ready. `),
    ready.map(x => `“${bookTitle(state, x.bookId)}” until ${date(x.expires)}`).join('; '), '.'));

  const loanRows = m.active.map(l => {
    const can = renew(state, { loanId: l.id, userId: me }, now);
    const b = bookOf(state, l.bookId);
    return { lead: b ? cover(b, 'xs') : null, main: bookLink(state, l.bookId), meta: `Due ${date(l.due)} · ${relative(l.due, now)}`,
      side: [loanBadge(l, now), can.ok ? button('Renew', () => renewLoan(ctx, l, { self: true }), 'ghost', { size: 'xs', aria: `Renew ${bookTitle(state, l.bookId)}` }) : null] };
  });
  const holdRows = m.holds.sort((a, b) => (a.status === 'READY' ? -1 : 1) - (b.status === 'READY' ? -1 : 1)).map(x => {
    const b = bookOf(state, x.bookId);
    return { lead: b ? cover(b, 'xs') : null, main: bookLink(state, x.bookId), meta: x.status === 'READY' ? `Collect by ${date(x.expires)}` : `Placed ${date(x.placed)}`,
      side: [holdBadge(state, x), x.status === 'READY' && b ? button('Borrow', () => borrowBook(ctx, b), 'primary', { size: 'xs' }) : null] };
  });

  return frag(
    pageHeader({ title: `Hello, ${first}`, subtitle: 'Your loans, holds and reading suggestions.', actions: [linkButton('Browse the catalogue', '#/catalogue', 'primary')] }),
    notes,
    statCards([
      { label: 'On loan', value: `${m.active.length} of ${s.maxLoans}`, tone: 'info', hint: m.active.length ? `Next due ${date(m.active[0].due)}` : 'Nothing out' },
      { label: 'Overdue', value: m.overdue.length, tone: m.overdue.length ? 'bad' : 'ok', hint: m.overdue.length ? `${cash(m.accruing)} building up` : 'All on time' },
      { label: 'Holds', value: `${ready.length} ready`, tone: ready.length ? 'ok' : '', hint: `${waiting.length} waiting${waiting.length ? ` (next: #${Math.min(...waiting.map(x => queuePosition(state, x)))})` : ''}` },
      { label: 'Fines owed', value: cash(m.owed), tone: m.owed ? 'warn' : 'ok', hint: m.owed ? 'See Fines to pay' : 'Nothing owed' }
    ]),
    h('div', { class: 'k-grid two' },
      card({ title: 'On loan', actions: linkButton('All loans', '#/loans', 'ghost', 'sm'),
        body: loanRows.length ? miniList(loanRows, 'Books on loan') : emptyState({ title: 'Nothing on loan', text: 'Borrow up to ' + plural(s.maxLoans, 'book') + ' at a time.', action: linkButton('Find a book', '#/catalogue', 'primary', 'sm') }) }),
      card({ title: 'Holds', actions: linkButton('Manage holds', '#/holds', 'ghost', 'sm'),
        body: holdRows.length ? miniList(holdRows, 'Holds') : emptyState({ title: 'No holds', text: 'When every copy is out, place a hold and we will keep the next one for you.' }) })),
    recs.length ? card({ title: 'Recommended for you', subtitle: 'Based on the authors and genres you have borrowed.',
      body: h('ul', { class: 'lib-books compact' }, recs.map(r => h('li', null, h('a', { class: 'lib-book', href: `#/catalogue/${r.book.id}` }, cover(r.book),
        h('span', { class: 'lib-book-meta' }, h('b', null, r.book.title), h('span', null, r.book.author), h('small', null, r.reason)))))) }) : null);
}

function staffDashboard(ctx) {
  const state = ctx.state, now = Date.now(), s = settingsOf(state), admin = ctx.user.role === 'ADMIN';
  const st = circulationStats(state, now);
  const overdue = state.loans.filter(l => !l.returned && now > l.due).sort((a, b) => a.due - b.due);
  const dueToday = state.loans.filter(l => !l.returned && isDueToday(l.due, now));
  const ready = state.holds.filter(x => x.status === 'READY').sort((a, b) => a.expires - b.expires);
  const activity = recentActivity(state, 8);
  const top = popularBooks(state, now, 30).slice(0, 5);

  const stats = [
    { label: 'On loan', value: st.onLoan, tone: 'info', hint: `${st.loans30} loans in 30 days` },
    { label: 'Overdue', value: st.overdue, tone: st.overdue ? 'bad' : 'ok', hint: 'See the overdue report' },
    { label: 'Due today', value: st.dueToday, tone: st.dueToday ? 'warn' : '' },
    { label: 'Holds', value: `${st.holdsReady} ready`, tone: st.holdsReady ? 'ok' : '', hint: `${st.holdsWaiting} waiting` },
    { label: 'Fines outstanding', value: cash(st.finesOwed), tone: st.finesOwed ? 'warn' : '' }
  ];
  if (admin) stats.push({ label: 'Members', value: st.members, hint: `${st.blocked} blocked · ${state.users.length - st.members} staff` });

  return frag(
    pageHeader({ title: 'Circulation overview', subtitle: `${date(now)} · ${plural(st.titles, 'title')}, ${plural(st.copies, 'copy', 'copies')}.`,
      actions: [button('Check out', () => checkoutDialog(ctx), 'primary'), linkButton('Circulation desk', '#/desk')] }),
    statCards(stats),
    h('div', { class: 'k-grid two' },
      card({ title: 'Overdue', subtitle: overdue.length ? `${plural(overdue.length, 'loan')}, oldest first` : null, actions: linkButton('Overdue report', '#/overdue', 'ghost', 'sm'),
        body: overdue.length ? miniList(overdue.slice(0, 6).map(l => ({ main: bookLink(state, l.bookId), meta: h('span', null, memberLink(state, l.userId), ` · due ${date(l.due)}`),
          side: h('span', { class: 'lib-cell2 al-r' }, h('b', null, plural(daysOverdue(l.due, now), 'day')), h('small', null, cash(fineFor(l.due, now, s.finePerDay)))) })), 'Overdue loans')
          : emptyState({ title: 'Nothing overdue', text: 'Every loan is within its due date.' }) }),
      card({ title: 'On the hold shelf', subtitle: ready.length ? 'Waiting for members to collect' : null, actions: linkButton('All holds', '#/holds', 'ghost', 'sm'),
        body: ready.length ? miniList(ready.map(x => ({ main: bookLink(state, x.bookId), meta: h('span', null, memberLink(state, x.userId), ` · collect by ${date(x.expires)}`),
          side: button('Check out', () => checkoutDialog(ctx, { userId: x.userId, bookId: x.bookId }), 'ghost', { size: 'xs', aria: `Check out ${bookTitle(state, x.bookId)}` }) })), 'Ready holds')
          : emptyState({ title: 'Hold shelf is empty', text: 'Returned books with waiting holds will appear here.' }) })),
    h('div', { class: 'k-grid two' },
      card({ title: 'Due today', body: dueToday.length ? miniList(dueToday.map(l => ({ main: bookLink(state, l.bookId), meta: memberLink(state, l.userId), side: loanBadge(l, now) })), 'Due today')
        : h('p', { class: 'k-sub' }, 'No books are due back today.') }),
      card({ title: 'Recent activity', body: miniList(activity.map(e => ({ main: h('span', null, memberLink(state, e.userId), ` ${e.text} `, bookLink(state, e.bookId)), meta: `${relative(e.at, now)} · ${e.ref}` })), 'Recent activity') })),
    h('div', { class: 'k-grid two' },
      card({ title: 'Most borrowed (30 days)', body: miniList(top.map((p, i) => ({ lead: h('span', { class: 'lib-rank', 'aria-hidden': 'true' }, String(i + 1)), main: bookLink(state, p.book.id), meta: p.book.author, side: plural(p.loans, 'loan') })), 'Most borrowed') }),
      admin ? card({ title: 'Library settings', actions: linkButton('Edit settings', '#/settings', 'ghost', 'sm'),
        body: details([['Loan period', plural(s.loanDays, 'day')], ['Loan limit', plural(s.maxLoans, 'book')], ['Renewals', s.renewalLimit], ['Fine per day', cash(s.finePerDay)], ['Hold pickup', plural(s.holdPickupDays, 'day')]]) })
        : card({ title: 'Quick links', body: h('div', { class: 'lib-actions' }, linkButton('Register a member', '#/members'), linkButton('Add a book', '#/books'), linkButton('Holds queue', '#/holds')) })));
}
