// Staff: members list and member detail (loans, holds, fines, history, block/unblock).
import { h } from '../../kit/dom.js';
import { pageHeader, card, statCards, details, badge, button } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { toast, formDialog } from '../../kit/ui.js';
import { date, plural, relative } from '../../kit/format.js';
import { memberSummary, createUser, memberRef, holdRef, fineRef, PAYMENT_METHODS } from '../rules.js';
import { frag, commit, formResult, cash, bookLink, bookTitle, holdBadge, fineBadge, notFound } from './common.js';
import { checkoutDialog, toggleBlock, cancelHoldAction, payFineDialog, waiveFineDialog } from './actions.js';
import { loansTable } from './desk.js';

/** Register a new member at the desk (admins can pick any role on the Users page). */
export async function registerDialog(ctx, { role = 'MEMBER', roles = null } = {}) {
  let created = null;
  await formDialog({
    title: role === 'MEMBER' && !roles ? 'Register a member' : 'Add a user', submitLabel: 'Create account',
    intro: h('p', { class: 'k-sub' }, 'Give the person their username and temporary password; they can sign in straight away.'),
    fields: [
      { name: 'name', label: 'Full name', required: true, autocomplete: 'off' },
      { name: 'username', label: 'Username', required: true, width: 'half', autocomplete: 'off', hint: '3–20 letters, numbers, dots or underscores.' },
      { name: 'email', label: 'Email', type: 'email', required: true, width: 'half', autocomplete: 'off' },
      roles ? { name: 'role', label: 'Role', type: 'select', required: true, value: role, options: roles, width: 'half' } : null,
      { name: 'password', label: 'Temporary password', type: 'password', required: true, width: roles ? 'half' : null, autocomplete: 'new-password', hint: 'At least 8 characters.' }
    ].filter(Boolean),
    onSubmit: v => {
      const r = createUser(ctx.state, { ...v, role: v.role || role }, Date.now());
      if (!r.ok) return formResult(r);
      created = r.user; commit(ctx, r);
    }
  });
  if (created) toast(`Account created for ${created.name} (${created.username}).`);
  return created;
}

export function members(ctx) {
  const state = ctx.state, now = Date.now();
  const rows = state.users.filter(u => u.role === 'MEMBER').map(u => ({ ...u, m: memberSummary(state, u.id, now) }));
  return frag(
    pageHeader({ title: 'Members', subtitle: `${plural(rows.length, 'member')} · ${rows.filter(r => r.blocked).length} blocked · ${rows.filter(r => r.m.overdue.length).length} with overdue books.` }),
    card({ body: dataTable({
      id: 'members', caption: 'Members', rows, pageSize: 10, sort: { key: 'name', dir: 'asc' },
      search: { placeholder: 'Search name, username, email or number', fields: ['name', 'username', 'email', r => memberRef(r.id)] },
      filters: [{ key: 'state', label: 'Members', options: [['ACTIVE', 'Active'], ['BLOCKED', 'Blocked'], ['OVERDUE', 'Has overdue books'], ['OWES', 'Owes fines'], ['CANT', 'Cannot borrow']],
        test: (r, v) => v === 'ACTIVE' ? !r.blocked : v === 'BLOCKED' ? r.blocked : v === 'OVERDUE' ? r.m.overdue.length > 0 : v === 'OWES' ? r.m.owed > 0 : !r.m.canBorrow }],
      toolbar: button('Register member', () => registerDialog(ctx), 'primary', { size: 'sm' }),
      columns: [
        { key: 'name', label: 'Member', primary: true, sort: true, render: r => h('span', { class: 'lib-cell2' }, h('a', { href: `#/members/${r.id}`, class: 'lib-link' }, r.name), h('small', { class: 'k-mono' }, memberRef(r.id))) },
        { key: 'email', label: 'Email', sort: true, hideSm: true },
        { key: 'loans', label: 'On loan', align: 'right', sort: r => r.m.active.length, render: r => `${r.m.active.length} / ${r.m.limit}` },
        { key: 'overdue', label: 'Overdue', align: 'right', sort: r => r.m.overdue.length, render: r => r.m.overdue.length ? badge(String(r.m.overdue.length), 'bad') : '0' },
        { key: 'owed', label: 'Fines owed', align: 'right', sort: r => r.m.owed, render: r => r.m.owed ? cash(r.m.owed) : '—' },
        { key: 'status', label: 'Status', sort: r => (r.blocked ? 'b' : 'a'), render: r => r.blocked ? badge('Blocked', 'bad') : r.m.canBorrow ? badge('Active', 'ok') : badge('Cannot borrow', 'warn') }
      ],
      actions: r => [h('a', { class: 'k-btn ghost xs', href: `#/members/${r.id}`, 'aria-label': `View ${r.name}` }, 'View'),
        button(r.blocked ? 'Unblock' : 'Block', () => toggleBlock(ctx, r), r.blocked ? 'ghost' : 'danger', { size: 'xs', aria: `${r.blocked ? 'Unblock' : 'Block'} ${r.name}` })],
      empty: { title: 'No members yet', text: 'Register the first member, or members can sign up themselves.', action: button('Register member', () => registerDialog(ctx), 'primary', { size: 'sm' }) }
    }) }));
}

