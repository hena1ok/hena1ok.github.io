// Tests for projects/bank/rules.js (and that the sample data is consistent with them).
import test from 'node:test';
import assert from 'node:assert/strict';
import { seeded } from '../kit/random.js';
import { isoDay } from '../kit/format.js';
import * as R from '../bank/rules.js';
import { seed } from '../bank/data.js';

const NOW = new Date(2026, 11, 14, 15, 0).getTime();
const DAY = 864e5;

function world() {
  const rnd = seeded(5);
  const nums = [];
  const num = () => { const n = R.generateAccountNumber(nums, rnd); nums.push(n); return n; };
  return {
    users: [
      { id: 1, username: 'admin', password: 'sample1234', role: 'ADMIN', firstName: 'Ada', lastName: 'Admin', email: 'ada@obms.example', active: true, branchId: 1 },
      { id: 2, username: 'teller', password: 'sample1234', role: 'TELLER', firstName: 'Tess', lastName: 'Teller', email: 'tess@obms.example', active: true, branchId: 1 },
      { id: 3, username: 'cust', password: 'sample1234', role: 'CUSTOMER', firstName: 'Cara', lastName: 'Sample', email: 'cara@obms.example', active: true, dob: '1990-01-01' },
      { id: 4, username: 'other', password: 'sample1234', role: 'CUSTOMER', firstName: 'Liya', lastName: 'Example', email: 'liya@obms.example', active: true },
      { id: 5, username: 'gone', password: 'sample1234', role: 'CUSTOMER', firstName: 'Gil', lastName: 'Gone', email: 'gil@obms.example', active: false }
    ],
    accounts: [
      { id: 1, number: num(), userId: 3, name: 'Checking', type: 'CHECKING', branchId: 1, status: 'ACTIVE', balance: 100000, openedAt: NOW - 200 * DAY },
      { id: 2, number: num(), userId: 3, name: 'Savings', type: 'SAVINGS', branchId: 1, status: 'ACTIVE', balance: 500, openedAt: NOW - 200 * DAY },
      { id: 3, number: num(), userId: 4, name: 'Main', type: 'CHECKING', branchId: 1, status: 'ACTIVE', balance: 1000, openedAt: NOW - 100 * DAY },
      { id: 4, number: num(), userId: 4, name: 'Frozen', type: 'SAVINGS', branchId: 1, status: 'FROZEN', balance: 900, openedAt: NOW - 100 * DAY },
      { id: 5, number: num(), userId: 4, name: 'Closed', type: 'SAVINGS', branchId: 1, status: 'CLOSED', balance: 0, openedAt: NOW - 100 * DAY }
    ],
    transactions: [], loans: [], audit: [],
    atms: [{ id: 1, location: 'Lobby', branchId: 1, status: 'ONLINE', cashAvailable: 1000, maxPerTxn: 100, dailyLimit: 500 }],
    branches: [{ id: 1, name: 'Central', address: '1 Sample Ave' }, { id: 2, name: 'Empty', address: '2 Example Rd' }],
    __ids: { txn: 1, entry: 1, account: 6, user: 6, loan: 1, atm: 2, branch: 3, audit: 1 }
  };
}
const actor = (s, id) => s.users.find(u => u.id === id);

test('account numbers: 10 digits, valid check digit, unique', () => {
  const rnd = seeded(1), seen = [];
  for (let i = 0; i < 300; i++) {
    const n = R.generateAccountNumber(seen, rnd);
    assert.match(n, /^[1-9]\d{9}$/);
    assert.ok(R.isValidAccountNumber(n));
    assert.ok(!seen.includes(n));
    seen.push(n);
  }
  const n = seen[0], typo = n.slice(0, 3) + ((Number(n[3]) + 1) % 10) + n.slice(4);
  assert.equal(R.isValidAccountNumber(typo), false);
  assert.equal(R.formatAccountNumber('1234567890'), '1234 567 890');
});

