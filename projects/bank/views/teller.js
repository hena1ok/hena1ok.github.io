// Teller workspace: dashboard, customer lookup, customer view, counter transactions, today's journal.
import { h } from '../../kit/dom.js';
import { pageHeader, statCards, card, details, emptyState, linkButton, button, badge } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { createForm, confirmDialog, toast } from '../../kit/ui.js';
import { date, time, label } from '../../kit/format.js';
import { accountsOf, findUser, findAccount, fullName, formatAccountNumber, shortNumber, normalizeNumber, resolveAccount, validateCash, postCash, validateTransfer, postTransfer, tellerJournal, ACCOUNT_STATUSES } from '../rules.js';
import { frag, cur, commit, txnTable, accountStatusBadge, userStatusBadge, acctNo, showReceipt } from './common.js';

let prefill = null;
/** Pre-fill the counter form (used by "Deposit"/"Withdraw" buttons elsewhere). */
export function setCounterPrefill(p) { prefill = p; }

const OP_LABEL = { DEPOSIT: 'Deposit', WITHDRAWAL: 'Withdrawal', TRANSFER: 'Transfer' };
const opAccount = (s, op) => { const leg = op.kind === 'DEPOSIT' ? op.to : op.from; return leg ? findAccount(s, leg.accountId) : null; };

function journalStats(j) {
  return statCards([
    { label: 'Transactions today', value: String(j.count), tone: 'info' },
    { label: 'Cash deposits', value: cur(j.deposits), tone: 'ok' },
    { label: 'Cash withdrawals', value: cur(j.withdrawals), tone: 'warn' },
    { label: 'Transfers', value: cur(j.transfers) },
    { label: 'Net cash in drawer', value: cur(j.net), hint: 'Deposits minus withdrawals' }
  ]);
}

export function tellerDashboard(ctx) {
  const s = ctx.state, me = ctx.user, j = tellerJournal(s, { tellerId: me.id });
  const branch = s.branches.find(b => b.id === me.branchId);
  const frozen = s.accounts.filter(a => a.status === 'FROZEN');
  return frag(
    pageHeader({ title: `Good day, ${me.firstName}`, subtitle: `${branch ? branch.name + ' · ' : ''}${date(Date.now())}. Your counter journal for today.`,
      actions: [linkButton('Find a customer', '#/teller/customers'), linkButton('New counter transaction', '#/teller/counter', 'primary')] }),
    journalStats(j),
    h('div', { class: 'k-grid side' },
      card({ title: 'Today’s journal', subtitle: 'Most recent first', actions: linkButton('Full journal', '#/teller/journal', 'ghost', 'sm'),
        body: j.ops.length ? h('ul', { class: 'bk-recent' }, j.ops.slice(0, 6).map(op => { const a = opAccount(s, op); return h('li', null,
          h('span', { class: 'bk-recent-main' }, h('b', null, `${OP_LABEL[op.kind]} · ${a ? fullName(findUser(s, a.userId)) : ''}`), h('small', null, `${time(op.at)} · ${op.ref} · ${a ? shortNumber(a.number) : ''}`)),
          h('span', { class: 'k-amount' }, cur(op.amount))); }))
          : emptyState({ title: 'No counter transactions yet today', text: 'Deposits, withdrawals and transfers you process appear here.', action: linkButton('Start one', '#/teller/counter', 'primary') }) }),
      card({ title: 'Frozen accounts', subtitle: 'Transactions on these are refused.', body: frozen.length ? h('ul', { class: 'bk-plain' }, frozen.map(a => h('li', null,
        h('a', { href: `#/teller/accounts/${a.id}` }, `${a.name} · ${formatAccountNumber(a.number)}`), h('small', null, fullName(findUser(s, a.userId))))))
        : h('p', { class: 'k-muted' }, 'No frozen accounts.') }))
  );
}

