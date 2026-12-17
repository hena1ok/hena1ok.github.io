// Shelf Library Manager — pure business rules. No DOM; importable in Node for tests.
// Operations take the current state and return either { ok:false, error, field } / { ok:false, errors }
// or { ok:true, state: nextState, ... } built on a copy, so the input state is never changed.
import { money, ref } from '../kit/format.js';

export const DAY = 864e5;
export const CURRENCY = 'ETB';
export const ROLES = ['ADMIN', 'LIBRARIAN', 'MEMBER'];
export const ROLE_LABEL = { ADMIN: 'Administrator', LIBRARIAN: 'Librarian', MEMBER: 'Member' };
export const GENRES = ['Biography', 'Business', 'Children', 'Fantasy', 'Fiction', 'History', 'Mystery', 'Poetry', 'Science', 'Science fiction', 'Technology', 'Travel'];
// Cover colours taken from the original app's theme palette (ThemeColors.cs).
export const COVER_COLOURS = [['#3F51B5', 'Indigo'], ['#009688', 'Teal'], ['#FF5722', 'Deep orange'], ['#607D8B', 'Blue grey'], ['#FF9800', 'Orange'],
  ['#9C27B0', 'Purple'], ['#2196F3', 'Blue'], ['#4CAF50', 'Green'], ['#E91E63', 'Pink'], ['#795548', 'Brown']];
export const DEFAULT_SETTINGS = { loanDays: 14, maxLoans: 5, finePerDay: 5, renewalLimit: 1, holdPickupDays: 3, maxHolds: 3, fineLimit: 50 };
export const PAYMENT_METHODS = { CASH: 'Cash at the desk', MOBILE: 'Mobile money (simulated)', TRANSFER: 'Bank transfer (simulated)' };

const fail = (error, field) => ({ ok: false, error, field });
const clone = s => structuredClone(s);
const nextId = list => list.reduce((m, x) => Math.max(m, x.id), 0) + 1;
const sum = list => Math.round(list.reduce((a, b) => a + b, 0) * 100) / 100;
export const settingsOf = state => ({ ...DEFAULT_SETTINGS, ...(state.settings || {}) });

// ---------- References ----------
export const loanRef = id => ref('LN', id);
export const holdRef = id => ref('HD', id);
export const fineRef = id => ref('FN', id);
export const memberRef = id => ref('MEM', id);
export const bookRef = id => ref('BK', id);
export const barcodeFor = id => ref('C', id, 5);

// ============================================================================================
// Algorithms (the original's hallmark). Each returns its result plus the number of comparisons.
// ============================================================================================
/** Text order used everywhere: case-insensitive, numbers in natural order. */
export const cmpText = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'en', { sensitivity: 'base', numeric: true });

/** Bubble sort with early exit (stable). cmp(a, b) < 0 means a comes first. */
export function bubbleSort(list, cmp) {
  const a = list.slice();
  let comparisons = 0, swaps = 0;
  for (let i = 0; i < a.length - 1; i++) {
    let swapped = false;
    for (let j = 0; j < a.length - 1 - i; j++) {
      comparisons++;
      if (cmp(a[j], a[j + 1]) > 0) { [a[j], a[j + 1]] = [a[j + 1], a[j]]; swaps++; swapped = true; }
    }
    if (!swapped) break;
  }
  return { items: a, comparisons, swaps, algorithm: 'bubble sort' };
}

/** Selection sort: moves the smallest remaining item into place each pass (not stable). */
export function selectionSort(list, cmp) {
  const a = list.slice();
  let comparisons = 0, swaps = 0;
  for (let i = 0; i < a.length - 1; i++) {
    let min = i;
    for (let j = i + 1; j < a.length; j++) { comparisons++; if (cmp(a[j], a[min]) < 0) min = j; }
    if (min !== i) { [a[i], a[min]] = [a[min], a[i]]; swaps++; }
  }
  return { items: a, comparisons, swaps, algorithm: 'selection sort' };
}

/** Insertion sort (stable). */
export function insertionSort(list, cmp) {
  const a = list.slice();
  let comparisons = 0, shifts = 0;
  for (let i = 1; i < a.length; i++) {
    const key = a[i];
    let j = i - 1;
    while (j >= 0) {
      comparisons++;
      if (cmp(a[j], key) <= 0) break;
      a[j + 1] = a[j]; shifts++; j--;
    }
    a[j + 1] = key;
  }
  return { items: a, comparisons, swaps: shifts, algorithm: 'insertion sort' };
}

/** Linear search: checks every item; match(item) returns true for a hit. comparisons = items examined. */
export function linearSearch(list, match) {
  const items = [];
  let comparisons = 0;
  for (const it of list) { comparisons++; if (match(it)) items.push(it); }
  return { items, comparisons, algorithm: 'linear search' };
}

