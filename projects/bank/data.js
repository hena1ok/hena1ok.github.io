// Sample data for OBMS. Fictional people, branches and ATMs. Deterministic (same on every reset) and relative to now.
// History is produced by replaying dated events through rules.js, so every balance, running balance and audit entry
// is exactly what the rules would have produced.
import { seeded, DAY, HOUR, MIN } from '../kit/random.js';
import { openAccount, postCash, postTransfer, postSystemEntry, applyLoan, approveLoan, rejectLoan, setAccountStatus, closeAccount, setUserActive, saveAtm, startOfDay, round2 } from './rules.js';

const pad = n => String(n).padStart(2, '0');

const CUSTOMERS = [
  // username, first, last, accounts [name, type, branch, opened days ago, opening deposit], salary
  ['customer', 'Selam', 'Sample', [['Everyday Checking', 'CHECKING', 1, 300, 12000], ['Savings', 'SAVINGS', 1, 290, 40000], ['School fees', 'SAVINGS', 1, 70, 5000]], 28500],
  ['liya', 'Liya', 'Example', [['Main Checking', 'CHECKING', 1, 420, 20000], ['Home savings', 'SAVINGS', 2, 400, 85000], ['Travel fund', 'SAVINGS', 2, 140, 6000]], 41000],
  ['hana', 'Hana', 'Mockford', [['Checking', 'CHECKING', 2, 500, 9000], ['Old savings', 'SAVINGS', 2, 480, 3000]], 17800],
  ['abebe', 'Abebe', 'Placeholder', [['Business Checking', 'CHECKING', 3, 360, 60000], ['Reserve', 'SAVINGS', 3, 350, 120000]], 0],
  ['dawit', 'Dawit', 'Mockley', [['Checking', 'CHECKING', 1, 250, 7000], ['Savings', 'SAVINGS', 1, 240, 22000]], 15200],
  ['meron', 'Meron', 'Testfield', [['Checking', 'CHECKING', 2, 380, 8000]], 12600],
  ['yonas', 'Yonas', 'Specimen', [['Student Checking', 'CHECKING', 1, 200, 2500], ['Savings', 'SAVINGS', 1, 195, 4000]], 6400],
  ['sara', 'Sara', 'Fiction', [['Checking', 'CHECKING', 3, 610, 15000], ['Savings', 'SAVINGS', 3, 600, 52000]], 33000],
  ['kidus', 'Kidus', 'Prototype', [['Checking', 'CHECKING', 2, 280, 11000], ['Car fund', 'SAVINGS', 2, 50, 10000]], 22400],
  ['bethel', 'Bethel', 'Sampleton', [['Checking', 'CHECKING', 1, 160, 3000], ['Savings', 'SAVINGS', 1, 158, 6500]], 9800],
  ['natnael', 'Natnael', 'Example', [['Checking', 'CHECKING', 3, 720, 18000], ['Savings', 'SAVINGS', 3, 700, 30000]], 26000],
  ['ruth', 'Ruth', 'Mockyan', [['Checking', 'CHECKING', 2, 130, 9500], ['Savings', 'SAVINGS', 2, 128, 15000]], 19500]
];
const EMPLOYERS = ['Example Trading PLC', 'Sample Logistics PLC', 'Placeholder Health Services', 'Mockford Coffee Exporters', 'Mockup Engineering PLC', 'Fictional Textiles Share Co.'];
const MEMOS = ['Rent', 'Groceries', 'Family support', 'School fees', 'Utilities', 'Shared dinner', 'Loan repayment to friend', 'Gift', 'Equb contribution', 'Car repair', 'Wedding contribution', 'Phone and internet', 'Medical bill', 'Furniture'];
const ADDRESSES = ['House 14, Sample Kebele, Addis Ababa', 'Apartment 3B, Example Heights, Addis Ababa', '22 Placeholder Lane, Adama', 'House 108, Mockford Village, Addis Ababa', '5 Mockup Street, Hawassa', 'Block C, Fictional Residences, Addis Ababa'];

