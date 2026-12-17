// Sample data for Shelf Library Manager. Every book, author, ISBN and person is invented for this demo.
// Generated with a fixed seed so a reset always gives the same data, with dates relative to today.
import { seeded, DAY, HOUR } from '../kit/random.js';
import { DEFAULT_SETTINGS, COVER_COLOURS, isbn10CheckDigit, isbn13CheckDigit, dueDate, endOfDay, fineFor, barcodeFor } from './rules.js';

const AUTHORS = ['Almaz Sample', 'Dawit Example', 'Hanna Placeholder', 'Tomas Fixture', 'Selam Mockford', 'Erik Mockdata', 'Liya Testcase', 'Martha Specimen',
  'Yonas Draftwell', 'Ruth Example', 'Samuel Stub', 'Meron Template', 'Kofi Sample', 'Ingrid Placeholder', 'Bekele Mockford', 'Amara Fixture', 'Lucas Specimen',
  'Tsion Mockwell', 'Nadia Example', 'Henrik Stub', 'Genet Sample', 'Omar Testfield', 'Saba Draftwell', 'Paulo Mockford', 'Aster Template'];

// [title, author index, genre, year]
const BOOKS = [
  ['The Salt Road Letters', 0, 'Fiction', 2014], ['Rivers Below the Plateau', 0, 'Fiction', 2018], ['Clean Loops and Quiet Functions', 1, 'Technology', 2011],
  ['Algorithms by Hand', 3, 'Technology', 1995], ['Sorting Things Out: A Field Guide to Order', 3, 'Technology', 2003], ['Midnight in the Card Catalogue', 6, 'Mystery', 1998],
  ['The Missing Accession Number', 6, 'Mystery', 2005], ['Death at the Reading Room', 6, 'Mystery', 2012], ['Letters from the Walled City', 4, 'History', 1972],
  ['Coffee, Coast and Caravan', 4, 'History', 1989], ['Patterns in the Plaster', 5, 'Fiction', 1999], ['Refactoring the Old House', 7, 'Fiction', 2008],
  ['The Copper Telescope', 8, 'Science fiction', 1984], ['Orbit of the Ninth Lantern', 8, 'Science fiction', 1991], ['Glass Harbour', 8, 'Science fiction', 2016],
  ['Weaving the Long Story', 9, 'Poetry', 1966], ['Small Hours, Bright Windows', 9, 'Poetry', 2020], ['Ledger of Small Things', 10, 'Business', 2017],
  ['The Patient Founder', 10, 'Business', 2021], ['The Cartographer’s Apprentice', 11, 'Fantasy', 2009], ['Lantern Keepers of Ashfall', 11, 'Fantasy', 2013],
  ['The Ninefold Gate', 11, 'Fantasy', 2019], ['Seeds That Travel', 12, 'Science', 2007], ['The Quiet Chemistry of Bread', 12, 'Science', 2015],
  ['Under a Borrowed Sky', 13, 'Travel', 2010], ['Trains to the Edge of the Map', 13, 'Travel', 2022], ['A Life in Index Cards', 14, 'Biography', 2004],
  ['The Bookbinder of Gondar Street', 14, 'Biography', 2011], ['Tortoise Takes the Long Way', 15, 'Children', 2001], ['Where the Moon Parks at Night', 15, 'Children', 2006],
  ['Ten Hungry Hyenas', 15, 'Children', 2019], ['The Theory of Almost Everything Small', 16, 'Science', 2012], ['Counting Stars from a Rooftop', 16, 'Science', 1997],
  ['The Iron Horse Archive', 17, 'History', 1979], ['Merchants of the Red Sea Road', 17, 'History', 1993], ['The Debugger’s Notebook', 18, 'Technology', 2019],
  ['Databases Without Tears', 18, 'Technology', 2014], ['Systems That Bend', 18, 'Technology', 2023], ['The Last Analog Summer', 19, 'Fiction', 2002],
  ['Fog Over Kettle Lake', 19, 'Mystery', 2010], ['The Clockmaker’s Alibi', 19, 'Mystery', 2017], ['Songs for a Dry Season', 20, 'Poetry', 1981],
  ['A Grammar of Rain', 20, 'Poetry', 2008], ['Spreadsheet Stories', 21, 'Business', 2016], ['Negotiating with Mountains', 21, 'Business', 2012],
  ['The Sky Mechanic', 22, 'Science fiction', 2021], ['Signals from the Tau Market', 22, 'Science fiction', 2024], ['Harbour of Paper Boats', 23, 'Fiction', 1996],
  ['The Lighthouse Accountant', 23, 'Fiction', 2015], ['Walking the Rift', 24, 'Travel', 2018], ['The Highland Field Notes', 24, 'Science', 2009],
  ['Dragons Don’t Do Homework', 15, 'Children', 2023], ['Recursion for the Rest of Us', 1, 'Technology', 2020], ['The Accidental Archivist', 2, 'Biography', 2013],
  ['Notes from the Night Shift', 2, 'Biography', 2019], ['The Map That Lied', 5, 'Mystery', 2021], ['Thornwick and the Ember Crown', 5, 'Fantasy', 2006],
  ['The Long Wait at Platform Four', 7, 'Fiction', 2022], ['A Short History of Queues', 7, 'History', 2016], ['The Ink-Stained Kingdom', 22, 'Fantasy', 2011]
];