/** First index whose key is >= target in a list sorted ascending by key (plain string/number order). */
export function lowerBound(sorted, target, key = x => x) {
  let lo = 0, hi = sorted.length, comparisons = 0;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    comparisons++;
    if (key(sorted[mid]) < target) lo = mid + 1; else hi = mid;
  }
  return { index: lo, comparisons };
}

/** Classic binary search for an exact key. Returns { index (or -1), comparisons }. The list must be sorted by key. */
export function binarySearch(sorted, target, key = x => x) {
  let lo = 0, hi = sorted.length - 1, comparisons = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const k = key(sorted[mid]);
    comparisons++;
    if (k === target) return { index: mid, comparisons };
    comparisons++;
    if (k < target) lo = mid + 1; else hi = mid - 1;
  }
  return { index: -1, comparisons };
}

/** All items whose key starts with prefix, found with two binary searches on a list sorted by key. */
export function binarySearchPrefix(sorted, prefix, key = x => x) {
  const cut = x => String(key(x)).slice(0, prefix.length);
  const first = lowerBound(sorted, prefix, cut);
  let lo = first.index, hi = sorted.length, comparisons = first.comparisons;
  while (lo < hi) { // upper bound: first index whose prefix is > the search prefix
    const mid = (lo + hi) >> 1;
    comparisons++;
    if (cut(sorted[mid]) <= prefix) lo = mid + 1; else hi = mid;
  }
  return { items: sorted.slice(first.index, lo), comparisons, algorithm: 'binary search' };
}

export const SORTS = {
  title: { label: 'Title (A–Z)', run: books => bubbleSort(books, (a, b) => cmpText(a.title, b.title)) },
  author: { label: 'Author (A–Z)', run: books => selectionSort(books, (a, b) => cmpText(a.author, b.author) || cmpText(a.title, b.title)) },
  oldest: { label: 'Publication date (oldest first)', run: books => insertionSort(books, (a, b) => cmpText(a.published, b.published)) },
  newest: { label: 'Publication date (newest first)', run: books => insertionSort(books, (a, b) => cmpText(b.published, a.published)) }
};
export const SEARCH_FIELDS = { any: 'Any field', title: 'Title', author: 'Author', isbn: 'ISBN', genre: 'Genre' };

/** Search books. ISBN uses binary search over an ISBN-ordered index; the other fields use linear search. */
export function searchBooks(books, q, field = 'any') {
  const term = String(q || '').trim().toLowerCase();
  if (!term) return { items: books.slice(), comparisons: 0, algorithm: null };
  if (field === 'isbn') {
    const digits = normalizeIsbn(term);
    if (!/^[0-9X]+$/.test(digits)) return { items: [], comparisons: 0, algorithm: 'binary search' };
    const index = insertionSort(books, (a, b) => (a.isbn < b.isbn ? -1 : a.isbn > b.isbn ? 1 : 0)).items;
    return binarySearchPrefix(index, digits, b => b.isbn);
  }
  const has = v => String(v || '').toLowerCase().includes(term);
  const tests = {
    title: b => has(b.title), author: b => has(b.author), genre: b => has(b.genre),
    any: b => has(b.title) || has(b.author) || has(b.genre) || b.isbn.includes(normalizeIsbn(term) || '\u0000')
  };
  return linearSearch(books, tests[field] || tests.any);
}

/** Filter, search and sort the catalogue; reports which algorithms ran and how many comparisons each made. */
export function browseCatalogue(state, { q = '', field = 'any', sort = 'title', genre = '', available = false } = {}, userId) {
  let books = state.books.slice();
  if (genre) books = books.filter(b => b.genre === genre);
  const av = new Map(books.map(b => [b.id, bookAvailability(state, b.id, userId)]));
  if (available) books = books.filter(b => av.get(b.id).available > 0);
  const search = searchBooks(books, q, field);
  const sorted = (SORTS[sort] || SORTS.title).run(search.items);
  return {
    items: sorted.items.map(book => ({ book, av: av.get(book.id) })),
    search: { algorithm: search.algorithm, comparisons: search.comparisons },
    sort: { algorithm: sorted.algorithm, comparisons: sorted.comparisons, label: (SORTS[sort] || SORTS.title).label }
  };
}

