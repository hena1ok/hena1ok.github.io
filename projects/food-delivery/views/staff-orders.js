// Staff orders: board of active orders, full table, and order detail with status updates, driver assignment and cancel.
import { h } from '../../kit/dom.js';
import { toast, formDialog } from '../../kit/ui.js';
import { pageHeader, card, details, emptyState, linkButton, button, badge } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { dateTime, relative, plural } from '../../kit/format.js';
import { canTransition, applyTransition, canAssignDriver, driverAvailability, nextStatuses, isActive, statusLabel, STATUSES, PAYMENT_METHODS, orderRef } from '../rules.js';
import { etb, frag, byId, fullName, statusBadge, paymentBadge, paymentLabel, fulfillmentLabel, timeline, totalsList, addressLine, whenLabel, AVAIL, vehicleLabel, keepFocus } from './util.js';
import { itemsList } from './orders.js';
import { isRM, actorOf, scopedOrders, byLabel } from './staff-dashboard.js';

const ACTION = { CONFIRMED: 'Confirm', PREPARING: 'Start preparing', OUT_FOR_DELIVERY: 'Send out', DELIVERED: 'Mark delivered' };
const actionLabel = (o, to) => to === 'DELIVERED' && o.fulfillment === 'PICKUP' ? 'Mark collected' : ACTION[to];
const forward = o => nextStatuses(o).find(s => s !== 'CANCELLED');
const REASONS = ['Customer asked to cancel', 'Item ran out', 'Restaurant closing early', 'Address could not be reached', 'Duplicate order', 'Other'];

/** Move an order forward one step (or explain why not). */
export function advance(ctx, o, to) {
  const check = canTransition(o, to, actorOf(ctx.user));
  if (!check.ok) {
    if (check.field === 'driverId') { toast(check.error, 'error'); return assignDialog(ctx, o); }
    return toast(check.error, 'error');
  }
  keepFocus(() => ctx.store.update(s => applyTransition(s, o.id, to, { by: byLabel(ctx.user) })));
  toast(`${orderRef(o.id)}: ${statusLabel(to, o.fulfillment)}.`);
}

export function cancelDialog(ctx, o) {
  formDialog({
    title: `Cancel ${orderRef(o.id)}`, submitLabel: 'Cancel order',
    intro: h('p', { class: 'k-muted fd-small' }, `Stock is returned to the menu${o.payment.status === 'PAID' ? ' and the simulated mobile money payment is marked refunded' : ''}. The customer sees the reason on their order.`),
    fields: [
      { name: 'reason', label: 'Reason', type: 'select', required: true, placeholderOption: 'Choose a reason', options: REASONS },
      { name: 'other', label: 'Describe the reason', required: true, showIf: v => v.reason === 'Other', maxlength: 140 }
    ],
    onSubmit: v => {
      const reason = v.reason === 'Other' ? v.other : v.reason;
      const fresh = ctx.state.orders.find(x => x.id === o.id);
      const check = canTransition(fresh, 'CANCELLED', actorOf(ctx.user), reason);
      if (!check.ok) return check.field === 'reason' ? { errors: { [v.reason === 'Other' ? 'other' : 'reason']: check.error } } : { error: check.error };
      ctx.store.update(s => applyTransition(s, o.id, 'CANCELLED', { by: byLabel(ctx.user), reason }));
      toast(`${orderRef(o.id)} cancelled. Stock returned.`, 'info');
    }
  });
}

export function assignDialog(ctx, o) {
  const drivers = ctx.state.drivers.filter(d => d.active);
  formDialog({
    title: `Delivery person for ${orderRef(o.id)}`, submitLabel: 'Assign',
    intro: h('p', { class: 'k-muted fd-small' }, `Deliver to ${o.address ? addressLine(o.address) : '—'}.`),
    fields: [{ name: 'driverId', label: 'Delivery person', type: 'select', required: true, placeholderOption: 'Choose a delivery person', value: o.driverId || '',
      options: drivers.map(d => { const a = driverAvailability(d, ctx.state.orders); return [d.id, `${d.name} · ${d.zone} · ${o.driverId === d.id ? 'assigned to this order' : AVAIL[a][0]}`]; }),
      hint: 'Only on-duty staff who are not on another order can be assigned.' }],
    onSubmit: v => {
      const fresh = ctx.state.orders.find(x => x.id === o.id);
      const d = byId(ctx.state.drivers, v.driverId);
      const r = canAssignDriver(fresh, d, ctx.state.orders);
      if (!r.ok) return { errors: { driverId: r.error } };
      if (!r.same) ctx.store.update(s => { const x = s.orders.find(y => y.id === o.id); x.driverId = d.id; x.driverAssignedAt = Date.now(); });
      toast(`${d.name} will deliver ${orderRef(o.id)}.`);
    }
  });
}

const needsDriver = o => o.fulfillment === 'DELIVERY' && ['CONFIRMED', 'PREPARING'].includes(o.status);

