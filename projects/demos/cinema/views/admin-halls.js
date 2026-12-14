// Administrator: halls and the seat layout editor (rows, seats per row, VIP rows, aisles, prices) with a live preview.
import { h, clear } from '../../kit/dom.js';
import { pageHeader, card, emptyState, linkButton, button } from '../../kit/shell.js';
import { createForm, formDialog, confirmDialog, toast } from '../../kit/ui.js';
import { dataTable } from '../../kit/table.js';
import { num, plural } from '../../kit/format.js';
import { hallOf, hallCapacity, validateHall, canDeleteHall, parseList, rowLetter, etb, showStatus } from '../rules.js';
import { frag, seatMap } from './common.js';

const vipCount = hall => hall.vipRows.length * hall.seatsPerRow;
const upcomingIn = (s, id) => s.showtimes.filter(x => x.hallId === id && x.status !== 'CANCELLED' && showStatus(s, x) === 'UPCOMING').length;

async function newHall(ctx) {
  const v = await formDialog({
    title: 'New hall', submitLabel: 'Create and edit layout',
    intro: h('p', { class: 'k-muted' }, 'Start with the basic size. You can set VIP rows and aisles on the next screen.'),
    fields: [
      { name: 'name', label: 'Hall name', required: true, maxlength: 40 },
      { name: 'rows', label: 'Rows', type: 'number', required: true, min: 1, max: 20, step: 1, value: 6, width: 'half' },
      { name: 'seatsPerRow', label: 'Seats per row', type: 'number', required: true, min: 4, max: 24, step: 1, value: 10, width: 'half' },
      { name: 'stdPrice', label: 'Standard price (ETB)', type: 'money', required: true, value: 150, width: 'half' },
      { name: 'vipPrice', label: 'VIP price (ETB)', type: 'money', required: true, value: 250, width: 'half' }
    ],
    onSubmit: values => {
      const r = validateHall(ctx.state, { ...values, vipRows: '', aisles: '' });
      if (!r.ok) return { errors: r.errors };
      let id;
      ctx.store.update(s => { id = ctx.store.nextId('hall'); s.halls.push({ id, ...r.value }); });
      setTimeout(() => ctx.go(`/admin/halls/${id}`), 0);
    }
  });
  if (v) toast(`${v.name} created.`);
}

async function deleteHall(ctx, hall) {
  const chk = canDeleteHall(ctx.state, hall.id);
  if (!chk.ok) { toast(chk.error, 'error'); return false; }
  const ok = await confirmDialog({ title: `Delete ${hall.name}?`, message: 'The hall and its seat layout are removed. It has no showtimes. This cannot be undone.', confirmLabel: 'Delete hall', danger: true });
  if (!ok) return false;
  ctx.store.update(s => { s.halls = s.halls.filter(x => x.id !== hall.id); });
  toast(`${hall.name} deleted.`);
  return true;
}

export function adminHalls(ctx) {
  const s = ctx.state;
  return frag(
    pageHeader({ title: 'Halls', subtitle: 'Screens, seat layouts and seat prices.', actions: [button('New hall', () => newHall(ctx), 'primary')] }),
    card({
      body: dataTable({
        id: 'adm-halls', caption: 'Halls', rows: s.halls,
        search: { placeholder: 'Search halls', fields: ['name'] },
        sort: { key: 'name', dir: 'asc' },
        columns: [
          { key: 'name', label: 'Hall', primary: true, sort: true, render: x => h('a', { href: `#/admin/halls/${x.id}` }, x.name) },
          { key: 'layout', label: 'Layout', render: x => `${x.rows} rows × ${x.seatsPerRow} seats` },
          { key: 'cap', label: 'Capacity', align: 'right', sort: x => hallCapacity(x), render: x => num(hallCapacity(x)) },
          { key: 'vip', label: 'VIP seats', align: 'right', sort: x => vipCount(x), render: x => `${num(vipCount(x))}${x.vipRows.length ? ` (rows ${x.vipRows.join(', ')})` : ''}` },
          { key: 'price', label: 'Prices', render: x => `${etb(x.stdPrice)} / ${etb(x.vipPrice)} VIP` },
          { key: 'up', label: 'Upcoming shows', align: 'right', sort: x => upcomingIn(s, x.id), render: x => num(upcomingIn(s, x.id)) }
        ],
        actions: x => [
          linkButton('Edit layout', `#/admin/halls/${x.id}`, 'ghost', 'xs'),
          button('Delete', () => deleteHall(ctx, x), 'danger', { size: 'xs', aria: `Delete ${x.name}` })
        ],
        empty: { title: 'No halls yet', text: 'Add a hall to start scheduling showtimes.', action: button('New hall', () => newHall(ctx), 'primary', { size: 'sm' }) }
      })
    }));
}

