// Tests for the Shelf Library Manager rules (library/rules.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../library/rules.js';
import { seed } from '../library/data.js';

const NOW = new Date(2026, 11, 14, 12, 0).getTime();
const DAY = R.DAY;
const cmpNum = (a, b) => a - b;

// A tiny, fully controlled library.
function lib() {
  const users = [
    { id: 1, name: 'Ada Admin', username: 'admin', email: 'admin@library.example', password: 'sample1234', role: 'ADMIN', blocked: false },
    { id: 2, name: 'Lib Rarian', username: 'librarian', email: 'lib@library.example', password: 'sample1234', role: 'LIBRARIAN', blocked: false },
    { id: 3, name: 'Hana Mockford', username: 'member', email: 'member@members.example', password: 'sample1234', role: 'MEMBER', blocked: false },
    { id: 4, name: 'Abel Placeholder', username: 'abel', email: 'abel@members.example', password: 'sample1234', role: 'MEMBER', blocked: false },
    { id: 5, name: 'Sara Placeholder', username: 'sara', email: 'sara@members.example', password: 'sample1234', role: 'MEMBER', blocked: false }
  ];
  const books = [
    { id: 1, title: 'Glass Harbour', author: 'Yonas Draftwell', genre: 'Science fiction', published: '2016-03-01', isbn: '9780000000002' },
    { id: 2, title: 'The Map That Lied', author: 'Erik Mockdata', genre: 'Mystery', published: '2021-05-01', isbn: '0000000000' }
  ];
  const copies = [{ id: 1, bookId: 1, barcode: 'C-00001' }, { id: 2, bookId: 1, barcode: 'C-00002' }, { id: 3, bookId: 2, barcode: 'C-00003' }];
  return { settings: { ...R.DEFAULT_SETTINGS }, users, books, copies, loans: [], holds: [], fines: [] };
}
const ok = r => { assert.equal(r.ok, true, r.error || JSON.stringify(r.errors)); return r; };

// ---------------- Algorithms ----------------
test('the three sorts agree with Array.prototype.sort and count comparisons', () => {
  let x = 7;
  const list = Array.from({ length: 40 }, () => (x = (x * 1103515245 + 12345) % 2147483648) % 100);
  const expected = list.slice().sort(cmpNum);
  for (const sort of [R.bubbleSort, R.selectionSort, R.insertionSort]) {
    const r = sort(list, cmpNum);
    assert.deepEqual(r.items, expected, r.algorithm);
    assert.ok(r.comparisons > 0);
  }
  assert.deepEqual(list.length, 40, 'input is not mutated');
});

test('comparison counts match the textbook formulas', () => {
  const sorted = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  assert.equal(R.bubbleSort(sorted, cmpNum).comparisons, 9, 'bubble sort exits early on sorted input');
  assert.equal(R.insertionSort(sorted, cmpNum).comparisons, 9, 'insertion sort is linear on sorted input');
  assert.equal(R.selectionSort(sorted, cmpNum).comparisons, 45, 'selection sort always does n(n-1)/2');
  const reversed = sorted.slice().reverse();
  assert.equal(R.bubbleSort(reversed, cmpNum).comparisons, 45);
  assert.equal(R.insertionSort(reversed, cmpNum).comparisons, 45);
});

test('bubble and insertion sort are stable', () => {
  const items = [{ k: 2, n: 'a' }, { k: 1, n: 'b' }, { k: 2, n: 'c' }, { k: 1, n: 'd' }];
  const by = (a, b) => a.k - b.k;
  assert.deepEqual(R.bubbleSort(items, by).items.map(i => i.n), ['b', 'd', 'a', 'c']);
  assert.deepEqual(R.insertionSort(items, by).items.map(i => i.n), ['b', 'd', 'a', 'c']);
});

test('title sort compares whole titles, case-insensitively (not just 10 characters)', () => {
  const books = [{ title: 'harry potter and more' }, { title: 'Harry' }, { title: 'Harry Potter' }];
  assert.deepEqual(R.SORTS.title.run(books).items.map(b => b.title), ['Harry', 'Harry Potter', 'harry potter and more']);
});

test('linear search checks every item', () => {
  const r = R.linearSearch([1, 2, 3, 4, 5], v => v % 2 === 0);
  assert.deepEqual(r.items, [2, 4]);
  assert.equal(r.comparisons, 5);
});