const BLURBS = {
  Fiction: 'A quiet, character-driven novel about people, places and the choices that tie them together.',
  Mystery: 'A puzzle-box mystery with a careful detective, a closed circle of suspects and a final twist.',
  'Science fiction': 'Speculative fiction about technology, distance and what stays human far from home.',
  Fantasy: 'An adventure across an invented world of old maps, uneasy alliances and small acts of courage.',
  History: 'A readable history drawing on letters, ledgers and travellers’ accounts.',
  Science: 'Popular science that explains big ideas through everyday examples.',
  Technology: 'A practical guide for working programmers, with worked examples and exercises.',
  Biography: 'A portrait of an unusual working life, told through interviews and archives.',
  Poetry: 'A collection of short poems about seasons, cities and memory.',
  Children: 'An illustrated story for young readers, made for reading aloud.',
  Travel: 'Travel writing from slow journeys by road and rail.',
  Business: 'Plain-spoken advice on running small organisations well.'
};

const STAFF = [
  { username: 'admin', name: 'Abebe Sample', role: 'ADMIN' },
  { username: 'librarian', name: 'Liya Example', role: 'LIBRARIAN' },
  { username: 'yared', name: 'Yared Fixture', role: 'LIBRARIAN' }
];
const MEMBERS = ['Hana Mockford', 'Abel Placeholder', 'Betelhem Sample', 'Chala Example', 'Dagmawi Mockford', 'Eden Specimen', 'Fikru Testcase', 'Gelila Mockwell',
  'Hiwot Stub', 'Ibrahim Sample', 'Jemal Example', 'Kidist Draftwell', 'Lensa Mockford', 'Mikias Template', 'Nardos Fixture', 'Robel Sample', 'Sara Placeholder',
  'Tewodros Example', 'Winta Mockford', 'Yohannes Specimen'];

