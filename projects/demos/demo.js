// Shared helpers for the in-browser project demos. Everything stays in this browser (memory + localStorage).
(() => {
  'use strict';

  // ---- DOM builder: h('div', {class:'x', onclick: fn}, 'text', childNode, [more]) — text is always set safely
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v; // only ever used with static strings from this code
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'selected' || k === 'disabled') el[k] = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    add(el, kids);
    return el;
  }
  function add(el, kids) {
    for (const k of kids.flat(Infinity)) {
      if (k == null || k === false) continue;
      el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
    }
  }
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clear = el => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

  // ---- Persistent store with seed data and reset
  function store(key, seed) {
    const k = 'hy-demo:' + key;
    let data;
    try { data = JSON.parse(localStorage.getItem(k)); } catch { data = null; }
    if (!data) data = seed();
    const api = {
      get data() { return data; },
      save() { try { localStorage.setItem(k, JSON.stringify(data)); } catch {} },
      reset() { data = seed(); try { localStorage.removeItem(k); } catch {} api.save(); }
    };
    api.save();
    return api;
  }

  // ---- Toasts (announced to screen readers)
  let toastBox;
  function toast(msg, type = '') {
    if (!toastBox) {
      toastBox = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
      document.body.appendChild(toastBox);
    }
    const t = h('div', { class: 'toast ' + type }, msg);
    toastBox.appendChild(t);
    setTimeout(() => t.remove(), 3600);
  }

  // ---- Modal dialog. body: Node or array; returns a promise of the clicked action value (or null).
  // actions: [{label, value, cls, submit}] — a submit action runs `validate(form)` first; return a string to show an error.
  function modal({ title, body, actions = [{ label: 'Close', value: null }], validate }) {
    return new Promise(resolve => {
      const errBox = h('div', { class: 'form-err', role: 'alert', hidden: true });
      const form = h('form', { method: 'dialog', novalidate: true },
        h('div', { class: 'm-head' }, h('h2', null, title),
          h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: () => done(null) }, '×')),
        body, errBox,
        h('div', { class: 'm-foot' }, actions.map(a =>
          h('button', { type: a.submit ? 'submit' : 'button', class: 'btn sm ' + (a.cls || ''), 'data-v': a.value ?? '',
            onclick: a.submit ? null : () => done(a.value ?? null) }, a.label))));
      const dlg = h('dialog', { class: 'modal', 'aria-label': title }, form);
      form.addEventListener('submit', e => {
        e.preventDefault();
        const sub = actions.find(a => a.submit);
        const msg = validate ? validate(form) : null;
        if (msg) { errBox.textContent = msg; errBox.hidden = false; return; }
        done(sub ? sub.value : true, form);
      });
      dlg.addEventListener('cancel', e => { e.preventDefault(); done(null); });
      function done(v, f) { dlg.close(); dlg.remove(); resolve(v === null ? null : { value: v, form: f || form }); }
      document.body.appendChild(dlg);
      dlg.showModal();
      const first = form.querySelector('input,select,textarea');
      (first || form.querySelector('.m-foot .btn:last-child'))?.focus();
    });
  }
  async function confirmBox(title, text, okLabel = 'Confirm', danger = false) {
    const r = await modal({ title, body: h('p', { class: 'muted' }, text),
      actions: [{ label: 'Cancel', value: null }, { label: okLabel, value: 'ok', cls: danger ? 'danger' : 'acc', submit: true }] });
    return !!r;
  }

  // ---- Form helpers
  function field(label, input, hint) {
    const id = input.id || ('f' + Math.random().toString(36).slice(2, 8));
    input.id = id;
    return h('div', { class: 'field' }, h('label', { for: id }, label), input, hint ? h('span', { class: 'hint' }, hint) : null);
  }
  function input(name, attrs = {}) { return h('input', { name, type: 'text', ...attrs }); }
  function select(name, options, value, attrs = {}) {
    return h('select', { name, ...attrs }, options.map(o => {
      const [v, l] = Array.isArray(o) ? o : [o, o];
      return h('option', { value: v, selected: String(v) === String(value) }, l);
    }));
  }
  const values = form => Object.fromEntries(new FormData(form).entries());

  // ---- Table builder. cols: [{label, get(row) -> Node|string, cls, sort: key}]
  function table(cols, rows, { empty = 'Nothing to show yet.', stack = true, sortState, onSort, caption } = {}) {
    if (!rows.length) return h('div', { class: 'empty' }, empty);
    return h('div', { class: 'tbl-wrap' + (stack ? ' stack' : '') },
      h('table', { class: 'tbl' },
        caption ? h('caption', { class: 'sr-only' }, caption) : null,
        h('thead', null, h('tr', null, cols.map(c => {
          if (!c.sort || !onSort) return h('th', { scope: 'col', class: c.cls || null }, c.label);
          const on = sortState && sortState.key === c.sort;
          return h('th', { scope: 'col', class: c.cls || null, 'aria-sort': on ? (sortState.dir > 0 ? 'ascending' : 'descending') : 'none' },
            h('button', { type: 'button', onclick: () => onSort(c.sort) }, c.label, on ? (sortState.dir > 0 ? ' ▲' : ' ▼') : ''));
        }))),
        h('tbody', null, rows.map(r => h('tr', null, cols.map(c => h('td', { class: c.cls || null, 'data-label': c.label }, c.get(r))))))));
  }

  // ---- Formatting
  const money = (n, cur = 'ETB') => cur + ' ' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pad = n => String(n).padStart(2, '0');
  const dt = d => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const day = d => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const uid = (p = '') => p + Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 6);
  const initials = s => String(s).split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();

  // ---- App chrome: top bar + role nav. tabs: [{id,label}]
  function chrome({ root, appName, mark, user, role, tabs, current, onTab, onSignOut, extra }) {
    clear(root);
    const nav = tabs && tabs.length ? h('nav', { class: 'app-nav', 'aria-label': appName + ' sections' },
      tabs.map(t => h('button', { type: 'button', 'aria-current': t.id === current ? 'page' : null, onclick: () => onTab(t.id) }, t.label))) : null;
    const body = h('div', { class: 'app-body', id: 'app-body', tabindex: '-1' });
    root.append(
      h('div', { class: 'app-bar' },
        h('div', { class: 'app-name' }, h('i', { 'aria-hidden': 'true' }, mark), appName),
        extra || null,
        user ? h('div', { class: 'app-user' }, h('span', { class: 'chip info' }, role), h('span', null, user),
          onSignOut ? h('button', { type: 'button', class: 'btn xs', onclick: onSignOut }, 'Sign out') : null) : null),
      nav, body);
    return body;
  }

  // ---- Reset button in the banner
  function onReset(fn) {
    const b = document.getElementById('reset-demo');
    if (b) b.addEventListener('click', async () => {
      if (await confirmBox('Reset demo data?', 'This puts every record in this demo back to the original sample data. Nothing outside this browser is affected.', 'Reset', true)) {
        fn(); toast('Demo data reset to the sample set.', 'ok');
      }
    });
  }

  // Visible marker for anything the original code does not do. Two forms:
  //   gap('text')        -> a callout block (top of a screen or dialog)
  //   gap('text', true)  -> a small inline chip; the text is its tooltip and screen-reader label
  function gap(text, inline) {
    if (inline) return h('span', { class: 'chip warn gap-chip', title: text, 'aria-label': 'Not in the original: ' + text }, 'not in original');
    return h('div', { class: 'gap', role: 'note' }, h('b', null, 'Not in the original code'), h('span', null, text));
  }
  window.Demo = { h, $, $$, clear, store, toast, modal, confirmBox, field, input, select, values, table, money, dt, day, uid, initials, chrome, onReset, gap };
})();