test('binary search finds exact keys, reports misses and uses log2(n) probes', () => {
  const sorted = Array.from({ length: 1000 }, (_, i) => i * 2);
  const hit = R.binarySearch(sorted, 1234);
  assert.equal(hit.index, 617);
  assert.equal(R.binarySearch(sorted, 1235).index, -1);
  assert.equal(R.binarySearch([], 1).index, -1);
  assert.ok(hit.comparisons <= 2 * 11);
});

test('binary prefix search returns every match', () => {
  const keys = ['9780001', '9780002', '9780012', '9790001'];
  assert.deepEqual(R.binarySearchPrefix(keys, '97800').items, ['9780001', '9780002', '9780012']);
  assert.deepEqual(R.binarySearchPrefix(keys, '978001').items, ['9780012']);
  assert.deepEqual(R.binarySearchPrefix(keys, '977').items, []);
  assert.deepEqual(R.binarySearchPrefix(keys, '98').items, []);
});

test('catalogue search: ISBN uses binary search on a sorted index, other fields linear search', () => {
  const s = seed(NOW);
  const target = s.books[10];
  const byIsbn = R.searchBooks(s.books, R.formatIsbn(target.isbn), 'isbn');
  assert.equal(byIsbn.algorithm, 'binary search');
  assert.deepEqual(byIsbn.items.map(b => b.id), [target.id]);
  assert.ok(byIsbn.comparisons < 20);
  const byAuthor = R.searchBooks(s.books, 'liya testcase', 'author');
  assert.equal(byAuthor.algorithm, 'linear search');
  assert.equal(byAuthor.comparisons, s.books.length);
  assert.ok(byAuthor.items.length >= 3 && byAuthor.items.every(b => b.author === 'Liya Testcase'));
  assert.equal(R.searchBooks(s.books, 'no such words', 'any').items.length, 0, 'no match shows nothing, not everything');
});

test('browseCatalogue filters, searches and sorts', () => {
  const s = seed(NOW);
  const r = R.browseCatalogue(s, { genre: 'Mystery', sort: 'newest' }, 4);
  assert.ok(r.items.every(i => i.book.genre === 'Mystery'));
  const years = r.items.map(i => i.book.published);
  assert.deepEqual(years, years.slice().sort().reverse());
  assert.equal(r.sort.algorithm, 'insertion sort');
  const avail = R.browseCatalogue(s, { available: true }, 4);
  assert.ok(avail.items.every(i => i.av.available > 0));
});

// ---------------- ISBN ----------------
test('ISBN validation', () => {
  assert.deepEqual(R.validateIsbn('978-0-000-00000-2'), { ok: true, isbn: '9780000000002', type: 'ISBN-13' });
  assert.equal(R.validateIsbn('0-000-00000-0').type, 'ISBN-10');
  assert.equal(R.validateIsbn('000000006X').ok, true, 'ISBN-10 may end in X');
  assert.equal(R.validateIsbn('000000006x').ok, true);
  assert.equal(R.validateIsbn('9780000000003').ok, false);
  assert.match(R.validateIsbn('9780000000003').error, /check digit/);
  assert.equal(R.validateIsbn('0000000001').ok, false);
  assert.equal(R.validateIsbn('12345').ok, false);
  assert.equal(R.validateIsbn('9770000000000').ok, false, 'ISBN-13 must start 978/979');
  assert.equal(R.validateIsbn('').ok, false);
  assert.equal(R.isbn13CheckDigit('978000000000'), '2');
  assert.equal(R.isbn10CheckDigit('000000006'), 'X');
});

test('every sample book has a valid, unique ISBN', () => {
  const s = seed(NOW);
  assert.equal(new Set(s.books.map(b => b.isbn)).size, s.books.length);
  s.books.forEach(b => assert.equal(R.validateIsbn(b.isbn).ok, true, b.title));
});

// ---------------- Dates and fines ----------------
test('due dates, overdue days and fines', () => {
  const due = R.dueDate(NOW, 14);
  assert.equal(new Date(due).getHours(), 23);
  assert.equal(R.startOfDay(due), R.startOfDay(NOW + 14 * DAY));
  assert.equal(R.daysOverdue(due, due - 1), 0);
  assert.equal(R.daysOverdue(due, due + 1), 1);
  assert.equal(R.daysOverdue(due, due + 3 * DAY), 3);
  assert.equal(R.fineFor(due, due + 3 * DAY, 5), 15);
  assert.equal(R.fineFor(due, due - DAY, 5), 0);
  assert.equal(R.isDueToday(R.endOfDay(NOW), NOW), true);
});