test('sign-in: wrong credentials are generic, deactivated users get a clear message', () => {
  const s = world();
  assert.equal(R.checkSignIn(s.users, 'cust', 'nope').error, 'Invalid username or password.');
  assert.equal(R.checkSignIn(s.users, 'nobody', 'sample1234').error, 'Invalid username or password.');
  assert.equal(R.checkSignIn(s.users, 'gone', 'wrong').error, 'Invalid username or password.');
  assert.match(R.checkSignIn(s.users, 'gone', 'sample1234').error, /deactivated/);
  const ok = R.checkSignIn(s.users, '  CUST ', 'sample1234');
  assert.ok(ok.ok); assert.equal(ok.user.id, 3);
});

test('transfer validation: amounts, same account, ownership, status, balance', () => {
  const s = world(), me = actor(s, 3);
  const v = (input, a = me) => R.validateTransfer(s, input, { actor: a, now: NOW });
  assert.deepEqual(v({ fromId: 1, toId: 2, amount: 0 }), { ok: false, error: 'Amount must be greater than zero.', field: 'amount' });
  assert.equal(v({ fromId: 1, toId: 2, amount: -5 }).field, 'amount');
  assert.equal(v({ fromId: 1, toId: 2, amount: 1.005 }).error, 'Amount can have at most two decimal places.');
  assert.equal(v({ fromId: 1, toId: 1, amount: 10 }).error, 'Source and destination accounts cannot be the same for transfers.');
  assert.equal(v({ fromId: '', toId: 2, amount: 10 }).field, 'from');
  assert.equal(v({ fromId: 3, toId: 1, amount: 10 }).error, 'You can only transfer from your own accounts.');
  assert.match(v({ fromId: 2, toId: 1, amount: 600 }).error, /^Insufficient balance for transfer/);
  assert.match(v({ fromId: 1, toId: 4, amount: 10 }).error, /frozen/);
  assert.match(v({ fromId: 1, toId: 5, amount: 10 }).error, /closed/);
  assert.equal(v({ fromId: 1, toNumber: '12345', amount: 10 }).error, 'Account numbers have 10 digits.');
  const bad = s.accounts[2].number.slice(0, 9) + ((Number(s.accounts[2].number[9]) + 1) % 10);
  assert.match(v({ fromId: 1, toNumber: bad, amount: 10 }).error, /not valid/);
  assert.ok(v({ fromId: 1, toNumber: s.accounts[2].number.replace(/(\d{4})(\d{3})/, '$1 $2 '), amount: 10 }).ok);
  // frozen source
  assert.match(v({ fromId: 4, toId: 3, amount: 10 }, actor(s, 4)).error, /^This account is frozen/);
});

test('transfer posting moves money, writes two legs with one reference and running balances', () => {
  const s = world(), me = actor(s, 3);
  const r = R.postTransfer(s, { fromId: 1, toNumber: s.accounts[2].number, amount: 250.5, description: 'Rent' }, { actor: me, now: NOW });
  assert.ok(r.ok);
  assert.equal(r.ref, 'TXN-000001');
  assert.equal(s.accounts[0].balance, 99749.5);
  assert.equal(s.accounts[2].balance, 1250.5);
  assert.equal(s.transactions.length, 2);
  const [out, inn] = s.transactions;
  assert.equal(out.type, 'TRANSFER_OUT'); assert.equal(out.dir, 'DR'); assert.equal(out.balanceAfter, 99749.5); assert.equal(out.channel, 'ONLINE');
  assert.equal(inn.type, 'TRANSFER_IN'); assert.equal(inn.no, out.no); assert.equal(inn.counterpartyId, 1);
  const op = R.operation(s, r.no);
  assert.equal(op.kind, 'TRANSFER'); assert.equal(op.amount, 250.5);
});

