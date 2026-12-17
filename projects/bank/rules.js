// OBMS business rules. Pure: state and inputs in, results out. No DOM, safe to import in Node.
// Mutating rules (post*, open*, approve*, ...) validate everything first and only change `state` when the result is ok,
// so a failed call never leaves partial changes behind.
import { money, ref } from '../kit/format.js';

export const CURRENCY = 'ETB';
export const cur = n => money(n, CURRENCY);
export const DAILY_TRANSFER_LIMIT = 50000;      // online transfers to other customers, per customer per day
export const MAX_TRANSACTION = 10000000;
export const MAX_OPEN_ACCOUNTS = 5;
export const MIN_PASSWORD = 8;

export const ROLE_LABELS = { CUSTOMER: 'Customer', TELLER: 'Teller', ADMIN: 'Administrator' };
export const ACCOUNT_TYPES = [['SAVINGS', 'Savings'], ['CHECKING', 'Checking']];
export const ACCOUNT_STATUSES = [['ACTIVE', 'Active'], ['FROZEN', 'Frozen'], ['CLOSED', 'Closed']];
export const TXN_TYPES = {
  DEPOSIT: { label: 'Deposit', dir: 'CR' },
  WITHDRAWAL: { label: 'Withdrawal', dir: 'DR' },
  TRANSFER_IN: { label: 'Transfer in', dir: 'CR' },
  TRANSFER_OUT: { label: 'Transfer out', dir: 'DR' },
  LOAN_DISBURSEMENT: { label: 'Loan disbursement', dir: 'CR' }
};
export const CHANNELS = { ONLINE: 'Online banking', COUNTER: 'Branch counter', ATM: 'ATM', SYSTEM: 'System' };
export const LOAN_PRODUCTS = {
  PERSONAL_LOAN: { label: 'Personal loan', rate: 13.5, min: 5000, max: 300000, terms: [6, 12, 24, 36, 48] },
  HOME_LOAN: { label: 'Home loan', rate: 9.5, min: 200000, max: 5000000, terms: [60, 120, 180, 240] },
  AUTO_LOAN: { label: 'Auto loan', rate: 11, min: 100000, max: 2500000, terms: [12, 24, 36, 48, 60] },
  STUDENT_LOAN: { label: 'Student loan', rate: 7, min: 5000, max: 200000, terms: [12, 24, 36, 48, 60] },
  BUSINESS_LOAN: { label: 'Business loan', rate: 12.5, min: 50000, max: 3000000, terms: [12, 24, 36, 48, 60] }
};
export const LOAN_STATUSES = [['PENDING', 'Pending'], ['APPROVED', 'Approved'], ['REJECTED', 'Rejected'], ['COMPLETED', 'Completed']];
export const ATM_STATUSES = [['ONLINE', 'Online'], ['OFFLINE', 'Offline'], ['MAINTENANCE', 'Maintenance']];
export const AUDIT_ACTIONS = {
  USER_CREATED: 'User created', ROLE_CHANGED: 'Role changed', USER_DEACTIVATED: 'User deactivated', USER_ACTIVATED: 'User activated',
  ACCOUNT_OPENED: 'Account opened', ACCOUNT_FROZEN: 'Account frozen', ACCOUNT_UNFROZEN: 'Account unfrozen', ACCOUNT_CLOSED: 'Account closed',
  LOAN_APPROVED: 'Loan approved', LOAN_REJECTED: 'Loan rejected',
  ATM_CREATED: 'ATM added', ATM_UPDATED: 'ATM updated', ATM_DELETED: 'ATM deleted',
  BRANCH_CREATED: 'Branch added', BRANCH_UPDATED: 'Branch updated', BRANCH_DELETED: 'Branch deleted',
  CASH_DEPOSIT: 'Cash deposit', CASH_WITHDRAWAL: 'Cash withdrawal', COUNTER_TRANSFER: 'Counter transfer'
};

// ---------- small helpers ----------
export const round2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const fail = (error, field) => (field ? { ok: false, error, field } : { ok: false, error });
const clean = s => String(s ?? '').trim();
export const fullName = u => (u ? `${u.firstName} ${u.lastName}` : 'Unknown');
/** "Liya Example" -> "Li** Ex*****" (shown to customers looking up someone else's account) */
export const maskName = name => clean(name).split(/\s+/).filter(Boolean).map(w => w.slice(0, 2) + '*'.repeat(Math.max(1, w.length - 2))).join(' ');
/** "1234567890" -> "1234 567 890" */
export const formatAccountNumber = n => { const s = String(n); return s.length === 10 ? `${s.slice(0, 4)} ${s.slice(4, 7)} ${s.slice(7)}` : s; };
export const shortNumber = n => '•••• ' + String(n).slice(-4);
export const normalizeNumber = n => String(n ?? '').replace(/[\s-]/g, '');
export const txnRef = no => ref('TXN', no);
export const loanRef = id => ref('LN', id, 5);
export const findUser = (state, id) => state.users.find(u => u.id === Number(id)) || null;
export const findAccount = (state, id) => state.accounts.find(a => a.id === Number(id)) || null;
export const findByNumber = (state, number) => state.accounts.find(a => a.number === normalizeNumber(number)) || null;
export const accountsOf = (state, userId) => state.accounts.filter(a => a.userId === userId);
export const entriesOf = (state, accountId) => state.transactions.filter(t => t.accountId === accountId);
export const ownerOf = (state, account) => (account ? findUser(state, account.userId) : null);
export function startOfDay(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
export function startOfMonth(t) { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); }