export function customersView(ctx) {
  const s = ctx.state;
  const customers = s.users.filter(u => u.role === 'CUSTOMER');
  return frag(
    pageHeader({ title: 'Customers', subtitle: 'Look up a customer by name, username, email or account number.' }),
    card({ body: dataTable({
      id: 'teller-customers', caption: 'Customers', rows: customers, pageSize: 10, sort: { key: 'name', dir: 'asc' },
      search: { placeholder: 'Name, username or account number', fields: [u => fullName(u), 'username', 'email', u => accountsOf(s, u.id).map(a => a.number + ' ' + formatAccountNumber(a.number)).join(' ')] },
      filters: [{ key: 'active', label: 'Statuses', options: [['1', 'Active'], ['0', 'Deactivated']], test: (u, v) => String(Number(u.active)) === v }],
      columns: [
        { key: 'name', label: 'Customer', primary: true, sort: u => fullName(u), render: u => h('span', { class: 'bk-desc' }, h('a', { href: `#/teller/customers/${u.id}` }, fullName(u)), h('small', { class: 'bk-sub' }, u.email)) },
        { key: 'username', label: 'Username', sort: true, render: u => h('span', { class: 'k-mono' }, u.username) },
        { key: 'accounts', label: 'Accounts', sort: u => accountsOf(s, u.id).length, render: u => String(accountsOf(s, u.id).filter(a => a.status !== 'CLOSED').length) },
        { key: 'total', label: 'Total balance', align: 'right', sort: u => accountsOf(s, u.id).reduce((t, a) => t + a.balance, 0), render: u => cur(accountsOf(s, u.id).reduce((t, a) => t + a.balance, 0)) },
        { key: 'active', label: 'Status', render: u => userStatusBadge(u.active) }
      ],
      empty: { title: 'No customers', text: 'Customers appear here once an administrator creates them.' }
    }) })
  );
}

export function customerView(ctx) {
  const s = ctx.state, u = findUser(s, ctx.params.id);
  if (!u || u.role !== 'CUSTOMER') return frag(pageHeader({ title: 'Customer not found', crumbs: [{ label: 'Customers', href: '#/teller/customers' }, { label: 'Not found' }] }),
    emptyState({ title: 'Customer not found', action: linkButton('Back to customers', '#/teller/customers', 'primary') }));
  const accs = accountsOf(s, u.id), ids = new Set(accs.map(a => a.id));
  const go = (type, a) => () => { setCounterPrefill({ type, account: a ? a.number : '' }); ctx.go('/teller/counter'); };
  const firstActive = accs.find(a => a.status === 'ACTIVE');
  return frag(
    pageHeader({ title: fullName(u), subtitle: `Customer since ${date(u.createdAt)}`, crumbs: [{ label: 'Customers', href: '#/teller/customers' }, { label: fullName(u) }],
      actions: firstActive ? [button('Deposit', go('DEPOSIT', firstActive), 'primary'), button('Withdraw', go('WITHDRAWAL', firstActive)), button('Transfer', go('TRANSFER', firstActive))] : [] }),
    !u.active ? h('div', { class: 'k-callout warn', role: 'note' }, 'This customer’s online banking access is deactivated. Counter service on active accounts is still possible.') : null,
    h('div', { class: 'k-grid side' },
      card({ title: 'Accounts', body: dataTable({
        id: `teller-cust-accts-${u.id}`, caption: `Accounts of ${fullName(u)}`, rows: accs, pageSize: 6,
        filters: [{ key: 'status', label: 'Statuses', options: ACCOUNT_STATUSES, test: (r, v) => r.status === v }],
        columns: [
          { key: 'name', label: 'Account', primary: true, render: a => h('a', { href: `#/teller/accounts/${a.id}` }, a.name) },
          { key: 'number', label: 'Number', render: a => acctNo(a.number) },
          { key: 'status', label: 'Status', render: a => accountStatusBadge(a.status) },
          { key: 'balance', label: 'Balance', align: 'right', sort: true, render: a => cur(a.balance) }
        ],
        actions: a => a.status === 'ACTIVE' ? [button('Deposit', go('DEPOSIT', a), 'ghost', { size: 'xs', aria: `Deposit to ${a.name}` }), button('Withdraw', go('WITHDRAWAL', a), 'ghost', { size: 'xs', aria: `Withdraw from ${a.name}` })] : [],
        empty: { title: 'No accounts', text: 'An administrator can open an account for this customer.' }
      }) }),
      card({ title: 'Customer details', body: details([['Username', h('span', { class: 'k-mono' }, u.username)], ['Email', u.email], ['Address', u.address], ['Date of birth', u.dob ? date(u.dob) : ''], ['Online access', userStatusBadge(u.active)]]) })),
    card({ title: 'Recent transactions', body: txnTable({ id: `teller-cust-tx-${u.id}`, state: s, rows: s.transactions.filter(t => ids.has(t.accountId)), caption: `Transactions of ${fullName(u)}`, showAccount: true, accountHref: a => `#/teller/accounts/${a.id}`, runningBalance: false, pageSize: 8 }) })
  );
}

