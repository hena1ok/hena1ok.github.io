// Customer orders: list, detail with status timeline, cancel, reorder, and the printable receipt (shared with staff).
import { h } from '../../kit/dom.js';
import { toast, confirmDialog } from '../../kit/ui.js';
import { pageHeader, card, details, emptyState, linkButton, button, badge } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { dateTime, date, relative, plural, ref } from '../../kit/format.js';
import { canTransition, applyTransition, buildReorder, isActive, statusLabel, STATUSES, orderRef } from '../rules.js';
import { etb, frag, byId, fullName, statusBadge, paymentBadge, paymentLabel, fulfillmentLabel, timeline, totalsList, addressLine, whenLabel, vehicleLabel } from './util.js';
import { getCart } from './cart.js';
import { justPlaced, clearJustPlaced } from './checkout.js';

/** Put a past order's items back in the cart (current prices; unavailable items skipped). */
export async function reorder(ctx, order) {
  const rest = byId(ctx.state.restaurants, order.restaurantId);
  const r = buildReorder(order, ctx.state.foods, rest);
  if (!r.ok) return toast(r.error, 'error');
  const cart = getCart(ctx.state, ctx.user.id);
  if (cart.lines.length) {
    const ok = await confirmDialog({ title: 'Replace your cart?', message: 'Your cart already has items. Reordering replaces them with the items from this order.', confirmLabel: 'Replace cart' });
    if (!ok) return;
  }
  ctx.store.update(s => { s.carts[ctx.user.id] = r.cart; });
  const skipped = r.skipped.length ? ` Skipped: ${r.skipped.map(x => `${x.name} (${x.reason})`).join(', ')}.` : '';
  const reduced = r.added.filter(a => a.reduced).length ? ' Some quantities were lowered to what is in stock.' : '';
  toast(`${plural(r.added.length, 'item')} added to your cart at today's prices.${skipped}${reduced}`, r.skipped.length ? 'info' : 'ok');
  ctx.go('/cart');
}

async function cancelOwn(ctx, order) {
  const actor = { role: 'CUSTOMER', id: ctx.user.id };
  const check = canTransition(order, 'CANCELLED', actor);
  if (!check.ok) return toast(check.error, 'error');
  const ok = await confirmDialog({ title: `Cancel ${orderRef(order.id)}?`, message: order.payment.status === 'PAID' ? 'The restaurant has not confirmed it yet. The simulated mobile money payment is marked refunded.' : 'The restaurant has not confirmed it yet, so you will not be charged.', confirmLabel: 'Cancel order', cancelLabel: 'Keep order', danger: true });
  if (!ok) return;
  const fresh = ctx.state.orders.find(o => o.id === order.id);
  const again = canTransition(fresh, 'CANCELLED', actor);
  if (!again.ok) return toast(again.error, 'error');
  ctx.store.update(s => applyTransition(s, order.id, 'CANCELLED', { by: 'Customer', reason: 'Cancelled by customer' }));
  toast(`${orderRef(order.id)} cancelled.`, 'info');
}

export function ordersView(ctx) {
  const { restaurants } = ctx.state;
  const mine = ctx.state.orders.filter(o => o.customerId === ctx.user.id);
  const table = dataTable({
    id: 'fd-my-orders', caption: 'Your orders', rows: mine, pageSize: 10, sort: { key: 'createdAt', dir: 'desc' },
    search: { placeholder: 'Search by order or restaurant', fields: [o => orderRef(o.id), o => byId(restaurants, o.restaurantId)?.name, o => o.items.map(i => i.name).join(' ')] },
    filters: [{ key: 'status', label: 'Statuses', options: [['ACTIVE', 'In progress'], ...STATUSES.map(s => [s, statusLabel(s)])], test: (o, v) => v === 'ACTIVE' ? isActive(o) : o.status === v }],
    columns: [
      { key: 'id', label: 'Order', sort: true, primary: true, render: o => h('a', { href: `#/orders/${o.id}` }, orderRef(o.id)) },
      { key: 'createdAt', label: 'Placed', sort: true, render: o => dateTime(o.createdAt) },
      { key: 'rest', label: 'Restaurant', sort: o => byId(restaurants, o.restaurantId)?.name, render: o => byId(restaurants, o.restaurantId)?.name },
      { key: 'items', label: 'Items', hideSm: true, render: o => plural(o.items.reduce((n, i) => n + i.qty, 0), 'item') },
      { key: 'total', label: 'Total', sort: true, align: 'right', render: o => h('span', { class: 'k-amount' }, etb(o.total)) },
      { key: 'status', label: 'Status', sort: true, render: o => statusBadge(o) }
    ],
    actions: o => [linkButton('View', `#/orders/${o.id}`, 'ghost', 'xs'), isActive(o) ? null : button('Reorder', () => reorder(ctx, o), 'ghost', { size: 'xs', aria: `Reorder ${orderRef(o.id)}` })],
    empty: { title: 'No orders yet', text: 'When you place an order it shows up here with its status.', action: linkButton('Browse restaurants', '#/restaurants', 'primary') }
  });
  return frag(pageHeader({ title: 'Your orders', crumbs: [{ label: 'Home', href: '#/' }, { label: 'Orders' }], subtitle: `${plural(mine.length, 'order')} · ${plural(mine.filter(isActive).length, 'in progress', 'in progress')}` }), card({ body: table }));
}