/** Same counter scheme as kit/store.js nextId, so ids taken here and there never collide. */
export function takeId(state, name) {
  state.__ids = state.__ids || {};
  if (!state.__ids[name]) state.__ids[name] = 1;
  return state.__ids[name]++;
}

export function audit(state, actor, action, summary, now = Date.now()) {
  if (!actor || (actor.role !== 'ADMIN' && actor.role !== 'TELLER')) return null;
  const e = { id: takeId(state, 'audit'), at: now, actorId: actor.id, actorRole: actor.role, action, summary };
  state.audit.push(e);
  return e;
}

function entry(state, acc, type, amount, { no, at, description, counterpartyId = null, channel, byUserId = null }) {
  const dir = TXN_TYPES[type].dir;
  acc.balance = round2(acc.balance + (dir === 'CR' ? amount : -amount));
  const e = { id: takeId(state, 'entry'), no, accountId: acc.id, type, dir, amount, balanceAfter: acc.balance, description, at, counterpartyId, channel, byUserId };
  state.transactions.push(e);
  return e;
}

// ---------- account numbers ----------
/** Luhn check digit for a string of digits. */
export function luhnDigit(body) {
  let sum = 0;
  String(body).split('').reverse().map(Number).forEach((d, i) => { let x = i % 2 === 0 ? d * 2 : d; if (x > 9) x -= 9; sum += x; });
  return (10 - (sum % 10)) % 10;
}
export const isValidAccountNumber = n => /^\d{10}$/.test(n) && luhnDigit(n.slice(0, 9)) === Number(n[9]);
/** 10 digits: 9 random (first never 0) + a Luhn check digit, unique among `existing`. */
export function generateAccountNumber(existing = [], rnd = Math.random) {
  const taken = new Set(existing);
  for (let i = 0; i < 1000; i++) {
    let body = String(1 + Math.floor(rnd() * 9));
    for (let j = 0; j < 8; j++) body += Math.floor(rnd() * 10);
    const n = body + luhnDigit(body);
    if (!taken.has(n)) return n;
  }
  throw new Error('Could not generate a unique account number.');
}

// ---------- validation building blocks ----------
export function checkAmount(amount, field = 'amount', message = 'Amount must be greater than zero.') {
  const a = Number(amount);
  if (amount === '' || amount == null || !Number.isFinite(a) || a <= 0) return fail(message, field);
  if (Math.abs(round2(a) - a) > 1e-9) return fail('Amount can have at most two decimal places.', field);
  if (a > MAX_TRANSACTION) return fail(`Amount is above the single-transaction maximum of ${cur(MAX_TRANSACTION)}.`, field);
  return null;
}

function usable(acc, field, side = 'source') {
  if (acc.status === 'FROZEN') return fail(side === 'source' ? 'This account is frozen. Transactions are not allowed until it is unfrozen.' : 'The destination account is frozen and cannot receive money.', field);
  if (acc.status === 'CLOSED') return fail(side === 'source' ? 'This account is closed. Transactions are not allowed.' : 'The destination account is closed and cannot receive money.', field);
  return null;
}

/** Resolve an account by id or by typed account number. */
export function resolveAccount(state, { id, number }, field, { missing, notFound }) {
  if (id != null && id !== '') { const a = findAccount(state, id); return a ? { ok: true, account: a } : fail(notFound, field); }
  const n = normalizeNumber(number);
  if (!n) return fail(missing, field);
  if (!/^\d{10}$/.test(n)) return fail('Account numbers have 10 digits.', field);
  if (!isValidAccountNumber(n)) return fail('That account number is not valid. Check the digits and try again.', field);
  const a = findByNumber(state, n);
  return a ? { ok: true, account: a } : fail(notFound, field);
}

/** Beneficiary lookup for the transfer form. Customers see a masked owner name; staff see the full name. */
export function lookupBeneficiary(state, number, { actor }) {
  const r = resolveAccount(state, { number }, 'to', { missing: 'Enter the destination account number.', notFound: 'Destination account not found.' });
  if (!r.ok) return r;
  const a = r.account, owner = ownerOf(state, a);
  if (actor.role === 'CUSTOMER' && a.status !== 'ACTIVE') return fail('This account cannot receive transfers.', 'to');
  return { ok: true, account: a, own: owner && owner.id === actor.id, ownerName: actor.role === 'CUSTOMER' && owner?.id !== actor.id ? maskName(fullName(owner)) : fullName(owner) };
}

/** Sum of today's online transfers from `userId` to accounts owned by someone else. */
export function transferredToday(state, userId, now = Date.now()) {
  const from = startOfDay(now);
  return round2(state.transactions.filter(t => t.type === 'TRANSFER_OUT' && t.channel === 'ONLINE' && t.byUserId === userId && t.at >= from && t.at <= now
    && findAccount(state, t.counterpartyId)?.userId !== userId).reduce((s, t) => s + t.amount, 0));
}

// ---------- transfers ----------
/**
 * validateTransfer(state, { fromId, fromNumber, toId, toNumber, amount, description }, { actor, now })
 * Fields in errors: from, to, amount, description.
 */
