// Accounts list (customer) and the account detail page shared by customers, tellers and administrators.
import { h } from '../../kit/dom.js';
import { pageHeader, statCards, card, details, emptyState, linkButton, button } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { toast, confirmDialog } from '../../kit/ui.js';
import { date, label, isoDay } from '../../kit/format.js';
import { DAY } from '../../kit/random.js';
import { accountsOf, entriesOf, findAccount, findUser, fullName, formatAccountNumber, startOfMonth, round2, setAccountStatus, closeAccount, ACCOUNT_TYPES, ACCOUNT_STATUSES, monthValue } from '../rules.js';
import { frag, cur, txnTable, accountStatusBadge, acctNo, commit } from './common.js';
import { setCounterPrefill } from './teller.js';

export function customerAccounts(ctx) {
  const accs = accountsOf(ctx.state, ctx.user.id);
  const open = accs.filter(a => a.status !== 'CLOSED');
  const total = round2(open.reduce((s, a) => s + a.balance, 0));
  return frag(
    pageHeader({ title: 'Accounts', subtitle: 'Balances and details for every account you hold.', actions: [linkButton('Move money', '#/transfer', 'primary')] }),
    statCards([
      { label: 'Total balance', value: cur(total), hint: `${open.length} open account${open.length === 1 ? '' : 's'}`, tone: 'ok' },
      { label: 'Savings', value: cur(open.filter(a => a.type === 'SAVINGS').reduce((s, a) => s + a.balance, 0)) },
      { label: 'Checking', value: cur(open.filter(a => a.type === 'CHECKING').reduce((s, a) => s + a.balance, 0)) }
    ]),
    card({ title: 'Your accounts', body: dataTable({
      id: 'cust-accounts', caption: 'Your accounts', rows: accs, pageSize: 10, sort: { key: 'balance', dir: 'desc' },
      filters: [{ key: 'status', label: 'Statuses', options: ACCOUNT_STATUSES, test: (r, v) => r.status === v }],
      columns: [
        { key: 'name', label: 'Account', primary: true, sort: true, render: a => h('a', { href: `#/accounts/${a.id}` }, a.name) },
        { key: 'number', label: 'Number', render: a => acctNo(a.number) },
        { key: 'type', label: 'Type', sort: true, render: a => label(a.type) },
        { key: 'openedAt', label: 'Opened', sort: true, hideSm: true, render: a => date(a.openedAt) },
        { key: 'status', label: 'Status', render: a => accountStatusBadge(a.status) },
        { key: 'balance', label: 'Balance', align: 'right', sort: true, render: a => h('span', { class: 'k-amount' }, cur(a.balance)) }
      ],
      empty: { title: 'No accounts yet', text: 'Visit a branch to open your first account.' }
    }) })
  );
}

const ranges = new Map();   // account id -> { from, to } kept while the page is re-rendered

/**
 * accountDetail(base) -> view. base: 'customer' | 'teller' | 'admin'
 * Customers only see their own accounts; staff see any.
 */
export function accountDetail(base) {
  return ctx => {
    const s = ctx.state, a = findAccount(s, ctx.params.id);
    const listHref = base === 'customer' ? '#/accounts' : base === 'teller' ? '#/teller/customers' : '#/admin/accounts';
    const listLabel = base === 'teller' ? 'Customers' : 'Accounts';
    if (!a || (base === 'customer' && a.userId !== ctx.user.id)) {
      return frag(pageHeader({ title: 'Account not found', crumbs: [{ label: listLabel, href: listHref }, { label: 'Not found' }] }),
        emptyState({ title: 'Account not found', text: 'It may have been removed, or the link is wrong.', action: linkButton(`Back to ${listLabel.toLowerCase()}`, listHref, 'primary') }));
    }
    const owner = findUser(s, a.userId);
    const entries = entriesOf(s, a.id);
    const month = startOfMonth(Date.now());
    const mIn = round2(entries.filter(e => e.at >= month && e.dir === 'CR').reduce((t, e) => t + e.amount, 0));
    const mOut = round2(entries.filter(e => e.at >= month && e.dir === 'DR').reduce((t, e) => t + e.amount, 0));
    const crumbs = base === 'teller'
      ? [{ label: 'Customers', href: '#/teller/customers' }, { label: fullName(owner), href: `#/teller/customers/${owner.id}` }, { label: a.name }]
      : [{ label: listLabel, href: listHref }, { label: a.name }];

    const actions = [];
    if (base === 'customer' && a.status === 'ACTIVE') actions.push(linkButton('Transfer from this account', `#/transfer?from=${a.id}`, 'primary'));
    if (base === 'customer') actions.push(linkButton('Statements', `#/statements/${a.id}/${monthValue(Date.now())}`));
    if (base === 'teller' && a.status === 'ACTIVE') {
      const go = type => () => { setCounterPrefill({ type, account: a.number }); ctx.go('/teller/counter'); };
      actions.push(button('Deposit', go('DEPOSIT'), 'primary'), button('Withdraw', go('WITHDRAWAL')), button('Transfer', go('TRANSFER')));
    }
    if (base === 'admin' && a.status !== 'CLOSED') {
      actions.push(button(a.status === 'FROZEN' ? 'Unfreeze' : 'Freeze', () => toggleFreeze(ctx, a)), button('Close account', () => closeFlow(ctx, a), 'danger'));
    }

    return frag(
      pageHeader({ title: a.name, subtitle: `${label(a.type)} account ${formatAccountNumber(a.number)}`, crumbs, actions }),
      a.status === 'FROZEN' ? h('div', { class: 'k-callout warn', role: 'note' }, base === 'customer'
        ? 'This account is frozen. You can view it, but payments in and out are blocked. Contact your branch for help.'
        : 'This account is frozen. Deposits, withdrawals and transfers are refused until an administrator unfreezes it.') : null,
      a.status === 'CLOSED' ? h('div', { class: 'k-callout', role: 'note' }, `This account was closed on ${date(a.closedAt)}. Its history stays available.`) : null,
      statCards([
        { label: 'Balance', value: cur(a.balance), tone: a.status === 'ACTIVE' ? 'ok' : 'warn' },
        { label: 'Money in this month', value: cur(mIn) },
        { label: 'Money out this month', value: cur(mOut) },
        { label: 'Transactions', value: String(entries.length), hint: 'All time' }
      ]),
      h('div', { class: 'k-grid side' },
        historyCard(ctx, a, entries, base),
        card({ title: 'Account details', body: details([
          ['Account holder', base === 'customer' ? fullName(owner) : h('a', { href: base === 'teller' ? `#/teller/customers/${owner.id}` : '#/admin/users' }, fullName(owner))],
          ['Account number', acctNo(a.number)],
          ['Type', ACCOUNT_TYPES.find(([k]) => k === a.type)?.[1]],
          ['Status', accountStatusBadge(a.status)],
          ['Branch', s.branches.find(b => b.id === a.branchId)?.name],
          ['Opened', date(a.openedAt)],
          a.closedAt ? ['Closed', date(a.closedAt)] : null,
          ['Currency', 'Ethiopian birr (ETB)']
        ]) }))
    );
  };
}

