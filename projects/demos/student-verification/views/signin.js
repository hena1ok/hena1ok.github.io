// Sign-in screen: username + password form and one-click sample accounts.
import { h } from '../../kit/dom.js';
import { createForm } from '../../kit/ui.js';
import { signInScreen } from '../../kit/shell.js';
import { authenticate, ROLE_LABEL } from '../rules.js';

const SAMPLES = [
  ['admin', 'Students, enrolment, sessions, overrides, reports, audit'],
  ['invigilator', 'Check-in station and live attendance for own sessions'],
  ['faculty', 'Read-only exam schedule and reports for own courses']
];

export function signInView(product) {
  return ctx => {
    const form = createForm({
      submitLabel: 'Sign in',
      fields: [
        { name: 'username', label: 'Username', required: true, autocomplete: 'username', placeholder: 'admin, invigilator or faculty' },
        { name: 'password', label: 'Password', type: 'password', required: true, autocomplete: 'current-password', hint: 'Sample accounts use demo1234.' }
      ],
      onSubmit: v => {
        const r = authenticate(ctx.state, v.username, v.password);
        if (!r.ok) return { error: r.error };
        ctx.signIn(r.user);
      }
    });
    signInScreen({
      root: ctx.root, product, title: 'Sign in to ExamCheck', subtitle: 'Exam-day identity checks and attendance.',
      form: form.el,
      accounts: SAMPLES.map(([username, detail]) => {
        const u = ctx.state.users.find(x => x.username === username);
        return { name: u.name, role: `${ROLE_LABEL[u.role]} · ${username}`, detail, onClick: () => ctx.signIn(u) };
      }),
      footer: h('p', { class: 'k-hint ec-signin-foot' }, 'Sample data only. Nothing you enter leaves this browser.')
    });
  };
}
