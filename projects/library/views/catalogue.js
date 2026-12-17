// Catalogue (search and sort with the hand-written algorithms) and the book detail page.
import { h, clear } from '../../kit/dom.js';
import { pageHeader, card, details, badge, button, linkButton, emptyState } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { date, num, plural } from '../../kit/format.js';
import { browseCatalogue, bookAvailability, memberSummary, queuePosition, renew, formatIsbn, validateIsbn, bookRef,
  GENRES, SORTS, SEARCH_FIELDS, settingsOf, waitingQueue, cmpText } from '../rules.js';
import { frag, cover, availabilityBadge, isStaff, memberLink, notFound, miniList } from './common.js';
import { borrowBook, holdBook, cancelHoldAction, renewLoan, checkoutDialog, checkinLoan } from './actions.js';
import { bookDialog, removeBook } from './books.js';

const PAGE = 12;
const ui = { q: '', field: 'any', sort: 'title', genre: '', available: false, page: 1 };

export function catalogue(ctx) {
  const state = ctx.state, staff = isStaff(ctx.user);
  const results = h('div', { class: 'lib-results' });
  const algo = h('p', { class: 'lib-algo', 'aria-live': 'polite' });

  const sel = (id, label, value, options, on) => h('div', { class: 'lib-ctl' }, h('label', { for: id }, label),
    h('select', { id, class: 'k-input', onchange: e => { on(e.target.value); ui.page = 1; paint(); } },
      options.map(([v, l]) => h('option', { value: v, selected: String(v) === String(value) }, l))));
  const search = h('input', { id: 'cat-q', type: 'search', class: 'k-input', value: ui.q, placeholder: 'Title, author, ISBN or genre', autocomplete: 'off',
    oninput: e => { ui.q = e.target.value; ui.page = 1; paint(); } });
  const avail = h('input', { id: 'cat-av', type: 'checkbox', checked: ui.available, onchange: e => { ui.available = e.target.checked; ui.page = 1; paint(); } });
  const controls = h('form', { class: 'lib-controls', role: 'search', 'aria-label': 'Search the catalogue', onsubmit: e => e.preventDefault() },
    h('div', { class: 'lib-ctl grow' }, h('label', { for: 'cat-q' }, 'Search'), search),
    sel('cat-field', 'Search in', ui.field, Object.entries(SEARCH_FIELDS), v => { ui.field = v; }),
    sel('cat-sort', 'Sort by', ui.sort, Object.entries(SORTS).map(([k, s]) => [k, s.label]), v => { ui.sort = v; }),
    sel('cat-genre', 'Genre', ui.genre, [['', 'All genres'], ...GENRES.map(g => [g, g])], v => { ui.genre = v; }),
    h('div', { class: 'lib-ctl check' }, h('label', { class: 'k-check', for: 'cat-av' }, avail, h('span', null, 'Available now'))));

  function clearAll() { Object.assign(ui, { q: '', field: 'any', genre: '', available: false, page: 1 }); ctx.rerender(); }

  function paint() {
    const r = browseCatalogue(ctx.state, ui, ctx.user.id);
    const pages = Math.max(1, Math.ceil(r.items.length / PAGE));
    ui.page = Math.min(ui.page, pages);
    const parts = [];
    if (r.search.algorithm) parts.push(`Found ${plural(r.items.length, 'title')} with ${r.search.algorithm} · ${num(r.search.comparisons)} comparisons`);
    parts.push(`Sorted with ${r.sort.algorithm} · ${num(r.sort.comparisons)} comparisons`);
    algo.textContent = parts.join('. ') + '.';
    clear(results);
    if (!r.items.length) {
      results.append(emptyState({ title: 'No books match', text: ui.field === 'isbn' ? 'ISBN search looks for books whose ISBN starts with the digits you type.' : 'Try another word, a different field or fewer filters.', action: button('Clear search and filters', clearAll, 'ghost', { size: 'sm' }) }));
      return;
    }
    const slice = r.items.slice((ui.page - 1) * PAGE, ui.page * PAGE);
    results.append(h('ul', { class: 'lib-books', 'aria-label': 'Books' }, slice.map(({ book, av }) => h('li', null,
      h('a', { class: 'lib-book', href: `#/catalogue/${book.id}` }, cover(book),
        h('span', { class: 'lib-book-meta' }, h('b', null, book.title), h('span', null, book.author), h('small', null, `${book.genre} · ${book.published.slice(0, 4)}`), availabilityBadge(av)))))));
    if (pages > 1) results.append(h('nav', { class: 'k-pager', 'aria-label': 'Catalogue pages' },
      h('button', { type: 'button', class: 'k-btn ghost sm', disabled: ui.page === 1, onclick: () => { ui.page--; paint(); } }, '← Previous'),
      h('span', null, `Page ${ui.page} of ${pages} · ${plural(r.items.length, 'title')}`),
      h('button', { type: 'button', class: 'k-btn ghost sm', disabled: ui.page === pages, onclick: () => { ui.page++; paint(); } }, 'Next →')));
  }
  paint();

  return frag(
    pageHeader({ title: 'Catalogue', subtitle: `${plural(state.books.length, 'title')} and ${plural(state.copies.length, 'copy', 'copies')} on the shelves.`,
      actions: staff ? [button('Add book', () => bookDialog(ctx), 'primary'), linkButton('Manage books', '#/books')] : [] }),
    card({ body: [controls, algo, results] }));
}