/** Lenient layout from form values for the preview (invalid numbers are clamped). */
function previewHall(v, fallback) {
  const clamp = (n, lo, hi, d) => Number.isFinite(Number(n)) && n !== '' ? Math.max(lo, Math.min(hi, Math.round(Number(n)))) : d;
  const rows = clamp(v.rows, 1, 20, fallback.rows), per = clamp(v.seatsPerRow, 4, 24, fallback.seatsPerRow);
  return {
    name: v.name || fallback.name, rows, seatsPerRow: per,
    vipRows: parseList(v.vipRows).filter(r => /^[A-Z]$/.test(r) && r.charCodeAt(0) - 65 < rows),
    aisles: parseList(v.aisles).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n < per),
    stdPrice: Number(v.stdPrice) || fallback.stdPrice, vipPrice: Number(v.vipPrice) || fallback.vipPrice
  };
}

export function adminHallDetail(ctx) {
  const s = ctx.state, hall = hallOf(s, ctx.params.id);
  const crumbs = [{ label: 'Halls', href: '#/admin/halls' }];
  if (!hall) return frag(pageHeader({ title: 'Hall not found', crumbs: [...crumbs, { label: 'Not found' }] }), emptyState({ title: 'This hall does not exist', action: linkButton('All halls', '#/admin/halls', 'primary') }));
  const preview = h('div', { class: 'cn-hall-preview' });
  const summary = h('span', { 'aria-live': 'polite' });
  const form = createForm({
    id: 'cn-hall-form', submitLabel: 'Save layout',
    fields: [
      { name: 'name', label: 'Hall name', required: true, value: hall.name, maxlength: 40 },
      { name: 'rows', label: 'Rows', type: 'number', required: true, min: 1, max: 20, step: 1, value: hall.rows, width: 'half', hint: `Lettered A to ${rowLetter(hall.rows - 1)} from the screen.` },
      { name: 'seatsPerRow', label: 'Seats per row', type: 'number', required: true, min: 4, max: 24, step: 1, value: hall.seatsPerRow, width: 'half' },
      { name: 'vipRows', label: 'VIP rows', value: hall.vipRows.join(', '), hint: 'Row letters, e.g. G, H. Leave empty for no VIP seats.', width: 'half' },
      { name: 'aisles', label: 'Aisles after seat', value: hall.aisles.join(', '), hint: 'Seat numbers an aisle follows, e.g. 3, 9.', width: 'half' },
      { name: 'stdPrice', label: 'Standard price (ETB)', type: 'money', required: true, value: hall.stdPrice, width: 'half' },
      { name: 'vipPrice', label: 'VIP price (ETB)', type: 'money', required: true, value: hall.vipPrice, width: 'half' }
    ],
    onSubmit: values => {
      const r = validateHall(ctx.state, { ...values, id: hall.id });
      if (!r.ok) return { errors: r.errors };
      ctx.store.update(st => { Object.assign(st.halls.find(x => x.id === hall.id), r.value); });
      toast(`${r.value.name} saved. New bookings use the new layout and prices.`);
    }
  });
  function paintPreview() {
    const p = previewHall(form.values(), hall);
    clear(preview);
    preview.append(seatMap({ hall: p, readOnly: true, caption: `Preview of ${p.name}: ${p.rows} rows of ${p.seatsPerRow} seats` }).el);
    summary.textContent = `${plural(hallCapacity(p), 'seat')} in total, ${plural(p.vipRows.length * p.seatsPerRow, 'VIP seat')}.`;
  }
  form.el.addEventListener('input', paintPreview);
  paintPreview();
  return frag(
    pageHeader({ title: hall.name, subtitle: 'Seat layout editor', crumbs: [...crumbs, { label: hall.name }],
      actions: [button('Delete hall', async () => { if (await deleteHall(ctx, hall)) ctx.go('/admin/halls'); }, 'danger')] }),
    h('div', { class: 'k-grid side cn-hall-edit' },
      card({ title: 'Preview', subtitle: summary, body: preview }),
      card({ title: 'Layout and prices', subtitle: 'Seats already sold for upcoming shows must stay in the layout. Existing bookings keep the price they were sold at.', body: form.el })));
}