export function memberDetail(ctx) {
  const state = ctx.state, now = Date.now(), id = Number(ctx.params.id);
  const u = state.users.find(x => x.id === id && x.role === 'MEMBER');
  const crumbs = [{ label: 'Members', href: '#/members' }, { label: u ? u.name : 'Not found' }];
  if (!u) return frag(pageHeader({ title: 'Member not found', crumbs }), notFound('Member', '#/members', 'Back to members'));
  const m = memberSummary(state, id, now);
  const holds = state.holds.filter(x => x.userId === id);
  return frag(
    pageHeader({ title: u.name, subtitle: `${memberRef(u.id)} · member since ${date(u.joined)}`, crumbs,
      actions: [button('Check out a book', () => checkoutDialog(ctx, { userId: id }), 'primary', { disabled: !m.canBorrow }),
        button(u.blocked ? 'Unblock' : 'Block member', () => toggleBlock(ctx, u), u.blocked ? 'ghost' : 'danger')] }),
    m.blockers.length ? h('div', { class: 'k-callout warn', role: 'note' }, h('b', null, 'Cannot borrow right now. '), m.blockers.map(b => b.text).join(' ')) : null,
    statCards([
      { label: 'On loan', value: `${m.active.length} / ${m.limit}`, tone: m.active.length >= m.limit ? 'warn' : 'info' },
      { label: 'Overdue', value: m.overdue.length, tone: m.overdue.length ? 'bad' : 'ok', hint: m.accruing ? `${cash(m.accruing)} building up` : null },
      { label: 'Fines owed', value: cash(m.owed), tone: m.owed ? 'warn' : 'ok' },
      { label: 'Active holds', value: m.holds.length, tone: m.holds.some(x => x.status === 'READY') ? 'ok' : '' }
    ]),
    h('div', { class: 'k-grid side' },
      card({ title: 'Current loans', body: loansTable(ctx, m.active, `member-loans-${id}`, now) }),
      card({ title: 'Account', body: details([['Username', u.username], ['Email', u.email], ['Member number', h('span', { class: 'k-mono' }, memberRef(u.id))],
        ['Joined', date(u.joined)], ['Status', u.blocked ? badge('Blocked', 'bad') : badge('Active', 'ok')], u.blocked ? ['Reason', u.blockReason] : null,
        ['Loans in total', m.loans.length], ['Last borrowed', m.loans.length ? relative(Math.max(...m.loans.map(l => l.out)), now) : '—']]) })),
    card({ title: 'Holds', body: dataTable({
      id: `member-holds-${id}`, caption: `Holds for ${u.name}`, rows: holds, pageSize: 5, sort: { key: 'placed', dir: 'desc' },
      columns: [
        { key: 'ref', label: 'Hold', render: x => h('span', { class: 'k-mono' }, holdRef(x.id)), hideSm: true },
        { key: 'book', label: 'Book', primary: true, render: x => bookLink(state, x.bookId) },
        { key: 'placed', label: 'Placed', sort: true, render: x => date(x.placed) },
        { key: 'status', label: 'Status', render: x => holdBadge(state, x) }
      ],
      actions: x => x.status === 'READY' ? [button('Check out', () => checkoutDialog(ctx, { userId: id, bookId: x.bookId }), 'primary', { size: 'xs' }), button('Cancel', () => cancelHoldAction(ctx, x), 'ghost', { size: 'xs' })]
        : x.status === 'WAITING' ? [button('Cancel', () => cancelHoldAction(ctx, x), 'ghost', { size: 'xs', aria: `Cancel hold on ${bookTitle(state, x.bookId)}` })] : [],
      empty: { title: 'No holds', text: `${u.name.split(' ')[0]} has not placed any holds.` }
    }) }),
    card({ title: 'Fines', body: dataTable({
      id: `member-fines-${id}`, caption: `Fines for ${u.name}`, rows: m.fines, pageSize: 5, sort: { key: 'created', dir: 'desc' },
      columns: [
        { key: 'ref', label: 'Fine', render: f => h('span', { class: 'k-mono' }, fineRef(f.id)) },
        { key: 'book', label: 'Book', primary: true, render: f => bookLink(state, f.bookId) },
        { key: 'created', label: 'Charged', sort: true, render: f => date(f.created) },
        { key: 'amount', label: 'Amount', align: 'right', sort: true, render: f => cash(f.amount) },
        { key: 'status', label: 'Status', render: f => h('span', null, fineBadge(f), f.method ? h('small', { class: 'lib-sub' }, PAYMENT_METHODS[f.method]) : f.reason ? h('small', { class: 'lib-sub' }, f.reason) : null) }
      ],
      actions: f => f.status === 'UNPAID' ? [button('Record payment', () => payFineDialog(ctx, f), 'primary', { size: 'xs' }), button('Waive', () => waiveFineDialog(ctx, f), 'ghost', { size: 'xs' })] : [],
      empty: { title: 'No fines', text: 'Fines appear here when books come back late.' }
    }) }),
    card({ title: 'Loan history', body: loansTable(ctx, m.loans.filter(l => l.returned), `member-history-${id}`, now, { history: true }) }));
}