function historyCard(ctx, a, entries, base) {
  const r = ranges.get(a.id) || { from: '', to: '' };
  ranges.set(a.id, r);
  const box = h('div');
  const fromId = `bk-from-${a.id}`, toId = `bk-to-${a.id}`;
  const err = h('p', { class: 'k-field-error', hidden: true, role: 'alert' });
  const paint = () => {
    const from = r.from ? new Date(r.from + 'T00:00').getTime() : -Infinity;
    const to = r.to ? new Date(r.to + 'T00:00').getTime() + DAY : Infinity;
    err.hidden = !(r.from && r.to && from >= to);
    err.textContent = err.hidden ? '' : 'The start date must be on or before the end date.';
    const rows = err.hidden ? entries.filter(e => e.at >= from && e.at < to) : entries;
    box.replaceChildren(txnTable({ id: `acct-${base}-${a.id}`, state: ctx.state, rows, caption: `Transactions for ${a.name}`, pageSize: 12 }));
  };
  const dateInput = (id, key, text) => h('div', { class: 'bk-date' }, h('label', { for: id }, text),
    h('input', { id, type: 'date', class: 'k-input', value: r[key], max: isoDay(Date.now()), onchange: e => { r[key] = e.target.value; paint(); } }));
  const clearBtn = h('button', { type: 'button', class: 'k-btn ghost sm', onclick: () => { r.from = ''; r.to = ''; box.parentElement.querySelectorAll('input[type=date]').forEach(i => { i.value = ''; }); paint(); } }, 'All dates');
  paint();
  return card({ title: 'Transaction history', subtitle: 'Running balance after each transaction.',
    body: h('div', null, h('div', { class: 'bk-range', role: 'group', 'aria-label': 'Date range' }, dateInput(fromId, 'from', 'From'), dateInput(toId, 'to', 'To'), clearBtn), err, box) });
}

async function toggleFreeze(ctx, a) {
  const freeze = a.status !== 'FROZEN';
  const ok = await confirmDialog({
    title: freeze ? 'Freeze this account?' : 'Unfreeze this account?',
    message: freeze ? `${a.name} (${formatAccountNumber(a.number)}) will refuse all deposits, withdrawals and transfers until it is unfrozen.` : `${a.name} (${formatAccountNumber(a.number)}) will accept transactions again.`,
    confirmLabel: freeze ? 'Freeze account' : 'Unfreeze account', danger: freeze
  });
  if (!ok) return;
  const r = commit(ctx.store, st => setAccountStatus(st, a.id, freeze ? 'FROZEN' : 'ACTIVE', { actor: ctx.user }));
  r.ok ? toast(freeze ? 'Account frozen.' : 'Account unfrozen.') : toast(r.error, 'error');
}

export async function closeFlow(ctx, a) {
  if (a.balance !== 0) { const r = closeAccount(ctx.state, a.id, { actor: ctx.user }); if (!r.ok) return toast(r.error, 'error'); }
  const ok = await confirmDialog({ title: 'Close this account?', message: `${a.name} (${formatAccountNumber(a.number)}) will be closed. It cannot receive or send money again. Its history stays available.`, confirmLabel: 'Close account', danger: true });
  if (!ok) return;
  const r = commit(ctx.store, st => closeAccount(st, a.id, { actor: ctx.user }));
  r.ok ? toast('Account closed.') : toast(r.error, 'error');
}
export { toggleFreeze };
