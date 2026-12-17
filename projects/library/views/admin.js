// Admin: users and roles, library settings.
import { h } from '../../kit/dom.js';
import { pageHeader, card, badge, button, details } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { toast, formDialog, createForm } from '../../kit/ui.js';
import { date, plural } from '../../kit/format.js';
import { changeRole, saveSettings, settingsOf, ROLES, ROLE_LABEL } from '../rules.js';
import { frag, commit, formResult, cash } from './common.js';
import { registerDialog } from './members.js';

const ROLE_TONE = { ADMIN: 'bad', LIBRARIAN: 'info', MEMBER: '' };
const roleOptions = ROLES.map(r => [r, ROLE_LABEL[r]]);

async function roleDialog(ctx, user) {
  const v = await formDialog({
    title: `Change role for ${user.name}`, submitLabel: 'Save role', size: 'sm',
    intro: h('p', { class: 'k-sub' }, 'Librarians run the desk and manage books and members. Administrators also manage users and settings.'),
    fields: [{ name: 'role', label: 'Role', type: 'select', required: true, value: user.role, options: roleOptions }],
    onSubmit: val => {
      if (val.role === user.role) return { errors: { role: 'Choose a different role.' } };
      const r = changeRole(ctx.state, { userId: user.id, role: val.role, actorId: ctx.user.id });
      if (!r.ok) return formResult(r);
      commit(ctx, r);
    }
  });
  if (v) toast(`${user.name} is now ${ROLE_LABEL[v.role].toLowerCase()}.`);
}

export function users(ctx) {
  const state = ctx.state;
  const staff = state.users.filter(u => u.role !== 'MEMBER').length;
  return frag(
    pageHeader({ title: 'Users and roles', subtitle: `${plural(state.users.length, 'account')} · ${plural(staff, 'staff account')}.` }),
    card({ body: dataTable({
      id: 'users', caption: 'User accounts', rows: state.users, pageSize: 10, sort: { key: 'role', dir: 'asc' },
      search: { placeholder: 'Search name, username or email', fields: ['name', 'username', 'email'] },
      filters: [{ key: 'role', label: 'Roles', options: roleOptions, test: (u, v) => u.role === v }],
      toolbar: button('Add user', () => registerDialog(ctx, { role: 'LIBRARIAN', roles: roleOptions }), 'primary', { size: 'sm' }),
      columns: [
        { key: 'name', label: 'Name', primary: true, sort: true, render: u => u.role === 'MEMBER' ? h('a', { href: `#/members/${u.id}`, class: 'lib-link' }, u.name) : u.name },
        { key: 'username', label: 'Username', sort: true, render: u => h('span', { class: 'k-mono' }, u.username) },
        { key: 'email', label: 'Email', sort: true, hideSm: true },
        { key: 'role', label: 'Role', sort: u => ROLES.indexOf(u.role), render: u => badge(ROLE_LABEL[u.role], ROLE_TONE[u.role]) },
        { key: 'joined', label: 'Joined', sort: true, render: u => date(u.joined), hideSm: true },
        { key: 'status', label: 'Status', render: u => u.blocked ? badge('Blocked', 'bad') : badge('Active', 'ok') }
      ],
      actions: u => [button(u.id === ctx.user.id ? 'You' : 'Change role', () => roleDialog(ctx, u), 'ghost', { size: 'xs', disabled: u.id === ctx.user.id, aria: `Change role for ${u.name}` })],
      empty: { title: 'No users', text: 'Add the first staff account.' }
    }) }));
}

export function settings(ctx) {
  const s = settingsOf(ctx.state);
  const form = createForm({
    id: 'settings', submitLabel: 'Save settings',
    fields: [
      { heading: 'Loans' },
      { name: 'loanDays', label: 'Loan period (days)', type: 'number', required: true, min: 1, max: 90, step: 1, value: s.loanDays, width: 'third' },
      { name: 'maxLoans', label: 'Maximum loans per member', type: 'number', required: true, min: 1, max: 20, step: 1, value: s.maxLoans, width: 'third' },
      { name: 'renewalLimit', label: 'Renewals per loan', type: 'number', required: true, min: 0, max: 5, step: 1, value: s.renewalLimit, width: 'third', hint: '0 switches renewals off.' },
      { heading: 'Fines' },
      { name: 'finePerDay', label: 'Fine per overdue day (ETB)', type: 'money', required: true, min: 0, max: 100, value: s.finePerDay, width: 'half' },
      { name: 'fineLimit', label: 'Unpaid fines that pause borrowing (ETB)', type: 'money', required: true, min: 0, max: 1000, value: s.fineLimit, width: 'half', hint: '0 means fines never pause borrowing.' },
      { heading: 'Holds' },
      { name: 'maxHolds', label: 'Maximum holds per member', type: 'number', required: true, min: 1, max: 10, step: 1, value: s.maxHolds, width: 'half' },
      { name: 'holdPickupDays', label: 'Days to collect a ready hold', type: 'number', required: true, min: 1, max: 14, step: 1, value: s.holdPickupDays, width: 'half' }
    ],
    onSubmit: v => {
      const r = saveSettings(ctx.state, v);
      if (!r.ok) return formResult(r);
      commit(ctx, r);
      toast('Settings saved. New loans, renewals and returns use them from now on.');
    }
  });
  return frag(
    pageHeader({ title: 'Library settings', subtitle: 'These rules apply across the catalogue, the desk and members’ self-service.' }),
    h('div', { class: 'k-grid side' },
      card({ title: 'Circulation rules', body: form.el }),
      card({ title: 'In effect now', body: [details([
        ['Loan period', plural(s.loanDays, 'day')], ['Loan limit', plural(s.maxLoans, 'book')], ['Renewals', s.renewalLimit ? `${s.renewalLimit} per loan, if nobody is waiting` : 'Off'],
        ['Fine', `${cash(s.finePerDay)} per day`], ['Borrowing pauses at', s.fineLimit ? cash(s.fineLimit) : 'Never'], ['Holds', `${s.maxHolds} per member, ${plural(s.holdPickupDays, 'day')} to collect`]]),
        h('p', { class: 'k-hint lib-gap' }, 'Existing due dates do not change. Fines use the rate in effect on the day a book is returned.')] })));
}

