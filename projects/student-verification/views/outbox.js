// Notifications: the simulated outbox (attendance office) and the student's in-app notifications.
import { h } from '../../kit/dom.js';
import { infoDialog, toast } from '../../kit/ui.js';
import { pageHeader, statCards, card, button, emptyState, details } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { dateTime, relative, num } from '../../kit/format.js';
import { NOTIFY_RULES, CHANNELS, findStudent, fullName, inbox, markRead, outboxCsv, csvFilename, studentOf } from '../rules.js';
import { frag, commit, downloadCsv, simLine, mono } from './common.js';

const msgRef = m => `MSG-${String(m.id).padStart(5, '0')}`;
const showMessage = (state, m) => infoDialog({ title: m.subject, body: h('div', null,
  details([['Message', mono(msgRef(m))], ['Time', dateTime(m.at)], ['Rule', NOTIFY_RULES[m.rule]], ['Channel', CHANNELS[m.channel]], ['Recipient', `${m.recipient === 'GUARDIAN' ? 'Guardian' : 'Student'}: ${m.to}`], ['About', fullName(findStudent(state, m.studentId))]]),
  h('p', { class: 'ec-msg-body' }, m.body),
  m.channel !== 'IN_APP' ? simLine('Not sent: this browser version writes messages to the outbox only. A real system would hand them to an email or SMS provider.') : null) });

export function outboxPage(ctx) {
  const st = ctx.state, now = Date.now();
  const rows = st.outbox.slice().sort((a, b) => b.at - a.at);
  const day = rows.filter(m => now - m.at < 864e5);
  return frag(
    pageHeader({ title: 'Outbox', subtitle: 'Every notification the rules generated: absence alerts, tier changes, excuse decisions and barred warnings. Edit the wording in Settings → Templates.',
      actions: [button('Export CSV', () => downloadCsv(csvFilename('outbox', Date.now()), outboxCsv(ctx.state, rows)), 'ghost')] }),
    simLine('Simulated: email and SMS messages are written here and never sent. In-app messages appear in the student portal. Guardian copies go only to students who opted in; sample contacts use example.com and 0900000xxx.'),
    statCards([
      { label: 'Messages (24 h)', value: num(day.length) },
      { label: 'Absence alerts (24 h)', value: num(day.filter(m => m.rule === 'ABSENCE').length) },
      { label: 'Guardian copies (term)', value: num(rows.filter(m => m.recipient === 'GUARDIAN').length) },
      { label: 'Unread in portal', value: num(rows.filter(m => m.channel === 'IN_APP' && !m.read).length), tone: 'info' }
    ]),
    card({ body: dataTable({
      id: 'outbox', caption: 'Outbox', rows, pageSize: 15,
      search: { placeholder: 'Search recipient or subject', fields: ['to', 'subject', m => fullName(findStudent(st, m.studentId))] },
      filters: [
        { key: 'rule', label: 'Rules', options: Object.entries(NOTIFY_RULES), test: (m, v) => m.rule === v },
        { key: 'ch', label: 'Channels', options: Object.entries(CHANNELS), test: (m, v) => m.channel === v },
        { key: 'to', label: 'Recipients', options: [['STUDENT', 'Student'], ['GUARDIAN', 'Guardian']], test: (m, v) => m.recipient === v }
      ],
      sort: { key: 'at', dir: 'desc' },
      columns: [
        { key: 'at', label: 'Time', sort: true, render: m => h('span', { title: dateTime(m.at) }, relative(m.at, now)) },
        { key: 'rule', label: 'Rule', sort: true, render: m => NOTIFY_RULES[m.rule] },
        { key: 'ch', label: 'Channel', hideSm: true, render: m => CHANNELS[m.channel] },
        { key: 'to', label: 'To', render: m => h('span', null, m.to, h('small', { class: 'ec-note' }, m.recipient === 'GUARDIAN' ? `Guardian of ${fullName(findStudent(st, m.studentId))}` : 'Student')) },
        { key: 'subject', label: 'Subject', primary: true, render: m => m.subject }
      ],
      actions: m => [button('Open', () => showMessage(ctx.state, m), 'ghost', { size: 'xs', aria: `Open ${msgRef(m)}` })],
      empty: { title: 'Outbox empty', text: 'Messages appear when registers record absences or excuses are decided.' }
    }) })
  );
}

export function notificationsPage(ctx) {
  const st = ctx.state, me = studentOf(st, ctx.user);
  const list = inbox(st, me.id);
  const unread = list.filter(m => !m.read).length;
  const open = m => { if (!m.read) commit(ctx.store, s => markRead(s, me.id, m.id)); showMessage(ctx.state, m); };
  return frag(
    pageHeader({ title: 'Notifications', subtitle: 'Messages about your attendance and excuse requests. A copy also goes to your email (simulated).',
      actions: unread ? [button('Mark all as read', () => { commit(ctx.store, s => markRead(s, me.id, null)); toast('All marked as read.'); }, 'ghost')] : [] }),
    list.length ? card({ body: h('ul', { class: 'ec-inbox' }, list.map(m => h('li', { class: m.read ? '' : 'unread' },
      h('button', { type: 'button', class: 'ec-inbox-item', onclick: () => open(m) },
        h('span', { class: 'ec-inbox-dot', 'aria-hidden': 'true' }, m.read ? '' : '●'),
        h('span', { class: 'ec-inbox-main' }, h('b', null, m.subject), h('span', null, m.body)),
        h('span', { class: 'ec-inbox-when' }, relative(m.at, Date.now()), m.read ? null : h('span', { class: 'sr-only' }, ' unread')))))) })
      : card({ body: emptyState({ title: 'No notifications', text: 'You will see absence alerts and excuse decisions here.' }) })
  );
}
