// Admin: users (create, change role, activate/deactivate).
import { h } from '../../kit/dom.js';
import { pageHeader, statCards, card, button } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { formDialog, confirmDialog, toast } from '../../kit/ui.js';
import { date } from '../../kit/format.js';
import { createUser, changeRole, setUserActive, fullName, accountsOf, ROLE_LABELS, MIN_PASSWORD } from '../rules.js';
import { frag, commit, asForm, roleBadge, userStatusBadge } from './common.js';

const roleOptions = Object.entries(ROLE_LABELS);

async function newUser(ctx) {
  const v = await formDialog({
    title: 'Create user', submitLabel: 'Create user',
    intro: h('p', { class: 'k-muted' }, 'The user signs in with this username and temporary password, then changes it under Profile.'),
    fields: [
      { name: 'firstName', label: 'First name', required: true, width: 'half', maxlength: 40 },
      { name: 'lastName', label: 'Last name', required: true, width: 'half', maxlength: 40 },
      { name: 'username', label: 'Username', required: true, width: 'half', autocomplete: 'off', hint: '3–20 letters, numbers, dots or underscores.' },
      { name: 'email', label: 'Email', type: 'email', required: true, width: 'half', autocomplete: 'off' },
      { name: 'role', label: 'Role', type: 'select', required: true, value: 'CUSTOMER', options: roleOptions, width: 'half' },
      { name: 'branchId', label: 'Branch', type: 'select', options: ctx.state.branches.map(b => [b.id, b.name]), width: 'half', showIf: x => x.role === 'TELLER' },
      { name: 'password', label: 'Temporary password', type: 'password', required: true, autocomplete: 'new-password', hint: `At least ${MIN_PASSWORD} characters.` }
    ],
    onSubmit: x => asForm(commit(ctx.store, st => createUser(st, x, { actor: ctx.user })))
  });
  if (v) toast(`User ${v.username.toLowerCase()} created.`);
}

async function editRole(ctx, u) {
  const v = await formDialog({
    title: `Change role: ${fullName(u)}`, submitLabel: 'Change role', size: 'sm',
    fields: [{ name: 'role', label: 'Role', type: 'select', required: true, value: u.role, options: roleOptions }],
    onSubmit: x => asForm(commit(ctx.store, st => changeRole(st, u.id, x.role, { actor: ctx.user })))
  });
  if (v) toast(`${fullName(u)} is now ${ROLE_LABELS[v.role].toLowerCase()}.`);
}

async function toggleActive(ctx, u) {
  const deactivate = u.active;
  const ok = await confirmDialog({
    title: deactivate ? 'Deactivate this user?' : 'Activate this user?',
    message: deactivate ? `${fullName(u)} (${u.username}) will not be able to sign in until reactivated. Their accounts and history are kept.` : `${fullName(u)} (${u.username}) will be able to sign in again.`,
    confirmLabel: deactivate ? 'Deactivate' : 'Activate', danger: deactivate
  });
  if (!ok) return;
  const r = commit(ctx.store, st => setUserActive(st, u.id, !deactivate, { actor: ctx.user }));
  r.ok ? toast(deactivate ? `${fullName(u)} deactivated.` : `${fullName(u)} activated.`) : toast(r.error, 'error');
}

export function adminUsersView(ctx) {
  const s = ctx.state, me = ctx.user;
  const count = role => s.users.filter(u => u.role === role).length;
  const add = () => button('New user', () => newUser(ctx), 'primary');
  return frag(
    pageHeader({ title: 'Users', subtitle: 'Create users, change roles and control who can sign in.', actions: [add()] }),
    statCards([
      { label: 'Customers', value: String(count('CUSTOMER')), tone: 'info' },
      { label: 'Tellers', value: String(count('TELLER')) },
      { label: 'Administrators', value: String(count('ADMIN')) },
      { label: 'Deactivated', value: String(s.users.filter(u => !u.active).length), tone: s.users.some(u => !u.active) ? 'warn' : '' }
    ]),
    card({ body: dataTable({
      id: 'admin-users', caption: 'Users', rows: s.users, pageSize: 10, sort: { key: 'name', dir: 'asc' },
      search: { placeholder: 'Search by name, username or email', fields: [u => fullName(u), 'username', 'email'] },
      filters: [
        { key: 'role', label: 'Roles', options: roleOptions, test: (u, v) => u.role === v },
        { key: 'active', label: 'Statuses', options: [['1', 'Active'], ['0', 'Deactivated']], test: (u, v) => String(Number(u.active)) === v }
      ],
      columns: [
        { key: 'name', label: 'Name', primary: true, sort: u => fullName(u), render: u => h('span', { class: 'bk-desc' }, fullName(u), u.id === me.id ? ' (you)' : '', h('small', { class: 'bk-sub' }, u.email)) },
        { key: 'username', label: 'Username', sort: true, render: u => h('span', { class: 'k-mono' }, u.username) },
        { key: 'role', label: 'Role', sort: true, render: u => roleBadge(u.role) },
        { key: 'accounts', label: 'Accounts', align: 'right', hideSm: true, render: u => u.role === 'CUSTOMER' ? String(accountsOf(s, u.id).filter(a => a.status !== 'CLOSED').length) : '—' },
        { key: 'createdAt', label: 'Created', sort: true, hideSm: true, render: u => date(u.createdAt) },
        { key: 'active', label: 'Status', sort: u => Number(u.active), render: u => userStatusBadge(u.active) }
      ],
      actions: u => u.id === me.id ? [] : [
        button('Change role', () => editRole(ctx, u), 'ghost', { size: 'xs', aria: `Change role of ${fullName(u)}` }),
        button(u.active ? 'Deactivate' : 'Activate', () => toggleActive(ctx, u), u.active ? 'danger' : 'ghost', { size: 'xs', aria: `${u.active ? 'Deactivate' : 'Activate'} ${fullName(u)}` })
      ],
      empty: { title: 'No users yet', action: add() }
    }) })
  );
}