test('failed rules leave state untouched', () => {
  const s = world(), before = JSON.stringify(s);
  R.postTransfer(s, { fromId: 2, toId: 1, amount: 9999 }, { actor: actor(s, 3), now: NOW });
  R.postCash(s, { type: 'WITHDRAWAL', accountId: 2, amount: 9999 }, { actor: actor(s, 2), now: NOW });
  R.closeAccount(s, 1, { actor: actor(s, 1) });
  R.openAccount(s, { userId: 3, name: '', type: 'SAVINGS', branchId: 1, initialDeposit: 10 }, { actor: actor(s, 1) });
  assert.equal(JSON.stringify(s), before);
});

test('daily limit applies to online transfers to other customers only', () => {
  const s = world(), me = actor(s, 3);
  s.accounts[0].balance = 200000;
  assert.ok(R.postTransfer(s, { fromId: 1, toId: 3, amount: 45000 }, { actor: me, now: NOW }).ok);
  assert.equal(R.transferredToday(s, 3, NOW), 45000);
  const over = R.validateTransfer(s, { fromId: 1, toId: 3, amount: 5000.01 }, { actor: me, now: NOW });
  assert.equal(over.field, 'amount'); assert.match(over.error, /daily limit/); assert.match(over.error, /5,000\.00/);
  assert.ok(R.validateTransfer(s, { fromId: 1, toId: 3, amount: 5000 }, { actor: me, now: NOW }).ok);
  assert.ok(R.validateTransfer(s, { fromId: 1, toId: 2, amount: 90000 }, { actor: me, now: NOW }).ok, 'own accounts are not limited');
  assert.ok(R.validateTransfer(s, { fromId: 1, toId: 3, amount: 20000 }, { actor: me, now: NOW + DAY }).ok, 'limit resets the next day');
  assert.ok(R.validateTransfer(s, { fromId: 1, toId: 3, amount: 20000 }, { actor: actor(s, 2), now: NOW }).ok, 'tellers are not limited');
});

test('cash: teller only, withdrawal needs balance, frozen refused, audited', () => {
  const s = world();
  assert.match(R.validateCash(s, { type: 'DEPOSIT', accountId: 1, amount: 10 }, { actor: actor(s, 3) }).error, /teller/);
  assert.equal(R.validateCash(s, { type: 'DEPOSIT', accountNumber: '', amount: 10 }, { actor: actor(s, 2) }).field, 'account');
  assert.equal(R.validateCash(s, { type: 'PAYMENT', accountId: 1, amount: 10 }, { actor: actor(s, 2) }).error, 'Invalid transaction type.');
  assert.match(R.validateCash(s, { type: 'WITHDRAWAL', accountId: 2, amount: 501 }, { actor: actor(s, 2) }).error, /^Insufficient balance for withdrawal/);
  assert.match(R.validateCash(s, { type: 'DEPOSIT', accountId: 4, amount: 1 }, { actor: actor(s, 2) }).error, /frozen/);
  const r = R.postCash(s, { type: 'DEPOSIT', accountNumber: s.accounts[1].number, amount: 1500 }, { actor: actor(s, 2), now: NOW });
  assert.ok(r.ok);
  assert.equal(s.accounts[1].balance, 2000);
  assert.equal(s.transactions[0].description, 'Cash deposit');
  assert.equal(s.audit.length, 1); assert.equal(s.audit[0].action, 'CASH_DEPOSIT');
  const w = R.postCash(s, { type: 'WITHDRAWAL', accountId: 2, amount: 2000 }, { actor: actor(s, 2), now: NOW + 1000 });
  assert.ok(w.ok); assert.equal(s.accounts[1].balance, 0);
  const j = R.tellerJournal(s, { tellerId: 2, now: NOW + 2000 });
  assert.equal(j.count, 2); assert.equal(j.deposits, 1500); assert.equal(j.withdrawals, 2000); assert.equal(j.net, -500);
});

