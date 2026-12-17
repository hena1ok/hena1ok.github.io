// Staff dashboard (administrator: all restaurants; restaurant manager: their restaurant only).
import { h } from '../../kit/dom.js';
import { pageHeader, statCards, card, linkButton, emptyState, badge } from '../../kit/shell.js';
import { num, pct, relative } from '../../kit/format.js';
import { dashboardStats, needsAttention, driverAvailability, statusLabel, STATUSES, orderRef } from '../rules.js';
import { etb, frag, byId, fullName, statusBadge, availBadge } from './util.js';

export const isRM = ctx => ctx.user.role === 'RESTAURANT_MANAGER';
export const actorOf = u => ({ role: u.role, id: u.id, restaurantId: u.restaurantId ?? null });
export const scopedOrders = ctx => isRM(ctx) ? ctx.state.orders.filter(o => o.restaurantId === ctx.user.restaurantId) : ctx.state.orders;
export const scopedFoods = ctx => isRM(ctx) ? ctx.state.foods.filter(f => f.restaurantId === ctx.user.restaurantId) : ctx.state.foods;
export const byLabel = u => u.role === 'ADMIN' ? 'Administrator' : 'Restaurant';

export function staffDashboardView(ctx) {
  const orders = scopedOrders(ctx);
  const st = dashboardStats(orders);
  const attention = needsAttention(orders);
  const rest = isRM(ctx) ? byId(ctx.state.restaurants, ctx.user.restaurantId) : null;
  const low = scopedFoods(ctx).filter(f => f.available && f.stock <= 5).sort((a, b) => a.stock - b.stock);
  const max = Math.max(1, ...STATUSES.map(s => st.byStatus[s]));

  const statusBars = h('ul', { class: 'fd-bars' }, STATUSES.map(s => h('li', null,
    h('span', null, statusLabel(s)),
    h('span', { class: 'fd-bar', 'aria-hidden': 'true' }, h('span', { class: `fd-bar-fill s-${s.toLowerCase()}`, style: `width:${(st.byStatus[s] / max) * 100}%` })),
    h('b', null, num(st.byStatus[s])))));

  const topMax = Math.max(1, ...st.topItems.map(t => t.qty));
  const top = st.topItems.length ? h('ol', { class: 'fd-bars fd-top' }, st.topItems.map(t => h('li', null,
    h('span', null, t.name),
    h('span', { class: 'fd-bar', 'aria-hidden': 'true' }, h('span', { class: 'fd-bar-fill', style: `width:${(t.qty / topMax) * 100}%` })),
    h('b', null, `${num(t.qty)} sold`)))) : emptyState({ title: 'No sales yet' });

  const attentionList = attention.length ? h('ul', { class: 'fd-attention' }, attention.map(({ order: o, reason }) => {
    const c = byId(ctx.state.users, o.customerId);
    return h('li', null, h('div', null, h('a', { href: `#/manage/orders/${o.id}` }, orderRef(o.id)), h('small', null, `${fullName(c)} · ${relative(o.createdAt)}`)),
      h('div', { class: 'fd-recent-side' }, badge(reason, 'warn'), statusBadge(o)));
  })) : h('p', { class: 'k-muted fd-small' }, 'Nothing is waiting. New orders and orders without a delivery person show up here.');

  const recent = orders.slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);
  const recentList = h('ul', { class: 'fd-recent' }, recent.map(o => {
    const r = byId(ctx.state.restaurants, o.restaurantId), c = byId(ctx.state.users, o.customerId);
    return h('li', null, h('div', null, h('a', { href: `#/manage/orders/${o.id}` }, orderRef(o.id)), h('small', null, `${fullName(c)}${rest ? '' : ' · ' + (r ? r.name : '')} · ${relative(o.createdAt)}`)),
      h('div', { class: 'fd-recent-side' }, h('span', { class: 'k-amount' }, etb(o.total)), statusBadge(o)));
  }));

  const drivers = !isRM(ctx) ? card({ title: 'Delivery staff', actions: [linkButton('Manage', '#/manage/drivers', 'ghost', 'sm')], body: h('ul', { class: 'fd-recent' }, ctx.state.drivers.filter(d => d.active).map(d =>
    h('li', null, h('div', null, h('b', null, d.name), h('small', null, d.zone)), availBadge(driverAvailability(d, ctx.state.orders))))) }) : null;

  const lowCard = card({ title: 'Low stock', subtitle: '5 or fewer left', actions: [linkButton('Menu items', '#/manage/menu', 'ghost', 'sm')], body: low.length
    ? h('ul', { class: 'fd-recent' }, low.slice(0, 6).map(f => h('li', null, h('div', null, h('b', null, f.name), h('small', null, rest ? '' : byId(ctx.state.restaurants, f.restaurantId)?.name)), f.stock === 0 ? badge('Sold out', 'bad') : badge(`${f.stock} left`, 'warn'))))
    : h('p', { class: 'k-muted fd-small' }, 'All available items have more than 5 in stock.') });

  return frag(
    pageHeader({ title: rest ? rest.name : 'Operations dashboard', subtitle: rest ? `Manager view · ${rest.branch.name}` : 'All restaurants · figures from the sample data',
      actions: [linkButton('Open orders board', '#/manage/orders', 'primary')] }),
    statCards([
      { label: 'Orders today', value: num(st.todayCount), hint: `${num(st.active)} in progress`, tone: 'info' },
      { label: 'Revenue, last 30 days', value: etb(st.revenue), hint: `${num(st.deliveredCount)} delivered orders`, tone: 'ok' },
      { label: 'Average order value', value: etb(st.aov), hint: 'Delivered orders, 30 days' },
      { label: 'Needs attention', value: num(attention.length), hint: `Cancellation rate ${pct(st.cancelRate)}`, tone: attention.length ? 'warn' : 'ok' }
    ]),
    h('div', { class: 'k-grid side' },
      card({ title: 'Needs attention', actions: [linkButton('All orders', '#/manage/orders', 'ghost', 'sm')], body: attentionList }),
      card({ title: 'Orders by status', subtitle: 'Last 30 days', body: statusBars })),
    h('div', { class: 'k-grid three' },
      card({ title: 'Top items', subtitle: 'Last 30 days, by quantity', body: top }),
      card({ title: 'Recent orders', body: recentList }),
      drivers || lowCard),
    drivers ? lowCard : null);
}
