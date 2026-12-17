// Admin: ATMs (create, edit, delete, status).
import { h } from '../../kit/dom.js';
import { pageHeader, statCards, card, button } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { formDialog, confirmDialog, toast } from '../../kit/ui.js';
import { relative } from '../../kit/format.js';
import { saveAtm, deleteAtm, ATM_STATUSES, round2 } from '../rules.js';
import { frag, cur, commit, asForm, atmStatusBadge } from './common.js';

async function atmForm(ctx, atm) {
  const s = ctx.state;
  const v = await formDialog({
    title: atm ? `Edit ATM: ${atm.location}` : 'Add ATM', submitLabel: 'Save ATM',
    fields: [
      { name: 'location', label: 'Location', required: true, value: atm?.location, maxlength: 80, requiredMessage: 'Location is required.' },
      { name: 'branchId', label: 'Branch', type: 'select', required: true, value: atm?.branchId, options: s.branches.map(b => [b.id, b.name]), width: 'half' },
      { name: 'status', label: 'Status', type: 'select', required: true, value: atm?.status || 'ONLINE', options: ATM_STATUSES, width: 'half' },
      { name: 'cashAvailable', label: 'Cash available (ETB)', type: 'money', required: true, min: 0, value: atm?.cashAvailable, requiredMessage: 'Cash available is required.' },
      { name: 'maxPerTxn', label: 'Max withdrawal per transaction', type: 'money', required: true, min: 0, value: atm?.maxPerTxn ?? 6000, width: 'half', requiredMessage: 'Max withdrawal per transaction is required.' },
      { name: 'dailyLimit', label: 'Daily withdrawal limit', type: 'money', required: true, min: 0, value: atm?.dailyLimit ?? 20000, width: 'half', requiredMessage: 'Daily withdrawal limit is required.' }
    ],
    onSubmit: x => asForm(commit(ctx.store, st => saveAtm(st, atm?.id || null, x, { actor: ctx.user })))
  });
  if (v) toast(atm ? 'ATM updated successfully!' : 'ATM added successfully!');
}

async function removeAtm(ctx, atm) {
  const ok = await confirmDialog({ title: 'Delete this ATM?', message: `${atm.location} will be removed from the ATM list. This cannot be undone.`, confirmLabel: 'Delete ATM', danger: true });
  if (!ok) return;
  const r = commit(ctx.store, st => deleteAtm(st, atm.id, { actor: ctx.user }));
  r.ok ? toast('ATM deleted successfully!') : toast(r.error, 'error');
}

export function adminAtmsView(ctx) {
  const s = ctx.state;
  const branchName = id => s.branches.find(b => b.id === id)?.name || '—';
  const add = () => button('Add ATM', () => atmForm(ctx), 'primary');
  return frag(
    pageHeader({ title: 'ATMs', subtitle: 'Locations, cash and withdrawal limits.', actions: [add()] }),
    statCards([
      { label: 'ATMs', value: String(s.atms.length), tone: 'info' },
      { label: 'Online', value: String(s.atms.filter(a => a.status === 'ONLINE').length), tone: 'ok' },
      { label: 'Not in service', value: String(s.atms.filter(a => a.status !== 'ONLINE').length), tone: s.atms.some(a => a.status !== 'ONLINE') ? 'warn' : '' },
      { label: 'Cash loaded', value: cur(round2(s.atms.reduce((t, a) => t + a.cashAvailable, 0))) }
    ]),
    card({ body: dataTable({
      id: 'admin-atms', caption: 'ATMs', rows: s.atms, pageSize: 10, sort: { key: 'location', dir: 'asc' },
      search: { placeholder: 'Search locations', fields: ['location', a => branchName(a.branchId)] },
      filters: [
        { key: 'status', label: 'Statuses', options: ATM_STATUSES, test: (a, v) => a.status === v },
        { key: 'branch', label: 'Branches', options: s.branches.map(b => [b.id, b.name]), test: (a, v) => String(a.branchId) === v }
      ],
      columns: [
        { key: 'location', label: 'Location', primary: true, sort: true },
        { key: 'branch', label: 'Branch', sort: a => branchName(a.branchId), render: a => branchName(a.branchId) },
        { key: 'status', label: 'Status', sort: true, render: a => atmStatusBadge(a.status) },
        { key: 'cashAvailable', label: 'Cash available', align: 'right', sort: true, render: a => cur(a.cashAvailable) },
        { key: 'maxPerTxn', label: 'Max per withdrawal', align: 'right', hideSm: true, render: a => cur(a.maxPerTxn) },
        { key: 'dailyLimit', label: 'Daily limit', align: 'right', hideSm: true, render: a => cur(a.dailyLimit) },
        { key: 'updatedAt', label: 'Updated', sort: true, hideSm: true, render: a => relative(a.updatedAt) }
      ],
      actions: a => [button('Edit', () => atmForm(ctx, a), 'ghost', { size: 'xs', aria: `Edit ${a.location}` }), button('Delete', () => removeAtm(ctx, a), 'danger', { size: 'xs', aria: `Delete ${a.location}` })],
      empty: { title: 'No ATMs', text: 'Add the first ATM location.', action: add() }
    }) }),
    h('p', { class: 'k-hint' }, 'Customers see ATM locations and status under ATMs & branches.')
  );
}
