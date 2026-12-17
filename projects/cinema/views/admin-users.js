// Administrator: users (roles, deactivation) and a user detail page with their bookings.
import { h } from '../../kit/dom.js';
import { pageHeader, card, details, badge, emptyState, linkButton, button, statCards } from '../../kit/shell.js';
import { formDialog, confirmDialog, toast } from '../../kit/ui.js';
import { dataTable } from '../../kit/table.js';
import { date, num } from '../../kit/format.js';
import { userOf, userStats, validateRoleChange, validateActiveChange, etb } from '../rules.js';
import { frag } from './common.js';
import { bookingsTable } from './admin-bookings.js';

const roleBadge = u => u.role === 'ADMIN' ? badge('Administrator', 'info') : badge('Moviegoer');
const activeBadge = u => u.active ? badge('Active', 'ok') : badge('Deactivated', 'bad');

async function changeRole(ctx, u) {
  const v = await formDialog({
    title: `Change role for ${u.name}`, submitLabel: 'Save role', size: 'sm',
    fields: [{ name: 'role', label: 'Role', type: 'select', required: true, value: u.role, options: [['USER', 'Moviegoer'], ['ADMIN', 'Administrator']],
      hint: 'Administrators manage movies, schedules, halls, bookings and users.' }],
    onSubmit: values => {
      const r = validateRoleChange(ctx.state, ctx.user.id, u.id, values.role);
      if (!r.ok) return { errors: r.errors };
      ctx.store.update(s => { s.users.find(x => x.id === u.id).role = values.role; });
    }
  });
  if (v) toast(`${u.name} is now ${v.role === 'ADMIN' ? 'an administrator' : 'a moviegoer'}.`);
}

async function toggleActive(ctx, u) {
  const next = !u.active;
  const r = validateActiveChange(ctx.state, ctx.user.id, u.id, next);
  if (!r.ok) { toast(r.error, 'error'); return; }
  const ok = await confirmDialog(next
    ? { title: `Reactivate ${u.name}?`, message: 'They will be able to sign in and book again.', confirmLabel: 'Reactivate' }
    : { title: `Deactivate ${u.name}?`, message: 'They will no longer be able to sign in. Their existing bookings stay valid; cancel them separately if needed. You can reactivate the account later.', confirmLabel: 'Deactivate', danger: true });
  if (!ok) return;
  ctx.store.update(s => { s.users.find(x => x.id === u.id).active = next; });
  toast(next ? `${u.name} reactivated.` : `${u.name} deactivated.`);
}

const userActions = (ctx, u, size = 'xs') => [
  button('Change role', () => changeRole(ctx, u), 'ghost', { size, aria: `Change role for ${u.name}` }),
  button(u.active ? 'Deactivate' : 'Reactivate', () => toggleActive(ctx, u), u.active ? 'danger' : 'ghost', { size, aria: `${u.active ? 'Deactivate' : 'Reactivate'} ${u.name}` })
];

export function adminUsers(ctx) {
  const s = ctx.state;
  const count = id => s.bookings.filter(b => b.userId === id).length;
  return frag(
    pageHeader({ title: 'Users', subtitle: 'Moviegoers sign up themselves. Administrators can change roles and deactivate accounts.' }),
    card({
      body: dataTable({
        id: 'adm-users', caption: 'Users', rows: s.users, pageSize: 10,
        search: { placeholder: 'Search name or email', fields: ['name', 'email'] },
        filters: [
          { key: 'role', label: 'Roles', options: [['USER', 'Moviegoer'], ['ADMIN', 'Administrator']], test: (u, v) => u.role === v },
          { key: 'active', label: 'Statuses', options: [['1', 'Active'], ['0', 'Deactivated']], test: (u, v) => String(Number(u.active)) === v }
        ],
        sort: { key: 'name', dir: 'asc' },
        columns: [
          { key: 'name', label: 'Name', primary: true, sort: true, render: u => h('a', { href: `#/admin/users/${u.id}` }, u.name, u.id === ctx.user.id ? ' (you)' : '') },
          { key: 'email', label: 'Email', sort: true },
          { key: 'role', label: 'Role', sort: true, render: roleBadge },
          { key: 'active', label: 'Status', sort: u => Number(u.active), render: activeBadge },
          { key: 'bookings', label: 'Bookings', align: 'right', sort: u => count(u.id), render: u => num(count(u.id)) },
          { key: 'createdAt', label: 'Joined', sort: true, hideSm: true, render: u => date(u.createdAt) }
        ],
        actions: u => userActions(ctx, u),
        empty: { title: 'No users yet' }
      })
    }));
}

export function adminUserDetail(ctx) {
  const s = ctx.state, u = userOf(s, ctx.params.id);
  const crumbs = [{ label: 'Users', href: '#/admin/users' }];
  if (!u) return frag(pageHeader({ title: 'User not found', crumbs: [...crumbs, { label: 'Not found' }] }), emptyState({ title: 'This user does not exist', action: linkButton('All users', '#/admin/users', 'primary') }));
  const st = userStats(s, u.id);
  return frag(
    pageHeader({ title: u.name, subtitle: u.email, crumbs: [...crumbs, { label: u.name }], actions: userActions(ctx, u, 'sm') }),
    statCards([
      { label: 'Bookings', value: num(st.total), hint: `${num(st.upcoming)} upcoming` },
      { label: 'Tickets', value: num(st.tickets) },
      { label: 'Spent', value: etb(st.spent), tone: 'ok' },
      { label: 'Cancelled', value: num(st.cancelled), tone: st.cancelled ? 'warn' : '' }
    ]),
    card({ title: 'Account', body: details([['Role', roleBadge(u)], ['Status', activeBadge(u)], ['Joined', date(u.createdAt)]]) }),
    card({ title: 'Bookings', body: bookingsTable(ctx, s.bookings.filter(b => b.userId === u.id), { id: `adm-user-bookings-${u.id}`, caption: `Bookings by ${u.name}`, pageSize: 8, withCustomer: false }) }));
}
