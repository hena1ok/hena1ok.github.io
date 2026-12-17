// Customer loans: list, apply (with a live repayment estimate), detail with the repayment schedule.
import { h } from '../../kit/dom.js';
import { pageHeader, statCards, card, details, emptyState, linkButton } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { createForm, toast } from '../../kit/ui.js';
import { date, dateTime, plural } from '../../kit/format.js';
import { LOAN_PRODUCTS, LOAN_STATUSES, loanSchedule, monthlyPayment, nextPayment, applyLoan, loanRef, findAccount, findUser, fullName, formatAccountNumber, round2 } from '../rules.js';
import { frag, cur, commit, asForm, loanStatusBadge, loanLabel } from './common.js';

const months = n => plural(n, 'month');

export function loansView(ctx) {
  const s = ctx.state, mine = s.loans.filter(l => l.userId === ctx.user.id);
  const active = mine.filter(l => l.status === 'APPROVED');
  const applyBtn = () => linkButton('Apply for a loan', '#/loans/apply', 'primary');
  return frag(
    pageHeader({ title: 'Loans', subtitle: 'Your applications and active loans with their repayment schedules.', actions: [applyBtn()] }),
    statCards([
      { label: 'Active loans', value: String(active.length), tone: active.length ? 'info' : '' },
      { label: 'Approved principal', value: cur(active.reduce((t, l) => t + l.amount, 0)) },
      { label: 'Monthly repayments', value: cur(round2(active.reduce((t, l) => t + monthlyPayment(l.amount, l.rate, l.termMonths), 0))) },
      { label: 'Pending applications', value: String(mine.filter(l => l.status === 'PENDING').length), tone: mine.some(l => l.status === 'PENDING') ? 'warn' : '' }
    ]),
    card({ title: 'Your loans', body: dataTable({
      id: 'cust-loans', caption: 'Your loans', rows: mine, sort: { key: 'appliedAt', dir: 'desc' },
      filters: [{ key: 'status', label: 'Statuses', options: LOAN_STATUSES, test: (r, v) => r.status === v }],
      columns: [
        { key: 'id', label: 'Reference', sort: true, render: l => h('a', { href: `#/loans/${l.id}`, class: 'k-mono' }, loanRef(l.id)) },
        { key: 'type', label: 'Type', primary: true, sort: true, render: l => loanLabel(l.type) },
        { key: 'amount', label: 'Amount', align: 'right', sort: true, render: l => cur(l.amount) },
        { key: 'termMonths', label: 'Term', sort: true, render: l => months(l.termMonths) },
        { key: 'rate', label: 'Rate', align: 'right', render: l => `${l.rate}%` },
        { key: 'monthly', label: 'Monthly', align: 'right', hideSm: true, render: l => cur(monthlyPayment(l.amount, l.rate, l.termMonths)) },
        { key: 'appliedAt', label: 'Applied', sort: true, render: l => date(l.appliedAt) },
        { key: 'status', label: 'Status', render: l => loanStatusBadge(l.status) }
      ],
      empty: { title: 'No loan applications', text: 'Apply for a personal, home, auto, student or business loan.', action: applyBtn() }
    }) })
  );
}

export function loanApplyView(ctx) {
  const s = ctx.state;
  const estimate = h('div', { class: 'bk-estimate', 'aria-live': 'polite' });
  const types = Object.entries(LOAN_PRODUCTS);
  const form = createForm({
    id: 'bk-loan-apply', submitLabel: 'Submit loan application', cancelLabel: 'Cancel', onCancel: () => ctx.go('/loans'),
    fields: [
      { name: 'type', label: 'Loan type', type: 'select', required: true, placeholderOption: 'Choose a loan type', options: types.map(([k, p]) => [k, `${p.label} · ${p.rate}% a year`]), width: 'half' },
      { name: 'termMonths', label: 'Term', type: 'select', required: true, placeholderOption: 'Choose a term', options: [6, 12, 24, 36, 48, 60, 120, 180, 240].map(n => [n, months(n)]), width: 'half',
        hint: 'Available terms depend on the loan type.' },
      { name: 'amount', label: 'Loan amount (ETB)', type: 'money', required: true, min: 1, requiredMessage: 'Loan amount must be positive.' },
      { name: 'purpose', label: 'Loan purpose', type: 'textarea', required: true, maxlength: 300, rows: 3, placeholder: 'What will the loan be used for?', requiredMessage: 'Describe the purpose of the loan.' },
      estimate
    ],
    onSubmit: v => {
      const r = commit(ctx.store, st => applyLoan(st, v, { actor: ctx.user }));
      if (!r.ok) return asForm(r);
      toast(`Loan application submitted successfully! Reference ${r.ref}.`);
      ctx.go(`/loans/${r.loan.id}`);
    }
  });
  const typeSel = form.el.querySelector('select[name=type]'), termSel = form.el.querySelector('select[name=termMonths]');
  const paint = () => {
    const v = form.values(), p = LOAN_PRODUCTS[v.type];
    if (p) [...termSel.options].forEach(o => { if (o.value) { o.hidden = !p.terms.includes(Number(o.value)); o.disabled = o.hidden; } });
    estimate.replaceChildren();
    if (!p) { estimate.append(h('p', { class: 'k-muted' }, 'Choose a loan type, term and amount to see an estimated monthly repayment.')); return; }
    const amt = Number(v.amount), term = Number(v.termMonths);
    const lines = [['Interest rate', `${p.rate}% a year (fixed)`], ['Amount range', `${cur(p.min)} – ${cur(p.max)}`]];
    if (amt > 0 && p.terms.includes(term)) {
      const sch = loanSchedule({ amount: amt, rate: p.rate, termMonths: term, start: Date.now() });
      lines.push(['Estimated monthly repayment', h('b', null, cur(sch.payment))], ['Total interest', cur(sch.totalInterest)], ['Total repaid', cur(sch.totalPaid)]);
    }
    estimate.append(h('h3', null, 'Estimate'), details(lines), h('p', { class: 'k-hint' }, 'The final schedule starts one month after approval.'));
  };
  typeSel.addEventListener('change', () => { if (termSel.selectedOptions[0]?.disabled) termSel.value = ''; });
  form.el.addEventListener('input', paint);
  form.el.addEventListener('change', paint);
  paint();
  const hasAccount = s.accounts.some(a => a.userId === ctx.user.id && a.status === 'ACTIVE');
  return frag(
    pageHeader({ title: 'Apply for a loan', subtitle: 'Applications are reviewed by the bank. Approved loans are paid into one of your accounts.', crumbs: [{ label: 'Loans', href: '#/loans' }, { label: 'Apply' }] }),
    hasAccount ? null : h('div', { class: 'k-callout warn', role: 'note' }, 'You need an active account to receive a loan. Contact your branch first.'),
    h('div', { class: 'bk-narrow' }, card({ title: 'Application', body: form.el }))
  );
}

