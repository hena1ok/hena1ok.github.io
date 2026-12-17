// Toasts, modal dialogs, confirm boxes and forms with inline validation.
import { h, clear, uidAttr } from './dom.js';

// ---------- Toasts ----------
let toastBox;
/** toast('Saved.', 'ok' | 'error' | 'info') — announced politely to screen readers. */
export function toast(message, tone = 'ok') {
  if (!toastBox) { toastBox = h('div', { class: 'k-toasts', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(toastBox); }
  const t = h('div', { class: `k-toast ${tone}` }, h('span', { class: 'k-toast-ico', 'aria-hidden': 'true' }, tone === 'error' ? '!' : tone === 'info' ? 'i' : '✓'), h('span', null, message));
  toastBox.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 250); }, tone === 'error' ? 5200 : 3600);
}

// ---------- Modal ----------
/**
 * openModal({ title, body, actions, size, onClose })
 *   body: Node | (close) => Node
 *   actions: [{ label, kind: 'primary'|'danger'|'ghost', onClick: (close) => any, type: 'submit' }]
 * Returns { close, el }. Esc and the × button close it; focus returns to the opener.
 */
export function openModal({ title, body, actions = [], size = 'md', onClose, describe }) {
  const opener = document.activeElement;
  const titleId = uidAttr('mt');
  let closed = false;
  const close = (value) => {
    if (closed) return; closed = true;
    dlg.close(); dlg.remove();
    if (opener && opener.focus && document.contains(opener)) opener.focus();
    onClose && onClose(value);
  };
  const foot = actions.length ? h('div', { class: 'k-modal-foot' }, actions.map(a => h('button', {
    type: a.type === 'submit' ? 'submit' : 'button', form: a.form || null,
    class: `k-btn ${a.kind || 'ghost'}`, onclick: a.type === 'submit' ? null : () => a.onClick ? a.onClick(close) : close(null)
  }, a.label))) : null;
  const dlg = h('dialog', { class: `k-modal ${size}`, 'aria-labelledby': titleId, 'aria-describedby': describe || null },
    h('div', { class: 'k-modal-head' }, h('h2', { id: titleId }, title),
      h('button', { type: 'button', class: 'k-icon-btn', 'aria-label': 'Close dialog', onclick: () => close(null) }, '×')),
    h('div', { class: 'k-modal-body' }, typeof body === 'function' ? body(close) : body),
    foot);
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(null); });
  dlg.addEventListener('click', e => { if (e.target === dlg) close(null); }); // click on backdrop
  document.body.appendChild(dlg);
  dlg.showModal();
  const first = dlg.querySelector('.k-modal-body input:not([type=hidden]):not([disabled]), .k-modal-body select, .k-modal-body textarea');
  (first || dlg.querySelector('.k-modal-foot .primary, .k-modal-foot .danger, .k-modal-foot button'))?.focus();
  return { close, el: dlg };
}

/** confirmDialog({ title, message, confirmLabel, danger }) -> Promise<boolean> */
export function confirmDialog({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false }) {
  return new Promise(resolve => {
    let result = false;
    openModal({
      title, size: 'sm', body: h('p', { class: 'k-muted' }, message),
      onClose: () => resolve(result),
      actions: [
        { label: cancelLabel, kind: 'ghost' },
        { label: confirmLabel, kind: danger ? 'danger' : 'primary', onClick: close => { result = true; close(true); } }
      ]
    });
  });
}

/** alertDialog({ title, body }) — information only, one Close button. */
export function infoDialog({ title, body, size = 'md' }) {
  return openModal({ title, body, size, actions: [{ label: 'Close', kind: 'primary' }] });
}