/** Delivery person summary (name and vehicle; phone uses the sample placeholder). */
export function driverLine(state, o) {
  if (o.fulfillment === 'PICKUP') return 'Pickup at the restaurant';
  const d = byId(state.drivers, o.driverId);
  return d ? `${d.name} · ${vehicleLabel(d.vehicle)} · ${d.phone}` : (o.status === 'CANCELLED' ? '—' : 'Not assigned yet');
}

export function orderDetailView(ctx) {
  const o = ctx.state.orders.find(x => x.id === Number(ctx.params.id) && x.customerId === ctx.user.id);
  const crumbs = [{ label: 'Home', href: '#/' }, { label: 'Orders', href: '#/orders' }, { label: o ? orderRef(o.id) : 'Not found' }];
  if (!o) return frag(pageHeader({ title: 'Order not found', crumbs }), emptyState({ title: 'Order not found', text: 'It may belong to another account.', action: linkButton('Your orders', '#/orders', 'primary') }));
  const rest = byId(ctx.state.restaurants, o.restaurantId);
  const actions = [linkButton('Receipt', `#/orders/${o.id}/receipt`, 'ghost')];
  if (!isActive(o)) actions.push(button('Reorder', () => reorder(ctx, o), 'primary'));
  if (o.status === 'PLACED') actions.push(button('Cancel order', () => cancelOwn(ctx, o), 'danger'));
  const cancel = o.history.find(x => x.status === 'CANCELLED');
  return frag(
    pageHeader({ title: `Order ${orderRef(o.id)}`, subtitle: `${rest ? rest.name : ''} · placed ${relative(o.createdAt)}`, crumbs, actions }),
    card({ title: 'Status', actions: [statusBadge(o)], body: [timeline(o),
      o.status === 'PLACED' ? h('p', { class: 'fd-small k-muted' }, 'You can cancel until the restaurant confirms the order.') : null,
      cancel ? h('p', { class: 'fd-small' }, `Cancelled by ${cancel.by.toLowerCase()}${o.cancelReason ? `: ${o.cancelReason}` : ''}.`) : null] }),
    h('div', { class: 'k-grid side' },
      card({ title: 'Items', body: [itemsList(o), totalsList(o)] }),
      h('div', null,
        card({ title: o.fulfillment === 'PICKUP' ? 'Pickup' : 'Delivery', body: details([
          ['Type', fulfillmentLabel(o.fulfillment)],
          o.address ? ['Address', `${o.address.label ? o.address.label + ': ' : ''}${addressLine(o.address)}`] : ['Pick up at', rest ? `${rest.branch.name}, ${rest.branch.subcity}` : '—'],
          ['When', whenLabel(o)],
          ['Delivery person', driverLine(ctx.state, o)],
          o.note ? ['Note', o.note] : null]) }),
        card({ title: 'Payment', body: details([['Method', paymentLabel(o.payment.method)], ['Status', paymentBadge(o.payment)], o.payment.paidAt ? ['Paid', dateTime(o.payment.paidAt)] : null]) }))));
}

export function itemsList(o) {
  return h('ul', { class: 'fd-sum-lines' }, o.items.map(i => h('li', null, h('span', null, `${i.qty} × ${i.name}`, i.note ? h('small', null, i.note) : null), h('span', { class: 'k-amount' }, etb(i.price * i.qty)))));
}