function boardCard(ctx, o) {
  const c = byId(ctx.state.users, o.customerId), r = byId(ctx.state.restaurants, o.restaurantId);
  const to = forward(o);
  return h('li', { class: 'fd-ticket' },
    h('div', { class: 'fd-ticket-top' }, h('a', { href: `#/manage/orders/${o.id}` }, orderRef(o.id)), h('small', null, relative(o.createdAt))),
    h('p', { class: 'fd-small' }, h('b', null, fullName(c)), isRM(ctx) ? null : h('span', { class: 'k-muted' }, ` · ${r ? r.name : ''}`)),
    h('p', { class: 'fd-small k-muted' }, `${plural(o.items.reduce((n, i) => n + i.qty, 0), 'item')} · ${etb(o.total)} · ${fulfillmentLabel(o.fulfillment)}`),
    o.schedule.type === 'SCHEDULED' ? badge(`Scheduled ${dateTime(o.schedule.at)}`, 'info') : null,
    o.fulfillment === 'DELIVERY' && o.status !== 'PLACED' ? h('p', { class: 'fd-small' }, o.driverId ? `Rider: ${byId(ctx.state.drivers, o.driverId)?.name}` : badge('No delivery person', 'warn')) : null,
    h('div', { class: 'fd-ticket-actions' },
      to ? h('button', { type: 'button', class: 'k-btn primary xs', 'data-fk': `adv-${o.id}`, onclick: () => advance(ctx, o, to) }, actionLabel(o, to)) : null,
      needsDriver(o) ? button(o.driverId ? 'Reassign' : 'Assign rider', () => assignDialog(ctx, o), 'ghost', { size: 'xs' }) : null));
}

let mode = 'board';

export function staffOrdersView(ctx) {
  const orders = scopedOrders(ctx);
  const { restaurants, users, drivers } = ctx.state;
  const toggle = h('div', { class: 'fd-seg', role: 'group', 'aria-label': 'View' },
    ['board', 'table'].map(m => h('button', { type: 'button', class: 'k-btn sm', 'aria-pressed': String(mode === m), onclick: () => { mode = m; ctx.rerender(); } }, m === 'board' ? 'Board' : 'Table')));
  const head = pageHeader({ title: 'Orders', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Orders' }],
    subtitle: `${plural(orders.filter(isActive).length, 'order')} in progress${isRM(ctx) ? ' · ' + byId(restaurants, ctx.user.restaurantId)?.name : ''}`, actions: [toggle] });

  if (mode === 'board') {
    const cols = ['PLACED', 'CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY'];
    return frag(head, h('div', { class: 'fd-board' }, cols.map(s => {
      const list = orders.filter(o => o.status === s).sort((a, b) => a.createdAt - b.createdAt);
      return h('section', { class: 'fd-col', 'aria-labelledby': `col-${s}` },
        h('h2', { id: `col-${s}`, class: 'fd-col-head' }, statusLabel(s), h('span', { class: 'fd-chip-n' }, String(list.length))),
        list.length ? h('ul', { class: 'fd-tickets' }, list.map(o => boardCard(ctx, o))) : h('p', { class: 'fd-small k-muted fd-col-empty' }, 'No orders'));
    })), h('p', { class: 'fd-small k-muted' }, 'Delivered and cancelled orders are in the table view.'));
  }

  const table = dataTable({
    id: 'fd-staff-orders', caption: 'Orders', rows: orders, pageSize: 12, sort: { key: 'createdAt', dir: 'desc' },
    search: { placeholder: 'Search order, customer or item', fields: [o => orderRef(o.id), o => fullName(byId(users, o.customerId)), o => o.items.map(i => i.name).join(' ')] },
    filters: [
      { key: 'status', label: 'Statuses', options: [['ACTIVE', 'In progress'], ...STATUSES.map(s => [s, statusLabel(s)])], test: (o, v) => v === 'ACTIVE' ? isActive(o) : o.status === v },
      isRM(ctx) ? null : { key: 'rest', label: 'Restaurants', options: restaurants.map(r => [r.id, r.name]), test: (o, v) => o.restaurantId === Number(v) },
      { key: 'type', label: 'Types', options: [['DELIVERY', 'Delivery'], ['PICKUP', 'Pickup']], test: (o, v) => o.fulfillment === v },
      { key: 'pay', label: 'Payment methods', options: Object.entries(PAYMENT_METHODS), test: (o, v) => o.payment.method === v }
    ].filter(Boolean),
    columns: [
      { key: 'id', label: 'Order', sort: true, primary: true, render: o => h('a', { href: `#/manage/orders/${o.id}` }, orderRef(o.id)) },
      { key: 'createdAt', label: 'Placed', sort: true, render: o => dateTime(o.createdAt) },
      { key: 'customer', label: 'Customer', sort: o => fullName(byId(users, o.customerId)), render: o => fullName(byId(users, o.customerId)) },
      isRM(ctx) ? null : { key: 'rest', label: 'Restaurant', sort: o => byId(restaurants, o.restaurantId)?.name, hideSm: true, render: o => byId(restaurants, o.restaurantId)?.name },
      { key: 'total', label: 'Total', sort: true, align: 'right', render: o => h('span', { class: 'k-amount' }, etb(o.total)) },
      { key: 'payment', label: 'Payment', render: o => paymentBadge(o.payment), hideSm: true },
      { key: 'driver', label: 'Rider', hideSm: true, render: o => o.fulfillment === 'PICKUP' ? 'Pickup' : (byId(drivers, o.driverId)?.name || (isActive(o) ? 'Unassigned' : '—')) },
      { key: 'status', label: 'Status', sort: o => STATUSES.indexOf(o.status), render: o => statusBadge(o) }
    ].filter(Boolean),
    actions: o => { const to = forward(o); return [linkButton('View', `#/manage/orders/${o.id}`, 'ghost', 'xs'), to ? h('button', { type: 'button', class: 'k-btn primary xs', 'data-fk': `tadv-${o.id}`, onclick: () => advance(ctx, o, to) }, actionLabel(o, to)) : null]; },
    empty: { title: 'No orders yet', text: 'Orders placed by customers appear here.' }
  });
  return frag(head, card({ body: table }));
}