export function validateTransfer(state, input, { actor, now = Date.now() }) {
  const both = 'Both source and destination accounts are required for transfers.';
  if ((input.fromId == null || input.fromId === '') && !normalizeNumber(input.fromNumber)) return fail(both, 'from');
  if ((input.toId == null || input.toId === '') && !normalizeNumber(input.toNumber)) return fail(both, 'to');
  const rf = resolveAccount(state, { id: input.fromId, number: input.fromNumber }, 'from', { missing: both, notFound: 'Source account not found.' });
  if (!rf.ok) return rf;
  const rt = resolveAccount(state, { id: input.toId, number: input.toNumber }, 'to', { missing: both, notFound: 'Destination account not found.' });
  if (!rt.ok) return rt;
  const from = rf.account, to = rt.account;
  if (actor.role === 'CUSTOMER' && from.userId !== actor.id) return fail('You can only transfer from your own accounts.', 'from');
  if (from.id === to.id) return fail('Source and destination accounts cannot be the same for transfers.', 'to');
  const bad = checkAmount(input.amount) || usable(from, 'from') || usable(to, 'to', 'destination');
  if (bad) return bad;
  const amount = round2(input.amount);
  if (from.balance < amount) return fail(`Insufficient balance for transfer. Available: ${cur(from.balance)}.`, 'amount');
  const external = to.userId !== from.userId;
  if (actor.role === 'CUSTOMER' && external) {
    const left = round2(DAILY_TRANSFER_LIMIT - transferredToday(state, actor.id, now));
    if (amount > left) return fail(`This transfer would exceed your daily limit of ${cur(DAILY_TRANSFER_LIMIT)} for transfers to other customers. Remaining today: ${cur(Math.max(0, left))}.`, 'amount');
  }
  if (clean(input.description).length > 80) return fail('Keep the description under 80 characters.', 'description');
  return { ok: true, from, to, amount, external };
}

export function postTransfer(state, input, meta) {
  const v = validateTransfer(state, input, meta);
  if (!v.ok) return v;
  const { from, to, amount } = v, actor = meta.actor, now = meta.now ?? Date.now();
  const channel = actor.role === 'CUSTOMER' ? 'ONLINE' : 'COUNTER';
  const no = takeId(state, 'txn'), memo = clean(input.description);
  const out = entry(state, from, 'TRANSFER_OUT', amount, { no, at: now, description: memo || `Transfer to ${shortNumber(to.number)}`, counterpartyId: to.id, channel, byUserId: actor.id });
  const inn = entry(state, to, 'TRANSFER_IN', amount, { no, at: now, description: memo || `Transfer from ${shortNumber(from.number)}`, counterpartyId: from.id, channel, byUserId: actor.id });
  if (channel === 'COUNTER') audit(state, actor, 'COUNTER_TRANSFER', `${cur(amount)} from ${shortNumber(from.number)} to ${shortNumber(to.number)} (${txnRef(no)})`, now);
  return { ok: true, no, ref: txnRef(no), entries: [out, inn] };
}

// ---------- counter deposits and withdrawals ----------
/** validateCash(state, { type: 'DEPOSIT'|'WITHDRAWAL', accountId, accountNumber, amount, description }, { actor }) */
export function validateCash(state, input, { actor }) {
  if (!actor || (actor.role !== 'TELLER' && actor.role !== 'ADMIN')) return fail('Deposits and withdrawals are handled at the counter by a teller.');
  if (input.type !== 'DEPOSIT' && input.type !== 'WITHDRAWAL') return fail('Invalid transaction type.', 'type');
  const r = resolveAccount(state, { id: input.accountId, number: input.accountNumber }, 'account', { missing: 'An account number is required for deposits and withdrawals.', notFound: 'Source account not found.' });
  if (!r.ok) return r;
  const acc = r.account;
  const bad = checkAmount(input.amount) || usable(acc, 'account');
  if (bad) return bad;
  const amount = round2(input.amount);
  if (input.type === 'WITHDRAWAL' && acc.balance < amount) return fail(`Insufficient balance for withdrawal. Available: ${cur(acc.balance)}.`, 'amount');
  if (clean(input.description).length > 80) return fail('Keep the description under 80 characters.', 'description');
  return { ok: true, account: acc, amount };
}

export function postCash(state, input, meta) {
  const v = validateCash(state, input, meta);
  if (!v.ok) return v;
  const { account, amount } = v, actor = meta.actor, now = meta.now ?? Date.now();
  const no = takeId(state, 'txn'), dep = input.type === 'DEPOSIT';
  const e = entry(state, account, input.type, amount, { no, at: now, description: clean(input.description) || (dep ? 'Cash deposit' : 'Cash withdrawal'), channel: 'COUNTER', byUserId: actor.id });
  audit(state, actor, dep ? 'CASH_DEPOSIT' : 'CASH_WITHDRAWAL', `${cur(amount)} ${dep ? 'to' : 'from'} ${shortNumber(account.number)} (${txnRef(no)})`, now);
  return { ok: true, no, ref: txnRef(no), entries: [e] };
}

/** Payroll credits and ATM withdrawals (used for sample history; no staff actor). */
export function postSystemEntry(state, { accountId, type, amount, description, channel = 'SYSTEM' }, { now = Date.now() } = {}) {
  const acc = findAccount(state, accountId);
  if (!acc) return fail('Account not found.', 'account');
  const bad = checkAmount(amount) || usable(acc, 'account');
  if (bad) return bad;
  const a = round2(amount);
  if (TXN_TYPES[type].dir === 'DR' && acc.balance < a) return fail(`Insufficient balance for withdrawal. Available: ${cur(acc.balance)}.`, 'amount');
  const no = takeId(state, 'txn');
  return { ok: true, no, ref: txnRef(no), entries: [entry(state, acc, type, a, { no, at: now, description, channel })] };
}