// ---------- Forms ----------
/**
 * createForm({ fields, submitLabel, cancelLabel, onCancel, onSubmit, intro, id })
 *
 * fields: array of
 *   { name, label, type, value, required, options, placeholder, hint, min, max, step, maxlength, autocomplete,
 *     validate: (value, values) => 'message' | null, width: 'half' | 'third', readonly, rows, showIf: values => bool }
 *   type: text | email | password | number | money | date | datetime-local | time | tel | select | textarea | checkbox | search
 *   options (select): ['A','B'] or [['value','Label'], ...]
 *   or a DOM Node to insert as-is, or { heading: 'Text' } for a section heading.
 *
 * onSubmit(values) may return (or resolve to):
 *   undefined / true          -> success
 *   { errors: { field: msg } } -> shown under those fields
 *   { error: 'message' }       -> shown above the buttons
 *   'message'                  -> same as { error }
 * values: numbers for number/money fields ('' if empty), booleans for checkboxes, trimmed strings otherwise
 * (passwords are not trimmed).
 *
 * Returns { el, values(), setErrors(map), setError(msg), reset(), focusFirstError() }.
 */
export function createForm({ fields, submitLabel = 'Save', cancelLabel, onCancel, onSubmit, intro, id, inline = false }) {
  const formId = id || uidAttr('form');
  const controls = new Map();     // name -> { field, input, errEl, wrap }
  const formErr = h('div', { class: 'k-form-error', role: 'alert', hidden: true });
  let busy = false;

  const build = f => {
    if (f instanceof Node) return f;
    if (f.heading) return h('h3', { class: 'k-form-heading' }, f.heading);
    const inputId = uidAttr('f'), errId = inputId + '-err', hintId = inputId + '-hint';
    const common = { id: inputId, name: f.name, 'aria-describedby': [f.hint ? hintId : null, errId].filter(Boolean).join(' '),
      required: !!f.required, readonly: f.readonly || null, autocomplete: f.autocomplete || null, placeholder: f.placeholder || null };
    let input;
    if (f.type === 'select') {
      input = h('select', common, (f.placeholderOption ? [h('option', { value: '' }, f.placeholderOption)] : []).concat((f.options || []).map(o => {
        const [v, l] = Array.isArray(o) ? o : [o, o];
        return h('option', { value: v, selected: String(v) === String(f.value ?? '') }, l);
      })));
    } else if (f.type === 'textarea') {
      input = h('textarea', { ...common, rows: f.rows || 3, maxlength: f.maxlength || null });
      input.value = f.value ?? '';
    } else if (f.type === 'checkbox') {
      input = h('input', { ...common, type: 'checkbox', checked: !!f.value });
    } else {
      const type = f.type === 'money' ? 'number' : (f.type || 'text');
      input = h('input', { ...common, type, value: f.value ?? '', min: f.min ?? (f.type === 'money' ? 0 : null), max: f.max ?? null,
        step: f.step ?? (f.type === 'money' ? '0.01' : null), maxlength: f.maxlength || null, inputmode: f.type === 'money' ? 'decimal' : (f.inputmode || null) });
    }
    const errEl = h('p', { class: 'k-field-error', id: errId, hidden: true });
    const wrap = f.type === 'checkbox'
      ? h('div', { class: `k-field check ${f.width || ''}` }, h('label', { for: inputId, class: 'k-check' }, input, h('span', null, f.label)), f.hint ? h('p', { class: 'k-hint', id: hintId }, f.hint) : null, errEl)
      : h('div', { class: `k-field ${f.width || ''}` }, h('label', { for: inputId }, f.label, f.required ? h('span', { class: 'k-req', 'aria-hidden': 'true' }, ' *') : null),
          input, f.hint ? h('p', { class: 'k-hint', id: hintId }, f.hint) : null, errEl);
    controls.set(f.name, { field: f, input, errEl, wrap });
    input.addEventListener('blur', () => { if (input.value !== '' || input.dataset.touched) check(f.name); });
    input.addEventListener('input', () => { input.dataset.touched = '1'; if (input.getAttribute('aria-invalid') === 'true') check(f.name); formErr.hidden = true; refreshVisibility(); });
    input.addEventListener('change', () => refreshVisibility());
    return wrap;
  };

  const body = h('div', { class: 'k-form-grid' }, fields.map(build));
  const buttons = h('div', { class: 'k-form-actions' },
    cancelLabel ? h('button', { type: 'button', class: 'k-btn ghost', onclick: () => onCancel && onCancel() }, cancelLabel) : null,
    h('button', { type: 'submit', class: 'k-btn primary' }, submitLabel));
  const el = h('form', { class: 'k-form' + (inline ? ' inline' : ''), id: formId, novalidate: true }, intro || null, body, formErr, buttons);

  function readValue(c) {
    const { field: f, input } = c;
    if (f.type === 'checkbox') return input.checked;
    if (f.type === 'number' || f.type === 'money') return input.value === '' ? '' : Number(input.value);
    if (f.type === 'password') return input.value;
    return input.value.trim();
  }
  function values() { const v = {}; controls.forEach((c, k) => { if (!c.wrap.hidden) v[k] = readValue(c); }); return v; }
  function setFieldError(name, msg) {
    const c = controls.get(name); if (!c) return;
    c.errEl.textContent = msg || ''; c.errEl.hidden = !msg;
    c.input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    c.wrap.classList.toggle('invalid', !!msg);
  }
  function check(name) {
    const c = controls.get(name); if (!c || c.wrap.hidden) return null;
    const f = c.field, v = readValue(c), all = values();
    let msg = null;
    if (f.required && (v === '' || v === false || v == null)) msg = f.requiredMessage || (f.type === 'select' ? `Choose ${f.label.toLowerCase()}.` : f.type === 'checkbox' ? 'This is required.' : `Enter ${f.label.toLowerCase()}.`);
    else if (v !== '' && f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) msg = 'Enter a valid email address.';
    else if (v !== '' && (f.type === 'number' || f.type === 'money') && isNaN(v)) msg = 'Enter a number.';
    else if (v !== '' && f.min != null && (f.type === 'number' || f.type === 'money') && v < f.min) msg = `Must be at least ${f.min}.`;
    else if (v !== '' && f.max != null && (f.type === 'number' || f.type === 'money') && v > f.max) msg = `Must be at most ${f.max}.`;
    if (!msg && f.validate) msg = f.validate(v, all) || null;
    setFieldError(name, msg);
    return msg;
  }
  function refreshVisibility() {
    const all = values();
    controls.forEach(c => { if (c.field.showIf) { const show = !!c.field.showIf(all); c.wrap.hidden = !show; if (!show) setFieldError(c.field.name, null); } });
  }
  function focusFirstError() { for (const c of controls.values()) if (c.input.getAttribute('aria-invalid') === 'true') { c.input.focus(); return; } }
  function setErrors(map) { Object.entries(map || {}).forEach(([k, m]) => setFieldError(k, m)); focusFirstError(); }
  function setError(msg) { formErr.textContent = msg || ''; formErr.hidden = !msg; }

  el.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    let bad = false;
    controls.forEach((c, k) => { if (check(k)) bad = true; });
    if (bad) { focusFirstError(); return; }
    busy = true; el.setAttribute('aria-busy', 'true');
    try {
      const r = await onSubmit(values());
      if (typeof r === 'string') setError(r);
      else if (r && r.errors) setErrors(r.errors);
      else if (r && r.error) setError(r.error);
    } finally { busy = false; el.removeAttribute('aria-busy'); }
  });
  refreshVisibility();
  return { el, values, setErrors, setError, focusFirstError, reset: () => { el.reset(); controls.forEach((c, k) => setFieldError(k, null)); setError(null); refreshVisibility(); } };
}

/**
 * formDialog({ title, fields, submitLabel, onSubmit, intro, size }) -> Promise<values | null>
 * onSubmit has the same return contract as createForm; the dialog closes on success.
 */
export function formDialog({ title, fields, submitLabel = 'Save', onSubmit = () => {}, intro, size = 'md' }) {
  return new Promise(resolve => {
    let result = null, modal;
    const form = createForm({
      fields, submitLabel, intro, cancelLabel: 'Cancel', onCancel: () => modal.close(null),
      onSubmit: async v => { const r = await onSubmit(v); if (r && (typeof r === 'string' || r.errors || r.error)) return r; result = v; modal.close(v); }
    });
    modal = openModal({ title, size, body: form.el, onClose: () => resolve(result) });
  });
}

/** Small helper for a value that loads: shows a skeleton for `ms` before rendering (to make loading states visible). */
export function skeleton(lines = 3) {
  return h('div', { class: 'k-skeleton', 'aria-hidden': 'true' }, Array.from({ length: lines }, (_, i) => h('span', { style: { width: `${90 - i * 12}%` } })));
}

export { clear };
