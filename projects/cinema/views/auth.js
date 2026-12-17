// Sign-in and sign-up screens.
import { h } from '../../kit/dom.js';
import { signInScreen } from '../../kit/shell.js';
import { createForm, toast } from '../../kit/ui.js';
import { validateSignIn, validateSignUp, newUser } from '../rules.js';
import { PRODUCT, intent, guestFrame } from './common.js';

/** Sign the user in, then continue to the showtime a guest picked (moviegoers only). */
function finish(ctx, user) {
  const next = intent.path;
  intent.path = null; intent.label = null;
  ctx.signIn(user);
  if (next && user.role === 'USER') ctx.go(next);
}

export function signInView(ctx) {
  const form = createForm({
    submitLabel: 'Sign in',
    fields: [
      { name: 'email', label: 'Email', type: 'email', required: true, autocomplete: 'username', placeholder: 'you@example.com' },
      { name: 'password', label: 'Password', type: 'password', required: true, autocomplete: 'current-password' }
    ],
    onSubmit: v => {
      const r = validateSignIn(ctx.state, v);
      if (!r.ok) return { errors: r.errors };
      toast(`Welcome back, ${r.user.name.split(' ')[0]}.`);
      finish(ctx, r.user);
    }
  });
  const pick = email => () => { const u = ctx.state.users.find(x => x.email === email); if (u) finish(ctx, u); };
  const sample = [
    ['liya@cinema.example', 'Moviegoer'],
    ['dawit@cinema.example', 'Moviegoer'],
    ['admin@cinema.example', 'Administrator']
  ].map(([email, role]) => { const u = ctx.state.users.find(x => x.email === email); return u && u.active ? { name: u.name, role, detail: email, onClick: pick(email) } : null; }).filter(Boolean);

  signInScreen({
    root: ctx.root, product: PRODUCT,
    title: 'Sign in',
    subtitle: intent.label ? `Sign in to choose seats for ${intent.label}.` : 'Book seats, keep your tickets and manage bookings.',
    form: form.el,
    accounts: sample,
    footer: h('div', { class: 'cn-auth-foot' },
      h('p', null, 'New here? ', h('a', { href: '#/signup' }, 'Create an account')),
      h('p', null, h('a', { href: '#/browse' }, 'Browse movies and showtimes without signing in')),
      h('p', { class: 'k-hint' }, 'Sample accounts use the password sample1234.'))
  });
}

export function signUpView(ctx) {
  const form = createForm({
    submitLabel: 'Create account',
    fields: [
      { name: 'name', label: 'Full name', required: true, autocomplete: 'name', maxlength: 60 },
      { name: 'email', label: 'Email', type: 'email', required: true, autocomplete: 'email' },
      { name: 'password', label: 'Password', type: 'password', required: true, autocomplete: 'new-password', hint: 'At least 8 characters.',
        validate: v => v.length < 8 ? 'Use at least 8 characters.' : null },
      { name: 'terms', label: 'I agree to the terms of use and the booking and cancellation policy.', type: 'checkbox', required: true, requiredMessage: 'Accept the terms to create an account.' }
    ],
    onSubmit: v => {
      const r = validateSignUp(ctx.state, v);
      if (!r.ok) return { errors: r.errors };
      let user;
      ctx.store.update(s => { user = { id: ctx.store.nextId('user'), ...newUser(r.value) }; s.users.push(user); });
      toast(`Account created. Welcome, ${user.name.split(' ')[0]}.`);
      finish(ctx, user);
    }
  });
  return guestFrame('/signup', h('div', { class: 'cn-auth' },
    h('section', { class: 'k-card k-signin-form' },
      h('h1', { class: 'k-h1' }, 'Create your account'),
      h('p', { class: 'k-sub' }, intent.label ? `Create an account to choose seats for ${intent.label}.` : 'Book seats online and keep all your tickets in one place.'),
      form.el,
      h('p', { class: 'cn-auth-foot' }, 'Already have an account? ', h('a', { href: '#/signin' }, 'Sign in'))),
    h('section', { class: 'k-card cn-auth-side' }, h('div', { class: 'k-card-body' },
      h('h2', null, 'With an account you can'),
      h('ul', { class: 'k-list' },
        h('li', null, 'pick your exact seats on the hall map, up to 8 per booking'),
        h('li', null, 'pay at the counter or by mobile money (simulated in this browser version)'),
        h('li', null, 'keep printable tickets with a booking reference'),
        h('li', null, 'cancel up to 1 hour before the show and release your seats'))))));
}