export function seed(now = Date.now()) {
  const rnd = seeded(20261214);
  const at = (daysBack, hour = 10) => { const d = new Date(now - daysBack * DAY); d.setHours(hour, rnd.int(0, 59), 0, 0); return Math.min(d.getTime(), now - 5 * 60e3); };

  // ---------- Users ----------
  const users = [];
  STAFF.forEach(s => users.push({ id: users.length + 1, ...s, email: `${s.username}@library.example`, password: 'sample1234', joined: now - rnd.int(400, 1200) * DAY, blocked: false, blockReason: '' }));
  MEMBERS.forEach((name, i) => {
    const username = i === 0 ? 'member' : name.split(' ')[0].toLowerCase();
    users.push({ id: users.length + 1, name, username, email: `${username}@members.example`, password: 'sample1234', role: 'MEMBER', joined: now - rnd.int(100, 900) * DAY, blocked: false, blockReason: '' });
  });
  const uid = username => users.find(u => u.username === username).id;
  const hana = uid('member'), abel = uid('abel'), fikru = uid('fikru');
  Object.assign(users.find(u => u.id === fikru), { blocked: true, blockReason: 'Overdue item not returned after three reminders' });
  const memberIds = users.filter(u => u.role === 'MEMBER' && u.id !== hana && u.id !== fikru).map(u => u.id);

  // ---------- Books and copies ----------
  const fixedCopies = { 'The Map That Lied': 1, 'Orbit of the Ninth Lantern': 2, 'Death at the Reading Room': 2, 'Glass Harbour': 3, 'The Clockmaker’s Alibi': 2, 'Systems That Bend': 1, 'Signals from the Tau Market': 1 };
  const books = [], copies = [];
  BOOKS.forEach(([title, a, genre, year], i) => {
    const id = i + 1;
    const body = String(100000 + id * 137).slice(-6);
    const isbn = year < 1990 ? (n => n + isbn10CheckDigit(n))('000' + body) : (n => n + isbn13CheckDigit(n))('978000' + body);
    const month = String(rnd.int(1, 12)).padStart(2, '0'), day = String(rnd.int(1, 28)).padStart(2, '0');
    books.push({ id, title, author: AUTHORS[a], genre, published: `${year}-${month}-${day}`, isbn, pages: rnd.int(96, 560),
      color: COVER_COLOURS[(i * 7) % COVER_COLOURS.length][0], description: BLURBS[genre], added: now - rnd.int(120, 900) * DAY });
    const n = fixedCopies[title] || rnd.pick([1, 2, 2, 3, 3, 4]);
    for (let c = 0; c < n; c++) { const cid = copies.length + 1; copies.push({ id: cid, bookId: id, barcode: barcodeFor(cid), added: books[i].added }); }
  });
  const bookId = title => books.find(b => b.title === title).id;
  const copiesOf = id => copies.filter(c => c.bookId === id);

  // ---------- Loans ----------
  const busy = new Map();
  const free = (cid, s, e) => !(busy.get(cid) || []).some(([a, b]) => s < b && a < e);
  const take = (cid, s, e) => { if (!busy.has(cid)) busy.set(cid, []); busy.get(cid).push([s, e]); };
  const loans = [], holds = [], fines = [];
  const L = DEFAULT_SETTINGS.loanDays;
  function addLoan(userId, bId, out, back, { renewals = 0, copyIndex } = {}) {
    const end = back ?? Infinity;
    const list = copiesOf(bId);
    const copy = copyIndex != null ? list[copyIndex] : list.find(c => free(c.id, out, end));
    if (!copy || !free(copy.id, out, end)) return null;
    take(copy.id, out, end);
    let due = dueDate(out, L);
    for (let r = 0; r < renewals; r++) due = endOfDay(due + L * DAY);
    const loan = { copyId: copy.id, bookId: bId, userId, out, due, returned: back ?? null, renewals, fine: back ? fineFor(due, back, DEFAULT_SETTINGS.finePerDay) : 0, by: 2 };
    loans.push(loan);
    return loan;
  }

  // Curated: the "member" sample account (likes mysteries and science fiction).
  addLoan(hana, bookId('Death at the Reading Room'), at(16, 11), null);            // overdue by 2 days
  addLoan(hana, bookId('Glass Harbour'), at(5, 15), null);                          // due in 9 days, can renew
  addLoan(hana, bookId('The Clockmaker’s Alibi'), at(26, 12), null, { renewals: 1 }); // renewed once, due in 2 days
  [['Midnight in the Card Catalogue', 80, 12], ['The Copper Telescope', 66, 16], ['Fog Over Kettle Lake', 52, 17], ['The Sky Mechanic', 41, 13],
    ['Algorithms by Hand', 33, 9], ['Under a Borrowed Sky', 30, 11]].forEach(([t, d, len]) => addLoan(hana, bookId(t), at(d, 11), at(d - len, 16)));
  // The other Mystery title for the queue: its only copy is out with Abel.
  addLoan(abel, bookId('The Map That Lied'), at(8, 14), null);
  // Fikru: a long-overdue loan (why the account is blocked).
  addLoan(fikru, bookId('Systems That Bend'), at(41, 10), null);

  // Ready holds reserve a copy from the moment they became ready.
  const readyHold = (userId, title, placedBack, readyBack) => {
    const b = bookId(title), placed = at(placedBack, 10), readyAt = at(readyBack, 9);
    const copy = copiesOf(b).find(c => free(c.id, readyAt, Infinity));
    take(copy.id, readyAt, Infinity);
    holds.push({ bookId: b, userId, placed, status: 'READY', copyId: copy.id, readyAt, expires: dueDate(readyAt, DEFAULT_SETTINGS.holdPickupDays) });
  };
  readyHold(hana, 'Orbit of the Ninth Lantern', 9, 1);
  readyHold(uid('sara'), 'Lantern Keepers of Ashfall', 6, 0);

  // Random circulation over the last 90 days.
  const weighted = books.flatMap((b, i) => Array(copiesOf(b.id).length + (i % 5 === 0 ? 2 : 0)).fill(b.id));
  for (let d = 90; d >= 0; d--) {
    const n = rnd.int(1, 4);
    for (let k = 0; k < n; k++) {
      const out = at(d, rnd.int(9, 18));
      if (out > now) continue;
      const roll = rnd();
      const len = roll < 0.66 ? rnd.int(3, 13) : roll < 0.84 ? rnd.int(14, 20) : rnd.int(21, 40);
      let back = out + len * DAY + rnd.int(-3, 5) * HOUR;
      if (back > now) back = null;
      const userId = rnd.pick(memberIds), b = rnd.pick(weighted);
      const overlap = loans.filter(l => l.userId === userId && l.out <= out && (l.returned == null || l.returned > out));
      if (overlap.length >= 4 || overlap.some(l => l.bookId === b)) continue;
      const renewals = back && len >= 14 && len <= 20 && rnd.chance(0.45) ? 1 : 0;
      addLoan(userId, b, out, back, { renewals });
    }
  }
  loans.sort((a, b) => a.out - b.out).forEach((l, i) => { l.id = i + 1; });

  // ---------- Fines for late returns ----------
  loans.filter(l => l.returned && l.fine > 0 && l.userId !== hana).sort((a, b) => a.returned - b.returned).forEach(l => {
    const r = rnd();
    const f = { userId: l.userId, loanId: l.id, bookId: l.bookId, amount: l.fine, days: Math.ceil((l.returned - l.due) / DAY), created: l.returned, status: 'UNPAID' };
    if (r < 0.84) Object.assign(f, { status: 'PAID', paidAt: Math.min(now - HOUR, l.returned + rnd.int(0, 72) * HOUR), method: rnd.pick(['CASH', 'CASH', 'MOBILE']), by: 2 });
    else if (r < 0.9) Object.assign(f, { status: 'WAIVED', paidAt: l.returned, reason: 'First late return', by: 1 });
    fines.push(f);
  });
  // Hana: one fine paid at the desk, one still outstanding (below the borrowing limit).
  const hanaLate = loans.filter(l => l.userId === hana && l.returned);
  const lateFine = (loan, status) => {
    fines.push({ userId: hana, loanId: loan.id, bookId: loan.bookId, amount: loan.fine, days: Math.ceil((loan.returned - loan.due) / DAY), created: loan.returned, status,
      ...(status === 'PAID' ? { paidAt: loan.returned, method: 'CASH', by: 2 } : {}) });
  };
  lateFine(hanaLate.find(l => l.bookId === bookId('Fog Over Kettle Lake')), 'UNPAID');
  lateFine(hanaLate.find(l => l.bookId === bookId('The Copper Telescope')), 'PAID');
  fines.push({ userId: fikru, loanId: null, bookId: bookId('Databases Without Tears'), amount: 60, days: 12, created: now - 30 * DAY, status: 'UNPAID', note: 'Earlier late return' });
  fines.sort((a, b) => a.created - b.created).forEach((f, i) => { f.id = i + 1; });

  // ---------- Waiting holds on books with every copy out ----------
  holds.push({ bookId: bookId('The Map That Lied'), userId: uid('betelhem'), placed: at(6, 12), status: 'WAITING' });
  holds.push({ bookId: bookId('The Map That Lied'), userId: hana, placed: at(4, 16), status: 'WAITING' });
  const activeNow = new Set(loans.filter(l => !l.returned).map(l => l.copyId));
  holds.filter(h => h.copyId).forEach(h => activeNow.add(h.copyId));
  books.forEach(b => {
    if (b.title === 'The Map That Lied') return;
    const cs = copiesOf(b.id);
    if (!cs.every(c => activeNow.has(c.id)) || !rnd.chance(0.9)) return;
    const borrowers = new Set(loans.filter(l => l.bookId === b.id && !l.returned).map(l => l.userId));
    const lastOut = Math.max(...loans.filter(l => l.bookId === b.id && !l.returned).map(l => l.out), now - 10 * DAY);
    rnd.shuffle(memberIds).filter(id => !borrowers.has(id)).slice(0, rnd.int(1, 2)).forEach(userId => {
      holds.push({ bookId: b.id, userId, placed: Math.min(now - HOUR, lastOut + rnd.int(2, 40) * HOUR), status: 'WAITING' });
    });
  });
  // A little hold history.
  holds.push({ bookId: bookId('Ten Hungry Hyenas'), userId: uid('lensa'), placed: at(40), status: 'CANCELLED', cancelled: at(37) });
  holds.push({ bookId: bookId('The Ninefold Gate'), userId: uid('robel'), placed: at(30), status: 'EXPIRED', readyAt: at(25), expiredAt: at(21) });
  holds.sort((a, b) => a.placed - b.placed).forEach((h, i) => { h.id = i + 1; });

  return { settings: { ...DEFAULT_SETTINGS }, users, books, copies, loans, holds, fines };
}
