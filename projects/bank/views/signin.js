import { h } from '../../kit/dom.js';
import { createForm } from '../../kit/ui.js';
import { signInScreen } from '../../kit/shell.js';
import { checkSignIn, fullName, ROLE_LABELS } from '../rules.js';
import { product } from '../about.js';

export function signIn(ctx) {
  const form = createForm({
    id: 'bk-signin',
    fields: [
      { name: 'username', label: 'Username', required: true, autocomplete: 'username', requiredMessage: 'Enter your username.' },
      { name: 'password', label: 'Password', type: 'password', required: true, autocomplete: 'current-password', requiredMessage: 'Enter your password.' }
    ],
    submitLabel: 'Sign in',
    onSubmit: v => {
      const r = checkSignIn(ctx.state.users, v.username, v.password);
      if (!r.ok) return { error: r.error };
      ctx.signIn(r.user);
    }
  });
  const byName = u => ctx.state.users.find(x => x.username === u);
  const sample = ['customer', 'liya', 'teller', 'admin'].map(byName).filter(u => u && u.active).map(u => ({
    name: fullName(u), role: ROLE_LABELS[u.role], detail: `username: ${u.username}`, onClick: () => ctx.signIn(u)
  }));
  const inactive = ctx.state.users.find(u => !u.active && u.role === 'CUSTOMER');
  if (inactive) sample.push({
    name: fullName(inactive), role: 'Deactivated customer (sign-in is refused)', detail: `username: ${inactive.username}`,
    onClick: () => { const r = checkSignIn(ctx.state.users, inactive.username, inactive.password); if (!r.ok) form.setError(r.error); else ctx.signIn(r.user); }
  });
  signInScreen({
    root: ctx.root, product, title: 'Sign in to online banking',
    subtitle: 'Customers, tellers and administrators each land on their own workspace.',
    form: form.el, accounts: sample,
    footer: h('p', { class: 'k-hint bk-signin-foot' }, 'Every sample account uses the password ', h('b', { class: 'k-mono' }, 'sample1234'), '.')
  });
}