/** Group posting legs into operations (a transfer has two legs that share a number). */
export function operation(state, no) {
  const legs = state.transactions.filter(t => t.no === no);
  if (!legs.length) return null;
  const main = legs.find(t => t.type !== 'TRANSFER_IN') || legs[0];
  const kind = main.type === 'TRANSFER_OUT' || main.type === 'TRANSFER_IN' ? 'TRANSFER' : main.type;
  return { no, ref: txnRef(no), kind, at: main.at, amount: main.amount, channel: main.channel, byUserId: main.byUserId, description: main.description,
    from: legs.find(t => t.dir === 'DR') || null, to: legs.find(t => t.dir === 'CR') || null, legs };
}

// ---------- statements ----------
export function parseMonth(ym) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]) - 1;
  if (mo < 0 || mo > 11) return null;
  return { year: y, month: mo, start: new Date(y, mo, 1).getTime(), end: new Date(y, mo + 1, 1).getTime() };
}
export const monthValue = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthLabel = ym => { const p = parseMonth(ym); return p ? `${MONTH_NAMES[p.month]} ${p.year}` : ''; };

/** Months a statement can be produced for: from the opening month to the current month, newest first. */
export function statementMonths(account, now = Date.now(), max = 12) {
  const out = [];
  const first = startOfMonth(account.openedAt);
  let d = new Date(startOfMonth(now));
  while (d.getTime() >= first && out.length < max) { const v = monthValue(d); out.push([v, monthLabel(v)]); d = new Date(d.getFullYear(), d.getMonth() - 1, 1); }
  return out;
}

/** computeStatement(state, accountId, 'YYYY-MM') -> { ok, opening, closing, credits, debits, lines[...] } */
export function computeStatement(state, accountId, ym) {
  const account = findAccount(state, accountId);
  if (!account) return fail('Choose an account.', 'account');
  const p = parseMonth(ym);
  if (!p) return fail('Choose a statement month.', 'month');
  const all = entriesOf(state, account.id).slice().sort((a, b) => a.at - b.at || a.id - b.id);
  const before = all.filter(t => t.at < p.start);
  const opening = round2(before.reduce((s, t) => s + (t.dir === 'CR' ? t.amount : -t.amount), 0));
  let running = opening, credits = 0, debits = 0, creditCount = 0, debitCount = 0;
  const lines = all.filter(t => t.at >= p.start && t.at < p.end).map(t => {
    if (t.dir === 'CR') { credits += t.amount; creditCount++; running = round2(running + t.amount); }
    else { debits += t.amount; debitCount++; running = round2(running - t.amount); }
    return { id: t.id, no: t.no, ref: txnRef(t.no), at: t.at, type: t.type, description: t.description, credit: t.dir === 'CR' ? t.amount : 0, debit: t.dir === 'DR' ? t.amount : 0, balance: running };
  });
  return { ok: true, account, month: ym, start: p.start, end: p.end, opening, closing: running, credits: round2(credits), debits: round2(debits), creditCount, debitCount, lines };
}

/** Rows for a CSV download (dates as YYYY-MM-DD, amounts with two decimals). */
export function statementCsvRows(stmt, isoDay) {
  const f = n => (n ? n.toFixed(2) : '');
  return [
    ['Date', 'Reference', 'Description', 'Debit', 'Credit', 'Balance'],
    [isoDay(stmt.start), '', 'Opening balance', '', '', stmt.opening.toFixed(2)],
    ...stmt.lines.map(l => [isoDay(l.at), l.ref, l.description, f(l.debit), f(l.credit), l.balance.toFixed(2)]),
    [isoDay(stmt.end - 1), '', 'Closing balance', stmt.debits.toFixed(2), stmt.credits.toFixed(2), stmt.closing.toFixed(2)]
  ];
}

// ---------- loans ----------
export function addMonths(ts, n) {
  const d = new Date(ts), day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return d.getTime();
}
export function monthlyPayment(principal, annualRate, months) {
  const r = annualRate / 1200;
  if (!(months > 0)) return 0;
  if (r === 0) return round2(principal / months);
  return round2(principal * r / (1 - Math.pow(1 + r, -months)));
}
/** Amortisation schedule (equal monthly payments; the last row absorbs rounding). */
export function loanSchedule({ amount, rate, termMonths, start }) {
  const r = rate / 1200, payment = monthlyPayment(amount, rate, termMonths);
  let balance = round2(amount), totalInterest = 0;
  const rows = [];
  for (let i = 1; i <= termMonths; i++) {
    const interest = round2(balance * r);
    const principal = i === termMonths ? balance : Math.min(balance, round2(payment - interest));
    balance = round2(balance - principal);
    totalInterest = round2(totalInterest + interest);
    rows.push({ n: i, date: addMonths(start, i), payment: round2(principal + interest), principal, interest, balance });
  }
  return { payment, rows, totalInterest, totalPaid: round2(amount + totalInterest) };
}