test('beneficiary lookup masks the owner name for customers', () => {
  const s = world();
  const r = R.lookupBeneficiary(s, s.accounts[2].number, { actor: actor(s, 3) });
  assert.ok(r.ok); assert.equal(r.ownerName, 'Li** Ex*****'); assert.equal(r.own, false);
  assert.equal(R.lookupBeneficiary(s, s.accounts[2].number, { actor: actor(s, 2) }).ownerName, 'Liya Example');
  assert.equal(R.lookupBeneficiary(s, s.accounts[4].number, { actor: actor(s, 3) }).ok, false);
  assert.equal(R.maskName('Al'), 'Al*');
});

test('statement: opening, totals, closing and running balance', () => {
  const s = world(), t = actor(s, 2);
  s.accounts[1].balance = 0;
  const nov = new Date(2026, 10, 10).getTime(), oct = new Date(2026, 9, 5).getTime();
  R.postCash(s, { type: 'DEPOSIT', accountId: 2, amount: 1000 }, { actor: t, now: oct });
  R.postCash(s, { type: 'DEPOSIT', accountId: 2, amount: 300 }, { actor: t, now: nov });
  R.postCash(s, { type: 'WITHDRAWAL', accountId: 2, amount: 450.25 }, { actor: t, now: nov + 3600e3 });
  R.postCash(s, { type: 'DEPOSIT', accountId: 2, amount: 5 }, { actor: t, now: new Date(2026, 11, 1).getTime() });
  const st = R.computeStatement(s, 2, '2026-11');
  assert.ok(st.ok);
  assert.equal(st.opening, 1000); assert.equal(st.credits, 300); assert.equal(st.debits, 450.25); assert.equal(st.closing, 849.75);
  assert.deepEqual(st.lines.map(l => l.balance), [1300, 849.75]);
  assert.equal(st.creditCount, 1); assert.equal(st.debitCount, 1);
  const rows = R.statementCsvRows(st, isoDay);
  assert.deepEqual(rows[0], ['Date', 'Reference', 'Description', 'Debit', 'Credit', 'Balance']);
  assert.equal(rows[1][5], '1000.00'); assert.equal(rows.at(-1)[5], '849.75'); assert.equal(rows.length, 5);
  assert.equal(R.computeStatement(s, 2, '2026-13').field, 'month');
  const empty = R.computeStatement(s, 2, '2026-09');
  assert.equal(empty.opening, 0); assert.equal(empty.closing, 0); assert.equal(empty.lines.length, 0);
});

test('statement months run from the opening month to now, newest first', () => {
  const m = R.statementMonths({ openedAt: new Date(2026, 8, 20).getTime() }, NOW);
  assert.deepEqual(m.map(x => x[0]), ['2026-12', '2026-11', '2026-10', '2026-09']);
  assert.equal(m[0][1], 'December 2026');
});

test('loan schedule: annuity payment, balance reaches zero, totals add up', () => {
  assert.equal(R.monthlyPayment(60000, 13.5, 24), 2866.62);
  assert.equal(R.monthlyPayment(1200, 0, 12), 100);
  const sch = R.loanSchedule({ amount: 60000, rate: 13.5, termMonths: 24, start: new Date(2026, 0, 31).getTime() });
  assert.equal(sch.rows.length, 24);
  assert.equal(sch.rows.at(-1).balance, 0);
  const principal = R.round2(sch.rows.reduce((t, r) => t + r.principal, 0));
  assert.equal(principal, 60000);
  assert.equal(R.round2(sch.rows.reduce((t, r) => t + r.payment, 0)), sch.totalPaid);
  assert.equal(new Date(sch.rows[0].date).getDate(), 28, 'Jan 31 + 1 month clamps to Feb 28');
  assert.equal(new Date(sch.rows[1].date).getDate(), 31);
});

