// Admin: all accounts (open, freeze/unfreeze, close when the balance is zero).
import { h } from '../../kit/dom.js';
import { pageHeader, statCards, card, button } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { formDialog, toast } from '../../kit/ui.js';
import { date, label } from '../../kit/format.js';
import { openAccount, findUser, fullName, formatAccountNumber, ACCOUNT_TYPES, ACCOUNT_STATUSES, round2 } from '../rules.js';
import { frag, cur, commit, asForm, accountStatusBadge, acctNo } from './common.js';
import { toggleFreeze, closeFlow } from './accounts.js';

async function openFlow(ctx) {
  const s = ctx.state;
  const customers = s.users.filter(u => u.role === 'CUSTOMER' && u.active).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  let opened = null;
  const v = await formDialog({
    title: 'Open an account', submitLabel: 'Open account',
    intro: h('p', { class: 'k-muted' }, 'The account number is generated automatically. The initial deposit is recorded as the first transaction.'),
    fields: [
      { name: 'userId', label: 'Customer', type: 'select', required: true, placeholderOption: 'Choose a customer', options: customers.map(u => [u.id, `${fullName(u)} (${u.username})`]) },
      { name: 'name', label: 'Account name', required: true, maxlength: 40, placeholder: 'e.g. Everyday Checking', width: 'half' },
      { name: 'type', label: 'Account type', type: 'select', required: true, options: ACCOUNT_TYPES, value: 'SAVINGS', width: 'half' },
      { name: 'branchId', label: 'Branch', type: 'select', required: true, options: s.branches.map(b => [b.id, b.name]), value: ctx.user.branchId || s.branches[0]?.id, width: 'half' },
      { name: 'initialDeposit', label: 'Initial deposit (ETB)', type: 'money', required: true, min: 0.01, width: 'half', requiredMessage: 'Initial deposit must be greater than zero.' }
    ],
    onSubmit: x => { const r = commit(ctx.store, st => openAccount(st, x, { actor: ctx.user })); if (!r.ok) return asForm(r); opened = r.account; }
  });
  if (v && opened) toast(`Account ${formatAccountNumber(opened.number)} opened for ${fullName(findUser(ctx.state, opened.userId))}.`);
}

export function adminAccountsView(ctx) {
  const s = ctx.state;
  const open = s.accounts.filter(a => a.status !== 'CLOSED');
  const add = () => button('Open account', () => openFlow(ctx), 'primary');
  return frag(
    pageHeader({ title: 'Accounts', subtitle: 'Every customer account. Freeze to block transactions; close only when the balance is zero.', actions: [add()] }),
    statCards([
      { label: 'Open accounts', value: String(open.length), tone: 'info' },
      { label: 'Total deposits', value: cur(round2(open.reduce((t, a) => t + a.balance, 0))), tone: 'ok' },
      { label: 'Frozen', value: String(s.accounts.filter(a => a.status === 'FROZEN').length), tone: 'warn' },
      { label: 'Closed', value: String(s.accounts.filter(a => a.status === 'CLOSED').length) }
    ]),
    card({ body: dataTable({
      id: 'admin-accounts', caption: 'All accounts', rows: s.accounts, pageSize: 10, sort: { key: 'openedAt', dir: 'desc' },
      search: { placeholder: 'Search number, account or customer', fields: ['number', a => formatAccountNumber(a.number), 'name', a => fullName(findUser(s, a.userId))] },
      filters: [
        { key: 'status', label: 'Statuses', options: ACCOUNT_STATUSES, test: (a, v) => a.status === v },
        { key: 'type', label: 'Types', options: ACCOUNT_TYPES, test: (a, v) => a.type === v },
        { key: 'branch', label: 'Branches', options: s.branches.map(b => [b.id, b.name]), test: (a, v) => String(a.branchId) === v }
      ],
      columns: [
        { key: 'number', label: 'Number', sort: true, render: a => h('a', { href: `#/admin/accounts/${a.id}` }, acctNo(a.number)) },
        { key: 'name', label: 'Account', primary: true, sort: true },
        { key: 'owner', label: 'Customer', sort: a => fullName(findUser(s, a.userId)), render: a => fullName(findUser(s, a.userId)) },
        { key: 'type', label: 'Type', hideSm: true, render: a => label(a.type) },
        { key: 'openedAt', label: 'Opened', sort: true, hideSm: true, render: a => date(a.openedAt) },
        { key: 'status', label: 'Status', render: a => accountStatusBadge(a.status) },
        { key: 'balance', label: 'Balance', align: 'right', sort: true, render: a => h('span', { class: 'k-amount' }, cur(a.balance)) }
      ],
      actions: a => a.status === 'CLOSED' ? [] : [
        button(a.status === 'FROZEN' ? 'Unfreeze' : 'Freeze', () => toggleFreeze(ctx, a), 'ghost', { size: 'xs', aria: `${a.status === 'FROZEN' ? 'Unfreeze' : 'Freeze'} ${a.name} ${a.number}` }),
        button('Close', () => closeFlow(ctx, a), 'danger', { size: 'xs', aria: `Close ${a.name} ${a.number}` })
      ],
      empty: { title: 'No accounts yet', text: 'Open the first account for a customer.', action: add() }
    }) })
  );
}
