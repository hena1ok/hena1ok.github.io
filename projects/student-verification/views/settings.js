// Settings (attendance office): term and holidays, attendance rules and tiers, attendance codes, notification templates.
import { h, clear } from '../../kit/dom.js';
import { createForm, formDialog, confirmDialog, toast } from '../../kit/ui.js';
import { pageHeader, card, button } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { date, isoDay } from '../../kit/format.js';
import {
  validateRules, saveRules, saveTerm, addHoliday, removeHoliday, CATEGORIES, CODE_TONES, SYSTEM_CODES, saveCode, setCodeActive, deleteCode, codeInUse, classify,
  NOTIFY_RULES, PLACEHOLDERS, fillTemplate, validateTemplate, saveTemplate, DEFAULT_TEMPLATES, termWeek
} from '../rules.js';
import { frag, commit, asForm, segmented, codeChip, simLine } from './common.js';

const view = { tab: 'term', tpl: 'ABSENCE' };
const CAT_LABEL = { PRESENT: 'Present', LATE: 'Late', ABSENT: 'Absent' };
const EFFECT = { ATTENDED: 'Counts as attended', EXCLUDED: 'Left out of the percentage', MISSED: 'Counts as missed' };

function termTab(ctx) {
  const st = ctx.state, s = st.settings, now = Date.now(), wk = termWeek(s, now);
  const form = createForm({ submitLabel: 'Save term',
    fields: [
      { name: 'termName', label: 'Term name', required: true, value: s.termName, maxlength: 40 },
      { name: 'termStart', label: 'First day', type: 'date', required: true, value: isoDay(s.termStart), width: 'half' },
      { name: 'termEnd', label: 'Last day', type: 'date', required: true, value: isoDay(s.termEnd), width: 'half', hint: '6 to 26 weeks. Classes are generated from the weekly timetable between these dates, skipping holidays.' }
    ],
    onSubmit: v => { const r = commit(ctx.store, x => saveTerm(x, v, ctx.user, Date.now())); if (r.ok) toast(r.unchanged ? 'No changes.' : `Term saved. ${r.added} classes added, ${r.removed} removed.`, r.unchanged ? 'info' : 'ok'); return asForm(r); } });
  const addHol = async () => {
    const v = await formDialog({ title: 'Add holiday', submitLabel: 'Add holiday',
      intro: h('p', { class: 'k-muted' }, 'Future classes on this day are removed. Registers already taken are kept.'),
      fields: [{ name: 'date', label: 'Date', type: 'date', required: true, value: isoDay(now) }, { name: 'name', label: 'Name', required: true, maxlength: 60, placeholder: 'e.g. Founders\' Day' }],
      onSubmit: values => { const r = commit(ctx.store, x => addHoliday(x, values, ctx.user, Date.now())); return asForm(r); } });
    if (v) toast('Holiday added.');
  };
  return frag(
    card({ title: 'Term', subtitle: `Today is in week ${wk.week} of ${wk.weeks}.`, body: form.el }),
    card({ title: 'Holidays', subtitle: 'No classes are generated on holidays.', actions: [button('Add holiday', addHol, 'primary', { size: 'sm' })], body: dataTable({
      id: 'holidays', caption: 'Holidays', rows: s.holidays, pageSize: 20,
      columns: [{ key: 'date', label: 'Date', render: x => date(x.date) }, { key: 'name', label: 'Name', primary: true }, { key: 'wk', label: 'Term week', render: x => String(termWeek(s, x.date).week) }],
      actions: x => [button('Remove', async () => { if (await confirmDialog({ title: 'Remove holiday?', message: `${x.name} on ${date(x.date)}. Classes are generated again for this day if it is in the future.`, confirmLabel: 'Remove', danger: true })) { const r = commit(ctx.store, y => removeHoliday(y, isoDay(x.date), ctx.user, Date.now())); r.ok ? toast(`Holiday removed${r.added ? `; ${r.added} classes generated` : ''}.`) : toast(r.error, 'error'); } }, 'ghost', { size: 'xs' })],
      empty: { title: 'No holidays', text: 'Add public holidays and university closure days.' }
    }) })
  );
}