export function counterView(ctx) {
  const s = ctx.state, me = ctx.user;
  const p = prefill || {}; prefill = null;
  const fromPreview = h('div', { class: 'bk-lookup', 'aria-live': 'polite' }), toPreview = h('div', { class: 'bk-lookup', 'aria-live': 'polite' });
  const form = createForm({
    id: 'bk-counter', submitLabel: 'Review transaction',
    fields: [
      { name: 'type', label: 'Transaction type', type: 'select', required: true, value: p.type || '', placeholderOption: 'Select transaction type', options: [['DEPOSIT', 'Deposit'], ['WITHDRAWAL', 'Withdrawal'], ['TRANSFER', 'Transfer']] },
      { name: 'account', label: 'Account number', required: true, value: p.account ? formatAccountNumber(p.account) : '', inputmode: 'numeric', maxlength: 14, autocomplete: 'off', placeholder: '10 digits',
        hint: 'For transfers, the account the money leaves. Spaces are ignored.', requiredMessage: 'An account number is required for deposits and withdrawals.' },
      fromPreview,
      { name: 'to', label: 'Destination account number', required: true, inputmode: 'numeric', maxlength: 14, autocomplete: 'off', placeholder: '10 digits', showIf: v => v.type === 'TRANSFER',
        hint: 'Required for transfer transactions only.', requiredMessage: 'Both source and destination accounts are required for transfers.' },
      toPreview,
      { name: 'amount', label: 'Amount (ETB)', type: 'money', required: true, min: 0.01, hint: 'Enter a positive amount.', requiredMessage: 'Amount must be greater than zero.' },
      { name: 'description', label: 'Description', type: 'textarea', rows: 2, maxlength: 80, placeholder: 'Optional details about the transaction...' }
    ],
    onSubmit: async v => {
      const meta = { actor: me };
      let r, input, summary;
      if (v.type === 'TRANSFER') {
        input = { fromNumber: v.account, toNumber: v.to, amount: v.amount, description: v.description };
        r = validateTransfer(ctx.state, input, meta);
        if (!r.ok) return { errors: { [r.field === 'from' ? 'account' : r.field || 'account']: r.error } };
        summary = `Transfer ${cur(r.amount)} from ${formatAccountNumber(r.from.number)} (${fullName(findUser(ctx.state, r.from.userId))}) to ${formatAccountNumber(r.to.number)} (${fullName(findUser(ctx.state, r.to.userId))})?`;
      } else {
        input = { type: v.type, accountNumber: v.account, amount: v.amount, description: v.description };
        r = validateCash(ctx.state, input, meta);
        if (!r.ok) return r.field ? { errors: { [r.field]: r.error } } : { error: r.error };
        summary = `${v.type === 'DEPOSIT' ? 'Deposit' : 'Withdraw'} ${cur(r.amount)} ${v.type === 'DEPOSIT' ? 'to' : 'from'} ${formatAccountNumber(r.account.number)} (${fullName(findUser(ctx.state, r.account.userId))})? ${v.type === 'DEPOSIT' ? 'Count the cash received first.' : 'Check the customer’s ID before paying out.'}`;
      }
      const ok = await confirmDialog({ title: 'Confirm transaction', message: summary, confirmLabel: 'Post transaction' });
      if (!ok) return;
      const res = commit(ctx.store, st => v.type === 'TRANSFER' ? postTransfer(st, input, meta) : postCash(st, input, meta));
      if (!res.ok) return res.field ? { errors: { [res.field === 'from' ? 'account' : res.field]: res.error } } : { error: res.error };
      toast(`Transaction created successfully! Reference ${res.ref}.`);
      showReceipt(ctx.state, res.no, 'Transaction receipt');
    }
  });
  const show = (box, number, field) => {
    box.replaceChildren();
    const n = normalizeNumber(number);
    if (n.length < 10) return;
    const r = resolveAccount(ctx.state, { number: n }, field, { missing: '', notFound: field === 'to' ? 'Destination account not found.' : 'Source account not found.' });
    if (!r.ok) return box.append(h('p', { class: 'bk-lookup-bad' }, r.error));
    const a = r.account;
    box.append(h('p', { class: 'bk-lookup-ok' }, accountStatusBadge(a.status), ' ', h('b', null, fullName(findUser(ctx.state, a.userId))), ` · ${a.name} · ${label(a.type)} · balance ${cur(a.balance)}`));
  };
  const paint = () => { const v = form.values(); show(fromPreview, v.account, 'account'); if (v.type === 'TRANSFER') show(toPreview, v.to, 'to'); else toPreview.replaceChildren(); };
  form.el.addEventListener('input', paint);
  form.el.addEventListener('change', paint);
  paint();
  const j = tellerJournal(s, { tellerId: me.id });
  return frag(
    pageHeader({ title: 'Counter transaction', subtitle: 'Deposit, withdraw or transfer on any customer account. A receipt is ready to print after posting.' }),
    h('div', { class: 'k-grid side' },
      card({ title: 'New transaction', body: form.el }),
      h('div', { class: 'bk-stack' },
        card({ title: 'Your totals today', body: details([['Transactions', String(j.count)], ['Cash deposits', cur(j.deposits)], ['Cash withdrawals', cur(j.withdrawals)], ['Transfers', cur(j.transfers)], ['Net cash', cur(j.net)]]) }),
        card({ title: 'Last processed', body: j.ops.length ? h('ul', { class: 'bk-plain' }, j.ops.slice(0, 4).map(op => h('li', null,
          h('button', { type: 'button', class: 'bk-linkbtn', onclick: () => showReceipt(ctx.state, op.no) }, `${op.ref} · ${OP_LABEL[op.kind]}`), h('small', null, `${time(op.at)} · ${cur(op.amount)}`))))
          : h('p', { class: 'k-muted' }, 'Nothing yet today.') })))
  );
}