// ---------------- Circulation ----------------
test('checkout creates a loan with the configured loan period', () => {
  const r = ok(R.checkout(lib(), { userId: 3, bookId: 1, actorId: 2 }, NOW));
  assert.equal(r.loan.due, R.dueDate(NOW, 14));
  assert.equal(r.state.loans.length, 1);
  assert.equal(R.bookAvailability(r.state, 1).shelf, 1);
});

test('checkout does not mutate the input state', () => {
  const s = lib();
  ok(R.checkout(s, { userId: 3, bookId: 1 }, NOW));
  assert.equal(s.loans.length, 0);
});

test('checkout errors: staff, missing book, duplicate copy, no copy, limit, block, fines', () => {
  let s = lib();
  assert.equal(R.checkout(s, { userId: 2, bookId: 1 }, NOW).field, 'userId');
  assert.equal(R.checkout(s, { userId: 3, bookId: 99 }, NOW).field, 'bookId');
  s = ok(R.checkout(s, { userId: 3, bookId: 1 }, NOW)).state;
  assert.match(R.checkout(s, { userId: 3, bookId: 1 }, NOW).error, /already has a copy/);
  s = ok(R.checkout(s, { userId: 4, bookId: 2 }, NOW)).state;
  assert.match(R.checkout(s, { userId: 5, bookId: 2 }, NOW).error, /Place a hold/);

  const limited = lib(); limited.settings.maxLoans = 1;
  const l2 = ok(R.checkout(limited, { userId: 3, bookId: 1 }, NOW)).state;
  assert.match(R.checkout(l2, { userId: 3, bookId: 2 }, NOW).error, /limit/);

  const blocked = lib(); blocked.users[2].blocked = true; blocked.users[2].blockReason = 'Lost book';
  assert.match(R.checkout(blocked, { userId: 3, bookId: 1 }, NOW).error, /blocked/);

  const owing = lib(); owing.fines.push({ id: 1, userId: 3, amount: 50, status: 'UNPAID' });
  assert.match(R.checkout(owing, { userId: 3, bookId: 1 }, NOW).error, /Unpaid fines/);
  owing.settings.fineLimit = 0;
  ok(R.checkout(owing, { userId: 3, bookId: 1 }, NOW));
});

test('check-in on time: no fine; late: fine charged', () => {
  let s = ok(R.checkout(lib(), { userId: 3, bookId: 1 }, NOW)).state;
  const onTime = ok(R.checkin(s, { barcode: 'c-00001' }, NOW + 5 * DAY));
  assert.equal(onTime.fine, null);
  assert.equal(onTime.loan.returned, NOW + 5 * DAY);
  const late = ok(R.checkin(s, { barcode: 'C-00001' }, R.dueDate(NOW, 14) + 2 * DAY + 60e3));
  assert.equal(late.fine.amount, 15);
  assert.equal(late.fine.days, 3);
  assert.equal(late.state.fines[0].status, 'UNPAID');
});

test('check-in errors', () => {
  const s = lib();
  assert.equal(R.checkin(s, { barcode: '' }, NOW).field, 'barcode');
  assert.match(R.checkin(s, { barcode: 'C-99999' }, NOW).error, /No copy/);
  assert.match(R.checkin(s, { barcode: 'C-00001' }, NOW).error, /not on loan/);
});

test('holds: only when no copy is on the shelf; returned copy goes to the oldest hold', () => {
  let s = lib();
  assert.match(R.placeHold(s, { userId: 5, bookId: 2 }, NOW).error, /on the shelf/);
  s = ok(R.checkout(s, { userId: 3, bookId: 2 }, NOW)).state;
  assert.match(R.placeHold(s, { userId: 3, bookId: 2 }, NOW).error, /already have this book/);
  const h1 = ok(R.placeHold(s, { userId: 4, bookId: 2 }, NOW + 1000));
  assert.equal(h1.position, 1);
  const h2 = ok(R.placeHold(h1.state, { userId: 5, bookId: 2 }, NOW + 2000));
  assert.equal(h2.position, 2);
  assert.match(R.placeHold(h2.state, { userId: 5, bookId: 2 }, NOW).error, /already have a hold/);

  const back = ok(R.checkin(h2.state, { barcode: 'C-00003' }, NOW + DAY));
  assert.equal(back.hold.userId, 4);
  assert.equal(back.hold.status, 'READY');
  assert.equal(back.hold.expires, R.dueDate(NOW + DAY, 3));
  // Sara cannot take Abel's held copy; Abel can.
  assert.match(R.checkout(back.state, { userId: 5, bookId: 2 }, NOW + DAY).error, /Place a hold/);
  const got = ok(R.checkout(back.state, { userId: 4, bookId: 2 }, NOW + DAY));
  assert.equal(got.hold.status, 'FULFILLED');
  assert.equal(R.queuePosition(got.state, got.state.holds.find(h => h.userId === 5)), 1);
});

