// Sign in, sign up and password reset by security question (public screens).
import { h } from '../../kit/dom.js';
import { createForm, toast } from '../../kit/ui.js';
import { signInScreen } from '../../kit/shell.js';
import { signIn, securityQuestionFor, resetPassword, validateSignUp, emptyCart, PASSWORD_MIN } from '../rules.js';
import { fullName } from './util.js';

export const product = { name: 'FBDS Food Ordering', mark: 'FB', tagline: 'Order · track · manage' };
const ROLE_NAME = { CUSTOMER: 'Customer', ADMIN: 'Administrator', RESTAURANT_MANAGER: 'Restaurant manager' };
export const roleName = r => ROLE_NAME[r] || r;
const err = r => ({ errors: { [r.field || 'email']: r.error } });

export function signInView(ctx) {
  const form = createForm({
    id: 'fd-signin',
    fields: [
      { name: 'email', label: 'Email', type: 'email', required: true, autocomplete: 'username', placeholder: 'you@example.com' },
      { name: 'password', label: 'Password', type: 'password', required: true, autocomplete: 'current-password' }
    ],
    submitLabel: 'Sign in',
    onSubmit: v => { const r = signIn(ctx.state.users, v.email, v.password); if (!r.ok) return err(r); toast(`Welcome back, ${r.user.first}.`); ctx.signIn(r.user); }
  });
  const sample = email => ctx.state.users.find(u => u.email === email);
  const accounts = ['customer@fbds.example', 'admin@fbds.example', 'manager@fbds.example'].map(sample).filter(Boolean).map(u => ({
    name: fullName(u), role: roleName(u.role) + (u.role === 'RESTAURANT_MANAGER' ? ' · ' + (ctx.state.restaurants.find(r => r.id === u.restaurantId)?.name || '') : ''),
    detail: `${u.email} · sample1234`, onClick: () => { if (u.status !== 'ACTIVE') return toast('This sample account was deactivated. Reset the sample data to restore it.', 'error'); ctx.signIn(u); }
  }));
  signInScreen({
    root: ctx.root, product, title: 'Sign in', subtitle: 'Order from local restaurants, or manage orders and menus.',
    form: form.el, accounts,
    footer: h('p', { class: 'fd-auth-links' }, h('a', { href: '#/reset' }, 'Forgot your password?'), h('span', { 'aria-hidden': 'true' }, ' · '), h('a', { href: '#/signup' }, 'Create a customer account'))
  });
}

export function signUpView(ctx) {
  const form = createForm({
    id: 'fd-signup',
    fields: [
      { name: 'first', label: 'First name', required: true, width: 'half', autocomplete: 'given-name' },
      { name: 'last', label: 'Last name', required: true, width: 'half', autocomplete: 'family-name' },
      { name: 'email', label: 'Email', type: 'email', required: true, autocomplete: 'email' },
      { name: 'phone', label: 'Phone (optional)', type: 'tel', placeholder: '0900000123', hint: 'Sample format: 0900000 followed by three digits.' },
      { heading: 'Delivery address' },
      { name: 'subcity', label: 'Sub-city', required: true, width: 'half' },
      { name: 'woreda', label: 'Woreda', required: true, width: 'half' },
      { name: 'details', label: 'House number and landmark', required: true },
      { heading: 'Security' },
      { name: 'question', label: 'Security question', required: true, placeholder: 'e.g. Name of your first school?', hint: 'Used to reset your password from the sign-in screen.' },
      { name: 'answer', label: 'Answer', required: true },
      { name: 'password', label: 'Password', type: 'password', required: true, width: 'half', autocomplete: 'new-password', hint: `At least ${PASSWORD_MIN} characters, letters and a number.` },
      { name: 'confirm', label: 'Confirm password', type: 'password', required: true, width: 'half', autocomplete: 'new-password' }
    ],
    submitLabel: 'Create account',
    onSubmit: v => {
      const r = validateSignUp(ctx.state.users, v);
      if (!r.ok) return err(r);
      if (v.details.length < 5) return { errors: { details: 'Describe the house or landmark (at least 5 characters).' } };
      const user = ctx.store.update(s => {
        const u = { id: ctx.store.nextId('user'), role: 'CUSTOMER', first: v.first, last: v.last, email: v.email.toLowerCase(), phone: v.phone, password: v.password,
          question: v.question, answer: v.answer, status: 'ACTIVE', createdAt: Date.now(),
          addresses: [{ id: 1, label: 'Home', subcity: v.subcity, woreda: v.woreda, details: v.details, isDefault: true }] };
        s.users.push(u); s.carts[u.id] = emptyCart();
        return u;
      });
      toast('Account created. Welcome to FBDS.');
      ctx.signIn(user);
    }
  });
  signInScreen({ root: ctx.root, product, title: 'Create a customer account', subtitle: 'Your address is used as the default for delivery.', form: form.el,
    footer: h('p', { class: 'fd-auth-links' }, 'Already have an account? ', h('a', { href: '#/signin' }, 'Sign in')) });
}

// Password reset keeps its step between renders
let reset = { email: '', question: '', userId: null };

export function resetView(ctx) {
  const back = h('p', { class: 'fd-auth-links' }, h('a', { href: '#/signin', onclick: () => { reset = { email: '', question: '', userId: null }; } }, '← Back to sign in'));
  let form;
  if (!reset.question) {
    form = createForm({
      id: 'fd-reset-1',
      fields: [{ name: 'email', label: 'Email', type: 'email', required: true, value: reset.email, autocomplete: 'username' }],
      submitLabel: 'Continue',
      onSubmit: v => { const r = securityQuestionFor(ctx.state.users, v.email); if (!r.ok) return err(r); reset = { email: v.email, question: r.question, userId: r.userId }; ctx.rerender(); }
    });
  } else {
    form = createForm({
      id: 'fd-reset-2',
      intro: h('div', { class: 'fd-question' }, h('small', null, `Security question for ${reset.email}`), h('b', null, reset.question),
        /@fbds\.example$/i.test(reset.email) ? h('small', null, `Sample account answer: ${ctx.state.users.find(u => u.id === reset.userId)?.answer || ''}`) : null),
      fields: [
        { name: 'answer', label: 'Your answer', required: true, autocomplete: 'off', hint: 'Not case-sensitive.' },
        { name: 'password', label: 'New password', type: 'password', required: true, autocomplete: 'new-password', hint: `At least ${PASSWORD_MIN} characters, letters and a number.` },
        { name: 'confirm', label: 'Confirm new password', type: 'password', required: true, autocomplete: 'new-password' }
      ],
      submitLabel: 'Reset password', cancelLabel: 'Use another email', onCancel: () => { reset = { email: reset.email, question: '', userId: null }; ctx.rerender(); },
      onSubmit: v => {
        const r = resetPassword(ctx.state.users, { email: reset.email, ...v });
        if (!r.ok) return err(r);
        ctx.store.update(s => { const u = s.users.find(x => x.id === r.userId); u.password = r.password; });
        reset = { email: '', question: '', userId: null };
        toast('Password changed. Sign in with your new password.');
        ctx.go('/signin');
      }
    });
  }
  signInScreen({ root: ctx.root, product, title: 'Reset your password', subtitle: reset.question ? 'Answer your security question and choose a new password.' : 'Enter the email you sign in with.', form: form.el, footer: back,
    accounts: [] });
}