export function journalView(ctx) {
  const s = ctx.state, me = ctx.user;
  const all = tellerJournal(s, {});
  const mine = tellerJournal(s, { tellerId: me.id });
  const tellers = s.users.filter(u => u.role !== 'CUSTOMER' && all.ops.some(o => o.byUserId === u.id));
  return frag(
    pageHeader({ title: 'Today’s journal', subtitle: `Counter transactions on ${date(Date.now())}. Totals are yours; the table can show every teller.` }),
    journalStats(mine),
    card({ body: dataTable({
      id: 'teller-journal', caption: 'Today’s counter transactions', rows: all.ops, pageSize: 15, sort: { key: 'at', dir: 'desc' },
      search: { placeholder: 'Search reference, account or customer', fields: [o => o.ref, o => opAccount(s, o)?.number, o => fullName(findUser(s, opAccount(s, o)?.userId)), o => o.description] },
      filters: [
        { key: 'kind', label: 'Types', options: Object.entries(OP_LABEL), test: (o, v) => o.kind === v },
        { key: 'teller', label: 'Tellers', options: tellers.map(u => [u.id, u.id === me.id ? `${fullName(u)} (you)` : fullName(u)]), test: (o, v) => String(o.byUserId) === v }
      ],
      columns: [
        { key: 'at', label: 'Time', sort: true, render: o => time(o.at) },
        { key: 'ref', label: 'Reference', sort: true, render: o => h('span', { class: 'k-mono' }, o.ref) },
        { key: 'kind', label: 'Type', sort: true, primary: true, render: o => badge(OP_LABEL[o.kind], o.kind === 'DEPOSIT' ? 'ok' : o.kind === 'WITHDRAWAL' ? 'warn' : 'info') },
        { key: 'account', label: 'Account', render: o => { const a = opAccount(s, o); return a ? h('a', { href: `#/teller/accounts/${a.id}` }, shortNumber(a.number)) : '—'; } },
        { key: 'customer', label: 'Customer', hideSm: true, render: o => fullName(findUser(s, opAccount(s, o)?.userId)) },
        { key: 'amount', label: 'Amount', align: 'right', sort: true, render: o => h('span', { class: 'k-amount' }, cur(o.amount)) },
        { key: 'teller', label: 'Teller', hideSm: true, render: o => fullName(findUser(s, o.byUserId)) }
      ],
      actions: o => [button('Receipt', () => showReceipt(ctx.state, o.no), 'ghost', { size: 'xs', aria: `Receipt for ${o.ref}` })],
      empty: { title: 'No counter transactions yet today', text: 'Transactions you post at the counter appear here.', action: linkButton('New counter transaction', '#/teller/counter', 'primary') }
    }) })
  );
}