test('cancelling a ready hold or letting it expire passes the copy on', () => {
  let s = ok(R.checkout(lib(), { userId: 3, bookId: 2 }, NOW)).state;
  s = ok(R.placeHold(s, { userId: 4, bookId: 2 }, NOW)).state;
  s = ok(R.placeHold(s, { userId: 5, bookId: 2 }, NOW + 1)).state;
  s = ok(R.checkin(s, { barcode: 'C-00003' }, NOW + DAY)).state;
  const abel = s.holds.find(h => h.userId === 4);
  const cancelled = ok(R.cancelHold(s, { holdId: abel.id, userId: 4 }, NOW + DAY));
  assert.equal(cancelled.passedTo.userId, 5);
  assert.match(R.cancelHold(s, { holdId: abel.id, userId: 5 }, NOW).error, /own holds/);

  const expired = R.expireHolds(s, NOW + 10 * DAY);
  assert.equal(expired.changed, true);
  assert.equal(expired.state.holds.find(h => h.userId === 4).status, 'EXPIRED');
  assert.equal(expired.state.holds.find(h => h.userId === 5).status, 'READY');
  assert.equal(R.expireHolds(s, NOW + DAY).changed, false);
});

test('hold limit and blocked members', () => {
  const s = lib(); s.settings.maxHolds = 0 + 1;
  s.holds.push({ id: 1, bookId: 1, userId: 5, status: 'WAITING', placed: NOW });
  let t = ok(R.checkout(s, { userId: 3, bookId: 2 }, NOW)).state;
  assert.match(R.placeHold(t, { userId: 5, bookId: 2 }, NOW).error, /up to 1 hold/);
  t.users[3].blocked = true;
  assert.match(R.placeHold(t, { userId: 4, bookId: 2 }, NOW).error, /blocked/);
});

test('renew: once, not overdue, not with holds waiting, own loans only', () => {
  let s = ok(R.checkout(lib(), { userId: 3, bookId: 2 }, NOW)).state;
  const loan = s.loans[0];
  assert.match(R.renew(s, { loanId: loan.id, userId: 4 }, NOW).error, /own loans/);
  const r1 = ok(R.renew(s, { loanId: loan.id, userId: 3 }, NOW + DAY));
  assert.equal(r1.loan.due, R.endOfDay(loan.due + 14 * DAY));
  assert.match(R.renew(r1.state, { loanId: loan.id }, NOW + DAY).error, /limit is 1/);
  assert.match(R.renew(s, { loanId: loan.id }, loan.due + DAY).error, /Overdue/);
  const held = ok(R.placeHold(s, { userId: 4, bookId: 2 }, NOW)).state;
  assert.match(R.renew(held, { loanId: loan.id }, NOW).error, /waiting/);
  const off = structuredClone(s); off.settings.renewalLimit = 0;
  assert.match(R.renew(off, { loanId: loan.id }, NOW).error, /switched off/);
});

test('memberSummary totals loans, overdue, owed and accruing fines', () => {
  let s = ok(R.checkout(lib(), { userId: 3, bookId: 1 }, NOW)).state;
  s.fines.push({ id: 1, userId: 3, amount: 20, status: 'UNPAID' }, { id: 2, userId: 3, amount: 5, status: 'PAID' });
  const later = R.dueDate(NOW, 14) + 2 * DAY;
  const m = R.memberSummary(s, 3, later);
  assert.equal(m.active.length, 1);
  assert.equal(m.overdue.length, 1);
  assert.equal(m.owed, 20);
  assert.equal(m.accruing, 10, "exactly two days late");
  assert.equal(m.canBorrow, true, 'overdue books alone do not block borrowing');
});

