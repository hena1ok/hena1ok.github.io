// Profile: personal details, saved addresses, password and security question. Used by every role (addresses: customers).
import { h } from '../../kit/dom.js';
import { toast, formDialog, confirmDialog } from '../../kit/ui.js';
import { pageHeader, card, details, badge, button, emptyState } from '../../kit/shell.js';
import { date } from '../../kit/format.js';
import { validateProfile, changePassword, upsertAddress, removeAddress, PASSWORD_MIN } from '../rules.js';
import { frag, fullName, addressLine } from './util.js';
import { roleName } from './auth.js';

const err = r => ({ errors: { [r.field]: r.error } });
const me = (s, ctx) => s.users.find(u => u.id === ctx.user.id);

function editDetails(ctx) {
  const u = ctx.user;
  formDialog({
    title: 'Edit your details',
    fields: [
      { name: 'first', label: 'First name', required: true, width: 'half', value: u.first },
      { name: 'last', label: 'Last name', required: true, width: 'half', value: u.last },
      { name: 'email', label: 'Email', type: 'email', required: true, value: u.email, hint: 'You sign in with this email.' },
      { name: 'phone', label: 'Phone (optional)', type: 'tel', value: u.phone, hint: 'Sample format: 0900000 followed by three digits.' }
    ],
    onSubmit: v => {
      const r = validateProfile(ctx.state.users, u.id, v); if (!r.ok) return err(r);
      ctx.store.update(s => Object.assign(me(s, ctx), { first: v.first, last: v.last, email: v.email.toLowerCase(), phone: v.phone }));
      toast('Your details were saved.');
    }
  });
}

function addressDialog(ctx, a = null) {
  formDialog({
    title: a ? `Edit ${a.label}` : 'Add an address', submitLabel: a ? 'Save address' : 'Add address',
    fields: [
      { name: 'label', label: 'Name', required: true, value: a?.label, placeholder: 'Home, Office…' },
      { name: 'subcity', label: 'Sub-city', required: true, width: 'half', value: a?.subcity },
      { name: 'woreda', label: 'Woreda', required: true, width: 'half', value: a?.woreda },
      { name: 'details', label: 'House number and landmark', required: true, value: a?.details },
      { name: 'isDefault', label: 'Use as my default delivery address', type: 'checkbox', value: a ? a.isDefault : false }
    ],
    onSubmit: v => {
      const r = upsertAddress(ctx.user.addresses, v, a ? a.id : null); if (!r.ok) return err(r);
      ctx.store.update(s => { me(s, ctx).addresses = r.addresses; });
      toast(a ? 'Address saved.' : 'Address added.');
    }
  });
}

function passwordDialog(ctx) {
  formDialog({
    title: 'Change password', submitLabel: 'Change password',
    fields: [
      { name: 'current', label: 'Current password', type: 'password', required: true, autocomplete: 'current-password' },
      { name: 'password', label: 'New password', type: 'password', required: true, autocomplete: 'new-password', hint: `At least ${PASSWORD_MIN} characters, letters and a number.` },
      { name: 'confirm', label: 'Confirm new password', type: 'password', required: true, autocomplete: 'new-password' }
    ],
    onSubmit: v => {
      const r = changePassword(ctx.user, v); if (!r.ok) return err(r);
      ctx.store.update(s => { me(s, ctx).password = v.password; });
      toast('Password changed.');
    }
  });
}

function questionDialog(ctx) {
  formDialog({
    title: 'Security question', submitLabel: 'Save question',
    intro: h('p', { class: 'k-muted fd-small' }, 'Used to reset your password from the sign-in screen.'),
    fields: [
      { name: 'question', label: 'Question', required: true, value: ctx.user.question, validate: v => v.length < 5 ? 'Write a question of at least 5 characters.' : null },
      { name: 'answer', label: 'Answer', required: true, hint: 'Not case-sensitive.', validate: v => v.length < 2 ? 'Enter an answer.' : null },
      { name: 'current', label: 'Current password', type: 'password', required: true, autocomplete: 'current-password' }
    ],
    onSubmit: v => {
      if (v.current !== ctx.user.password) return { errors: { current: 'Your current password is not correct.' } };
      ctx.store.update(s => Object.assign(me(s, ctx), { question: v.question, answer: v.answer }));
      toast('Security question saved.');
    }
  });
}

export function profileView(ctx) {
  const u = ctx.user;
  const isCustomer = u.role === 'CUSTOMER';
  const home = isCustomer ? '#/' : '#/dashboard';
  const addrs = u.addresses || [];
  const addrList = addrs.length ? h('ul', { class: 'fd-addresses' }, addrs.map(a => h('li', null,
    h('div', null, h('b', null, a.label), ' ', a.isDefault ? badge('Default', 'info') : null, h('p', { class: 'k-muted fd-small' }, addressLine(a))),
    h('div', { class: 'k-row-actions' },
      a.isDefault ? null : button('Make default', () => { const r = upsertAddress(addrs, { ...a, isDefault: true }, a.id); ctx.store.update(s => { me(s, ctx).addresses = r.addresses; }); toast(`${a.label} is now your default address.`); }, 'ghost', { size: 'xs' }),
      button('Edit', () => addressDialog(ctx, a), 'ghost', { size: 'xs', aria: `Edit ${a.label}` }),
      button('Remove', async () => {
        if (!(await confirmDialog({ title: `Remove ${a.label}?`, message: 'Past orders keep their delivery address.', confirmLabel: 'Remove', danger: true }))) return;
        ctx.store.update(s => { me(s, ctx).addresses = removeAddress(me(s, ctx).addresses, a.id).addresses; }); toast('Address removed.', 'info');
      }, 'danger', { size: 'xs', aria: `Remove ${a.label}` }))))) : emptyState({ title: 'No saved addresses', text: 'Add one to check out faster.', action: button('Add an address', () => addressDialog(ctx), 'primary') });

  return frag(
    pageHeader({ title: 'Profile', crumbs: [{ label: isCustomer ? 'Home' : 'Dashboard', href: home }, { label: 'Profile' }] }),
    h('div', { class: 'k-grid two' },
      card({ title: 'Your details', actions: [button('Edit', () => editDetails(ctx), 'ghost', { size: 'sm' })],
        body: details([['Name', fullName(u)], ['Email', u.email], ['Phone', u.phone], ['Role', roleName(u.role)], ['Member since', date(u.createdAt)]]) }),
      card({ title: 'Sign-in and security', body: [details([['Password', '••••••••'], ['Security question', u.question || 'Not set']]),
        h('div', { class: 'fd-panel-actions' }, button('Change password', () => passwordDialog(ctx), 'ghost', { size: 'sm' }), button('Change security question', () => questionDialog(ctx), 'ghost', { size: 'sm' }))] })),
    isCustomer ? card({ title: 'Delivery addresses', subtitle: 'Your default address is pre-selected at checkout.', actions: addrs.length ? [button('Add address', () => addressDialog(ctx), 'primary', { size: 'sm' })] : null, body: addrList }) : null);
}
