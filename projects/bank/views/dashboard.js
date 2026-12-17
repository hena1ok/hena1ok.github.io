// Customer dashboard and administrator dashboard (the teller dashboard lives in teller.js).
import { h } from '../../kit/dom.js';
import { pageHeader, statCards, card, emptyState, linkButton } from '../../kit/shell.js';
import { relative, label, date } from '../../kit/format.js';
import { customerSummary, adminSummary, accountsOf, findUser, fullName, formatAccountNumber, loanRef, nextPayment, DAILY_TRANSFER_LIMIT, round2, AUDIT_ACTIONS, ROLE_LABELS } from '../rules.js';
import { frag, cur, recentList, accountStatusBadge, loanStatusBadge, loanLabel, atmStatusBadge } from './common.js';

export function customerDashboard(ctx) {
  const s = ctx.state, me = ctx.user, sum = customerSummary(s, me.id);
  const ids = new Set(accountsOf(s, me.id).map(a => a.id));
  const recent = s.transactions.filter(t => ids.has(t.accountId)).sort((a, b) => b.at - a.at || b.id - a.id).slice(0, 8);
  const next = sum.activeLoans.map(l => ({ l, p: nextPayment(l) })).filter(x => x.p).sort((a, b) => a.p.date - b.p.date)[0];
  const frozen = sum.accounts.filter(a => a.status === 'FROZEN');
  return frag(
    pageHeader({ title: `Welcome, ${me.firstName}!`, subtitle: 'Manage your finances effortlessly.', actions: [linkButton('Move money', '#/transfer', 'primary'), linkButton('Statements', '#/statements')] }),
    frozen.length ? h('div', { class: 'k-callout warn', role: 'note' }, `${frozen.length === 1 ? 'One of your accounts is' : `${frozen.length} of your accounts are`} frozen. Contact your branch for help.`) : null,
    statCards([
      { label: 'Total balance', value: cur(sum.total), hint: `${sum.accounts.length} open account${sum.accounts.length === 1 ? '' : 's'}`, tone: 'ok' },
      { label: 'Money in this month', value: cur(sum.monthIn), hint: 'Excludes moves between your accounts' },
      { label: 'Money out this month', value: cur(sum.monthOut), hint: 'Excludes moves between your accounts' },
      { label: 'Transfer limit left today', value: cur(round2(Math.max(0, DAILY_TRANSFER_LIMIT - sum.transferredToday))), tone: 'info' }
    ]),
    h('div', { class: 'k-grid side' },
      h('div', { class: 'bk-stack' },
        card({ title: 'Accounts', actions: linkButton('All accounts', '#/accounts', 'ghost', 'sm'), body: sum.accounts.length
          ? h('ul', { class: 'bk-acct-tiles' }, sum.accounts.map(a => h('li', null, h('a', { href: `#/accounts/${a.id}`, class: 'bk-acct-tile' },
            h('span', { class: 'bk-acct-name' }, a.name, ' ', a.status !== 'ACTIVE' ? accountStatusBadge(a.status) : null),
            h('span', { class: 'k-mono bk-acct-no' }, `${label(a.type)} · ${formatAccountNumber(a.number)}`),
            h('span', { class: 'bk-acct-bal' }, cur(a.balance))))))
          : emptyState({ title: 'No accounts yet', text: 'Visit a branch to open an account.' }) }),
        card({ title: 'Recent transactions', actions: linkButton('Statements', '#/statements', 'ghost', 'sm'), body: recentList(s, recent, e => `#/accounts/${e.accountId}`) })),
      h('div', { class: 'bk-stack' },
        card({ title: 'Quick actions', body: h('div', { class: 'bk-quick' },
          [['⇄', 'Transfer money', '#/transfer'], ['≣', 'Download a statement', '#/statements'], ['◔', 'Apply for a loan', '#/loans/apply'], ['⌖', 'Find an ATM', '#/locations']]
            .map(([icon, text, href]) => linkButton([h('span', { 'aria-hidden': 'true' }, icon), text], href))) }),
        card({ title: 'Loans', actions: linkButton('All loans', '#/loans', 'ghost', 'sm'), body: h('div', null,
          next ? h('p', null, 'Next repayment: ', h('b', null, cur(next.p.payment)), ` on ${date(next.p.date)} (${loanLabel(next.l.type)}).`) : h('p', { class: 'k-muted' }, 'No repayments due.'),
          sum.pendingLoans.length ? h('ul', { class: 'bk-plain' }, sum.pendingLoans.map(l => h('li', null, h('a', { href: `#/loans/${l.id}` }, `${loanLabel(l.type)} ${loanRef(l.id)}`), ' ', loanStatusBadge(l.status), h('small', null, `${cur(l.amount)} · applied ${relative(l.appliedAt)}`)))) : null) })))
  );
}