// ---------------- Fines and members ----------------
test('paying and waiving fines', () => {
  const s = lib(); s.fines.push({ id: 1, userId: 3, amount: 15, status: 'UNPAID' });
  assert.equal(R.payFine(s, { fineId: 1, method: 'CARD' }, NOW).field, 'method');
  assert.match(R.payFine(s, { fineId: 1, method: 'MOBILE', userId: 4 }, NOW).error, /own fines/);
  const paid = ok(R.payFine(s, { fineId: 1, method: 'MOBILE', userId: 3 }, NOW));
  assert.equal(paid.state.fines[0].status, 'PAID');
  assert.match(R.payFine(paid.state, { fineId: 1, method: 'CASH' }, NOW).error, /not outstanding/);
  assert.equal(R.waiveFine(s, { fineId: 1, reason: ' ' }, NOW).field, 'reason');
  assert.equal(ok(R.waiveFine(s, { fineId: 1, reason: 'Drop box' }, NOW)).state.fines[0].status, 'WAIVED');
});

test('blocking needs a reason and only applies to members', () => {
  const s = lib();
  assert.equal(R.setBlocked(s, { userId: 3, blocked: true }).field, 'reason');
  assert.equal(R.setBlocked(s, { userId: 2, blocked: true, reason: 'x' }).ok, false);
  const b = ok(R.setBlocked(s, { userId: 3, blocked: true, reason: 'Lost book' }));
  assert.equal(b.state.users[2].blocked, true);
  assert.equal(ok(R.setBlocked(b.state, { userId: 3, blocked: false })).state.users[2].blocked, false);
});

// ---------------- Books ----------------
const newBook = { title: 'Algorithms by Hand', author: 'Tomas Fixture', genre: 'Technology', published: '1995-01-09', isbn: '978-0-000-00001-9', copies: 2, pages: '', color: '#3F51B5' };

test('saveBook validates fields, ISBN and dates', () => {
  const s = lib();
  const bad = R.saveBook(s, { ...newBook, title: '', genre: 'Cooking', published: '2999-01-01', isbn: '9780000000003', copies: 0 }, null, NOW);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['copies', 'genre', 'isbn', 'published', 'title']);
  assert.match(R.saveBook(s, { ...newBook, isbn: '978-0-000-00000-2' }, null, NOW).errors.isbn, /already has this ISBN/);
  assert.match(R.saveBook(s, { ...newBook, published: '1200-01-01' }, null, NOW).errors.published, /1450/);
});

test('saveBook creates copies with barcodes and adjusts copy counts safely', () => {
  const s = lib();
  const r = ok(R.saveBook(s, { ...newBook, isbn: '9780000000019' }, null, NOW));
  assert.equal(r.book.id, 3);
  assert.equal(r.added, 2);
  assert.deepEqual(r.state.copies.filter(c => c.bookId === 3).map(c => c.barcode), ['C-00004', 'C-00005']);
  // Book 1 has two copies; with one on loan only one can be removed.
  const out = ok(R.checkout(s, { userId: 3, bookId: 1 }, NOW)).state;
  const edit = { ...newBook, title: 'Glass Harbour', isbn: '9780000000002' };
  assert.match(R.saveBook(out, { ...edit, copies: 0 }, 1, NOW).errors.copies, /between 1 and 20/);
  const down = ok(R.saveBook(out, { ...edit, copies: 1 }, 1, NOW));
  assert.equal(down.removed, 1);
  assert.equal(down.state.copies.filter(c => c.bookId === 1).length, 1);
  assert.ok(down.state.copies.some(c => c.id === out.loans[0].copyId), 'the copy on loan is kept');
});

test('adding copies serves waiting holds', () => {
  let s = ok(R.checkout(lib(), { userId: 3, bookId: 2 }, NOW)).state;
  s = ok(R.placeHold(s, { userId: 4, bookId: 2 }, NOW)).state;
  const r = ok(R.saveBook(s, { ...newBook, title: 'The Map That Lied', isbn: '0000000000', copies: 2 }, 2, NOW));
  assert.equal(r.state.holds[0].status, 'READY');
});

test('deleteBook refuses while copies are on loan and cancels holds', () => {
  let s = ok(R.checkout(lib(), { userId: 3, bookId: 2 }, NOW)).state;
  s = ok(R.placeHold(s, { userId: 4, bookId: 2 }, NOW)).state;
  assert.match(R.deleteBook(s, { bookId: 2 }, NOW).error, /on loan/);
  s = ok(R.checkin(s, { barcode: 'C-00003' }, NOW)).state;
  const d = ok(R.deleteBook(s, { bookId: 2 }, NOW));
  assert.equal(d.cancelled, 1);
  assert.equal(d.state.books.length, 1);
  assert.equal(d.state.copies.some(c => c.bookId === 2), false);
});