test('loan application validation and approval disburses into an applicant account', () => {
  const s = world(), me = actor(s, 3), admin = actor(s, 1);
  const apply = x => R.validateLoanApplication(s, x, { actor: me });
  assert.equal(apply({ type: '', amount: 1000, termMonths: 12, purpose: 'x'.repeat(12) }).field, 'type');
  assert.match(apply({ type: 'PERSONAL_LOAN', amount: 100, termMonths: 12, purpose: 'x'.repeat(12) }).error, /range from/);
  assert.equal(apply({ type: 'PERSONAL_LOAN', amount: 10000, termMonths: 240, purpose: 'x'.repeat(12) }).field, 'termMonths');
  assert.equal(apply({ type: 'PERSONAL_LOAN', amount: 10000, termMonths: 12, purpose: 'short' }).field, 'purpose');
  assert.match(R.validateLoanApplication(s, { type: 'PERSONAL_LOAN', amount: 10000, termMonths: 12, purpose: 'x'.repeat(12) }, { actor: admin }).error, /Only customers/);
  const a = R.applyLoan(s, { type: 'PERSONAL_LOAN', amount: 10000, termMonths: 12, purpose: 'New laptop for work' }, { actor: me, now: NOW });
  assert.ok(a.ok); assert.equal(a.loan.status, 'PENDING'); assert.equal(a.loan.rate, 13.5); assert.equal(a.ref, 'LN-00001');
  assert.match(apply({ type: 'PERSONAL_LOAN', amount: 10000, termMonths: 12, purpose: 'x'.repeat(12) }).error, /already have a pending/);
  assert.match(R.approveLoan(s, a.loan.id, { accountId: 1 }, { actor: me }).error, /Only administrators/);
  assert.equal(R.approveLoan(s, a.loan.id, { accountId: 3 }, { actor: admin }).field, 'accountId', 'not the applicant\'s account');
  const ok = R.approveLoan(s, a.loan.id, { accountId: 2, note: 'Fine' }, { actor: admin, now: NOW });
  assert.ok(ok.ok);
  assert.equal(s.accounts[1].balance, 10500);
  assert.equal(s.transactions.at(-1).type, 'LOAN_DISBURSEMENT');
  assert.equal(a.loan.status, 'APPROVED'); assert.equal(a.loan.disburseAccountId, 2);
  assert.match(R.rejectLoan(s, a.loan.id, { note: 'Too late now' }, { actor: admin }).error, /Only pending/);
  assert.ok(R.nextPayment(a.loan, NOW).date > NOW);
});

test('loan rejection needs a note', () => {
  const s = world();
  const a = R.applyLoan(s, { type: 'STUDENT_LOAN', amount: 8000, termMonths: 12, purpose: 'Tuition for next year' }, { actor: actor(s, 3), now: NOW });
  assert.equal(R.rejectLoan(s, a.loan.id, { note: '' }, { actor: actor(s, 1) }).field, 'note');
  assert.ok(R.rejectLoan(s, a.loan.id, { note: 'Income not verified' }, { actor: actor(s, 1) }).ok);
  assert.equal(a.loan.status, 'REJECTED');
  assert.equal(s.audit.at(-1).action, 'LOAN_REJECTED');
});

test('accounts: open with opening deposit, freeze/unfreeze, close only at zero balance', () => {
  const s = world(), admin = actor(s, 1);
  assert.equal(R.openAccount(s, { userId: 5, name: 'X', type: 'SAVINGS', branchId: 1, initialDeposit: 10 }, { actor: admin }).field, 'userId');
  assert.equal(R.openAccount(s, { userId: 3, name: 'X', type: 'SAVINGS', branchId: 1, initialDeposit: 0 }, { actor: admin }).error, 'Initial deposit must be greater than zero.');
  assert.match(R.openAccount(s, { userId: 3, name: 'X', type: 'SAVINGS', branchId: 1, initialDeposit: 10 }, { actor: actor(s, 2) }).error, /Only administrators/);
  const r = R.openAccount(s, { userId: 3, name: 'Holiday', type: 'SAVINGS', branchId: 1, initialDeposit: 750 }, { actor: admin, now: NOW, rnd: seeded(9) });
  assert.ok(r.ok);
  assert.ok(R.isValidAccountNumber(r.account.number));
  assert.equal(r.account.balance, 750);
  assert.equal(R.entriesOf(s, r.account.id)[0].description, 'Opening deposit');
  assert.ok(R.setAccountStatus(s, 1, 'FROZEN', { actor: admin }).ok);
  assert.match(R.setAccountStatus(s, 1, 'FROZEN', { actor: admin }).error, /already frozen/);
  assert.ok(R.setAccountStatus(s, 1, 'ACTIVE', { actor: admin }).ok);
  assert.match(R.setAccountStatus(s, 5, 'FROZEN', { actor: admin }).error, /Closed accounts/);
  assert.match(R.closeAccount(s, 2, { actor: admin }).error, /balance is zero.*500\.00/);
  s.accounts[1].balance = 0;
  assert.ok(R.closeAccount(s, 2, { actor: admin, now: NOW }).ok);
  assert.equal(s.accounts[1].status, 'CLOSED');
  assert.match(R.validateTransfer(s, { fromId: 1, toId: 2, amount: 1 }, { actor: actor(s, 3) }).error, /closed/);
});