export function bookDetail(ctx) {
  const state = ctx.state, id = Number(ctx.params.id), book = state.books.find(b => b.id === id);
  const crumbs = [{ label: 'Catalogue', href: '#/catalogue' }, { label: book ? book.title : 'Not found' }];
  if (!book) return frag(pageHeader({ title: 'Book not found', crumbs }), notFound('Book', '#/catalogue', 'Back to the catalogue'));
  const now = Date.now(), staff = isStaff(ctx.user);
  const av = bookAvailability(state, id, ctx.user.id);
  const isbn = validateIsbn(book.isbn);

  const info = card({ className: 'lib-detail', body: h('div', { class: 'lib-detail-grid' }, cover(book, 'lg'), h('div', null,
    h('p', { class: 'lib-detail-author' }, `by ${book.author}`),
    book.description ? h('p', { class: 'k-sub' }, book.description) : null,
    details([['Genre', book.genre], ['Published', date(book.published)], [isbn.type || 'ISBN', h('span', { class: 'k-mono' }, formatIsbn(book.isbn))],
      ['Pages', book.pages ? num(book.pages) : '—'], ['Reference', h('span', { class: 'k-mono' }, bookRef(book.id))]]))) });

  const side = card({ title: 'Availability', body: staff ? staffPanel(ctx, book, av) : memberPanel(ctx, book, av, now) });

  const copyRows = av.copies.map(c => ({ ...c, id: c.copy.id }));
  const copyStatus = c => c.status === 'ON_LOAN' ? badge(now > c.loan.due ? 'On loan · overdue' : 'On loan', now > c.loan.due ? 'bad' : 'warn')
    : c.status === 'RESERVED' ? badge(c.hold.userId === ctx.user.id ? 'Held for you' : 'On the hold shelf', 'info') : badge('On the shelf', 'ok');
  const columns = [
    { key: 'barcode', label: 'Copy', primary: true, sort: c => c.copy.barcode, render: c => h('span', { class: 'k-mono' }, c.copy.barcode) },
    { key: 'status', label: 'Status', sort: c => c.status, render: copyStatus },
    { key: 'due', label: 'Due back', sort: c => c.loan?.due || 0, render: c => c.loan ? date(c.loan.due) : c.hold ? `Pickup by ${date(c.hold.expires)}` : '—' }
  ];
  if (staff) columns.splice(2, 0, { key: 'who', label: 'Borrower / held for', render: c => c.loan ? memberLink(state, c.loan.userId) : c.hold ? memberLink(state, c.hold.userId) : '—' });
  const copies = card({ title: 'Copies', subtitle: `${av.total} in stock · ${av.shelf} on the shelf · ${av.onLoan} on loan · ${av.reserved} on the hold shelf`,
    body: dataTable({ id: `copies-${id}`, caption: `Copies of ${book.title}`, rows: copyRows, columns, pageSize: 8, sort: { key: 'barcode', dir: 'asc' },
      actions: staff ? c => c.loan ? [button('Check in', () => checkinLoan(ctx, c.loan), 'ghost', { size: 'xs' })] : [] : null,
      empty: { title: 'No copies', text: 'Edit the book to add copies.' } }) });

  const queue = waitingQueue(state, id);
  const queueCard = staff && queue.length ? card({ title: 'Hold queue', body: miniList(queue.map((q, i) => ({ main: h('span', null, `${i + 1}. `, memberLink(state, q.userId)), meta: `Placed ${date(q.placed)}` }))) }) : null;

  const more = state.books.filter(b => b.id !== id && (b.author === book.author || b.genre === book.genre))
    .sort((a, b) => (b.author === book.author) - (a.author === book.author) || cmpText(a.title, b.title)).slice(0, 4);
  const moreCard = more.length ? card({ title: 'More like this', body: h('ul', { class: 'lib-books compact' }, more.map(b => h('li', null,
    h('a', { class: 'lib-book', href: `#/catalogue/${b.id}` }, cover(b), h('span', { class: 'lib-book-meta' }, h('b', null, b.title), h('small', null, b.author === book.author ? 'Same author' : `Also ${b.genre.toLowerCase()}`)))))) }) : null;

  return frag(
    pageHeader({ title: book.title, crumbs,
      actions: staff ? [button('Check out', () => checkoutDialog(ctx, { bookId: id }), 'primary'), button('Edit book', () => bookDialog(ctx, book)), button('Delete', () => removeBook(ctx, book, () => ctx.go('/catalogue')), 'danger')] : [] }),
    h('div', { class: 'k-grid side' }, info, side), queueCard, copies, moreCard);
}

