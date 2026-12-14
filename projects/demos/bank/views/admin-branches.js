// Admin: branches (create, edit, delete when nothing is attached).
import { pageHeader, statCards, card, button } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { formDialog, confirmDialog, toast } from '../../kit/ui.js';
import { date } from '../../kit/format.js';
import { saveBranch, deleteBranch, round2 } from '../rules.js';
import { frag, cur, commit, asForm } from './common.js';

async function branchForm(ctx, b) {
  const v = await formDialog({
    title: b ? `Edit branch: ${b.name}` : 'Add branch', submitLabel: b ? 'Save branch' : 'Add branch',
    fields: [
      { name: 'name', label: 'Name', required: true, value: b?.name, maxlength: 100, requiredMessage: 'Branch name is required.' },
      { name: 'address', label: 'Address', type: 'textarea', rows: 2, required: true, value: b?.address, maxlength: 255, requiredMessage: 'Branch address is required.' }
    ],
    onSubmit: x => asForm(commit(ctx.store, st => saveBranch(st, b?.id || null, x, { actor: ctx.user })))
  });
  if (v) toast(b ? 'Branch updated.' : 'Branch added.');
}

async function removeBranch(ctx, b) {
  const check = deleteBranch(structuredClone(ctx.state), b.id, { actor: ctx.user });
  if (!check.ok) return toast(check.error, 'error');
  const ok = await confirmDialog({ title: 'Delete this branch?', message: `${b.name} will be removed. This cannot be undone.`, confirmLabel: 'Delete branch', danger: true });
  if (!ok) return;
  const r = commit(ctx.store, st => deleteBranch(st, b.id, { actor: ctx.user }));
  r.ok ? toast('Branch deleted.') : toast(r.error, 'error');
}

export function adminBranchesView(ctx) {
  const s = ctx.state;
  const accs = b => s.accounts.filter(a => a.branchId === b.id && a.status !== 'CLOSED');
  const add = () => button('Add branch', () => branchForm(ctx), 'primary');
  return frag(
    pageHeader({ title: 'Branches', subtitle: 'A branch can be deleted once it has no open accounts, ATMs or staff.', actions: [add()] }),
    statCards([
      { label: 'Branches', value: String(s.branches.length), tone: 'info' },
      { label: 'Staff', value: String(s.users.filter(u => u.role !== 'CUSTOMER' && u.branchId).length) },
      { label: 'ATMs', value: String(s.atms.length) }
    ]),
    card({ body: dataTable({
      id: 'admin-branches', caption: 'Branches', rows: s.branches, pageSize: 10, sort: { key: 'name', dir: 'asc' },
      search: { placeholder: 'Search branches', fields: ['name', 'address'] },
      columns: [
        { key: 'name', label: 'Name', primary: true, sort: true },
        { key: 'address', label: 'Address' },
        { key: 'accounts', label: 'Open accounts', align: 'right', sort: b => accs(b).length, render: b => String(accs(b).length) },
        { key: 'deposits', label: 'Deposits', align: 'right', sort: b => accs(b).reduce((t, a) => t + a.balance, 0), render: b => cur(round2(accs(b).reduce((t, a) => t + a.balance, 0))) },
        { key: 'atms', label: 'ATMs', align: 'right', hideSm: true, render: b => String(s.atms.filter(a => a.branchId === b.id).length) },
        { key: 'openedAt', label: 'Opened', hideSm: true, sort: true, render: b => date(b.openedAt) }
      ],
      actions: b => [button('Edit', () => branchForm(ctx, b), 'ghost', { size: 'xs', aria: `Edit ${b.name}` }), button('Delete', () => removeBranch(ctx, b), 'danger', { size: 'xs', aria: `Delete ${b.name}` })],
      empty: { title: 'No branches found.', text: 'Add the first branch.', action: add() }
    }) })
  );
}
