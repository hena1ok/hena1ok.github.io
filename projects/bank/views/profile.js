// Profile (every role): personal details and password change. Also the customer "ATMs & branches" page.
import { h } from '../../kit/dom.js';
import { pageHeader, card, details } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { createForm, toast } from '../../kit/ui.js';
import { date, isoDay } from '../../kit/format.js';
import { updateProfile, changePassword, ROLE_LABELS, MIN_PASSWORD, ATM_STATUSES } from '../rules.js';
import { frag, cur, commit, asForm, atmStatusBadge } from './common.js';

export function profileView(ctx) {
  const u = ctx.user, s = ctx.state;
  const detailsForm = createForm({
    id: 'bk-profile', submitLabel: 'Save changes',
    fields: [
      { name: 'firstName', label: 'First name', required: true, value: u.firstName, width: 'half', autocomplete: 'given-name', maxlength: 40 },
      { name: 'lastName', label: 'Last name', required: true, value: u.lastName, width: 'half', autocomplete: 'family-name', maxlength: 40 },
      { name: 'email', label: 'Email', type: 'email', required: true, value: u.email, autocomplete: 'email' },
      { name: 'address', label: 'Address', value: u.address, autocomplete: 'street-address', maxlength: 120 },
      { name: 'dob', label: 'Date of birth', type: 'date', value: u.dob, max: isoDay(Date.now()), width: 'half' }
    ],
    onSubmit: v => { const r = commit(ctx.store, st => updateProfile(st, u.id, v)); if (!r.ok) return asForm(r); toast('Profile updated successfully!'); }
  });
  const pwForm = createForm({
    id: 'bk-password', submitLabel: 'Change password',
    fields: [
      { name: 'current', label: 'Current password', type: 'password', required: true, autocomplete: 'current-password', requiredMessage: 'Enter your current password.' },
      { name: 'next', label: 'New password', type: 'password', required: true, autocomplete: 'new-password', hint: `At least ${MIN_PASSWORD} characters.`, requiredMessage: 'Enter a new password.' },
      { name: 'confirm', label: 'Confirm new password', type: 'password', required: true, autocomplete: 'new-password', requiredMessage: 'Confirm the new password.',
        validate: (v, all) => (v && v !== all.next ? 'Passwords do not match.' : null) }
    ],
    onSubmit: v => { const r = commit(ctx.store, st => changePassword(st, u.id, v)); if (!r.ok) return asForm(r); toast('Password changed. Use the new password next time you sign in.'); }
  });
  const branch = s.branches.find(b => b.id === u.branchId);
  return frag(
    pageHeader({ title: 'Profile', subtitle: 'Your personal details and sign-in settings.' }),
    h('div', { class: 'k-grid side' },
      card({ title: 'Personal details', body: detailsForm.el }),
      h('div', { class: 'bk-stack' },
        card({ title: 'Sign-in', body: details([['Username', h('span', { class: 'k-mono' }, u.username)], ['Role', ROLE_LABELS[u.role]], branch ? ['Branch', branch.name] : null, ['Member since', date(u.createdAt)]]) }),
        card({ title: 'Change password', body: pwForm.el })))
  );
}

export function locationsView(ctx) {
  const s = ctx.state;
  const branchName = id => s.branches.find(b => b.id === id)?.name || '—';
  return frag(
    pageHeader({ title: 'ATMs & branches', subtitle: 'Where to withdraw cash or get help at a counter.' }),
    card({ title: 'ATMs', body: dataTable({
      id: 'cust-atms', caption: 'ATMs', rows: s.atms, sort: { key: 'location', dir: 'asc' },
      search: { placeholder: 'Search locations', fields: ['location', a => branchName(a.branchId)] },
      filters: [{ key: 'status', label: 'Statuses', options: ATM_STATUSES, test: (r, v) => r.status === v }],
      columns: [
        { key: 'location', label: 'Location', primary: true, sort: true },
        { key: 'branch', label: 'Branch', render: a => branchName(a.branchId) },
        { key: 'maxPerTxn', label: 'Max per withdrawal', align: 'right', render: a => cur(a.maxPerTxn) },
        { key: 'status', label: 'Status', render: a => atmStatusBadge(a.status) }
      ],
      empty: { title: 'No ATMs listed' }
    }) }),
    card({ title: 'Branches', body: dataTable({
      id: 'cust-branches', caption: 'Branches', rows: s.branches, sort: { key: 'name', dir: 'asc' },
      columns: [
        { key: 'name', label: 'Branch', primary: true, sort: true },
        { key: 'address', label: 'Address' },
        { key: 'atms', label: 'ATMs', align: 'right', render: b => String(s.atms.filter(a => a.branchId === b.id).length) }
      ],
      empty: { title: 'No branches listed' }
    }) })
  );
}