export function adminDashboard(ctx) {
  const s = ctx.state, sum = adminSummary(s);
  const recent = s.audit.slice().sort((a, b) => b.at - a.at).slice(0, 8);
  const pending = sum.pendingLoans.slice().sort((a, b) => a.appliedAt - b.appliedAt);
  return frag(
    pageHeader({ title: `Welcome, ${ctx.user.firstName}!`, subtitle: 'Here’s an overview of recent activity and the things that need attention.', actions: [linkButton('Loan approvals', '#/admin/loans', 'primary'), linkButton('Open an account', '#/admin/accounts')] }),
    statCards([
      { label: 'Active customers', value: String(sum.customers), hint: sum.inactiveUsers ? `${sum.inactiveUsers} deactivated user${sum.inactiveUsers === 1 ? '' : 's'}` : 'No deactivated users', tone: 'info' },
      { label: 'Total deposits', value: cur(sum.deposits), hint: `${sum.openAccounts} open accounts`, tone: 'ok' },
      { label: 'Pending loans', value: String(pending.length), hint: pending.length ? `${cur(pending.reduce((t, l) => t + l.amount, 0))} requested` : 'Queue is clear', tone: pending.length ? 'warn' : '' },
      { label: 'Frozen accounts', value: String(sum.frozen.length), tone: sum.frozen.length ? 'bad' : '' }
    ]),
    h('div', { class: 'k-grid side' },
      card({ title: 'Recent activity', subtitle: 'Admin and teller actions', actions: linkButton('Audit log', '#/admin/audit', 'ghost', 'sm'), body: recent.length
        ? h('ul', { class: 'bk-recent' }, recent.map(e => { const u = findUser(s, e.actorId); return h('li', null,
          h('span', { class: 'bk-recent-main' }, h('b', null, AUDIT_ACTIONS[e.action] || e.action), h('small', null, e.summary), h('small', null, `${fullName(u)} (${ROLE_LABELS[e.actorRole]}) · ${relative(e.at)}`))); }))
        : h('p', { class: 'k-muted' }, 'No activity yet.') }),
      h('div', { class: 'bk-stack' },
        card({ title: 'Needs attention', body: h('div', { class: 'bk-attn' },
          h('h3', null, 'Loan applications waiting'),
          pending.length ? h('ul', { class: 'bk-plain' }, pending.slice(0, 5).map(l => h('li', null, h('a', { href: `#/admin/loans/${l.id}` }, `${loanRef(l.id)} · ${fullName(findUser(s, l.userId))}`), h('small', null, `${loanLabel(l.type)} · ${cur(l.amount)} · ${relative(l.appliedAt)}`)))) : h('p', { class: 'k-muted' }, 'None.'),
          h('h3', null, 'Frozen accounts'),
          sum.frozen.length ? h('ul', { class: 'bk-plain' }, sum.frozen.map(a => h('li', null, h('a', { href: `#/admin/accounts/${a.id}` }, `${a.name} · ${formatAccountNumber(a.number)}`), h('small', null, `${fullName(findUser(s, a.userId))} · ${cur(a.balance)}`)))) : h('p', { class: 'k-muted' }, 'None.'),
          h('h3', null, 'ATMs not in service'),
          sum.atmsDown.length ? h('ul', { class: 'bk-plain' }, sum.atmsDown.map(a => h('li', null, h('a', { href: '#/admin/atms' }, a.location), ' ', atmStatusBadge(a.status)))) : h('p', { class: 'k-muted' }, 'All ATMs online.')) }),
        card({ title: 'Deposits by branch', body: h('ul', { class: 'bk-plain' }, sum.byBranch.map(b => h('li', null, h('b', null, b.branch.name), h('small', null, `${b.accounts} accounts · ${cur(b.deposits)}`)))) })))
  );
}