function rulesTab(ctx) {
  const s = ctx.state.settings;
  const num = (name, label, hint, width = 'half') => ({ name, label, type: 'number', required: true, value: s[name], width, hint, validate: (v, all) => { const r = validateRules({ ...s, ...all }); return !r.ok && r.field === name ? r.error : null; } });
  const form = createForm({ submitLabel: 'Save rules',
    fields: [
      { heading: 'Exam eligibility' },
      num('minAttendancePct', 'Minimum class attendance (%)', 'Below this a student is barred from the course exam unless given a waiver.'),
      num('atRiskMargin', 'At-risk margin (points)', 'Within this many points above the minimum shows as at risk.'),
      { heading: 'Early-warning tiers' },
      num('tier2Pct', 'Tier 2 below (%)', 'Overall rate across courses.', 'third'),
      num('tier2Recent', 'or unexcused in 14 days', null, 'third'),
      num('tier2Consecutive', 'or absences in a row', null, 'third'),
      num('tier3Pct', 'Tier 3 below (%)', 'Must be below the Tier 2 threshold.', 'half'),
      num('tier3Unexcused', 'or unexcused absences in the term', 'Must be higher than the Tier 2 count.', 'half'),
      { heading: 'Registers and check-in' },
      num('lockHours', 'Register lock (hours after class)', 'After this only the attendance office can change a register, with a reason.', 'third'),
      num('lateThresholdMin', 'Self check-in late after (min)', 'Minutes after the class start.', 'third'),
      num('examEarlyMin', 'Exam check-in opens (min before)', null, 'third'),
      num('examLateMin', 'Exam arrival late after (min)', 'Minutes after the exam start.', 'half')
    ],
    onSubmit: v => { const r = commit(ctx.store, x => saveRules(x, v, ctx.user, Date.now())); if (r.ok) toast(r.unchanged ? 'No changes.' : `Saved ${r.changed.length} setting${r.changed.length === 1 ? '' : 's'}. Standings, tiers and windows now use the new values.`, r.unchanged ? 'info' : 'ok'); return asForm(r); } });
  return card({ title: 'Attendance rules', subtitle: 'Every percentage, tier, lock and window in the app reads these values. Changes are audited.', body: form.el });
}

async function codeDialog(ctx, c = null) {
  const sys = c && SYSTEM_CODES.includes(c.code);
  let res = null;
  const v = await formDialog({ title: c ? `Edit code ${c.code}` : 'Add attendance code', submitLabel: c ? 'Save code' : 'Add code',
    intro: sys ? h('p', { class: 'k-muted' }, 'This code is used by the rules (registers, excuses, self check-in): its letters and category stay fixed.') : null,
    fields: [
      { name: 'code', label: 'Code', required: true, value: c?.code || '', maxlength: 3, width: 'third', readonly: sys || null, hint: '1 to 3 letters.' },
      { name: 'label', label: 'Label', required: true, value: c?.label || '', maxlength: 40, width: 'third' },
      { name: 'tone', label: 'Colour', type: 'select', value: c?.tone ?? 'info', options: CODE_TONES, width: 'third' },
      { name: 'category', label: 'Category', type: 'select', required: true, value: c?.category || 'ABSENT', options: CATEGORIES.map(x => [x, CAT_LABEL[x]]), width: 'half' },
      { name: 'excused', label: 'Excused (not held against the student)', type: 'checkbox', value: !!c?.excused },
      { name: 'countsPresent', label: 'Counts as present for the percentage', type: 'checkbox', value: c ? !!c.countsPresent : false, hint: 'Excused codes that do not count as present are left out of the percentage entirely.' }
    ],
    onSubmit: values => { const r = commit(ctx.store, x => saveCode(x, values, c?.code || null, ctx.user, Date.now())); res = r; return asForm(r); } });
  if (v && res?.ok) toast(c ? 'Code saved.' : `Code ${res.code.code} added.`);
}