function staffPanel(ctx, book, av) {
  return h('div', { class: 'lib-avail' },
    h('p', { class: 'lib-avail-big' }, av.shelf ? `${av.shelf} of ${av.total} on the shelf` : 'None on the shelf'),
    details([['On loan', av.onLoan], ['On the hold shelf', av.reserved], ['Waiting holds', av.waiting], ['Next due back', av.nextDue ? date(av.nextDue) : '—']]),
    h('div', { class: 'lib-actions' }, button('Check out to a member', () => checkoutDialog(ctx, { bookId: book.id }), 'primary')));
}

function memberPanel(ctx, book, av, now) {
  const state = ctx.state, me = ctx.user.id;
  const m = memberSummary(state, me, now);
  const myLoan = m.active.find(l => l.bookId === book.id);
  const myHold = m.holds.find(x => x.bookId === book.id);
  const s = settingsOf(state);
  const out = [];
  if (myLoan) {
    const can = renew(state, { loanId: myLoan.id, userId: me }, now);
    out.push(h('p', { class: 'lib-avail-big' }, 'You have this book'), details([['Due back', date(myLoan.due)], ['Renewals', `${myLoan.renewals} of ${s.renewalLimit}`]]),
      h('div', { class: 'lib-actions' }, button('Renew', () => renewLoan(ctx, myLoan, { self: true }), 'primary', { disabled: !can.ok })),
      can.ok ? null : h('p', { class: 'k-hint' }, can.error));
  } else if (av.reservedForUser) {
    out.push(h('p', { class: 'lib-avail-big' }, 'A copy is held for you'), h('p', { class: 'k-sub' }, `Collect it by ${date(av.reservedForUser.expires)}, or it goes to the next member.`),
      h('div', { class: 'lib-actions' }, button('Borrow now', () => borrowBook(ctx, book), 'primary'), button('Cancel hold', () => cancelHoldAction(ctx, av.reservedForUser, { self: true }))));
  } else if (myHold) {
    out.push(h('p', { class: 'lib-avail-big' }, `You are #${queuePosition(state, myHold)} in the queue`),
      h('p', { class: 'k-sub' }, av.nextDue ? `The next copy is due back ${date(av.nextDue)}. We will hold it for you for ${s.holdPickupDays} days.` : 'We will let you know when a copy is ready.'),
      h('div', { class: 'lib-actions' }, button('Cancel hold', () => cancelHoldAction(ctx, myHold, { self: true }))));
  } else if (av.available > 0 && !av.waiting) {
    out.push(h('p', { class: 'lib-avail-big' }, `${av.available} of ${av.total} on the shelf`), h('p', { class: 'k-sub' }, `Loan period ${s.loanDays} days.`),
      h('div', { class: 'lib-actions' }, button('Borrow', () => borrowBook(ctx, book), 'primary', { disabled: !m.canBorrow })));
  } else {
    out.push(h('p', { class: 'lib-avail-big' }, av.total ? 'All copies are out' : 'No copies yet'),
      h('p', { class: 'k-sub' }, av.waiting ? `${plural(av.waiting, 'member')} waiting. ` : '', av.nextDue ? `Next copy due back ${date(av.nextDue)}.` : ''),
      av.total ? h('div', { class: 'lib-actions' }, button('Place a hold', () => holdBook(ctx, book), 'primary', { disabled: !!ctx.user.blocked })) : null);
  }
  if (!myLoan && m.blockers.length) out.push(h('div', { class: 'k-callout warn' }, m.blockers.map(b => h('p', null, b.text))));
  return h('div', { class: 'lib-avail' }, out);
}

