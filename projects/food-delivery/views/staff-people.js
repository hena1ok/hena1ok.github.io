// Administrator: customers (view, deactivate) and delivery staff (CRUD, duty, availability).
import { h } from '../../kit/dom.js';
import { toast, formDialog, confirmDialog } from '../../kit/ui.js';
import { pageHeader, card, details, statCards, emptyState, linkButton, button, badge } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { num, date, dateTime, relative } from '../../kit/format.js';
import { setCustomerStatus, validateDriver, canDeleteDriver, driverAvailability, isActive, orderRef } from '../rules.js';
import { etb, frag, byId, fullName, statusBadge, availBadge, addressLine, vehicleLabel, keepFocus, AVAIL } from './util.js';

// ---------------------------------------------------------------- customers

const custStats = (orders, id) => {
  const mine = orders.filter(o => o.customerId === id);
  const delivered = mine.filter(o => o.status === 'DELIVERED');
  return { count: mine.length, spent: delivered.reduce((s, o) => s + o.total, 0), last: mine.reduce((m, o) => Math.max(m, o.createdAt), 0), active: mine.filter(isActive).length };
};

async function toggleCustomer(ctx, u) {
  const to = u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
  const check = setCustomerStatus(u, to, ctx.state.orders);
  if (!check.ok) return toast(check.error, 'error');
  const ok = await confirmDialog(to === 'INACTIVE'
    ? { title: `Deactivate ${fullName(u)}?`, message: 'They will not be able to sign in or place orders. Their order history is kept and you can reactivate the account later.', confirmLabel: 'Deactivate', danger: true }
    : { title: `Reactivate ${fullName(u)}?`, message: 'They will be able to sign in and order again.', confirmLabel: 'Reactivate' });
  if (!ok) return;
  ctx.store.update(s => { s.users.find(x => x.id === u.id).status = to; });
  toast(to === 'INACTIVE' ? `${fullName(u)} deactivated.` : `${fullName(u)} reactivated.`, 'info');
}