// ============================================================================================
// ISBN
// ============================================================================================
export const normalizeIsbn = s => String(s || '').replace(/[\s-]/g, '').toUpperCase();
export function isbn10CheckDigit(nine) {
  let s = 0;
  for (let i = 0; i < 9; i++) s += (10 - i) * Number(nine[i]);
  const c = (11 - (s % 11)) % 11;
  return c === 10 ? 'X' : String(c);
}
export function isbn13CheckDigit(twelve) {
  let s = 0;
  for (let i = 0; i < 12; i++) s += Number(twelve[i]) * (i % 2 ? 3 : 1);
  return String((10 - (s % 10)) % 10);
}
/** validateIsbn('978-…') -> { ok:true, isbn, type: 'ISBN-13' | 'ISBN-10' } or { ok:false, error } */
export function validateIsbn(raw) {
  const v = normalizeIsbn(raw);
  if (!v) return { ok: false, error: 'Enter an ISBN.' };
  if (/^\d{9}[\dX]$/.test(v)) {
    return v[9] === isbn10CheckDigit(v) ? { ok: true, isbn: v, type: 'ISBN-10' } : { ok: false, error: 'This ISBN-10 has the wrong check digit.' };
  }
  if (/^\d{13}$/.test(v)) {
    if (!/^97[89]/.test(v)) return { ok: false, error: 'An ISBN-13 starts with 978 or 979.' };
    return v[12] === isbn13CheckDigit(v) ? { ok: true, isbn: v, type: 'ISBN-13' } : { ok: false, error: 'This ISBN-13 has the wrong check digit.' };
  }
  return { ok: false, error: 'An ISBN has 10 or 13 digits (hyphens and spaces are fine; ISBN-10 may end in X).' };
}
export function formatIsbn(v) {
  v = normalizeIsbn(v);
  if (v.length === 13) return `${v.slice(0, 3)}-${v.slice(3, 4)}-${v.slice(4, 7)}-${v.slice(7, 12)}-${v.slice(12)}`;
  if (v.length === 10) return `${v.slice(0, 1)}-${v.slice(1, 4)}-${v.slice(4, 9)}-${v.slice(9)}`;
  return v;
}