export function validateLoanApplication(state, input, { actor }) {
  if (!actor || actor.role !== 'CUSTOMER') return fail('Only customers can apply for loans online.');
  const p = LOAN_PRODUCTS[input.type];
  if (!p) return fail('Choose a loan type.', 'type');
  const bad = checkAmount(input.amount, 'amount', 'Loan amount must be positive.');
  if (bad) return bad;
  const amount = round2(input.amount);
  if (amount < p.min || amount > p.max) return fail(`${p.label} amounts range from ${cur(p.min)} to ${cur(p.max)}.`, 'amount');
  const term = Number(input.termMonths);
  if (!p.terms.includes(term)) return fail('Choose a term offered for this loan type.', 'termMonths');
  if (clean(input.purpose).length < 10) return fail('Describe the purpose of the loan (at least 10 characters).', 'purpose');
  if (clean(input.purpose).length > 300) return fail('Keep the purpose under 300 characters.', 'purpose');
  if (state.loans.some(l => l.userId === actor.id && l.type === input.type && l.status === 'PENDING')) return fail(`You already have a pending ${p.label.toLowerCase()} application.`, 'type');
  if (!state.accounts.some(a => a.userId === actor.id && a.status === 'ACTIVE')) return fail('You need an active account to receive the loan.');
  return { ok: true, amount, term, rate: p.rate };
}

export function applyLoan(state, input, meta) {
  const v = validateLoanApplication(state, input, meta);
  if (!v.ok) return v;
  const loan = { id: takeId(state, 'loan'), userId: meta.actor.id, type: input.type, amount: v.amount, rate: v.rate, termMonths: v.term, purpose: clean(input.purpose),
    status: 'PENDING', appliedAt: meta.now ?? Date.now(), decidedAt: null, decidedBy: null, note: '', disburseAccountId: null };
  state.loans.push(loan);
  return { ok: true, loan, ref: loanRef(loan.id) };
}

function decidable(state, loanId, actor) {
  if (!actor || actor.role !== 'ADMIN') return fail('Only administrators can decide loan applications.');
  const loan = state.loans.find(l => l.id === Number(loanId));
  if (!loan) return fail('Loan not found.');
  if (loan.status !== 'PENDING') return fail('Only pending applications can be decided.');
  return { ok: true, loan };
}

/** Approve and disburse to one of the applicant's active accounts. */
export function approveLoan(state, loanId, { accountId, note }, meta) {
  const d = decidable(state, loanId, meta.actor);
  if (!d.ok) return d;
  const loan = d.loan, acc = findAccount(state, accountId);
  if (!acc || acc.userId !== loan.userId || acc.status !== 'ACTIVE') return fail('Choose an active account owned by the applicant.', 'accountId');
  if (clean(note).length > 300) return fail('Keep the note under 300 characters.', 'note');
  const now = meta.now ?? Date.now();
  Object.assign(loan, { status: 'APPROVED', decidedAt: now, decidedBy: meta.actor.id, note: clean(note), disburseAccountId: acc.id });
  const no = takeId(state, 'txn');
  entry(state, acc, 'LOAN_DISBURSEMENT', loan.amount, { no, at: now, description: `${LOAN_PRODUCTS[loan.type].label} disbursement ${loanRef(loan.id)}`, channel: 'SYSTEM', byUserId: meta.actor.id });
  audit(state, meta.actor, 'LOAN_APPROVED', `${loanRef(loan.id)} for ${fullName(findUser(state, loan.userId))}: ${cur(loan.amount)} disbursed to ${shortNumber(acc.number)}`, now);
  return { ok: true, loan, ref: txnRef(no) };
}

export function rejectLoan(state, loanId, { note }, meta) {
  const d = decidable(state, loanId, meta.actor);
  if (!d.ok) return d;
  if (clean(note).length < 5) return fail('Add a note explaining why the application was rejected.', 'note');
  if (clean(note).length > 300) return fail('Keep the note under 300 characters.', 'note');
  const now = meta.now ?? Date.now();
  Object.assign(d.loan, { status: 'REJECTED', decidedAt: now, decidedBy: meta.actor.id, note: clean(note) });
  audit(state, meta.actor, 'LOAN_REJECTED', `${loanRef(d.loan.id)} for ${fullName(findUser(state, d.loan.userId))}: ${clean(note)}`, now);
  return { ok: true, loan: d.loan };
}

/** Next scheduled payment for an approved loan, or null. */
export function nextPayment(loan, now = Date.now()) {
  if (loan.status !== 'APPROVED') return null;
  return loanSchedule({ amount: loan.amount, rate: loan.rate, termMonths: loan.termMonths, start: loan.decidedAt }).rows.find(r => r.date > now) || null;
}

// ---------- sign-in, profile, password ----------
/** Wrong username and wrong password give the same message; a deactivated user gets a clear one (after the password matched). */
export function checkSignIn(users, username, password) {
  const u = users.find(x => x.username.toLowerCase() === clean(username).toLowerCase());
  if (!u || u.password !== password) return fail('Invalid username or password.');
  if (!u.active) return fail('This user account has been deactivated. Contact your branch or an administrator to restore access.');
  return { ok: true, user: u };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function ageOn(dob, now) { const d = new Date(dob), n = new Date(now); let a = n.getFullYear() - d.getFullYear(); if (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate())) a--; return a; }

