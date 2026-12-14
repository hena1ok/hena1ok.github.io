// Admin: loan approval queue and loan detail with approve (disburse) / reject.
import { h } from '../../kit/dom.js';
import { pageHeader, statCards, card, emptyState, linkButton, button } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { formDialog, toast } from '../../kit/ui.js';
import { date, relative, plural } from '../../kit/format.js';
import { approveLoan, rejectLoan, accountsOf, findUser, fullName, formatAccountNumber, loanRef, monthlyPayment, LOAN_PRODUCTS, LOAN_STATUSES } from '../rules.js';
import { frag, cur, commit, asForm, loanStatusBadge, loanLabel } from './common.js';
import { loanBody } from './loans.js';

export async function approveFlow(ctx, loan) {
  const s = ctx.state, user = findUser(s, loan.userId);
  const accs = accountsOf(s, loan.userId).filter(a => a.status === 'ACTIVE');
  if (!accs.length) return toast(`${fullName(user)} has no active account to receive the loan. Open or unfreeze one first.`, 'error');
  const v = await formDialog({
    title: `Approve ${loanRef(loan.id)}`, submitLabel: `Approve and disburse ${cur(loan.amount)}`,
    intro: h('p', { class: 'k-muted' }, `${fullName(user)} · ${loanLabel(loan.type)} · ${cur(loan.amount)} over ${plural(loan.termMonths, 'month')} at ${loan.rate}% (${cur(monthlyPayment(loan.amount, loan.rate, loan.termMonths))} a month). The amount is credited to the chosen account immediately.`),
    fields: [
      { name: 'accountId', label: 'Disburse to account', type: 'select', required: true, options: accs.map(a => [a.id, `${a.name} · ${formatAccountNumber(a.number)} · ${cur(a.balance)}`]) },
      { name: 'note', label: 'Note', type: 'textarea', rows: 2, maxlength: 300, placeholder: 'Optional note for the record' }
    ],
    onSubmit: x => asForm(commit(ctx.store, st => approveLoan(st, loan.id, x, { actor: ctx.user })))
  });
  if (v) toast(`${loanRef(loan.id)} approved. ${cur(loan.amount)} disbursed to ${fullName(user)}.`);
}

export async function rejectFlow(ctx, loan) {
  const user = findUser(ctx.state, loan.userId);
  const v = await formDialog({
    title: `Reject ${loanRef(loan.id)}`, submitLabel: 'Reject application', size: 'sm',
    intro: h('p', { class: 'k-muted' }, `${fullName(user)} · ${loanLabel(loan.type)} · ${cur(loan.amount)}. The applicant sees this note.`),
    fields: [{ name: 'note', label: 'Reason', type: 'textarea', required: true, rows: 3, maxlength: 300, requiredMessage: 'Add a note explaining why the application was rejected.' }],
    onSubmit: x => asForm(commit(ctx.store, st => rejectLoan(st, loan.id, x, { actor: ctx.user })))
  });
  if (v) toast(`${loanRef(loan.id)} rejected.`, 'info');
}

const loanColumns = s => [
  { key: 'id', label: 'Reference', sort: true, render: l => h('a', { href: `#/admin/loans/${l.id}`, class: 'k-mono' }, loanRef(l.id)) },
  { key: 'applicant', label: 'Applicant', primary: true, sort: l => fullName(findUser(s, l.userId)), render: l => fullName(findUser(s, l.userId)) },
  { key: 'type', label: 'Type', sort: true, render: l => loanLabel(l.type) },
  { key: 'amount', label: 'Amount', align: 'right', sort: true, render: l => cur(l.amount) },
  { key: 'termMonths', label: 'Term', sort: true, hideSm: true, render: l => plural(l.termMonths, 'month') },
  { key: 'appliedAt', label: 'Applied', sort: true, render: l => date(l.appliedAt) },
  { key: 'status', label: 'Status', render: l => loanStatusBadge(l.status) }
];

export function adminLoansView(ctx) {
  const s = ctx.state;
  const pending = s.loans.filter(l => l.status === 'PENDING');
  const by = st => s.loans.filter(l => l.status === st);
  return frag(
    pageHeader({ title: 'Loan approvals', subtitle: 'Review applications. Approving disburses the loan to an account the applicant holds.' }),
    statCards([
      { label: 'Pending', value: String(pending.length), hint: cur(pending.reduce((t, l) => t + l.amount, 0)), tone: pending.length ? 'warn' : '' },
      { label: 'Approved', value: String(by('APPROVED').length), hint: cur(by('APPROVED').reduce((t, l) => t + l.amount, 0)), tone: 'ok' },
      { label: 'Rejected', value: String(by('REJECTED').length), tone: 'bad' },
      { label: 'Completed', value: String(by('COMPLETED').length), tone: 'info' }
    ]),
    card({ title: 'Waiting for a decision', subtitle: 'Oldest first', body: dataTable({
      id: 'admin-loans-pending', caption: 'Pending loan applications', rows: pending, pageSize: 8, sort: { key: 'appliedAt', dir: 'asc' },
      columns: loanColumns(s).filter(c => c.key !== 'status').map(c => c.key === 'appliedAt' ? { ...c, render: l => relative(l.appliedAt) } : c),
      actions: l => [button('Approve', () => approveFlow(ctx, l), 'primary', { size: 'xs', aria: `Approve ${loanRef(l.id)}` }), button('Reject', () => rejectFlow(ctx, l), 'danger', { size: 'xs', aria: `Reject ${loanRef(l.id)}` })],
      empty: { title: 'No applications waiting', text: 'New applications from customers appear here.' }
    }) }),
    card({ title: 'All applications', body: dataTable({
      id: 'admin-loans-all', caption: 'All loan applications', rows: s.loans, pageSize: 10, sort: { key: 'appliedAt', dir: 'desc' },
      search: { placeholder: 'Search applicant or reference', fields: [l => fullName(findUser(s, l.userId)), l => loanRef(l.id), 'purpose'] },
      filters: [
        { key: 'status', label: 'Statuses', options: LOAN_STATUSES, test: (l, v) => l.status === v },
        { key: 'type', label: 'Types', options: Object.entries(LOAN_PRODUCTS).map(([k, p]) => [k, p.label]), test: (l, v) => l.type === v }
      ],
      columns: loanColumns(s),
      empty: { title: 'No loan applications yet' }
    }) })
  );
}

export function adminLoanDetailView(ctx) {
  const loan = ctx.state.loans.find(l => l.id === Number(ctx.params.id));
  const crumbs = [{ label: 'Loan approvals', href: '#/admin/loans' }, { label: loan ? loanRef(loan.id) : 'Not found' }];
  if (!loan) return frag(pageHeader({ title: 'Loan not found', crumbs }), emptyState({ title: 'Loan not found', action: linkButton('Back to loan approvals', '#/admin/loans', 'primary') }));
  const actions = loan.status === 'PENDING' ? [button('Approve', () => approveFlow(ctx, loan), 'primary'), button('Reject', () => rejectFlow(ctx, loan), 'danger')] : [];
  return frag(pageHeader({ title: `${loanLabel(loan.type)} ${loanRef(loan.id)}`, subtitle: `${fullName(findUser(ctx.state, loan.userId))} · ${cur(loan.amount)}`, crumbs, actions }),
    loanBody(ctx.state, loan, { staff: true }));
}