// ---------------- Users and settings ----------------
test('authenticate by username or email', () => {
  const s = lib();
  assert.equal(ok(R.authenticate(s, 'MEMBER', 'sample1234')).user.id, 3);
  assert.equal(ok(R.authenticate(s, 'abel@members.example', 'sample1234')).user.id, 4);
  assert.equal(R.authenticate(s, 'member', 'wrong').ok, false);
  assert.equal(R.authenticate(s, 'nobody', 'sample1234').ok, false);
});

test('sign-up validates and always creates a member', () => {
  const s = lib();
  const bad = R.signUp(s, { name: 'A', username: 'ab', email: 'nope', password: 'short', confirm: 'other' }, NOW);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['confirm', 'email', 'name', 'password', 'username']);
  assert.match(R.signUp(s, { name: 'New Person', username: 'Member', email: 'x@y.example', password: 'longenough', confirm: 'longenough' }, NOW).errors.username, /taken/);
  const r = ok(R.signUp(s, { name: 'New Person', username: 'newbie', email: 'New@Members.example', password: 'longenough', confirm: 'longenough', role: 'ADMIN' }, NOW));
  assert.equal(r.user.role, 'MEMBER');
  assert.equal(r.user.email, 'new@members.example');
});

test('role changes keep at least one admin and never change your own role', () => {
  const s = lib();
  assert.equal(R.changeRole(s, { userId: 1, role: 'MEMBER', actorId: 1 }).field, 'role');
  assert.match(R.changeRole(s, { userId: 1, role: 'LIBRARIAN', actorId: 2 }).error, /at least one administrator/);
  assert.equal(ok(R.changeRole(s, { userId: 2, role: 'ADMIN', actorId: 1 })).user.role, 'ADMIN');
  const out = ok(R.checkout(s, { userId: 3, bookId: 1 }, NOW)).state;
  assert.match(R.changeRole(out, { userId: 3, role: 'LIBRARIAN', actorId: 1 }).error, /Return this member/);
});

test('settings are validated and drive the rules', () => {
  const s = lib();
  const bad = R.saveSettings(s, { ...R.DEFAULT_SETTINGS, loanDays: 0, maxLoans: 2.5, finePerDay: '' });
  assert.deepEqual(Object.keys(bad.errors).sort(), ['finePerDay', 'loanDays', 'maxLoans']);
  const t = ok(R.saveSettings(s, { ...R.DEFAULT_SETTINGS, loanDays: 7, finePerDay: 2.5 })).state;
  const loan = ok(R.checkout(t, { userId: 3, bookId: 1 }, NOW));
  assert.equal(loan.loan.due, R.dueDate(NOW, 7));
  const late = ok(R.checkin(loan.state, { barcode: loan.copy.barcode }, R.dueDate(NOW, 7) + DAY));
  assert.equal(late.fine.amount, 2.5);
});

// ---------------- Sample data ----------------
test('sample data is consistent', () => {
  const s = seed(NOW);
  assert.equal(s.books.length, 60);
  assert.equal(s.users.filter(u => u.role === 'MEMBER').length, 20);
  const active = s.loans.filter(l => !l.returned);
  assert.equal(new Set(active.map(l => l.copyId)).size, active.length, 'no copy is on two active loans');
  s.holds.filter(h => h.status === 'READY').forEach(h => assert.ok(!active.some(l => l.copyId === h.copyId)));
  s.holds.filter(h => h.status === 'WAITING').forEach(h => assert.equal(R.bookAvailability(s, h.bookId).shelf, 0));
  const st = R.circulationStats(s, NOW);
  assert.ok(st.overdue >= 3 && st.onLoan >= 20 && st.holdsWaiting >= 2 && st.holdsReady >= 1);
  const m = R.memberSummary(s, s.users.find(u => u.username === 'member').id, NOW);
  assert.equal(m.overdue.length, 1);
  assert.equal(m.canBorrow, true);
  assert.ok(R.recommendations(s, m.user.id, NOW).length === 4);
  assert.deepEqual(seed(NOW), seed(NOW), 'the seed is deterministic');
});