test('users: create with unique username/email, role change and deactivation guards', () => {
  const s = world(), admin = actor(s, 1);
  const base = { firstName: 'New', lastName: 'Person', username: 'newbie', email: 'new@obms.example', role: 'CUSTOMER', password: 'longenough' };
  assert.equal(R.createUser(s, { ...base, username: 'cust' }, { actor: admin }).error, 'Username is already taken.');
  assert.equal(R.createUser(s, { ...base, email: 'CARA@obms.example' }, { actor: admin }).error, 'Email is already in use.');
  assert.equal(R.createUser(s, { ...base, username: 'a b' }, { actor: admin }).field, 'username');
  assert.equal(R.createUser(s, { ...base, password: 'short' }, { actor: admin }).field, 'password');
  const r = R.createUser(s, base, { actor: admin, now: NOW });
  assert.ok(r.ok); assert.equal(r.user.id, 6); assert.equal(s.audit.at(-1).action, 'USER_CREATED');
  assert.equal(R.changeRole(s, 1, 'CUSTOMER', { actor: admin }).error, 'You cannot change your own role.');
  assert.match(R.changeRole(s, 3, 'TELLER', { actor: admin }).error, /open accounts/);
  assert.ok(R.changeRole(s, 6, 'TELLER', { actor: admin }).ok);
  assert.equal(R.setUserActive(s, 1, false, { actor: admin }).error, 'You cannot deactivate your own account.');
  assert.ok(R.setUserActive(s, 3, false, { actor: admin }).ok);
  assert.match(R.checkSignIn(s.users, 'cust', 'sample1234').error, /deactivated/);
  assert.ok(R.setUserActive(s, 3, true, { actor: admin }).ok);
  assert.ok(R.checkSignIn(s.users, 'cust', 'sample1234').ok);
});

test('profile and password change', () => {
  const s = world();
  assert.equal(R.updateProfile(s, 3, { firstName: 'Cara', lastName: 'Sample', email: 'liya@obms.example', address: '', dob: '' }).field, 'email');
  assert.match(R.updateProfile(s, 3, { firstName: 'Cara', lastName: 'Sample', email: 'cara@obms.example', address: '', dob: '2020-01-01' }, { now: NOW }).error, /18/);
  assert.ok(R.updateProfile(s, 3, { firstName: 'Cara', lastName: 'Newname', email: 'cara@obms.example', address: 'Somewhere', dob: '1990-01-01' }, { now: NOW }).ok);
  assert.equal(s.users[2].lastName, 'Newname');
  assert.equal(R.changePassword(s, 3, { current: 'bad', next: 'abcdefgh', confirm: 'abcdefgh' }).field, 'current');
  assert.equal(R.changePassword(s, 3, { current: 'sample1234', next: 'short', confirm: 'short' }).field, 'next');
  assert.equal(R.changePassword(s, 3, { current: 'sample1234', next: 'sample1234', confirm: 'sample1234' }).field, 'next');
  assert.equal(R.changePassword(s, 3, { current: 'sample1234', next: 'abcdefgh', confirm: 'abcdefgx' }).field, 'confirm');
  assert.ok(R.changePassword(s, 3, { current: 'sample1234', next: 'abcdefgh', confirm: 'abcdefgh' }).ok);
  assert.ok(R.checkSignIn(s.users, 'cust', 'abcdefgh').ok);
});