export function staffOrderDetailView(ctx) {
  const o = scopedOrders(ctx).find(x => x.id === Number(ctx.params.id));
  const crumbs = [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Orders', href: '#/manage/orders' }, { label: o ? orderRef(o.id) : 'Not found' }];
  if (!o) return frag(pageHeader({ title: 'Order not found', crumbs }), emptyState({ title: 'Order not found', text: isRM(ctx) ? 'It may belong to another restaurant.' : 'It may have been removed.', action: linkButton('All orders', '#/manage/orders', 'primary') }));
  const c = byId(ctx.state.users, o.customerId), r = byId(ctx.state.restaurants, o.restaurantId);
  const to = forward(o);
  const actions = [linkButton('Receipt', `#/manage/orders/${o.id}/receipt`, 'ghost')];
  if (nextStatuses(o).includes('CANCELLED')) actions.push(button('Cancel order', () => cancelDialog(ctx, o), 'danger'));
  if (to) actions.push(h('button', { type: 'button', class: 'k-btn primary', 'data-fk': `dadv-${o.id}`, onclick: () => advance(ctx, o, to) }, actionLabel(o, to)));

  const d = byId(ctx.state.drivers, o.driverId);
  const driverBody = o.fulfillment === 'PICKUP' ? h('p', { class: 'k-muted fd-small' }, 'Pickup order: the customer collects it from the branch.')
    : [d ? details([['Name', d.name], ['Vehicle', vehicleLabel(d.vehicle)], ['Zone', d.zone], ['Phone', d.phone], o.driverAssignedAt ? ['Assigned', relative(o.driverAssignedAt)] : null]) : h('p', { class: 'fd-small' }, isActive(o) ? 'No delivery person assigned yet.' : '—'),
      needsDriver(o) ? h('div', { class: 'fd-panel-actions' }, button(d ? 'Reassign' : 'Assign delivery person', () => assignDialog(ctx, o), d ? 'ghost' : 'primary', { size: 'sm' })) : null,
      o.status === 'PLACED' && o.fulfillment === 'DELIVERY' ? h('p', { class: 'fd-small k-muted' }, 'Confirm the order to assign a delivery person.') : null];

  return frag(
    pageHeader({ title: `Order ${orderRef(o.id)}`, subtitle: `${fullName(c)} · ${r ? r.name : ''} · placed ${dateTime(o.createdAt)}`, crumbs, actions }),
    card({ title: 'Progress', actions: [statusBadge(o)], body: [timeline(o),
      h('details', { class: 'fd-history' }, h('summary', null, 'Status history'), h('ul', null, o.history.map(x => h('li', null, h('b', null, statusLabel(x.status, o.fulfillment)), ` · ${dateTime(x.at)} · ${x.by}`, x.note ? ` · ${x.note}` : ''))))] }),
    h('div', { class: 'k-grid side' },
      card({ title: 'Items', body: [itemsList(o), totalsList(o)] }),
      h('div', null,
        card({ title: 'Delivery person', body: driverBody }),
        card({ title: 'Customer', body: details([['Name', isRM(ctx) || !c ? fullName(c) : h('a', { href: `#/manage/customers/${c.id}` }, fullName(c))], ['Email', c?.email], ['Phone', c?.phone],
          ['Type', fulfillmentLabel(o.fulfillment)], o.address ? ['Address', addressLine(o.address)] : ['Pick up at', r ? r.branch.name : '—'], ['When', whenLabel(o)], o.note ? ['Note', o.note] : null]) }),
        card({ title: 'Payment', body: details([['Method', paymentLabel(o.payment.method)], ['Status', paymentBadge(o.payment)], o.payment.paidAt ? ['Paid', dateTime(o.payment.paidAt)] : null, o.cancelReason ? ['Cancel reason', o.cancelReason] : null]) }))));
}
