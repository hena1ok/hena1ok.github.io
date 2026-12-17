// Admin: audit log of administrator and teller actions.
import { h } from '../../kit/dom.js';
import { pageHeader, card } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { dateTime } from '../../kit/format.js';
import { findUser, fullName, AUDIT_ACTIONS, ROLE_LABELS } from '../rules.js';
import { frag, roleBadge } from './common.js';

export function adminAuditView(ctx) {
  const s = ctx.state;
  return frag(
    pageHeader({ title: 'Audit log', subtitle: 'Every administrator and teller action, newest first. Entries cannot be edited.' }),
    card({ body: dataTable({
      id: 'admin-audit', caption: 'Audit log', rows: s.audit, pageSize: 15, sort: { key: 'at', dir: 'desc' },
      search: { placeholder: 'Search details or person', fields: ['summary', e => fullName(findUser(s, e.actorId)), e => AUDIT_ACTIONS[e.action]] },
      filters: [
        { key: 'action', label: 'Actions', options: Object.entries(AUDIT_ACTIONS).filter(([k]) => s.audit.some(e => e.action === k)), test: (e, v) => e.action === v },
        { key: 'role', label: 'Roles', options: [['ADMIN', ROLE_LABELS.ADMIN], ['TELLER', ROLE_LABELS.TELLER]], test: (e, v) => e.actorRole === v }
      ],
      columns: [
        { key: 'at', label: 'When', sort: e => e.at * 1000 + (e.id % 1000), render: e => dateTime(e.at) },
        { key: 'actor', label: 'By', sort: e => fullName(findUser(s, e.actorId)), render: e => fullName(findUser(s, e.actorId)) },
        { key: 'role', label: 'Role', hideSm: true, render: e => roleBadge(e.actorRole) },
        { key: 'action', label: 'Action', primary: true, sort: e => AUDIT_ACTIONS[e.action], render: e => AUDIT_ACTIONS[e.action] || e.action },
        { key: 'summary', label: 'Details', render: e => h('span', { class: 'bk-desc' }, e.summary) }
      ],
      empty: { title: 'No audit entries yet', text: 'Actions by administrators and tellers are recorded here.' }
    }) })
  );
}
