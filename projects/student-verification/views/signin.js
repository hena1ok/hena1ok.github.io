// Sign-in screen: username + password form and one-click sample accounts for every role.
import { h } from '../../kit/dom.js';
import { createForm } from '../../kit/ui.js';
import { signInScreen } from '../../kit/shell.js';
import { authenticate, ROLE_LABEL } from '../rules.js';

const SAMPLES = [
  ['admin', 'Attendance office: today, registers, excuses, watchlist, exams, settings'],
  ['lecturer', 'Take registers, open a check-in code, review excuses for own courses'],
  ['invigilator', 'Exam check-in station, seat plans, incidents'],
  ['student', 'Student portal: healthy attendance, a class with check-in open'],
  ['student2', 'Student portal: at risk in some courses'],
  ['student3', 'Student portal: below the minimum (barred) in two courses']
];

export function signInView(product) {
  return ctx => {
    const form = createForm({
      submitLabel: 'Sign in',
      fields: [
        { name: 'username', label: 'Username', required: true, autocomplete: 'username', placeholder: 'e.g. lecturer' },
        { name: 'password', label: 'Password', type: 'password', required: true, autocomplete: 'current-password', hint: 'Sample accounts use sample1234.' }
      ],
      onSubmit: v => {
        const r = authenticate(ctx.state, v.username, v.password);
        if (!r.ok) return { errors: { password: r.error } };
        ctx.signIn(r.user);
      }
    });
    signInScreen({
      root: ctx.root, product, title: 'Sign in to ExamCheck', subtitle: 'Class registers, absence excuses, early warning and exam-day identity checks.',
      form: form.el,
      accounts: SAMPLES.map(([username, detail]) => {
        const u = ctx.state.users.find(x => x.username === username);
        return { name: u.name, role: `${ROLE_LABEL[u.role]} · ${username}`, detail, onClick: () => ctx.signIn(u) };
      }),
      footer: h('p', { class: 'k-hint ec-signin-foot' }, 'Fictional sample data only. Nothing you enter leaves this browser.')
    });
  };
}