export function customersView(ctx) {
  const customers = ctx.state.users.filter(u => u.role === 'CUSTOMER');
  const stats = new Map(customers.map(u => [u.id, custStats(ctx.state.orders, u.id)]));
  const table = dataTable({
    id: 'fd-customers', caption: 'Customers', rows: customers, pageSize: 10, sort: { key: 'name', dir: 'asc' },
    search: { placeholder: 'Search name or email', fields: [u => fullName(u), 'email'] },
    filters: [{ key: 'status', label: 'Statuses', options: [['ACTIVE', 'Active'], ['INACTIVE', 'Deactivated']], test: (u, v) => u.status === v }],
    columns: [
      { key: 'name', label: 'Customer', sort: u => fullName(u), primary: true, render: u => h('a', { href: `#/manage/customers/${u.id}` }, fullName(u)) },
      { key: 'email', label: 'Email', sort: true, hideSm: true },
      { key: 'orders', label: 'Orders', align: 'right', sort: u => stats.get(u.id).count, render: u => num(stats.get(u.id).count) },
      { key: 'spent', label: 'Spent', align: 'right', sort: u => stats.get(u.id).spent, render: u => h('span', { class: 'k-amount' }, etb(stats.get(u.id).spent)) },
      { key: 'last', label: 'Last order', sort: u => stats.get(u.id).last, hideSm: true, render: u => stats.get(u.id).last ? relative(stats.get(u.id).last) : 'Never' },
      { key: 'status', label: 'Status', sort: true, render: u => u.status === 'ACTIVE' ? badge('Active', 'ok') : badge('Deactivated', 'bad') }
    ],
    actions: u => [linkButton('View', `#/manage/customers/${u.id}`, 'ghost', 'xs'),
      button(u.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate', () => toggleCustomer(ctx, u), u.status === 'ACTIVE' ? 'danger' : 'ghost', { size: 'xs', aria: `${u.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'} ${fullName(u)}` })],
    empty: { title: 'No customers yet', text: 'Customers appear here when they create an account.' }
  });
  return frag(pageHeader({ title: 'Customers', subtitle: `${num(customers.length)} accounts · ${num(customers.filter(u => u.status !== 'ACTIVE').length)} deactivated`, crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Customers' }] }), card({ body: table }));
}

export function customerDetailView(ctx) {
  const u = ctx.state.users.find(x => x.id === Number(ctx.params.id) && x.role === 'CUSTOMER');
  const crumbs = [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Customers', href: '#/manage/customers' }, { label: u ? fullName(u) : 'Not found' }];
  if (!u) return frag(pageHeader({ title: 'Customer not found', crumbs }), emptyState({ title: 'Customer not found', action: linkButton('All customers', '#/manage/customers', 'primary') }));
  const st = custStats(ctx.state.orders, u.id);
  const orders = ctx.state.orders.filter(o => o.customerId === u.id);
  const table = dataTable({
    id: `fd-cust-orders-${u.id}`, caption: `Orders by ${fullName(u)}`, rows: orders, pageSize: 8, sort: { key: 'createdAt', dir: 'desc' },
    columns: [
      { key: 'id', label: 'Order', sort: true, primary: true, render: o => h('a', { href: `#/manage/orders/${o.id}` }, orderRef(o.id)) },
      { key: 'createdAt', label: 'Placed', sort: true, render: o => dateTime(o.createdAt) },
      { key: 'rest', label: 'Restaurant', render: o => byId(ctx.state.restaurants, o.restaurantId)?.name || '—' },
      { key: 'total', label: 'Total', sort: true, align: 'right', render: o => h('span', { class: 'k-amount' }, etb(o.total)) },
      { key: 'status', label: 'Status', render: o => statusBadge(o) }
    ],
    empty: { title: 'No orders yet' }
  });
  return frag(
    pageHeader({ title: fullName(u), subtitle: u.email, crumbs, actions: [button(u.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate', () => toggleCustomer(ctx, u), u.status === 'ACTIVE' ? 'danger' : 'primary')] }),
    statCards([
      { label: 'Orders', value: num(st.count), tone: 'info' },
      { label: 'Spent (delivered)', value: etb(st.spent), tone: 'ok' },
      { label: 'In progress', value: num(st.active), tone: st.active ? 'warn' : '' },
      { label: 'Status', value: u.status === 'ACTIVE' ? 'Active' : 'Deactivated', tone: u.status === 'ACTIVE' ? 'ok' : 'bad' }
    ]),
    h('div', { class: 'k-grid two' },
      card({ title: 'Account', body: details([['Name', fullName(u)], ['Email', u.email], ['Phone', u.phone], ['Member since', date(u.createdAt)], ['Last order', st.last ? dateTime(st.last) : 'Never']]) }),
      card({ title: 'Addresses', body: (u.addresses || []).length ? h('ul', { class: 'fd-addresses' }, u.addresses.map(a => h('li', null, h('div', null, h('b', null, a.label), ' ', a.isDefault ? badge('Default', 'info') : null, h('p', { class: 'k-muted fd-small' }, addressLine(a)))))) : h('p', { class: 'k-muted' }, 'No saved addresses.') })),
    card({ title: 'Orders', body: table }));
}

// ---------------------------------------------------------------- delivery staff

function driverDialog(ctx, d = null) {
  formDialog({
    title: d ? `Edit ${d.name}` : 'New delivery person', submitLabel: d ? 'Save' : 'Add delivery person',
    fields: [
      { name: 'name', label: 'Full name', required: true, value: d?.name },
      { name: 'phone', label: 'Phone', type: 'tel', value: d?.phone, placeholder: '0900000123', hint: 'Sample format: 0900000 followed by three digits.', width: 'half' },
      { name: 'vehicle', label: 'Vehicle', type: 'select', required: true, value: d?.vehicle || 'MOTORBIKE', options: [['MOTORBIKE', 'Motorbike'], ['BICYCLE', 'Bicycle'], ['CAR', 'Car']], width: 'half' },
      { name: 'zone', label: 'Home zone (sub-city)', required: true, value: d?.zone },
      { name: 'onDuty', label: 'On duty now', type: 'checkbox', value: d ? d.onDuty : true }
    ],
    onSubmit: v => {
      const r = validateDriver(ctx.state.drivers, v, d ? d.id : null); if (!r.ok) return { errors: { [r.field]: r.error } };
      if (d && !v.onDuty && driverAvailability(d, ctx.state.orders) === 'BUSY') return { errors: { onDuty: `${d.name} is on an active order. Go off duty after it is delivered.` } };
      ctx.store.update(s => {
        const data = { name: v.name, phone: v.phone, vehicle: v.vehicle, zone: v.zone, onDuty: v.onDuty };
        if (d) Object.assign(s.drivers.find(x => x.id === d.id), data); else s.drivers.push({ id: ctx.store.nextId('driver'), active: true, joinedAt: Date.now(), ...data });
      });
      toast(d ? `${v.name} saved.` : `${v.name} added to delivery staff.`);
    }
  });
}

function toggleDuty(ctx, d) {
  if (d.onDuty && driverAvailability(d, ctx.state.orders) === 'BUSY') return toast(`${d.name} is on an active order. Go off duty after it is delivered.`, 'error');
  keepFocus(() => ctx.store.update(s => { const x = s.drivers.find(y => y.id === d.id); x.onDuty = !x.onDuty; }));
  toast(d.onDuty ? `${d.name} is off duty.` : `${d.name} is on duty.`, 'info');
}

async function deleteDriver(ctx, d) {
  const check = canDeleteDriver(d, ctx.state.orders);
  if (!check.ok) return toast(check.error, 'error');
  if (!(await confirmDialog({ title: `Remove ${d.name}?`, message: 'They are removed from delivery staff. Past deliveries keep their record.', confirmLabel: 'Remove', danger: true }))) return;
  ctx.store.update(s => { s.drivers = s.drivers.filter(x => x.id !== d.id); });
  toast(`${d.name} removed.`, 'info');
}

export function driversView(ctx) {
  const { drivers, orders } = ctx.state;
  const avail = d => driverAvailability(d, orders);
  const current = d => orders.find(o => o.driverId === d.id && isActive(o));
  const done30 = d => orders.filter(o => o.driverId === d.id && o.status === 'DELIVERED' && o.createdAt >= Date.now() - 30 * 864e5).length;
  const counts = { AVAILABLE: 0, BUSY: 0, OFF_DUTY: 0 };
  drivers.forEach(d => counts[avail(d)]++);
  const table = dataTable({
    id: 'fd-drivers', caption: 'Delivery staff', rows: drivers, sort: { key: 'name', dir: 'asc' },
    search: { placeholder: 'Search name or zone', fields: ['name', 'zone'] },
    filters: [{ key: 'avail', label: 'Availability', options: Object.entries(AVAIL).map(([k, [l]]) => [k, l]), test: (d, v) => avail(d) === v }],
    columns: [
      { key: 'name', label: 'Name', sort: true, primary: true },
      { key: 'vehicle', label: 'Vehicle', sort: true, render: d => vehicleLabel(d.vehicle) },
      { key: 'zone', label: 'Zone', sort: true },
      { key: 'phone', label: 'Phone', hideSm: true },
      { key: 'avail', label: 'Availability', sort: d => avail(d), render: d => availBadge(avail(d)) },
      { key: 'current', label: 'Current order', render: d => { const o = current(d); return o ? h('a', { href: `#/manage/orders/${o.id}` }, orderRef(o.id)) : '—'; } },
      { key: 'done', label: 'Delivered (30 d)', align: 'right', sort: done30, hideSm: true, render: d => num(done30(d)) }
    ],
    actions: d => [
      h('button', { type: 'button', class: 'k-btn ghost xs', 'data-fk': `duty-${d.id}`, onclick: () => toggleDuty(ctx, d) }, d.onDuty ? 'Set off duty' : 'Set on duty'),
      button('Edit', () => driverDialog(ctx, d), 'ghost', { size: 'xs', aria: `Edit ${d.name}` }),
      button('Remove', () => deleteDriver(ctx, d), 'danger', { size: 'xs', aria: `Remove ${d.name}` })],
    toolbar: button('New delivery person', () => driverDialog(ctx), 'primary', { size: 'sm' }),
    empty: { title: 'No delivery staff', text: 'Add riders so delivery orders can be sent out.', action: button('New delivery person', () => driverDialog(ctx), 'primary') }
  });
  return frag(pageHeader({ title: 'Delivery staff', subtitle: 'A rider takes one order at a time and becomes available again when it is delivered or cancelled.', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Delivery staff' }] }),
    statCards([{ label: 'Available', value: num(counts.AVAILABLE), tone: 'ok' }, { label: 'On a delivery', value: num(counts.BUSY), tone: 'warn' }, { label: 'Off duty', value: num(counts.OFF_DUTY) }]),
    card({ body: table }));
}
