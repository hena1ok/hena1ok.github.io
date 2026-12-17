// Data table with search, filters, sorting, pagination, empty states and a stacked layout on small screens.
//
//   dataTable({
//     id: 'accounts',                 // keeps search/sort/page/filters across re-renders (in memory)
//     caption: 'Accounts',            // for screen readers
//     columns: [{ key, label, render: row => Node|string, sort: true | row => value, align: 'right', primary: true }],
//     rows,
//     search: { placeholder: 'Search accounts', fields: [row => row.name, 'number'] },
//     filters: [{ key: 'status', label: 'Status', options: [['ACTIVE','Active'], ...], test: (row, v) => row.status === v }],
//     sort: { key: 'date', dir: 'desc' },
//     pageSize: 10,
//     actions: row => [Node, ...],    // rendered in a last "Actions" column
//     toolbar: Node,                  // extra controls on the right of the toolbar (e.g. "New account" button)
//     empty: { title: 'No accounts yet', text: '...', action: Node }
//   })
import { h, clear } from './dom.js';
import { num } from './format.js';

const memory = new Map();

export function dataTable(opts) {
  const { id, columns, rows, search, filters = [], pageSize = 10, actions, toolbar, empty = {}, caption, rowClass } = opts;
  const st = (id && memory.get(id)) || { q: '', f: {}, sort: opts.sort || null, page: 1 };
  if (id) memory.set(id, st);

  const colKey = c => c.key || c.label;
  const sortVal = (c, r) => typeof c.sort === 'function' ? c.sort(r) : (r[c.key] ?? '');
  const cmp = (a, b) => (typeof a === 'number' && typeof b === 'number') ? a - b : String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });

  function filtered() {
    let out = rows;
    const q = st.q.trim().toLowerCase();
    if (q && search) out = out.filter(r => search.fields.some(f => String(typeof f === 'function' ? f(r) : r[f] ?? '').toLowerCase().includes(q)));
    for (const f of filters) { const v = st.f[f.key]; if (v) out = out.filter(r => f.test(r, v)); }
    if (st.sort) {
      const c = columns.find(x => colKey(x) === st.sort.key && x.sort);
      if (c) { const d = st.sort.dir === 'desc' ? -1 : 1; out = out.slice().sort((a, b) => d * cmp(sortVal(c, a), sortVal(c, b))); }
    }
    return out;
  }

  const results = h('div', { class: 'k-table-results' });
  const status = h('p', { class: 'k-table-count', 'aria-live': 'polite' });
  const anyFilter = () => !!st.q.trim() || filters.some(f => st.f[f.key]);

  const searchInput = search ? h('input', { type: 'search', class: 'k-input', value: st.q, placeholder: search.placeholder || 'Search', 'aria-label': search.placeholder || 'Search',
    oninput: e => { st.q = e.target.value; st.page = 1; paint(); } }) : null;
  const filterEls = filters.map(f => h('select', { class: 'k-input', 'aria-label': f.label, onchange: e => { st.f[f.key] = e.target.value; st.page = 1; paint(); } },
    h('option', { value: '' }, `All ${f.label.toLowerCase()}`),
    f.options.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: st.f[f.key] === String(v) }, l); })));

  const bar = (search || filters.length || toolbar) ? h('div', { class: 'k-table-bar' },
    h('div', { class: 'k-table-filters' }, searchInput, filterEls), toolbar ? h('div', { class: 'k-table-tools' }, toolbar) : null) : null;

  function clearFilters() { st.q = ''; st.f = {}; st.page = 1; if (searchInput) searchInput.value = ''; filterEls.forEach(s => { s.value = ''; }); paint(); searchInput && searchInput.focus(); }

  function paint() {
    clear(results);
    const list = filtered();
    const pages = Math.max(1, Math.ceil(list.length / pageSize));
    if (st.page > pages) st.page = pages;
    const start = (st.page - 1) * pageSize, slice = list.slice(start, start + pageSize);
    status.textContent = list.length ? `Showing ${num(start + 1)}–${num(start + slice.length)} of ${num(list.length)}` : '';

    if (!rows.length) {
      results.append(h('div', { class: 'k-empty' }, h('div', { class: 'k-empty-mark', 'aria-hidden': 'true' }, '∅'),
        h('h3', null, empty.title || 'Nothing here yet'), empty.text ? h('p', null, empty.text) : null, empty.action || null));
      return;
    }
    if (!list.length) {
      results.append(h('div', { class: 'k-empty' }, h('h3', null, 'No matches'), h('p', null, 'Nothing matches the current search or filters.'),
        anyFilter() ? h('button', { type: 'button', class: 'k-btn ghost sm', onclick: clearFilters }, 'Clear filters') : null));
      return;
    }
    const cols = actions ? [...columns, { label: 'Actions', key: '__actions', render: r => h('div', { class: 'k-row-actions' }, actions(r)), align: 'right' }] : columns;
    const thead = h('thead', null, h('tr', null, cols.map(c => {
      const key = colKey(c), on = st.sort && st.sort.key === key;
      const cls = [c.align ? 'al-' + c.align : '', c.hideSm ? 'hide-sm' : ''].join(' ').trim() || null;
      if (!c.sort) return h('th', { scope: 'col', class: cls }, c.label);
      return h('th', { scope: 'col', class: cls, 'aria-sort': on ? (st.sort.dir === 'desc' ? 'descending' : 'ascending') : 'none' },
        h('button', { type: 'button', class: 'k-sort', onclick: () => { st.sort = on ? { key, dir: st.sort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }; paint(); } },
          c.label, h('span', { class: 'k-sort-ico', 'aria-hidden': 'true' }, on ? (st.sort.dir === 'desc' ? '↓' : '↑') : '↕')));
    })));
    const tbody = h('tbody', null, slice.map(r => h('tr', { class: rowClass ? rowClass(r) : null }, cols.map(c => {
      const v = c.render ? c.render(r) : r[c.key];
      const cls = [c.align ? 'al-' + c.align : '', c.primary ? 'primary' : '', c.hideSm ? 'hide-sm' : ''].join(' ').trim() || null;
      return h('td', { class: cls, 'data-label': c.label === 'Actions' ? '' : c.label }, v == null || v === '' ? '—' : v);
    }))));
    results.append(h('div', { class: 'k-table-wrap' }, h('table', { class: 'k-table' }, caption ? h('caption', { class: 'sr-only' }, caption) : null, thead, tbody)));
    if (pages > 1) results.append(h('nav', { class: 'k-pager', 'aria-label': (caption || 'Table') + ' pages' },
      h('button', { type: 'button', class: 'k-btn ghost sm', disabled: st.page === 1, onclick: () => { st.page--; paint(); } }, '← Previous'),
      h('span', null, `Page ${st.page} of ${pages}`),
      h('button', { type: 'button', class: 'k-btn ghost sm', disabled: st.page === pages, onclick: () => { st.page++; paint(); } }, 'Next →')));
  }
  paint();
  return h('div', { class: 'k-table-box' }, bar, status, results);
}

/** Forget remembered table state (e.g. on sign-out or reset). */
export function resetTables() { memory.clear(); }