/** Printable receipt card. */
export function receiptCard(state, o) {
  const rest = byId(state.restaurants, o.restaurantId);
  const cust = byId(state.users, o.customerId);
  return h('article', { class: 'fd-receipt', 'aria-labelledby': `rc-${o.id}` },
    h('header', { class: 'fd-receipt-head' },
      h('div', { class: 'fd-receipt-brand' }, h('span', { class: 'fd-receipt-mark', 'aria-hidden': 'true' }, 'FB'), h('div', null, h('b', { id: `rc-${o.id}` }, 'Receipt'), h('small', null, 'FBDS Food Ordering'))),
      h('div', { class: 'fd-receipt-no' }, h('b', null, ref('RCP', o.id)), h('small', null, dateTime(o.createdAt)))),
    h('div', { class: 'fd-receipt-meta' },
      details([['Order', orderRef(o.id)], ['Restaurant', rest ? `${rest.name} (${rest.branch.name})` : '—'], ['Customer', fullName(cust)],
        ['Type', fulfillmentLabel(o.fulfillment)], o.address ? ['Deliver to', addressLine(o.address)] : null, ['When', whenLabel(o)], ['Status', statusLabel(o.status, o.fulfillment)]])),
    h('table', { class: 'fd-receipt-table' }, h('caption', { class: 'sr-only' }, 'Items'),
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Item'), h('th', { scope: 'col', class: 'num' }, 'Qty'), h('th', { scope: 'col', class: 'num' }, 'Price'), h('th', { scope: 'col', class: 'num' }, 'Amount'))),
      h('tbody', null, o.items.map(i => h('tr', null, h('td', null, i.name, i.note ? h('small', null, i.note) : null), h('td', { class: 'num' }, String(i.qty)), h('td', { class: 'num' }, etb(i.price)), h('td', { class: 'num' }, etb(i.price * i.qty)))))),
    totalsList(o),
    h('p', { class: 'fd-receipt-pay' }, `${paymentLabel(o.payment.method)} · `, paymentBadge(o.payment)),
    o.payment.method === 'MOBILE' ? h('p', { class: 'fd-small k-muted' }, 'Mobile money is simulated in this build: no money moved.') : null,
    h('p', { class: 'fd-small k-muted fd-receipt-foot' }, `Printed ${date(Date.now())}. Prices in Ethiopian birr.`));
}

export function receiptView(ctx, staff = false) {
  const o = ctx.state.orders.find(x => x.id === Number(ctx.params.id) && (staff || x.customerId === ctx.user.id));
  const base = staff ? '/manage/orders' : '/orders';
  const crumbs = [staff ? { label: 'Dashboard', href: '#/dashboard' } : { label: 'Home', href: '#/' }, { label: 'Orders', href: '#' + base }];
  if (!o) return frag(pageHeader({ title: 'Receipt not found', crumbs: [...crumbs, { label: 'Not found' }] }), emptyState({ title: 'Receipt not found', action: linkButton('Back to orders', '#' + base, 'primary') }));
  if (staff && ctx.user.role === 'RESTAURANT_MANAGER' && o.restaurantId !== ctx.user.restaurantId) return emptyState({ title: 'Not your restaurant', text: 'This order belongs to another restaurant.' });
  const fresh = justPlaced === o.id && !staff;
  if (fresh) setTimeout(clearJustPlaced, 0);
  return frag(
    pageHeader({ title: fresh ? 'Order placed' : `Receipt ${ref('RCP', o.id)}`, crumbs: [...crumbs, { label: orderRef(o.id), href: `#${base}/${o.id}` }, { label: 'Receipt' }],
      actions: [button('Print receipt', () => window.print(), 'ghost'), linkButton(fresh ? 'Track order' : 'Order details', `#${base}/${o.id}`, 'primary')] }),
    fresh ? h('div', { class: 'fd-placed', role: 'status' }, h('span', { class: 'fd-placed-ico', 'aria-hidden': 'true' }, '✓'),
      h('div', null, h('b', null, `Thanks, ${ctx.user.first}. ${orderRef(o.id)} is with the restaurant.`),
        h('p', null, o.fulfillment === 'PICKUP' ? 'We will show it as ready on the order page.' : 'Follow its progress on the order page. You can cancel until the restaurant confirms it.'))) : null,
    h('div', { class: 'fd-receipt-wrap' }, receiptCard(ctx.state, o)),
    o.status === 'CANCELLED' ? badge('This order was cancelled', 'bad') : null);
}