export function seed() {
  const rnd = seeded(20261214);
  const now = Date.now();
  const today = startOfDay(now);
  const at = (daysBack, hour = 9 + rnd() * 8) => today - daysBack * DAY + hour * HOUR;   // daysBack >= 1 is always in the past

  const state = { users: [], accounts: [], transactions: [], loans: [], atms: [], branches: [], audit: [], __ids: {} };
  state.branches = [
    { id: 1, name: 'Central Branch', address: '12 Sample Avenue, Addis Ababa', openedAt: today - 2400 * DAY },
    { id: 2, name: 'Riverside Branch', address: '4 Example Road, Addis Ababa', openedAt: today - 1500 * DAY },
    { id: 3, name: 'Hilltop Branch', address: '27 Placeholder Street, Adama', openedAt: today - 900 * DAY }
  ];
  state.__ids.branch = 4;

  const person = (id, username, firstName, lastName, role, extra = {}) => ({
    id, username, password: 'sample1234', role, firstName, lastName, email: `${firstName}.${lastName}`.toLowerCase() + '@obms.example',
    address: rnd.pick(ADDRESSES), dob: `${1968 + rnd.int(0, 34)}-${pad(rnd.int(1, 12))}-${pad(rnd.int(1, 28))}`, active: true,
    createdAt: today - rnd.int(800, 1400) * DAY, branchId: null, ...extra
  });
  state.users.push(person(1, 'admin', 'Rahel', 'Example', 'ADMIN', { createdAt: today - 1600 * DAY, branchId: 1 }));
  state.users.push(person(2, 'teller', 'Mekdes', 'Mockford', 'TELLER', { branchId: 1 }));
  state.users.push(person(3, 'teller2', 'Biniam', 'Sample', 'TELLER', { branchId: 2 }));
  CUSTOMERS.forEach(([username, f, l, accs], i) => {
    const oldest = Math.max(...accs.map(a => a[3]));
    state.users.push(person(4 + i, username, f, l, 'CUSTOMER', { createdAt: today - (oldest + rnd.int(1, 20)) * DAY }));
  });
  state.__ids.user = state.users.length + 1;

  const admin = state.users[0], tellers = [state.users[1], state.users[2]];
  state.atms = [
    ['Central Branch lobby', 1, 'ONLINE', 412000, 6000, 20000],
    ['Sample Mall, ground floor', 1, 'ONLINE', 268500, 6000, 20000],
    ['Riverside Branch drive-through', 2, 'ONLINE', 305000, 6000, 20000],
    ['Example University main gate', 2, 'ONLINE', 98000, 4000, 15000],
    ['Hilltop Branch entrance', 3, 'ONLINE', 154000, 6000, 20000],
    ['Placeholder Bus Terminal kiosk', 3, 'OFFLINE', 0, 4000, 15000]
  ].map(([location, branchId, status, cashAvailable, maxPerTxn, dailyLimit], i) => ({ id: i + 1, location, branchId, status, cashAvailable, maxPerTxn, dailyLimit, updatedAt: today - rnd.int(2, 30) * DAY }));
  state.__ids.atm = state.atms.length + 1;

  // ----- build dated events; account specs are referenced by key and resolved to ids once opened -----
  const events = [];
  const ev = (t, run) => events.push({ t, run });
  const accId = new Map();     // "u:i" -> account id
  const specs = [];            // { key, userId, type, openedDays, closing/frozen info }
  CUSTOMERS.forEach(([, , , accs, salary], ci) => {
    const userId = 4 + ci;
    accs.forEach(([name, type, branchId, openedDays, opening], ai) => {
      const key = `${userId}:${ai}`;
      specs.push({ key, userId, type, openedDays, salary: ai === 0 ? salary : 0 });
      ev(at(openedDays, 10), s => { const r = openAccount(s, { userId, name, type, branchId, initialDeposit: opening }, { actor: admin, now: at(openedDays, 10), rnd }); if (r.ok) accId.set(key, r.account.id); });
    });
  });
  const id = key => accId.get(key);
  const spec = key => specs.find(x => x.key === key);
  const CLOSE_KEY = '6:1', CLOSE_DAY = 45;        // Hana's old savings: emptied and closed
  const FREEZE_KEY = '8:1', FREEZE_DAY = 9;       // Dawit's savings: frozen
  const usableOn = (key, d) => spec(key).openedDays > d && !(key === CLOSE_KEY && d <= CLOSE_DAY + 1) && !(key === FREEZE_KEY && d <= FREEZE_DAY);

  // monthly salary credits
  specs.filter(s => s.salary).forEach((s, i) => {
    const payday = 25 + (i % 4);
    for (let m = 0; m < 5; m++) {
      const d = new Date(today); d.setDate(1); d.setMonth(d.getMonth() - m); d.setDate(Math.min(payday, 28));
      const days = Math.round((today - startOfDay(d.getTime())) / DAY);
      if (days < 1 || days > 118 || !usableOn(s.key, days)) continue;
      const amount = round2(s.salary * (0.97 + rnd() * 0.06));
      const emp = EMPLOYERS[i % EMPLOYERS.length];
      ev(at(days, 8), st => postSystemEntry(st, { accountId: id(s.key), type: 'DEPOSIT', amount, description: `Salary, ${emp}`, channel: 'SYSTEM' }, { now: at(days, 8) }));
    }
  });

  // everyday activity
  for (let k = 0; k < 120; k++) {
    const d = rnd.int(1, 118);
    const options = specs.filter(s => usableOn(s.key, d));
    if (!options.length) continue;
    const s = rnd.pick(options), t = at(d), roll = rnd();
    const owner = state.users.find(u => u.id === s.userId);
    if (roll < 0.28) {
      const atm = rnd.pick(state.atms.slice(0, 5)), amount = rnd.int(5, 40) * 100;
      ev(t, st => postSystemEntry(st, { accountId: id(s.key), type: 'WITHDRAWAL', amount, description: `ATM withdrawal, ${atm.location}`, channel: 'ATM' }, { now: t }));
    } else if (roll < 0.46) {
      const amount = rnd.int(10, 160) * 100, teller = rnd.pick(tellers);
      ev(t, st => postCash(st, { type: 'DEPOSIT', accountId: id(s.key), amount, description: rnd.chance(0.5) ? 'Cash deposit' : `Cash deposit by ${owner.firstName}` }, { actor: teller, now: t }));
    } else if (roll < 0.56) {
      const amount = rnd.int(10, 80) * 100, teller = rnd.pick(tellers);
      ev(t, st => postCash(st, { type: 'WITHDRAWAL', accountId: id(s.key), amount, description: 'Cash withdrawal' }, { actor: teller, now: t }));
    } else {
      const own = specs.filter(x => x.userId === s.userId && x.key !== s.key && usableOn(x.key, d));
      const toOwn = roll > 0.84 && own.length;
      const target = toOwn ? rnd.pick(own) : rnd.pick(options.filter(x => x.userId !== s.userId));
      if (!target) continue;
      const amount = toOwn ? rnd.int(10, 100) * 100 : rnd.int(4, 160) * 50;
      const memo = toOwn ? rnd.pick(['Monthly saving', 'Top up', 'Move to savings', '']) : rnd.pick(MEMOS);
      ev(t, st => postTransfer(st, { fromId: id(s.key), toId: id(target.key), amount, description: memo }, { actor: owner, now: t }));
    }
  }

  // loans: [userId, type, amount, term, purpose, applied days ago, decision, decided days ago, note, disburse account index]
  const LOANS = [
    [4, 'PERSONAL_LOAN', 60000, 24, 'Furniture and appliances for a new apartment.', 80, 'APPROVED', 76, 'Stable salary history; approved at standard rate.', 0],
    [5, 'HOME_LOAN', 1200000, 180, 'Purchase of a two-bedroom apartment.', 108, 'APPROVED', 101, 'Collateral documents verified at Riverside Branch.', 0],
    [13, 'STUDENT_LOAN', 30000, 36, 'Tuition for a postgraduate diploma programme.', 24, 'APPROVED', 20, '', 0],
    [7, 'BUSINESS_LOAN', 500000, 36, 'Second delivery van and working capital for the shop.', 5, 'PENDING'],
    [10, 'STUDENT_LOAN', 40000, 24, 'Final year tuition and a laptop for coursework.', 1, 'PENDING'],
    [4, 'AUTO_LOAN', 350000, 48, 'Used family car for commuting and school runs.', 2, 'PENDING'],
    [15, 'PERSONAL_LOAN', 25000, 12, 'Medical expenses for a family member.', 0.2, 'PENDING'],
    [11, 'PERSONAL_LOAN', 250000, 48, 'Home renovation and new roof.', 34, 'REJECTED', 30, 'Requested amount is high relative to the account history provided.'],
    [12, 'AUTO_LOAN', 900000, 60, 'New pickup truck for a transport business.', 64, 'REJECTED', 60, 'Application incomplete: no income evidence was attached.'],
    [6, 'PERSONAL_LOAN', 20000, 12, 'Laptop and certification course fees.', 440, 'COMPLETED', 436, 'Repaid in full.', 0, 70],
    [14, 'PERSONAL_LOAN', 15000, 6, 'Short-term bridge for a family event.', 300, 'COMPLETED', 297, 'Repaid in full.', 0, 115]
  ];
  LOANS.forEach(([userId, type, amount, termMonths, purpose, appliedDays, decision, decidedDays, note, accIdx, completedDays]) => {
    const tApply = appliedDays < 1 ? now - appliedDays * DAY - 2 * HOUR : at(appliedDays, 11);
    let loanId = null;
    ev(tApply, st => { const r = applyLoan(st, { type, amount, termMonths, purpose }, { actor: st.users.find(u => u.id === userId), now: tApply }); if (r.ok) loanId = r.loan.id; });
    if (decision === 'COMPLETED') {
      ev(at(decidedDays, 14), st => approveLoan(st, loanId, { accountId: id(`${userId}:${accIdx}`), note: '' }, { actor: admin, now: at(decidedDays, 14) }));
      ev(at(completedDays, 9), st => { const l = st.loans.find(x => x.id === loanId); if (l) Object.assign(l, { status: 'COMPLETED', note }); });   // repayments are not modelled
    }
    if (decision === 'APPROVED') ev(at(decidedDays, 14), st => approveLoan(st, loanId, { accountId: id(`${userId}:${accIdx}`), note }, { actor: admin, now: at(decidedDays, 14) }));
    if (decision === 'REJECTED') ev(at(decidedDays, 14), st => rejectLoan(st, loanId, { note }, { actor: admin, now: at(decidedDays, 14) }));
  });

  // account and user status changes
  ev(at(CLOSE_DAY, 11), st => { const a = st.accounts.find(x => x.id === id(CLOSE_KEY)); if (a && a.balance > 0) postCash(st, { type: 'WITHDRAWAL', accountId: a.id, amount: a.balance, description: 'Closing withdrawal' }, { actor: tellers[1], now: at(CLOSE_DAY, 11) }); });
  ev(at(CLOSE_DAY, 12), st => closeAccount(st, id(CLOSE_KEY), { actor: admin, now: at(CLOSE_DAY, 12) }));
  ev(at(FREEZE_DAY, 15), st => setAccountStatus(st, id(FREEZE_KEY), 'FROZEN', { actor: admin, now: at(FREEZE_DAY, 15) }));
  ev(at(14, 16), st => setUserActive(st, 9, false, { actor: admin, now: at(14, 16) }));
  ev(at(3, 13), st => { const a = st.atms.find(x => x.id === 4); saveAtm(st, 4, { ...a, status: 'MAINTENANCE' }, { actor: admin, now: at(3, 13) }); });

  // today: a few counter transactions and one online transfer (spread between midnight and now)
  const sinceMidnight = Math.max(now - today, 10 * MIN);
  const todayAt = f => Math.min(now - MIN, today + sinceMidnight * f);
  [[0.15, 'DEPOSIT', '4:0', 4500], [0.3, 'WITHDRAWAL', '5:0', 2000], [0.45, 'DEPOSIT', '7:0', 18000], [0.6, 'DEPOSIT', '10:0', 1200], [0.75, 'WITHDRAWAL', '14:0', 3500]]
    .forEach(([f, type, key, amount]) => ev(todayAt(f), st => postCash(st, { type, accountId: id(key), amount, description: '' }, { actor: tellers[0], now: todayAt(f) })));
  ev(todayAt(0.5), st => postTransfer(st, { fromId: id('7:0'), toId: id('11:0'), amount: 7500, description: 'Supplier invoice 0042' }, { actor: tellers[0], now: todayAt(0.5) }));
  ev(todayAt(0.4), st => postCash(st, { type: 'DEPOSIT', accountId: id('12:0'), amount: 6000, description: '' }, { actor: tellers[1], now: todayAt(0.4) }));
  ev(todayAt(0.65), st => postTransfer(st, { fromId: id('4:0'), toId: id('5:0'), amount: 3500, description: 'Shared rent' }, { actor: st.users.find(u => u.id === 4), now: todayAt(0.65) }));

  events.sort((a, b) => a.t - b.t).forEach(e => e.run(state));
  return state;
}