function checkPerson(state, v, selfId, now) {
  if (!clean(v.firstName)) return fail('First name is required.', 'firstName');
  if (!clean(v.lastName)) return fail('Last name is required.', 'lastName');
  if (clean(v.firstName).length > 40) return fail('Keep the first name under 40 characters.', 'firstName');
  if (clean(v.lastName).length > 40) return fail('Keep the last name under 40 characters.', 'lastName');
  if (!EMAIL_RE.test(clean(v.email))) return fail('Email should be valid.', 'email');
  if (state.users.some(u => u.id !== selfId && u.email.toLowerCase() === clean(v.email).toLowerCase())) return fail('Email is already in use.', 'email');
  if (v.dob !== undefined && v.dob !== '') {
    if (isNaN(new Date(v.dob))) return fail('Enter a valid date of birth.', 'dob');
    if (new Date(v.dob).getTime() > now) return fail('Date of birth cannot be in the future.', 'dob');
    if (ageOn(v.dob, now) < 18) return fail('Account holders must be at least 18 years old.', 'dob');
  }
  if (v.address !== undefined && clean(v.address).length > 120) return fail('Keep the address under 120 characters.', 'address');
  return null;
}

export function updateProfile(state, userId, v, { now = Date.now() } = {}) {
  const u = findUser(state, userId);
  if (!u) return fail('User not found.');
  const bad = checkPerson(state, v, u.id, now);
  if (bad) return bad;
  Object.assign(u, { firstName: clean(v.firstName), lastName: clean(v.lastName), email: clean(v.email), address: clean(v.address), dob: v.dob || '' });
  return { ok: true, user: u };
}

export function changePassword(state, userId, { current, next, confirm }) {
  const u = findUser(state, userId);
  if (!u) return fail('User not found.');
  if (!current) return fail('Enter your current password.', 'current');
  if (current !== u.password) return fail('Current password is incorrect.', 'current');
  if (String(next || '').length < MIN_PASSWORD) return fail(`Use at least ${MIN_PASSWORD} characters.`, 'next');
  if (next === current) return fail('Choose a password different from the current one.', 'next');
  if (next !== confirm) return fail('Passwords do not match.', 'confirm');
  u.password = next;
  return { ok: true };
}

// ---------- user administration ----------
export function createUser(state, v, meta) {
  if (meta.actor?.role !== 'ADMIN') return fail('Only administrators can create users.');
  const now = meta.now ?? Date.now();
  const bad = checkPerson(state, { ...v, dob: undefined, address: undefined }, null, now);
  if (bad) return bad;
  const username = clean(v.username).toLowerCase();
  if (!/^[a-z0-9._]{3,20}$/.test(username)) return fail('Usernames use 3–20 letters, numbers, dots or underscores.', 'username');
  if (state.users.some(u => u.username.toLowerCase() === username)) return fail('Username is already taken.', 'username');
  if (!ROLE_LABELS[v.role]) return fail('Choose a role.', 'role');
  if (String(v.password || '').length < MIN_PASSWORD) return fail(`Password must be at least ${MIN_PASSWORD} characters.`, 'password');
  const u = { id: takeId(state, 'user'), username, password: v.password, role: v.role, firstName: clean(v.firstName), lastName: clean(v.lastName),
    email: clean(v.email), address: '', dob: '', active: true, createdAt: now, branchId: v.role === 'TELLER' ? Number(v.branchId) || null : null };
  state.users.push(u);
  audit(state, meta.actor, 'USER_CREATED', `${fullName(u)} (${u.username}) as ${ROLE_LABELS[u.role]}`, now);
  return { ok: true, user: u };
}

export function changeRole(state, userId, role, meta) {
  if (meta.actor?.role !== 'ADMIN') return fail('Only administrators can change roles.');
  const u = findUser(state, userId);
  if (!u) return fail('User not found.');
  if (!ROLE_LABELS[role]) return fail('Choose a role.', 'role');
  if (u.id === meta.actor.id) return fail('You cannot change your own role.', 'role');
  if (u.role === role) return fail('This user already has that role.', 'role');
  const open = state.accounts.filter(a => a.userId === u.id && a.status !== 'CLOSED').length;
  if (u.role === 'CUSTOMER' && open) return fail(`This customer still has ${open} open account${open === 1 ? '' : 's'}. Close ${open === 1 ? 'it' : 'them'} before changing the role.`, 'role');
  const was = u.role;
  u.role = role;
  audit(state, meta.actor, 'ROLE_CHANGED', `${fullName(u)}: ${ROLE_LABELS[was]} → ${ROLE_LABELS[role]}`, meta.now ?? Date.now());
  return { ok: true, user: u };
}

export function setUserActive(state, userId, active, meta) {
  if (meta.actor?.role !== 'ADMIN') return fail('Only administrators can activate or deactivate users.');
  const u = findUser(state, userId);
  if (!u) return fail('User not found.');
  if (u.id === meta.actor.id && !active) return fail('You cannot deactivate your own account.');
  if (u.active === !!active) return fail(active ? 'This user is already active.' : 'This user is already deactivated.');
  u.active = !!active;
  audit(state, meta.actor, active ? 'USER_ACTIVATED' : 'USER_DEACTIVATED', `${fullName(u)} (${u.username})`, meta.now ?? Date.now());
  return { ok: true, user: u };
}