test('ATMs and branches', () => {
  const s = world(), admin = actor(s, 1);
  const atm = { location: 'Mall', branchId: 1, status: 'ONLINE', cashAvailable: 100, maxPerTxn: 50, dailyLimit: 40 };
  assert.equal(R.saveAtm(s, null, { ...atm, location: '' }, { actor: admin }).error, 'Location is required.');
  assert.equal(R.saveAtm(s, null, { ...atm, cashAvailable: -1 }, { actor: admin }).error, 'Cash available must be non-negative.');
  assert.equal(R.saveAtm(s, null, atm, { actor: admin }).field, 'maxPerTxn');
  const created = R.saveAtm(s, null, { ...atm, dailyLimit: 500 }, { actor: admin });
  assert.ok(created.ok); assert.equal(s.atms.length, 2);
  assert.ok(R.saveAtm(s, created.atm.id, { ...atm, dailyLimit: 500, status: 'MAINTENANCE' }, { actor: admin }).ok);
  assert.equal(s.atms.length, 2, 'edit updates in place');
  assert.equal(s.atms[1].status, 'MAINTENANCE');
  assert.ok(R.deleteAtm(s, created.atm.id, { actor: admin }).ok);
  assert.equal(R.saveBranch(s, null, { name: 'central', address: 'x' }, { actor: admin }).field, 'name');
  assert.equal(R.saveBranch(s, null, { name: 'x'.repeat(101), address: 'x' }, { actor: admin }).error, 'Branch name cannot exceed 100 characters.');
  assert.match(R.deleteBranch(s, 1, { actor: admin }).error, /still has/);
  assert.ok(R.deleteBranch(s, 2, { actor: admin }).ok);
  assert.equal(s.branches.length, 1);
});

test('sample data is consistent with the rules', () => {
  const s = seed();
  const customers = s.users.filter(u => u.role === 'CUSTOMER');
  assert.ok(customers.length >= 12);
  assert.ok(s.accounts.length >= 25);
  assert.ok(s.transactions.length >= 200);
  for (const st of ['PENDING', 'APPROVED', 'REJECTED', 'COMPLETED']) assert.ok(s.loans.some(l => l.status === st), st);
  assert.ok(s.accounts.some(a => a.status === 'FROZEN') && s.accounts.some(a => a.status === 'CLOSED'));
  assert.ok(s.users.some(u => !u.active));
  assert.equal(new Set(s.accounts.map(a => a.number)).size, s.accounts.length);
  for (const a of s.accounts) {
    assert.ok(R.isValidAccountNumber(a.number));
    const legs = R.entriesOf(s, a.id).sort((x, y) => x.at - y.at || x.id - y.id);
    let bal = 0;
    for (const e of legs) { bal = R.round2(bal + (e.dir === 'CR' ? e.amount : -e.amount)); assert.equal(e.balanceAfter, bal); }
    assert.equal(bal, a.balance, `account ${a.id}`);
    assert.ok(a.balance >= 0);
  }
  assert.equal(s.accounts.find(a => a.status === 'CLOSED').balance, 0);
  assert.ok(s.transactions.every(t => t.at <= Date.now()));
  assert.ok(['customer', 'teller', 'admin'].every(u => s.users.some(x => x.username === u && x.password === 'sample1234')));
  // ids continue after the seed
  assert.ok(s.__ids.txn > Math.max(...s.transactions.map(t => t.no)));
  assert.ok(s.__ids.account > Math.max(...s.accounts.map(a => a.id)));
  assert.deepEqual(seed().accounts.map(a => a.number), s.accounts.map(a => a.number), 'deterministic');
});
