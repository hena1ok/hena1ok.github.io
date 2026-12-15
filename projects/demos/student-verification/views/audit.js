// Audit log: overrides and administrative actions, newest first.
import { h } from '../../kit/dom.js';
import { pageHeader, card, badge } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { dateTime, relative, label } from '../../kit/format.js';
import { ROLE_LABEL } from '../rules.js';
import { frag } from './common.js';

const TONE = { REGISTER_CHANGED_AFTER_LOCK: 'warn', REGISTER_TAKEN_BY_OFFICE: 'warn', MANUAL_ID_ADMIT: 'warn', WAIVER_GRANTED: 'warn', WAIVER_REVOKED: 'info', EXCUSE_APPROVED: 'ok', EXCUSE_REJECTED: 'bad', EXCUSE_MORE_INFO: 'info', MEETING_CANCELLED: 'bad', INCIDENT_LOGGED: 'warn', SETTINGS_UPDATED: 'info', SEATS_ALLOCATED: 'info', ATTENDANCE_OVERRIDE: 'warn', STUDENT_SUSPENDED: 'bad', SESSION_CANCELLED: 'bad', TEMPLATE_DELETED: 'bad', STUDENT_REACTIVATED: 'ok', TEMPLATE_ENROLLED: 'ok', TEMPLATE_REENROLLED: 'ok', SESSION_CREATED: 'info', STUDENT_REGISTERED: 'info' };

export function auditPage(ctx) {
  const st = ctx.state;
  const actions = [...new Set(st.audit.map(a => a.action))].sort();
  const actors = [...new Set(st.audit.map(a => a.actorName))].sort();
  return frag(
    pageHeader({ title: 'Audit log', subtitle: 'Register changes after lock, excuse decisions, waivers, overrides, manual ID admissions and settings changes, with who made them and when. Entries cannot be edited.' }),
    card({ body: dataTable({
      id: 'audit', caption: 'Audit log', rows: st.audit, pageSize: 15,
      search: { placeholder: 'Search target or detail', fields: ['target', 'detail', 'actorName'] },
      filters: [
        { key: 'action', label: 'Actions', options: actions.map(a => [a, label(a)]), test: (r, v) => r.action === v },
        { key: 'actor', label: 'People', options: actors, test: (r, v) => r.actorName === v }
      ],
      sort: { key: 'at', dir: 'desc' },
      columns: [
        { key: 'at', label: 'When', sort: true, render: r => h('span', { title: relative(r.at) }, dateTime(r.at)) },
        { key: 'actor', label: 'By', sort: r => r.actorName, render: r => h('span', null, r.actorName, h('small', { class: 'ec-note' }, ROLE_LABEL[r.role] || label(r.role))) },
        { key: 'action', label: 'Action', sort: true, render: r => badge(label(r.action), TONE[r.action] || '') },
        { key: 'target', label: 'Target', primary: true, sort: true, render: r => h('span', { class: 'k-mono' }, r.target) },
        { key: 'detail', label: 'Detail' }
      ],
      empty: { title: 'No entries yet', text: 'Overrides and administrative changes will be listed here.' }
    }) })
  );
}