// ---------- account administration ----------
export function openAccount(state, v, meta) {
  if (meta.actor?.role !== 'ADMIN') return fail('Only administrators can open accounts.');
  const u = findUser(state, v.userId);
  if (!u) return fail('Choose a customer.', 'userId');
  if (u.role !== 'CUSTOMER' || !u.active) return fail('Accounts can only be opened for active customers.', 'userId');
  if (state.accounts.filter(a => a.userId === u.id && a.status !== 'CLOSED').length >= MAX_OPEN_ACCOUNTS) return fail(`A customer can hold at most ${MAX_OPEN_ACCOUNTS} open accounts.`, 'userId');
  if (!clean(v.name)) return fail('Account name is required.', 'name');
  if (clean(v.name).length > 40) return fail('Keep the account name under 40 characters.', 'name');
  if (!ACCOUNT_TYPES.some(([k]) => k === v.type)) return fail('Choose an account type.', 'type');
  if (!state.branches.some(b => b.id === Number(v.branchId))) return fail('Choose a branch.', 'branchId');
  const bad = checkAmount(v.initialDeposit, 'initialDeposit', 'Initial deposit must be greater than zero.');
  if (bad) return bad;
  const now = meta.now ?? Date.now();
  const acc = { id: takeId(state, 'account'), number: generateAccountNumber(state.accounts.map(a => a.number), meta.rnd || Math.random), userId: u.id, name: clean(v.name),
    type: v.type, branchId: Number(v.branchId), status: 'ACTIVE', balance: 0, openedAt: now, closedAt: null };
  state.accounts.push(acc);
  const no = takeId(state, 'txn');
  entry(state, acc, 'DEPOSIT', round2(v.initialDeposit), { no, at: now, description: 'Opening deposit', channel: 'COUNTER', byUserId: meta.actor.id });
  audit(state, meta.actor, 'ACCOUNT_OPENED', `${acc.name} ${formatAccountNumber(acc.number)} for ${fullName(u)} with ${cur(v.initialDeposit)}`, now);
  return { ok: true, account: acc };
}

export function setAccountStatus(state, accountId, status, meta) {
  if (meta.actor?.role !== 'ADMIN') return fail('Only administrators can freeze or unfreeze accounts.');
  const a = findAccount(state, accountId);
  if (!a) return fail('Account not found.');
  if (a.status === 'CLOSED') return fail('Closed accounts cannot be frozen or unfrozen.');
  if (status !== 'FROZEN' && status !== 'ACTIVE') return fail('Invalid account status.');
  if (a.status === status) return fail(status === 'FROZEN' ? 'This account is already frozen.' : 'This account is not frozen.');
  a.status = status;
  audit(state, meta.actor, status === 'FROZEN' ? 'ACCOUNT_FROZEN' : 'ACCOUNT_UNFROZEN', `${a.name} ${formatAccountNumber(a.number)} (${fullName(ownerOf(state, a))})`, meta.now ?? Date.now());
  return { ok: true, account: a };
}

export function closeAccount(state, accountId, meta) {
  if (meta.actor?.role !== 'ADMIN') return fail('Only administrators can close accounts.');
  const a = findAccount(state, accountId);
  if (!a) return fail('Account not found.');
  if (a.status === 'CLOSED') return fail('This account is already closed.');
  if (a.balance !== 0) return fail(`An account can only be closed when its balance is zero. Current balance: ${cur(a.balance)}.`);
  const now = meta.now ?? Date.now();
  a.status = 'CLOSED'; a.closedAt = now;
  audit(state, meta.actor, 'ACCOUNT_CLOSED', `${a.name} ${formatAccountNumber(a.number)} (${fullName(ownerOf(state, a))})`, now);
  return { ok: true, account: a };
}

// ---------- ATMs and branches ----------
function num0(v, field, required, negative) {
  if (v === '' || v == null) return fail(required, field);
  if (!Number.isFinite(Number(v))) return fail('Enter a number.', field);
  if (Number(v) < 0) return fail(negative, field);
  return null;
}

export function saveAtm(state, id, v, meta) {
  if (meta.actor?.role !== 'ADMIN') return fail('Only administrators can manage ATMs.');
  const existing = id ? state.atms.find(a => a.id === Number(id)) : null;
  if (id && !existing) return fail('ATM not found.');
  if (!clean(v.location)) return fail('Location is required.', 'location');
  if (clean(v.location).length > 80) return fail('Keep the location under 80 characters.', 'location');
  if (!state.branches.some(b => b.id === Number(v.branchId))) return fail('Choose a branch.', 'branchId');
  if (!ATM_STATUSES.some(([k]) => k === v.status)) return fail('Choose a status.', 'status');
  const bad = num0(v.cashAvailable, 'cashAvailable', 'Cash available is required.', 'Cash available must be non-negative.')
    || num0(v.maxPerTxn, 'maxPerTxn', 'Max withdrawal per transaction is required.', 'Max withdrawal must be non-negative.')
    || num0(v.dailyLimit, 'dailyLimit', 'Daily withdrawal limit is required.', 'Daily withdrawal limit must be non-negative.');
  if (bad) return bad;
  if (Number(v.maxPerTxn) > Number(v.dailyLimit)) return fail('Max withdrawal per transaction cannot exceed the daily withdrawal limit.', 'maxPerTxn');
  const now = meta.now ?? Date.now();
  const data = { location: clean(v.location), branchId: Number(v.branchId), status: v.status, cashAvailable: round2(v.cashAvailable), maxPerTxn: round2(v.maxPerTxn), dailyLimit: round2(v.dailyLimit) };
  let atm;
  if (existing) { Object.assign(existing, data, { updatedAt: now }); atm = existing; }
  else { atm = { id: takeId(state, 'atm'), ...data, updatedAt: now }; state.atms.push(atm); }
  audit(state, meta.actor, existing ? 'ATM_UPDATED' : 'ATM_CREATED', `${atm.location} (${ATM_STATUSES.find(([k]) => k === atm.status)[1]})`, now);
  return { ok: true, atm };
}