// ============================================================================================
// Dates and fines
// ============================================================================================
export function endOfDay(t) { const d = new Date(t); d.setHours(23, 59, 0, 0); return d.getTime(); }
export function startOfDay(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
/** Due at closing (23:59) on the day `days` after `from`. */
export const dueDate = (from, days) => endOfDay(from + days * DAY);
export const daysOverdue = (due, at) => (at <= due ? 0 : Math.ceil((at - due) / DAY));
export const fineFor = (due, at, perDay) => Math.round(daysOverdue(due, at) * perDay * 100) / 100;
export const isDueToday = (due, now) => startOfDay(due) === startOfDay(now) && now <= due;
export function loanStatus(loan, now) {
  if (loan.returned) return loan.returned > loan.due ? 'RETURNED_LATE' : 'RETURNED';
  if (now > loan.due) return 'OVERDUE';
  if (isDueToday(loan.due, now)) return 'DUE_TODAY';
  if (loan.due - now < 3 * DAY) return 'DUE_SOON';
  return 'ON_LOAN';
}

// ============================================================================================
// Availability and member status
// ============================================================================================
export const activeHolds = (state, bookId) => state.holds.filter(h => h.bookId === bookId && (h.status === 'WAITING' || h.status === 'READY'));
export const waitingQueue = (state, bookId) => state.holds.filter(h => h.bookId === bookId && h.status === 'WAITING').sort((a, b) => a.placed - b.placed || a.id - b.id);
export function queuePosition(state, hold) { return waitingQueue(state, hold.bookId).findIndex(h => h.id === hold.id) + 1; }

/** Copy-by-copy availability for a book. A copy held for `forUserId` counts as available to that user. */
export function bookAvailability(state, bookId, forUserId) {
  const copies = state.copies.filter(c => c.bookId === bookId).map(copy => {
    const loan = state.loans.find(l => l.copyId === copy.id && !l.returned) || null;
    const hold = loan ? null : state.holds.find(h => h.copyId === copy.id && h.status === 'READY') || null;
    return { copy, loan, hold, status: loan ? 'ON_LOAN' : hold ? 'RESERVED' : 'AVAILABLE' };
  });
  const reservedForUser = copies.find(c => c.hold && c.hold.userId === forUserId)?.hold || null;
  const free = copies.filter(c => c.status === 'AVAILABLE').length;
  const dues = copies.filter(c => c.loan).map(c => c.loan.due).sort((a, b) => a - b);
  return {
    copies, total: copies.length, onLoan: dues.length, reserved: copies.filter(c => c.hold).length,
    available: free + (reservedForUser ? 1 : 0), shelf: free, waiting: waitingQueue(state, bookId).length,
    nextDue: dues[0] || null, reservedForUser
  };
}

export function memberSummary(state, userId, now) {
  const s = settingsOf(state);
  const user = state.users.find(u => u.id === userId) || null;
  const loans = state.loans.filter(l => l.userId === userId);
  const active = loans.filter(l => !l.returned).sort((a, b) => a.due - b.due);
  const overdue = active.filter(l => now > l.due);
  const fines = state.fines.filter(f => f.userId === userId);
  const owed = sum(fines.filter(f => f.status === 'UNPAID').map(f => f.amount));
  const accruing = sum(overdue.map(l => fineFor(l.due, now, s.finePerDay)));
  const holds = state.holds.filter(h => h.userId === userId && (h.status === 'WAITING' || h.status === 'READY'));
  const blockers = [];
  if (user?.blocked) blockers.push({ code: 'BLOCKED', text: `This account is blocked${user.blockReason ? ` (${user.blockReason})` : ''}. Please speak to library staff.` });
  if (s.fineLimit > 0 && owed >= s.fineLimit) blockers.push({ code: 'FINES', text: `Unpaid fines of ${money(owed, CURRENCY)} reach the ${money(s.fineLimit, CURRENCY)} limit. Pay them to borrow again.` });
  if (active.length >= s.maxLoans) blockers.push({ code: 'LIMIT', text: `The loan limit is reached (${active.length} of ${s.maxLoans}). Return a book to borrow another.` });
  return { user, loans, active, overdue, fines, owed, accruing, holds, blockers, canBorrow: !blockers.length, limit: s.maxLoans };
}

// ============================================================================================
// Circulation
// ============================================================================================
/** Give free copies of a book to the oldest waiting holds. Mutates the draft; returns the holds made ready. */
function promoteHolds(draft, bookId, now) {
  const s = settingsOf(draft);
  const ready = [];
  for (const hold of waitingQueue(draft, bookId)) {
    const free = bookAvailability(draft, bookId).copies.find(c => c.status === 'AVAILABLE');
    if (!free) break;
    Object.assign(hold, { status: 'READY', copyId: free.copy.id, readyAt: now, expires: dueDate(now, s.holdPickupDays) });
    ready.push(hold);
  }
  return ready;
}

export function checkout(state, { userId, bookId, copyId, actorId }, now) {
  const s = settingsOf(state);
  const user = state.users.find(u => u.id === userId);
  if (!user || user.role !== 'MEMBER') return fail('Choose a member.', 'userId');
  const book = state.books.find(b => b.id === bookId);
  if (!book) return fail('Choose a book.', 'bookId');
  const m = memberSummary(state, userId, now);
  if (m.blockers.length) return fail(m.blockers[0].text, 'userId');
  if (m.active.some(l => l.bookId === bookId)) return fail(`${user.name} already has a copy of this book.`, 'bookId');
  const av = bookAvailability(state, bookId, userId);
  const usable = c => c.status === 'AVAILABLE' || (c.status === 'RESERVED' && c.hold.userId === userId);
  let pick;
  if (copyId) {
    pick = av.copies.find(c => c.copy.id === copyId);
    if (!pick) return fail('That copy does not belong to this book.', 'bookId');
    if (!usable(pick)) return fail(`Copy ${pick.copy.barcode} is ${pick.status === 'ON_LOAN' ? 'on loan' : 'held for another member'}.`, 'bookId');
  } else {
    pick = av.copies.find(c => c.status === 'RESERVED' && c.hold.userId === userId) || av.copies.find(c => c.status === 'AVAILABLE');
  }
  if (!pick) return fail(av.total ? 'No copy is on the shelf. Place a hold to join the queue.' : 'This book has no copies.', 'bookId');
  // Free copies must go to members who are already waiting.
  const queue = waitingQueue(state, bookId);
  if (pick.status === 'AVAILABLE' && queue.length && queue[0].userId !== userId) return fail(`${queue.length} member${queue.length > 1 ? 's are' : ' is'} already waiting for this book.`, 'bookId');

  const next = clone(state);
  const loan = { id: nextId(next.loans), copyId: pick.copy.id, bookId, userId, out: now, due: dueDate(now, s.loanDays), returned: null, renewals: 0, fine: 0, by: actorId ?? userId };
  next.loans.push(loan);
  const hold = next.holds.find(h => h.bookId === bookId && h.userId === userId && (h.status === 'READY' || h.status === 'WAITING'));
  if (hold) Object.assign(hold, { status: 'FULFILLED', fulfilled: now, loanId: loan.id, copyId: pick.copy.id });
  return { ok: true, state: next, loan, copy: pick.copy, hold: hold || null };
}

/** Return a copy (by barcode or loan id). Charges a fine if late and sets the copy aside for the next hold. */
export function checkin(state, { barcode, loanId, actorId }, now) {
  let loan;
  if (loanId != null) {
    loan = state.loans.find(l => l.id === loanId);
    if (!loan || loan.returned) return fail('This loan is not open.', 'barcode');
  } else {
    const code = String(barcode || '').trim().toUpperCase();
    if (!code) return fail('Enter a copy barcode.', 'barcode');
    const copy = state.copies.find(c => c.barcode.toUpperCase() === code || c.barcode.replace('-', '').toUpperCase() === code);
    if (!copy) return fail(`No copy has the barcode ${code}.`, 'barcode');
    loan = state.loans.find(l => l.copyId === copy.id && !l.returned);
    if (!loan) return fail(`Copy ${copy.barcode} is not on loan.`, 'barcode');
  }
  const s = settingsOf(state);
  const next = clone(state);
  const l = next.loans.find(x => x.id === loan.id);
  l.returned = now; l.returnedBy = actorId ?? null;
  l.fine = fineFor(l.due, now, s.finePerDay);
  let fine = null;
  if (l.fine > 0) {
    fine = { id: nextId(next.fines), userId: l.userId, loanId: l.id, bookId: l.bookId, amount: l.fine, days: daysOverdue(l.due, now), created: now, status: 'UNPAID' };
    next.fines.push(fine);
  }
  const ready = promoteHolds(next, l.bookId, now);
  return { ok: true, state: next, loan: l, fine, hold: ready[0] || null };
}

export function renew(state, { loanId, userId }, now) {
  const s = settingsOf(state);
  const loan = state.loans.find(l => l.id === loanId);
  if (!loan || loan.returned) return fail('This loan is not open.');
  if (userId != null && loan.userId !== userId) return fail('You can only renew your own loans.');
  const user = state.users.find(u => u.id === loan.userId);
  if (user?.blocked) return fail('Loans on a blocked account cannot be renewed.');
  if (now > loan.due) return fail('Overdue loans cannot be renewed. Please return the book.');
  if (loan.renewals >= s.renewalLimit) return fail(s.renewalLimit === 0 ? 'Renewals are switched off.' : `Already renewed ${loan.renewals === 1 ? 'once' : loan.renewals + ' times'}; the limit is ${s.renewalLimit}.`);
  if (waitingQueue(state, loan.bookId).length) return fail('Another member is waiting for this book, so it cannot be renewed.');
  const next = clone(state);
  const l = next.loans.find(x => x.id === loanId);
  l.due = endOfDay(l.due + s.loanDays * DAY);
  l.renewals += 1;
  return { ok: true, state: next, loan: l };
}

export function placeHold(state, { userId, bookId }, now) {
  const s = settingsOf(state);
  const user = state.users.find(u => u.id === userId);
  if (!user || user.role !== 'MEMBER') return fail('Only members can place holds.');
  if (user.blocked) return fail('A blocked account cannot place holds.');
  const book = state.books.find(b => b.id === bookId);
  if (!book) return fail('That book no longer exists.');
  if (state.loans.some(l => l.userId === userId && l.bookId === bookId && !l.returned)) return fail('You already have this book on loan.');
  if (activeHolds(state, bookId).some(h => h.userId === userId)) return fail('You already have a hold on this book.');
  const mine = state.holds.filter(h => h.userId === userId && (h.status === 'WAITING' || h.status === 'READY'));
  if (mine.length >= s.maxHolds) return fail(`You can have up to ${s.maxHolds} holds at a time.`);
  const av = bookAvailability(state, bookId, userId);
  if (!av.total) return fail('This book has no copies to hold.');
  if (av.shelf > 0 && !av.waiting) return fail('A copy is on the shelf. Borrow it instead of placing a hold.');
  const next = clone(state);
  const hold = { id: nextId(next.holds), bookId, userId, placed: now, status: 'WAITING' };
  next.holds.push(hold);
  promoteHolds(next, bookId, now);
  return { ok: true, state: next, hold: next.holds.find(h => h.id === hold.id), position: queuePosition(next, hold) };
}

export function cancelHold(state, { holdId, userId }, now) {
  const hold = state.holds.find(h => h.id === holdId);
  if (!hold || !(hold.status === 'WAITING' || hold.status === 'READY')) return fail('This hold is no longer active.');
  if (userId != null && hold.userId !== userId) return fail('You can only cancel your own holds.');
  const next = clone(state);
  const h = next.holds.find(x => x.id === holdId);
  const wasReady = h.status === 'READY';
  Object.assign(h, { status: 'CANCELLED', cancelled: now });
  if (wasReady) delete h.copyId;
  const passed = wasReady ? promoteHolds(next, h.bookId, now) : [];
  return { ok: true, state: next, hold: h, passedTo: passed[0] || null };
}

/** Ready holds not collected in time expire and the copy moves to the next member in the queue. */
export function expireHolds(state, now) {
  const due = state.holds.filter(h => h.status === 'READY' && h.expires < now);
  if (!due.length) return { changed: false, state };
  const next = clone(state);
  for (const d of due) { const h = next.holds.find(x => x.id === d.id); h.status = 'EXPIRED'; h.expiredAt = now; delete h.copyId; }
  [...new Set(due.map(h => h.bookId))].forEach(b => promoteHolds(next, b, now));
  return { changed: true, state: next, expired: due.length };
}

// ---------- Fines ----------
export function payFine(state, { fineId, method, userId, actorId }, now) {
  const fine = state.fines.find(f => f.id === fineId);
  if (!fine || fine.status !== 'UNPAID') return fail('This fine is not outstanding.');
  if (userId != null && fine.userId !== userId) return fail('You can only pay your own fines.');
  if (!PAYMENT_METHODS[method]) return fail('Choose a payment method.', 'method');
  const next = clone(state);
  Object.assign(next.fines.find(f => f.id === fineId), { status: 'PAID', paidAt: now, method, by: actorId ?? userId ?? null });
  return { ok: true, state: next };
}
export function waiveFine(state, { fineId, reason, actorId }, now) {
  const fine = state.fines.find(f => f.id === fineId);
  if (!fine || fine.status !== 'UNPAID') return fail('This fine is not outstanding.');
  if (!String(reason || '').trim()) return fail('Give a reason for waiving the fine.', 'reason');
  const next = clone(state);
  Object.assign(next.fines.find(f => f.id === fineId), { status: 'WAIVED', paidAt: now, reason: String(reason).trim(), by: actorId ?? null });
  return { ok: true, state: next };
}

// ---------- Members ----------
export function setBlocked(state, { userId, blocked, reason }) {
  const user = state.users.find(u => u.id === userId);
  if (!user || user.role !== 'MEMBER') return fail('Only member accounts can be blocked.');
  if (blocked && !String(reason || '').trim()) return fail('Give a reason; the member sees it.', 'reason');
  const next = clone(state);
  Object.assign(next.users.find(u => u.id === userId), blocked ? { blocked: true, blockReason: String(reason).trim() } : { blocked: false, blockReason: '' });
  return { ok: true, state: next };
}

// ============================================================================================
// Books
// ============================================================================================
export function validateBook(state, input, id = null, now = Date.now()) {
  const e = {};
  const title = String(input.title || '').trim(), author = String(input.author || '').trim();
  if (!title) e.title = 'Enter the title.'; else if (title.length > 120) e.title = 'Keep the title under 120 characters.';
  if (!author) e.author = 'Enter the author.';
  if (!GENRES.includes(input.genre)) e.genre = 'Choose a genre.';
  const pub = String(input.published || '');
  const year = Number(pub.slice(0, 4));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(pub) || isNaN(new Date(pub))) e.published = 'Enter the publication date.';
  else if (year < 1450) e.published = 'The year must be 1450 or later.';
  else if (new Date(pub).getTime() > now) e.published = 'The publication date cannot be in the future.';
  const isbn = validateIsbn(input.isbn);
  if (!isbn.ok) e.isbn = isbn.error;
  else if (state.books.some(b => b.isbn === isbn.isbn && b.id !== id)) e.isbn = 'Another book already has this ISBN.';
  const copies = Number(input.copies);
  if (!Number.isInteger(copies) || copies < 1 || copies > 20) e.copies = 'Enter between 1 and 20 copies.';
  if (input.pages !== '' && input.pages != null && (!Number.isInteger(Number(input.pages)) || Number(input.pages) < 1 || Number(input.pages) > 5000)) e.pages = 'Pages must be a whole number from 1 to 5000.';
  if (input.color && !COVER_COLOURS.some(([c]) => c === input.color)) e.color = 'Choose a cover colour.';
  return e;
}