/** Loan facts + schedule; used by the customer and the admin loan pages. */
export function loanBody(s, loan, { staff = false } = {}) {
  const p = LOAN_PRODUCTS[loan.type], user = findUser(s, loan.userId);
  const start = loan.decidedAt && loan.status !== 'REJECTED' ? loan.decidedAt : Date.now();
  const sch = loanSchedule({ amount: loan.amount, rate: loan.rate, termMonths: loan.termMonths, start });
  const next = nextPayment(loan);
  const acc = loan.disburseAccountId ? findAccount(s, loan.disburseAccountId) : null;
  const decider = loan.decidedBy ? findUser(s, loan.decidedBy) : null;
  const facts = card({ title: 'Loan details', body: details([
    staff ? ['Applicant', fullName(user)] : null,
    ['Reference', h('span', { class: 'k-mono' }, loanRef(loan.id))],
    ['Type', p?.label],
    ['Status', loanStatusBadge(loan.status)],
    ['Amount', cur(loan.amount)],
    ['Interest rate', `${loan.rate}% a year`],
    ['Term', months(loan.termMonths)],
    ['Monthly repayment', cur(sch.payment)],
    ['Purpose', loan.purpose],
    ['Applied', dateTime(loan.appliedAt)],
    loan.decidedAt ? ['Decided', `${dateTime(loan.decidedAt)}${decider ? ` by ${fullName(decider)}` : ''}`] : null,
    acc ? ['Paid into', `${acc.name} · ${formatAccountNumber(acc.number)}`] : null,
    loan.note ? ['Decision note', loan.note] : null,
    next ? ['Next payment', `${cur(next.payment)} on ${date(next.date)}`] : null
  ]) });
  if (loan.status === 'REJECTED') return h('div', { class: 'k-grid side' }, facts, card({ title: 'Decision', body: h('p', null, loan.note || 'This application was not approved.') }));
  const schedule = card({
    title: loan.status === 'PENDING' ? 'Estimated repayment schedule' : 'Repayment schedule',
    subtitle: loan.status === 'PENDING' ? 'Calculated as if approved today. Final dates are set on approval.' : `Total interest ${cur(sch.totalInterest)} · total repaid ${cur(sch.totalPaid)}`,
    body: dataTable({
      id: `loan-sched-${loan.id}`, caption: 'Repayment schedule', rows: sch.rows, pageSize: 12,
      columns: [
        { key: 'n', label: 'No.', render: r => String(r.n) },
        { key: 'date', label: 'Due date', primary: true, render: r => date(r.date) },
        { key: 'payment', label: 'Payment', align: 'right', render: r => cur(r.payment) },
        { key: 'principal', label: 'Principal', align: 'right', render: r => cur(r.principal) },
        { key: 'interest', label: 'Interest', align: 'right', render: r => cur(r.interest) },
        { key: 'balance', label: 'Remaining', align: 'right', render: r => cur(r.balance) }
      ]
    })
  });
  return h('div', null, h('div', { class: 'k-grid two bk-gap' }, facts,
    card({ title: 'Summary', body: details([['Principal', cur(loan.amount)], ['Total interest', cur(sch.totalInterest)], ['Total repaid', cur(sch.totalPaid)], ['Payments', String(sch.rows.length)], ['Last payment', date(sch.rows.at(-1).date)]]) })), schedule);
}

export function loanDetailView(ctx) {
  const loan = ctx.state.loans.find(l => l.id === Number(ctx.params.id));
  if (!loan || loan.userId !== ctx.user.id) return frag(pageHeader({ title: 'Loan not found', crumbs: [{ label: 'Loans', href: '#/loans' }, { label: 'Not found' }] }),
    emptyState({ title: 'Loan not found', text: 'The link may be wrong.', action: linkButton('Back to loans', '#/loans', 'primary') }));
  return frag(pageHeader({ title: `${loanLabel(loan.type)} ${loanRef(loan.id)}`, subtitle: `${cur(loan.amount)} over ${months(loan.termMonths)}`, crumbs: [{ label: 'Loans', href: '#/loans' }, { label: loanRef(loan.id) }] }),
    loan.status === 'PENDING' ? h('div', { class: 'k-callout', role: 'note' }, 'This application is waiting for review. You will see the decision here.') : null,
    loanBody(ctx.state, loan));
}
