// Customer home: active orders with live status, figures, recent orders and featured restaurants.
import { h } from '../../kit/dom.js';
import { pageHeader, statCards, card, linkButton, emptyState } from '../../kit/shell.js';
import { relative, num } from '../../kit/format.js';
import { isActive, cartCount, orderRef } from '../rules.js';
import { etb, frag, byId, statusBadge, timeline, foodArt } from './util.js';
import { restaurantCard } from './browse.js';
import { getCart, addItem } from './cart.js';
import { reorder } from './orders.js';

export function homeView(ctx) {
  const { orders, restaurants, foods } = ctx.state;
  const mine = orders.filter(o => o.customerId === ctx.user.id).sort((a, b) => b.createdAt - a.createdAt);
  const active = mine.filter(isActive);
  const month = mine.filter(o => o.createdAt >= Date.now() - 30 * 864e5);
  const spent = month.filter(o => o.status === 'DELIVERED').reduce((s, o) => s + o.total, 0);
  const inCart = cartCount(getCart(ctx.state, ctx.user.id));
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const activeCards = active.map(o => {
    const r = byId(restaurants, o.restaurantId);
    return card({ title: `${orderRef(o.id)} · ${r ? r.name : ''}`, subtitle: `Placed ${relative(o.createdAt)} · ${etb(o.total)}`, className: 'fd-active',
      actions: [statusBadge(o), linkButton('Track order', `#/orders/${o.id}`, 'primary', 'sm')], body: timeline(o) });
  });

  const recent = mine.filter(o => !isActive(o)).slice(0, 5);
  const recentList = recent.length ? h('ul', { class: 'fd-recent' }, recent.map(o => {
    const r = byId(restaurants, o.restaurantId);
    return h('li', null,
      h('div', null, h('a', { href: `#/orders/${o.id}` }, orderRef(o.id)), h('small', null, `${r ? r.name : ''} · ${relative(o.createdAt)}`)),
      h('div', { class: 'fd-recent-side' }, h('span', { class: 'k-amount' }, etb(o.total)), statusBadge(o),
        h('button', { type: 'button', class: 'k-btn ghost xs', onclick: () => reorder(ctx, o), 'aria-label': `Reorder ${orderRef(o.id)}` }, 'Reorder')));
  })) : emptyState({ title: 'No past orders', text: 'Your finished orders will show up here.' });

  const featured = foods.filter(f => f.featured && f.available && f.stock > 0 && byId(restaurants, f.restaurantId)?.open);
  const picks = h('ul', { class: 'fd-picks' }, featured.map(f => {
    const r = byId(restaurants, f.restaurantId);
    return h('li', null, foodArt(f, r, 'sm'), h('div', { class: 'fd-pick-text' }, h('b', null, f.name), h('small', null, `${r.name} · ${etb(f.price)}`)),
      h('button', { type: 'button', class: 'k-btn ghost xs', 'data-fk': `pick-${f.id}`, 'aria-label': `Add ${f.name} to cart`, onclick: () => addItem(ctx, f) }, 'Add'));
  }));

  return frag(
    pageHeader({ title: `${greet}, ${ctx.user.first}`, subtitle: active.length ? `You have ${active.length === 1 ? 'an order' : active.length + ' orders'} on the way.` : 'What would you like to eat today?',
      actions: [linkButton('Browse restaurants', '#/restaurants', 'primary'), inCart ? linkButton(`Cart (${inCart})`, '#/cart', 'ghost') : null].filter(Boolean) }),
    statCards([
      { label: 'Orders in progress', value: num(active.length), tone: active.length ? 'warn' : '' },
      { label: 'Orders, last 30 days', value: num(month.length), tone: 'info' },
      { label: 'Spent, last 30 days', value: etb(spent), hint: 'Delivered orders only', tone: 'ok' },
      { label: 'Items in cart', value: num(inCart), hint: inCart ? 'Ready to check out' : 'Cart is empty' }
    ]),
    activeCards.length ? h('div', { class: 'fd-active-list' }, activeCards) : null,
    h('div', { class: 'k-grid two' },
      card({ title: 'Recent orders', actions: [linkButton('All orders', '#/orders', 'ghost', 'sm')], body: recentList }),
      card({ title: 'Popular picks', subtitle: 'Add straight to your cart', body: picks })),
    h('h2', { class: 'fd-sec-title fd-gap' }, 'Featured restaurants'),
    h('div', { class: 'fd-rest-grid' }, restaurants.filter(r => r.open).sort((a, b) => b.rating - a.rating).slice(0, 3).map(r => restaurantCard(r, foods))));
}
