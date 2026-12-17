// Sign-in and member self sign-up.
import { h } from '../../kit/dom.js';
import { signInScreen } from '../../kit/shell.js';
import { createForm, toast } from '../../kit/ui.js';
import { authenticate, signUp, ROLE_LABEL } from '../rules.js';
import { commit, formResult } from './common.js';

export const product = { name: 'Shelf Library Manager', mark: 'SL', tagline: 'Catalogue and circulation' };

export function signIn(ctx) {
  const form = createForm({
    id: 'signin', submitLabel: 'Sign in',
    fields: [
      { name: 'login', label: 'Username or email', required: true, autocomplete: 'username', requiredMessage: 'Enter your username or email.' },
      { name: 'password', label: 'Password', type: 'password', required: true, autocomplete: 'current-password', requiredMessage: 'Enter your password.' }
    ],
    onSubmit: v => {
      const r = authenticate(ctx.state, v.login, v.password);
      if (!r.ok) return { error: r.error };
      ctx.signIn(r.user);
    }
  });
  const sample = ['admin', 'librarian', 'member', 'abel'].map(u => ctx.state.users.find(x => x.username === u)).filter(Boolean);
  const details = { admin: 'Staff, users and settings', librarian: 'Desk, books and members', member: 'Loans, holds and a fine', abel: 'A second member' };
  signInScreen({
    root: ctx.root, product, title: 'Sign in', subtitle: 'Members borrow and reserve books; staff run the circulation desk.',
    form: form.el,
    accounts: sample.map(u => ({ name: u.name, role: ROLE_LABEL[u.role], detail: `${u.username} · ${details[u.username]}`, onClick: () => ctx.signIn(u) })),
    footer: h('div', { class: 'lib-signin-foot' },
      h('p', { class: 'k-sub' }, 'New to the library? ', h('a', { href: '#/signup' }, 'Create a member account'), '.'),
      h('p', { class: 'k-hint' }, 'Sample accounts all use the password sample1234.'))
  });
}

export function signUpPage(ctx) {
  const form = createForm({
    id: 'signup', submitLabel: 'Create account',
    fields: [
      { name: 'name', label: 'Full name', required: true, autocomplete: 'name' },
      { name: 'username', label: 'Username', required: true, autocomplete: 'username', width: 'half', hint: '3–20 letters, numbers, dots or underscores.' },
      { name: 'email', label: 'Email', type: 'email', required: true, autocomplete: 'email', width: 'half' },
      { name: 'password', label: 'Password', type: 'password', required: true, autocomplete: 'new-password', width: 'half', hint: 'At least 8 characters.' },
      { name: 'confirm', label: 'Confirm password', type: 'password', required: true, autocomplete: 'new-password', width: 'half', validate: (v, all) => v && v !== all.password ? 'The passwords do not match.' : null }
    ],
    onSubmit: v => {
      const r = signUp(ctx.state, v, Date.now());
      if (!r.ok) return formResult(r);
      commit(ctx, r);
      toast(`Welcome, ${r.user.name.split(' ')[0]}. Your member account is ready.`);
      ctx.signIn(r.user);
    }
  });
  signInScreen({
    root: ctx.root, product, title: 'Create a member account', subtitle: 'Members can search the catalogue, borrow, renew and place holds. Staff accounts are created by an administrator.',
    form: form.el,
    footer: h('p', { class: 'k-sub lib-signin-foot' }, 'Already a member? ', h('a', { href: '#/signin' }, 'Sign in'), '.')
  });
}
