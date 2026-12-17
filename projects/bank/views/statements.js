// Monthly statements: pick an account and month, view, download CSV, print.
import { h } from '../../kit/dom.js';
import { pageHeader, card, emptyState, linkButton, button } from '../../kit/shell.js';
import { createForm, toast } from '../../kit/ui.js';
import { date, csv, isoDay, label } from '../../kit/format.js';
import { accountsOf, computeStatement, statementMonths, statementCsvRows, monthLabel, findAccount, findUser, fullName, formatAccountNumber } from '../rules.js';
import { frag, cur, downloadText, printElement } from './common.js';

export function statementsView(ctx) {
  const s = ctx.state, me = ctx.user;
  const accs = accountsOf(s, me.id);
  const head = pageHeader({ title: 'Statements', subtitle: 'Monthly statements with opening and closing balances. Download as CSV or print.',
    crumbs: ctx.params.id ? [{ label: 'Statements', href: '#/statements' }, { label: monthLabel(ctx.params.month) || 'Statement' }] : null });
  if (!accs.length) return frag(head, emptyState({ title: 'No accounts yet', text: 'Statements appear once you hold an account.' }));

  const selected = ctx.params.id ? findAccount(s, ctx.params.id) : null;
  const account = selected && selected.userId === me.id ? selected : null;
  const current = account || accs[0];
  const months = statementMonths(current);

  const form = createForm({
    id: 'bk-stmt-pick', inline: true, submitLabel: 'View statement',
    fields: [
      { name: 'account', label: 'Account', type: 'select', required: true, width: 'half', value: current.id, options: accs.map(a => [a.id, `${a.name} · ${formatAccountNumber(a.number)}`]) },
      { name: 'month', label: 'Month', type: 'select', required: true, width: 'half', value: ctx.params.month || months[0]?.[0], options: months }
    ],
    onSubmit: v => {
      const a = findAccount(s, v.account);
      const allowed = statementMonths(a).map(m => m[0]);
      if (!allowed.includes(v.month)) return { errors: { month: `No statement for that month. ${a.name} was opened on ${date(a.openedAt)}.` } };
      ctx.go(`/statements/${a.id}/${v.month}`);
    }
  });
  // Keep the month list in step with the chosen account.
  const accSel = form.el.querySelector('select[name=account]'), monthSel = form.el.querySelector('select[name=month]');
  accSel.addEventListener('change', () => {
    const a = findAccount(s, accSel.value), keep = monthSel.value;
    monthSel.replaceChildren(...statementMonths(a).map(([v, l]) => h('option', { value: v, selected: v === keep }, l)));
  });

  const pick = card({ title: 'Choose a statement', body: form.el });
  if (!ctx.params.id) return frag(head, pick, h('p', { class: 'k-muted' }, 'Pick an account and a month, then choose View statement.'));
  if (!account) return frag(head, pick, emptyState({ title: 'Statement not available', text: 'That account is not one of yours.', action: linkButton('Back to statements', '#/statements', 'primary') }));
  const st = computeStatement(s, account.id, ctx.params.month);
  if (!st.ok || !months.some(m => m[0] === ctx.params.month)) return frag(head, pick, emptyState({ title: 'Statement not available', text: 'There is no statement for that month.', action: linkButton('Back to statements', '#/statements', 'primary') }));

  const doc = statementDoc(s, st);
  const fileBase = `statement-${account.number}-${ctx.params.month}`;
  const actions = h('div', { class: 'bk-doc-actions' },
    button('Download CSV', () => { downloadText(`${fileBase}.csv`, csv(statementCsvRows(st, isoDay))); toast('Statement downloaded as CSV.'); }, 'primary'),
    button('Print', () => printElement(doc)));
  return frag(head, pick, card({ title: `${account.name} · ${monthLabel(st.month)}`, actions, body: doc }));
}

function statementDoc(s, st) {
  const a = st.account, owner = findUser(s, a.userId), branch = s.branches.find(b => b.id === a.branchId);
  const lastDay = st.end - 1;
  const sumItem = (k, v, extra) => h('div', { class: 'bk-sum' }, h('dt', null, k), h('dd', null, v), extra ? h('small', null, extra) : null);
  return h('article', { class: 'bk-statement', 'aria-label': `Statement for ${monthLabel(st.month)}` },
    h('header', { class: 'bk-stmt-head' },
      h('div', { class: 'bk-receipt-head' }, h('span', { class: 'bk-mark', 'aria-hidden': 'true' }, 'OB'), h('div', null, h('b', null, 'OBMS Online Banking'), h('small', null, branch ? `${branch.name}, ${branch.address}` : ''))),
      h('div', { class: 'bk-stmt-title' }, h('b', null, 'Account statement'), h('small', null, `${date(st.start)} to ${date(lastDay)}`))),
    h('div', { class: 'bk-stmt-parties' },
      h('div', null, h('small', null, 'Account holder'), h('b', null, fullName(owner)), h('span', null, owner.address || '')),
      h('div', null, h('small', null, 'Account'), h('b', null, `${a.name} (${label(a.type)})`), h('span', { class: 'k-mono' }, formatAccountNumber(a.number)))),
    h('dl', { class: 'bk-sums' },
      sumItem('Opening balance', cur(st.opening), date(st.start)),
      sumItem('Total credits', cur(st.credits), `${st.creditCount} item${st.creditCount === 1 ? '' : 's'}`),
      sumItem('Total debits', cur(st.debits), `${st.debitCount} item${st.debitCount === 1 ? '' : 's'}`),
      sumItem('Closing balance', cur(st.closing), date(Math.min(lastDay, Date.now())))),
    h('div', { class: 'bk-scroll' }, h('table', { class: 'bk-stmt-table' },
      h('caption', { class: 'sr-only' }, `Statement lines for ${monthLabel(st.month)}`),
      h('thead', null, h('tr', null, ['Date', 'Reference', 'Description', 'Debit', 'Credit', 'Balance'].map((t, i) => h('th', { scope: 'col', class: i > 2 ? 'num' : null }, t)))),
      h('tbody', null,
        h('tr', { class: 'bk-stmt-edge' }, h('td', null, date(st.start)), h('td'), h('td', null, 'Opening balance'), h('td'), h('td'), h('td', { class: 'num' }, cur(st.opening))),
        st.lines.length ? st.lines.map(l => h('tr', null,
          h('td', null, date(l.at)), h('td', { class: 'k-mono' }, l.ref), h('td', null, l.description),
          h('td', { class: 'num' }, l.debit ? cur(l.debit) : ''), h('td', { class: 'num' }, l.credit ? cur(l.credit) : ''), h('td', { class: 'num' }, cur(l.balance))))
          : h('tr', null, h('td', { colspan: '6', class: 'bk-stmt-none' }, 'No transactions in this period.')),
        h('tr', { class: 'bk-stmt-edge' }, h('td', null, date(Math.min(lastDay, Date.now()))), h('td'), h('td', null, 'Closing balance'),
          h('td', { class: 'num' }, cur(st.debits)), h('td', { class: 'num' }, cur(st.credits)), h('td', { class: 'num' }, cur(st.closing)))))),
    h('p', { class: 'bk-stmt-foot' }, `Generated ${date(Date.now())} from fictional sample data. Amounts in Ethiopian birr (ETB).`));
}