function codesTab(ctx) {
  const st = ctx.state;
  return card({ title: 'Attendance codes', subtitle: 'Codes lecturers can use on registers. Codes used by the rules cannot be deactivated; codes already used in registers cannot be deleted.', actions: [button('Add code', () => codeDialog(ctx), 'primary', { size: 'sm' })],
    body: dataTable({
      id: 'codes', caption: 'Attendance codes', rows: st.codes, pageSize: 20,
      columns: [
        { key: 'code', label: 'Code', render: c => codeChip(st, c.code) },
        { key: 'label', label: 'Label', primary: true },
        { key: 'cat', label: 'Category', render: c => `${CAT_LABEL[c.category]}${c.excused ? ', excused' : ''}` },
        { key: 'eff', label: 'Effect on the percentage', render: c => EFFECT[classify(c)] },
        { key: 'active', label: 'Status', render: c => c.active ? h('span', { class: 'k-badge ok' }, 'Active') : h('span', { class: 'k-badge' }, 'Inactive') },
        { key: 'use', label: 'In use', hideSm: true, render: c => codeInUse(st, c.code) ? 'Yes' : 'No' }
      ],
      actions: c => {
        const out = [button('Edit', () => codeDialog(ctx, c), 'ghost', { size: 'xs', aria: `Edit code ${c.code}` })];
        if (!SYSTEM_CODES.includes(c.code)) {
          out.push(button(c.active ? 'Deactivate' : 'Activate', () => { const r = commit(ctx.store, x => setCodeActive(x, c.code, !c.active, ctx.user, Date.now())); r.ok ? toast(c.active ? `${c.code} deactivated: it no longer appears on registers.` : `${c.code} activated.`) : toast(r.error, 'error'); }, 'ghost', { size: 'xs' }));
          if (!codeInUse(st, c.code)) out.push(button('Delete', async () => { if (await confirmDialog({ title: `Delete code ${c.code}?`, message: 'It is not used in any register.', confirmLabel: 'Delete', danger: true })) { const r = commit(ctx.store, x => deleteCode(x, c.code, ctx.user, Date.now())); r.ok ? toast('Code deleted.') : toast(r.error, 'error'); } }, 'ghost', { size: 'xs' }));
        }
        return out;
      }
    }) });
}

function templatesTab(ctx) {
  const st = ctx.state, rule = view.tpl, t = st.settings.templates[rule] || DEFAULT_TEMPLATES[rule];
  const sample = { name: 'Abebe', course: 'SE-401 Software Architecture', date: date(Date.now()), detail: rule === 'EXCUSE' ? 'approved' : rule === 'TIER' ? 'Tier 2 (early contact)' : rule === 'BARRED' ? '78.6%, below the 85% minimum' : '' };
  const preview = h('div', { class: 'ec-tpl-preview', 'aria-live': 'polite' });
  const form = createForm({ submitLabel: 'Save template',
    fields: [
      { name: 'subject', label: 'Subject', required: true, value: t.subject, maxlength: 120, validate: v => { const r = validateTemplate({ subject: v, body: 'x' }); return !r.ok && r.field === 'subject' ? r.error : null; } },
      { name: 'body', label: 'Message', type: 'textarea', required: true, value: t.body, maxlength: 600, rows: 5, hint: `Placeholders: ${PLACEHOLDERS.map(p => `{${p}}`).join(' ')}`, validate: v => { const r = validateTemplate({ subject: 'x', body: v }); return !r.ok && r.field === 'body' ? r.error : null; } }
    ],
    onSubmit: v => { const r = commit(ctx.store, x => saveTemplate(x, rule, v, ctx.user, Date.now())); if (r.ok) toast('Template saved. New messages use it.'); return asForm(r); } });
  const paint = () => { const v = form.values(); clear(preview).append(h('p', { class: 'k-label' }, 'Preview with sample values'), h('p', null, h('b', null, fillTemplate(v.subject, sample))), h('p', null, fillTemplate(v.body, sample))); };
  form.el.addEventListener('input', paint); paint();
  return card({ title: 'Notification templates', subtitle: 'Wording of the messages the rules write to the outbox.',
    actions: [segmented({ label: 'Template', current: rule, onChange: k => { view.tpl = k; ctx.rerender(); }, items: Object.entries(NOTIFY_RULES) })],
    body: h('div', null, simLine('Email and SMS are simulated: messages go to the outbox, never to a provider.'), h('div', { class: 'k-grid two' }, form.el, preview)) });
}

export function settingsPage(ctx) {
  const tabs = segmented({ label: 'Settings section', current: view.tab, onChange: k => { view.tab = k; ctx.rerender(); }, items: [['term', 'Term & holidays'], ['rules', 'Rules & tiers'], ['codes', 'Attendance codes'], ['templates', 'Templates']] });
  const body = { term: termTab, rules: rulesTab, codes: codesTab, templates: templatesTab }[view.tab](ctx);
  return frag(pageHeader({ title: 'Settings', subtitle: 'Term calendar, attendance rules, codes and message templates. Every change is audited.' }), h('div', { class: 'ec-tabs' }, tabs), body);
}