export function deleteAtm(state, id, meta) {
  if (meta.actor?.role !== 'ADMIN') return fail('Only administrators can manage ATMs.');
  const i = state.atms.findIndex(a => a.id === Number(id));
  if (i < 0) return fail('ATM not found.');
  const [atm] = state.atms.splice(i, 1);
  audit(state, meta.actor, 'ATM_DELETED', atm.location, meta.now ?? Date.now());
  return { ok: true };
}

export function saveBranch(state, id, v, meta) {
  if (meta.actor?.role !== 'ADMIN') return fail('Only administrators can manage branches.');
  const existing = id ? state.branches.find(b => b.id === Number(id)) : null;
  if (id && !existing) return fail('Branch not found.');
  if (!clean(v.name)) return fail('Branch name is required.', 'name');
  if (clean(v.name).length > 100) return fail('Branch name cannot exceed 100 characters.', 'name');
  if (state.branches.some(b => b.id !== existing?.id && b.name.toLowerCase() === clean(v.name).toLowerCase())) return fail('A branch with this name already exists.', 'name');
  if (!clean(v.address)) return fail('Branch address is required.', 'address');
  if (clean(v.address).length > 255) return fail('Branch address cannot exceed 255 characters.', 'address');
  const now = meta.now ?? Date.now();
  let b;
  if (existing) { Object.assign(existing, { name: clean(v.name), address: clean(v.address) }); b = existing; }
  else { b = { id: takeId(state, 'branch'), name: clean(v.name), address: clean(v.address), openedAt: now }; state.branches.push(b); }
  audit(state, meta.actor, existing ? 'BRANCH_UPDATED' : 'BRANCH_CREATED', b.name, now);
  return { ok: true, branch: b };
}

export function deleteBranch(state, id, meta) {
  if (meta.actor?.role !== 'ADMIN') return fail('Only administrators can manage branches.');
  const b = state.branches.find(x => x.id === Number(id));
  if (!b) return fail('Branch not found.');
  const accs = state.accounts.filter(a => a.branchId === b.id && a.status !== 'CLOSED').length;
  const atms = state.atms.filter(a => a.branchId === b.id).length;
  const staff = state.users.filter(u => u.branchId === b.id && u.active).length;
  if (accs || atms || staff) return fail(`${b.name} still has ${accs} open account${accs === 1 ? '' : 's'}, ${atms} ATM${atms === 1 ? '' : 's'} and ${staff} staff member${staff === 1 ? '' : 's'}. Move them first.`);
  state.branches = state.branches.filter(x => x.id !== b.id);
  audit(state, meta.actor, 'BRANCH_DELETED', b.name, meta.now ?? Date.now());
  return { ok: true };
}

// ---------- summaries for dashboards ----------
export function customerSummary(state, userId, now = Date.now()) {
  const accs = accountsOf(state, userId).filter(a => a.status !== 'CLOSED');
  const ids = new Set(accs.map(a => a.id));
  const month = startOfMonth(now);
  const mine = state.transactions.filter(t => ids.has(t.accountId) && t.at >= month && !ids.has(t.counterpartyId));
  return {
    accounts: accs, total: round2(accs.reduce((s, a) => s + a.balance, 0)),
    monthIn: round2(mine.filter(t => t.dir === 'CR').reduce((s, t) => s + t.amount, 0)),
    monthOut: round2(mine.filter(t => t.dir === 'DR').reduce((s, t) => s + t.amount, 0)),
    activeLoans: state.loans.filter(l => l.userId === userId && l.status === 'APPROVED'),
    pendingLoans: state.loans.filter(l => l.userId === userId && l.status === 'PENDING'),
    transferredToday: transferredToday(state, userId, now)
  };
}

/** Today's counter operations (optionally for one teller), one row per operation, with totals. */
export function tellerJournal(state, { tellerId = null, now = Date.now() } = {}) {
  const from = startOfDay(now);
  const nos = [...new Set(state.transactions.filter(t => t.channel === 'COUNTER' && t.at >= from && t.at <= now && (tellerId == null || t.byUserId === tellerId)
    && state.users.some(u => u.id === t.byUserId && u.role !== 'CUSTOMER')).map(t => t.no))];
  const ops = nos.map(no => operation(state, no)).filter(Boolean).sort((a, b) => b.at - a.at);
  const sum = k => round2(ops.filter(o => o.kind === k).reduce((s, o) => s + o.amount, 0));
  const deposits = sum('DEPOSIT'), withdrawals = sum('WITHDRAWAL'), transfers = sum('TRANSFER');
  return { ops, count: ops.length, deposits, withdrawals, transfers, net: round2(deposits - withdrawals) };
}

export function adminSummary(state) {
  const open = state.accounts.filter(a => a.status !== 'CLOSED');
  return {
    customers: state.users.filter(u => u.role === 'CUSTOMER' && u.active).length,
    inactiveUsers: state.users.filter(u => !u.active).length,
    deposits: round2(open.reduce((s, a) => s + a.balance, 0)),
    openAccounts: open.length,
    pendingLoans: state.loans.filter(l => l.status === 'PENDING'),
    frozen: state.accounts.filter(a => a.status === 'FROZEN'),
    atmsDown: state.atms.filter(a => a.status !== 'ONLINE'),
    byBranch: state.branches.map(b => { const accs = open.filter(a => a.branchId === b.id); return { branch: b, accounts: accs.length, deposits: round2(accs.reduce((s, a) => s + a.balance, 0)) }; })
  };
}