/** Create (id null) or update a book and bring its number of copies to input.copies. */
export function saveBook(state, input, id = null, now = Date.now()) {
  const errors = validateBook(state, input, id, now);
  if (id != null && !state.books.some(b => b.id === id)) return fail('This book no longer exists.');
  const want = Number(input.copies);
  if (!errors.copies && id != null) {
    const av = bookAvailability(state, id);
    const removable = av.copies.filter(c => c.status === 'AVAILABLE').length;
    if (want < av.total && av.total - want > removable) errors.copies = `Only ${removable} cop${removable === 1 ? 'y is' : 'ies are'} on the shelf, so the minimum is ${av.total - removable}.`;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  const next = clone(state);
  const fields = {
    title: input.title.trim(), author: input.author.trim(), genre: input.genre, published: input.published,
    isbn: validateIsbn(input.isbn).isbn, pages: input.pages === '' || input.pages == null ? null : Number(input.pages),
    color: input.color || COVER_COLOURS[0][0], description: String(input.description || '').trim()
  };
  let book;
  if (id == null) { book = { id: nextId(next.books), ...fields, added: now }; next.books.push(book); }
  else { book = next.books.find(b => b.id === id); Object.assign(book, fields); }
  const have = next.copies.filter(c => c.bookId === book.id);
  let added = 0, removed = 0;
  for (let i = have.length; i < want; i++) { const cid = nextId(next.copies); next.copies.push({ id: cid, bookId: book.id, barcode: barcodeFor(cid), added: now }); added++; }
  if (want < have.length) {
    const free = bookAvailability(next, book.id).copies.filter(c => c.status === 'AVAILABLE').map(c => c.copy.id).sort((a, b) => b - a);
    const drop = new Set(free.slice(0, have.length - want));
    next.copies = next.copies.filter(c => !drop.has(c.id)); removed = drop.size;
  }
  if (added) promoteHolds(next, book.id, now);
  return { ok: true, state: next, book, added, removed };
}

export function deleteBook(state, { bookId }, now) {
  const book = state.books.find(b => b.id === bookId);
  if (!book) return fail('This book no longer exists.');
  const av = bookAvailability(state, bookId);
  if (av.onLoan) return fail(`${av.onLoan} cop${av.onLoan === 1 ? 'y is' : 'ies are'} on loan. Check ${av.onLoan === 1 ? 'it' : 'them'} in before deleting the book.`);
  const next = clone(state);
  next.books = next.books.filter(b => b.id !== bookId);
  next.copies = next.copies.filter(c => c.bookId !== bookId);
  let cancelled = 0;
  next.holds.forEach(h => { if (h.bookId === bookId && (h.status === 'WAITING' || h.status === 'READY')) { Object.assign(h, { status: 'CANCELLED', cancelled: now, note: 'Book withdrawn' }); delete h.copyId; cancelled++; } });
  return { ok: true, state: next, cancelled };
}

// ============================================================================================
// Users, sign-in and settings
// ============================================================================================
export function authenticate(state, login, password) {
  const key = String(login || '').trim().toLowerCase();
  const user = state.users.find(u => u.username.toLowerCase() === key || u.email.toLowerCase() === key);
  if (!user || user.password !== password) return fail('Wrong username or password.');
  return { ok: true, user };
}

function validateUser(state, input, { confirm } = {}) {
  const e = {};
  const name = String(input.name || '').trim(), username = String(input.username || '').trim(), email = String(input.email || '').trim();
  if (name.length < 2) e.name = 'Enter a full name.';
  if (!/^[a-z0-9._]{3,20}$/i.test(username)) e.username = 'Use 3–20 letters, numbers, dots or underscores.';
  else if (state.users.some(u => u.username.toLowerCase() === username.toLowerCase())) e.username = 'This username is taken.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) e.email = 'Enter a valid email address.';
  else if (state.users.some(u => u.email.toLowerCase() === email.toLowerCase())) e.email = 'An account with this email already exists.';
  if (String(input.password || '').length < 8) e.password = 'Use at least 8 characters.';
  if (confirm && input.confirm !== input.password) e.confirm = 'The passwords do not match.';
  if (input.role != null && !ROLES.includes(input.role)) e.role = 'Choose a role.';
  return e;
}
function addUser(state, input, role, now) {
  const next = clone(state);
  const user = { id: nextId(next.users), name: input.name.trim(), username: input.username.trim().toLowerCase(), email: input.email.trim().toLowerCase(),
    password: input.password, role, joined: now, blocked: false, blockReason: '' };
  next.users.push(user);
  return { ok: true, state: next, user };
}
/** Self sign-up always creates a MEMBER. */
export function signUp(state, input, now) {
  const errors = validateUser(state, { ...input, role: undefined }, { confirm: true });
  return Object.keys(errors).length ? { ok: false, errors } : addUser(state, input, 'MEMBER', now);
}
/** Staff create accounts (librarians: members only; admins: any role). */
export function createUser(state, input, now) {
  const errors = validateUser(state, input);
  return Object.keys(errors).length ? { ok: false, errors } : addUser(state, input, input.role || 'MEMBER', now);
}
export function changeRole(state, { userId, role, actorId }) {
  const user = state.users.find(u => u.id === userId);
  if (!user) return fail('This user no longer exists.');
  if (!ROLES.includes(role)) return fail('Choose a role.', 'role');
  if (userId === actorId) return fail('You cannot change your own role.', 'role');
  if (user.role === 'ADMIN' && role !== 'ADMIN' && state.users.filter(u => u.role === 'ADMIN').length <= 1) return fail('The library needs at least one administrator.', 'role');
  if (user.role === 'MEMBER' && role !== 'MEMBER' && state.loans.some(l => l.userId === userId && !l.returned)) return fail('Return this member’s loans before making them staff.', 'role');
  const next = clone(state);
  const u = next.users.find(x => x.id === userId);
  u.role = role;
  if (role !== 'MEMBER') { u.blocked = false; u.blockReason = ''; }
  return { ok: true, state: next, user: u };
}

const SETTING_LIMITS = { loanDays: [1, 90], maxLoans: [1, 20], finePerDay: [0, 100], renewalLimit: [0, 5], holdPickupDays: [1, 14], maxHolds: [1, 10], fineLimit: [0, 1000] };
export function validateSettings(input) {
  const e = {};
  for (const [k, [lo, hi]] of Object.entries(SETTING_LIMITS)) {
    const v = Number(input[k]);
    if (input[k] === '' || input[k] == null || isNaN(v)) e[k] = 'Enter a number.';
    else if (v < lo || v > hi) e[k] = `Must be from ${lo} to ${hi}.`;
    else if (k !== 'finePerDay' && k !== 'fineLimit' && !Number.isInteger(v)) e[k] = 'Use a whole number.';
  }
  return e;
}
export function saveSettings(state, input) {
  const errors = validateSettings(input);
  if (Object.keys(errors).length) return { ok: false, errors };
  const next = clone(state);
  next.settings = Object.fromEntries(Object.keys(SETTING_LIMITS).map(k => [k, Number(input[k])]));
  return { ok: true, state: next };
}

// ============================================================================================
// Read models for dashboards
// ============================================================================================
export function circulationStats(state, now) {
  const active = state.loans.filter(l => !l.returned);
  const members = state.users.filter(u => u.role === 'MEMBER');
  return {
    onLoan: active.length,
    overdue: active.filter(l => now > l.due).length,
    dueToday: active.filter(l => isDueToday(l.due, now)).length,
    holdsWaiting: state.holds.filter(h => h.status === 'WAITING').length,
    holdsReady: state.holds.filter(h => h.status === 'READY').length,
    finesOwed: sum(state.fines.filter(f => f.status === 'UNPAID').map(f => f.amount)),
    members: members.length, blocked: members.filter(u => u.blocked).length,
    copies: state.copies.length, titles: state.books.length,
    loans30: state.loans.filter(l => l.out > now - 30 * DAY).length
  };
}

export function popularBooks(state, now, days = 90) {
  const counts = new Map();
  state.loans.forEach(l => { if (l.out > now - days * DAY) counts.set(l.bookId, (counts.get(l.bookId) || 0) + 1); });
  return state.books.map(b => ({ book: b, loans: counts.get(b.id) || 0 })).sort((a, b) => b.loans - a.loans || cmpText(a.book.title, b.book.title));
}

/** Suggestions from the member's own history: same author first, then same genre, then popular titles. */
export function recommendations(state, userId, now, limit = 4) {
  const mine = state.loans.filter(l => l.userId === userId);
  const seen = new Set(mine.map(l => l.bookId));
  state.holds.forEach(h => { if (h.userId === userId && (h.status === 'WAITING' || h.status === 'READY')) seen.add(h.bookId); });
  const authors = new Map(), genres = new Map();
  mine.forEach(l => { const b = state.books.find(x => x.id === l.bookId); if (!b) return; authors.set(b.author, (authors.get(b.author) || 0) + 1); genres.set(b.genre, (genres.get(b.genre) || 0) + 1); });
  const pop = new Map(popularBooks(state, now).map(p => [p.book.id, p.loans]));
  const scored = state.books.filter(b => !seen.has(b.id)).map(b => {
    const a = authors.get(b.author) || 0, g = genres.get(b.genre) || 0;
    const reason = a ? `More by ${b.author}` : g ? `Because you read ${b.genre.toLowerCase()}` : 'Popular this term';
    return { book: b, reason, score: a * 10 + g * 3 + (pop.get(b.id) || 0) * 0.1 };
  });
  return scored.sort((x, y) => y.score - x.score || cmpText(x.book.title, y.book.title)).slice(0, limit);
}

/** Recent events derived from loans, returns, holds and payments (newest first). */
export function recentActivity(state, limit = 8, filter = () => true) {
  const ev = [];
  state.loans.forEach(l => {
    ev.push({ at: l.out, type: 'OUT', userId: l.userId, bookId: l.bookId, text: 'borrowed', ref: loanRef(l.id) });
    if (l.returned) ev.push({ at: l.returned, type: 'IN', userId: l.userId, bookId: l.bookId, text: l.returned > l.due ? 'returned late' : 'returned', ref: loanRef(l.id) });
  });
  state.holds.forEach(h => {
    ev.push({ at: h.placed, type: 'HOLD', userId: h.userId, bookId: h.bookId, text: 'placed a hold on', ref: holdRef(h.id) });
    if (h.readyAt) ev.push({ at: h.readyAt, type: 'READY', userId: h.userId, bookId: h.bookId, text: 'has a hold ready:', ref: holdRef(h.id) });
  });
  state.fines.forEach(f => { if (f.status === 'PAID') ev.push({ at: f.paidAt, type: 'PAID', userId: f.userId, bookId: f.bookId, text: `paid ${money(f.amount, CURRENCY)} for`, ref: fineRef(f.id) }); });
  return ev.filter(filter).sort((a, b) => b.at - a.at).slice(0, limit);
}
