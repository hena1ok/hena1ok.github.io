// Customer "Move money": transfers between own accounts or to another customer's account by number.
import { h } from '../../kit/dom.js';
import { pageHeader, card, details, emptyState, linkButton, badge } from '../../kit/shell.js';
import { createForm, confirmDialog, toast } from '../../kit/ui.js';
import { pct } from '../../kit/format.js';
import { accountsOf, validateTransfer, postTransfer, lookupBeneficiary, transferredToday, normalizeNumber, formatAccountNumber, findAccount, DAILY_TRANSFER_LIMIT, round2 } from '../rules.js';
import { frag, cur, commit, recentList, showReceipt } from './common.js';

const queryParam = name => new URLSearchParams(location.hash.split('?')[1] || '').get(name);

export function transferView(ctx) {
  const s = ctx.state, me = ctx.user;
  const mine = accountsOf(s, me.id).filter(a => a.status === 'ACTIVE');
  const head = pageHeader({ title: 'Move money', subtitle: 'Transfer between your accounts or to another customer. Cash deposits and withdrawals are handled by a teller at any branch.' });
  if (!mine.length) return frag(head, emptyState({ title: 'No active accounts', text: 'You need an active account to move money. Contact your branch.', action: linkButton('View accounts', '#/accounts', 'primary') }));

  const used = transferredToday(s, me.id);
  const left = round2(Math.max(0, DAILY_TRANSFER_LIMIT - used));
  const acctOpt = a => [a.id, `${a.name} · ${formatAccountNumber(a.number)} · ${cur(a.balance)}`];
  const preFrom = mine.some(a => String(a.id) === queryParam('from')) ? queryParam('from') : String(mine[0].id);

  const preview = h('div', { class: 'bk-lookup', 'aria-live': 'polite' });
  const fields = [
    { name: 'from', label: 'From account', type: 'select', required: true, options: mine.map(acctOpt), value: preFrom },
    { name: 'mode', label: 'Send to', type: 'select', required: true, options: [['own', 'One of my accounts'], ['other', 'Another customer']], value: mine.length > 1 ? 'own' : 'other' },
    { name: 'toOwn', label: 'To account', type: 'select', required: true, placeholderOption: 'Choose an account', options: mine.map(acctOpt), showIf: v => v.mode === 'own' },
    { name: 'toNumber', label: 'Recipient account number', required: true, inputmode: 'numeric', maxlength: 14, autocomplete: 'off', placeholder: '10 digits',
      hint: 'We show the account holder’s masked name so you can check it before sending.', showIf: v => v.mode === 'other' },
    preview,
    { name: 'amount', label: 'Amount (ETB)', type: 'money', required: true, min: 0.01, hint: 'Enter a positive amount.', requiredMessage: 'Amount must be greater than zero.' },
    { name: 'description', label: 'Description', maxlength: 80, placeholder: 'Optional details about the transaction...' }
  ];

  const form = createForm({
    id: 'bk-transfer', fields, submitLabel: 'Review transfer',
    onSubmit: async v => {
      const input = { fromId: v.from, toId: v.mode === 'own' ? v.toOwn : '', toNumber: v.mode === 'other' ? v.toNumber : '', amount: v.amount, description: v.description };
      const toField = v.mode === 'own' ? 'toOwn' : 'toNumber';
      const r = validateTransfer(ctx.state, input, { actor: me });
      if (!r.ok) return r.field ? { errors: { [r.field === 'to' ? toField : r.field]: r.error } } : { error: r.error };
      const look = lookupBeneficiary(ctx.state, r.to.number, { actor: me });
      const ok = await confirmDialog({
        title: 'Confirm transfer',
        message: `Send ${cur(r.amount)} from ${r.from.name} (${formatAccountNumber(r.from.number)}) to ${look.own ? r.to.name : look.ownerName} (${formatAccountNumber(r.to.number)})${v.description ? `, "${v.description}"` : ''}?`,
        confirmLabel: `Send ${cur(r.amount)}`
      });
      if (!ok) return;
      const res = commit(ctx.store, st => postTransfer(st, input, { actor: me }));
      if (!res.ok) return res.field ? { errors: { [res.field === 'to' ? toField : res.field]: res.error } } : { error: res.error };
      toast(`Transfer sent. Reference ${res.ref}.`);
      showReceipt(ctx.state, res.no, 'Transfer complete');
    }
  });

  const paintPreview = () => {
    const v = form.values();
    preview.replaceChildren();
    if (v.mode !== 'other') return;
    const n = normalizeNumber(v.toNumber);
    if (n.length < 10) return;
    const r = lookupBeneficiary(ctx.state, n, { actor: me });
    if (!r.ok) { preview.append(h('p', { class: 'bk-lookup-bad' }, r.error)); return; }
    preview.append(h('p', { class: 'bk-lookup-ok' }, badge('Account found', 'ok'), ' ', r.own ? `${r.account.name} (your own account)` : `Account holder: ${r.ownerName}`));
  };
  form.el.addEventListener('input', paintPreview);
  form.el.addEventListener('change', paintPreview);

  const recent = s.transactions.filter(t => t.type === 'TRANSFER_OUT' && mine.some(a => a.id === t.accountId)).sort((a, b) => b.at - a.at).slice(0, 5);
  return frag(head,
    h('div', { class: 'k-grid side' },
      card({ title: 'New transfer', body: form.el }),
      h('div', { class: 'bk-stack' },
        card({ title: 'Daily limit', subtitle: 'Applies to transfers to other customers. Moves between your own accounts are not limited.', body: h('div', null,
          h('div', { class: 'bk-meter', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(DAILY_TRANSFER_LIMIT), 'aria-valuenow': String(used), 'aria-label': 'Daily transfer limit used' },
            h('span', { style: { width: pct(Math.min(1, used / DAILY_TRANSFER_LIMIT)) } })),
          details([['Used today', cur(used)], ['Remaining today', cur(left)], ['Daily limit', cur(DAILY_TRANSFER_LIMIT)]])) }),
        card({ title: 'Recent transfers', body: recentList(s, recent, e => `#/accounts/${findAccount(s, e.accountId).id}`) })))
  );
}
