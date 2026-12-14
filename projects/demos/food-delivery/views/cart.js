// Cart: shared cart actions, the side panel on the menu page, and the full cart page.
import { h } from '../../kit/dom.js';
import { toast, confirmDialog, formDialog } from '../../kit/ui.js';
import { pageHeader, card, emptyState, linkButton, button } from '../../kit/shell.js';
import { addToCart, setQty, removeLine, setLineNote, priceCart, emptyCart, cartCount, FREE_DELIVERY_OVER, NOTE_MAX, MAX_PER_LINE } from '../rules.js';
import { etb, frag, byId, foodArt, keepFocus, totalsList } from './util.js';

export const getCart = (state, uid) => state.carts[uid] || emptyCart();
export const saveCart = (ctx, cart) => keepFocus(() => ctx.store.update(s => { s.carts[ctx.user.id] = cart; }));

/** Add one of a food; offers to start a new cart when it comes from another restaurant. */
export async function addItem(ctx, food, qty = 1) {
  const cart = getCart(ctx.state, ctx.user.id);
  const r = addToCart(cart, food, qty);
  if (r.ok) { saveCart(ctx, r.cart); toast(`${food.name} added to your cart.`); return true; }
  if (r.code === 'OTHER_RESTAURANT') {
    const other = byId(ctx.state.restaurants, cart.restaurantId);
    const ok = await confirmDialog({ title: 'Start a new cart?', message: `Your cart has items from ${other ? other.name : 'another restaurant'}. An order comes from one restaurant, so adding ${food.name} will empty the current cart.`, confirmLabel: 'Empty cart and add', danger: true });
    if (!ok) return false;
    const fresh = addToCart(emptyCart(), food, qty);
    if (!fresh.ok) { toast(fresh.error, 'error'); return false; }
    saveCart(ctx, fresh.cart); toast(`New cart started with ${food.name}.`); return true;
  }
  toast(r.error, 'error'); return false;
}

export function changeQty(ctx, food, qty) {
  const r = setQty(getCart(ctx.state, ctx.user.id), food, qty);
  if (!r.ok) { toast(r.error, 'error'); return; }
  saveCart(ctx, r.cart);
  if (qty <= 0) toast(`${food.name} removed from your cart.`, 'info');
}

/** − qty + control. keyBase makes focus keys unique per place on the page. */
export function stepper(ctx, food, qty, keyBase = 'q') {
  return h('div', { class: 'fd-stepper', role: 'group', 'aria-label': `Quantity of ${food.name}` },
    h('button', { type: 'button', class: 'k-btn xs', 'data-fk': `${keyBase}-dec-${food.id}`, 'aria-label': qty === 1 ? `Remove ${food.name}` : `One less ${food.name}`, onclick: () => changeQty(ctx, food, qty - 1) }, '−'),
    h('output', { 'aria-live': 'polite', 'aria-label': `${qty} in cart` }, String(qty)),
    h('button', { type: 'button', class: 'k-btn xs', 'data-fk': `${keyBase}-inc-${food.id}`, 'aria-label': `One more ${food.name}`, disabled: qty >= Math.min(food.stock, MAX_PER_LINE) || !food.available, onclick: () => changeQty(ctx, food, qty + 1) }, '+'));
}

function editNote(ctx, line, food) {
  formDialog({
    title: `Note for ${food.name}`, submitLabel: 'Save note',
    fields: [{ name: 'note', label: 'Note for the kitchen', type: 'textarea', value: line.note, maxlength: NOTE_MAX, hint: `Optional, up to ${NOTE_MAX} characters. For example: no onions.` }],
    onSubmit: v => { const r = setLineNote(getCart(ctx.state, ctx.user.id), food.id, v.note); if (!r.ok) return { errors: { note: r.error } }; ctx.store.update(s => { s.carts[ctx.user.id] = r.cart; }); toast(v.note ? 'Note saved.' : 'Note removed.'); }
  });
}

/** Problems with lines (sold out, not enough stock) shown before checkout. */
function lineIssue(line) {
  const f = line.food;
  if (!f) return 'No longer on the menu';
  if (!f.available) return 'Not available right now';
  if (f.stock === 0) return 'Sold out';
  if (line.qty > f.stock) return `Only ${f.stock} left`;
  return null;
}

/** Compact cart shown beside the menu. */
export function cartPanel(ctx) {
  const cart = getCart(ctx.state, ctx.user.id);
  const rest = byId(ctx.state.restaurants, cart.restaurantId);
  const p = priceCart(cart, ctx.state.foods, rest, 'DELIVERY');
  if (!cart.lines.length) return card({ title: 'Your cart', className: 'fd-cart-panel', body: h('p', { class: 'k-muted fd-small' }, 'Your cart is empty. Add dishes from the menu to start an order.') });
  return card({
    title: 'Your cart', subtitle: rest ? rest.name : '', className: 'fd-cart-panel',
    body: [
      h('ul', { class: 'fd-mini-lines' }, p.lines.map(l => l.food ? h('li', null,
        h('div', { class: 'fd-mini-name' }, h('b', null, l.food.name), h('small', null, etb(l.lineTotal)), lineIssue(l) ? h('small', { class: 'fd-warn' }, lineIssue(l)) : null),
        stepper(ctx, l.food, l.qty, 'side')) : null)),
      totalsList({ ...p, fulfillment: 'DELIVERY' }),
      p.freeDeliveryGap ? h('p', { class: 'fd-small k-muted' }, `Add ${etb(p.freeDeliveryGap)} more for free delivery.`) : null,
      h('div', { class: 'fd-panel-actions' }, linkButton('View cart', '#/cart', 'ghost', 'sm'), linkButton('Checkout', '#/checkout', 'primary', 'sm'))
    ]
  });
}

/** Sticky "view cart" bar for small screens. */
export function cartBar(ctx) {
  const cart = getCart(ctx.state, ctx.user.id);
  const n = cartCount(cart);
  if (!n) return null;
  const p = priceCart(cart, ctx.state.foods, byId(ctx.state.restaurants, cart.restaurantId));
  return h('a', { class: 'fd-cart-bar', href: '#/cart' }, h('span', null, `View cart · ${n} item${n === 1 ? '' : 's'}`), h('b', null, etb(p.subtotal)));
}

export function cartView(ctx) {
  const cart = getCart(ctx.state, ctx.user.id);
  const rest = byId(ctx.state.restaurants, cart.restaurantId);
  const head = pageHeader({ title: 'Your cart', crumbs: [{ label: 'Home', href: '#/' }, { label: 'Cart' }], subtitle: rest ? `Ordering from ${rest.name}` : null,
    actions: cart.lines.length ? [button('Empty cart', async () => {
      if (await confirmDialog({ title: 'Empty your cart?', message: 'All items and notes are removed from the cart.', confirmLabel: 'Empty cart', danger: true })) { ctx.store.update(s => { s.carts[ctx.user.id] = emptyCart(); }); toast('Cart emptied.', 'info'); }
    }, 'ghost')] : [] });
  if (!cart.lines.length) return frag(head, emptyState({ title: 'Your cart is empty', text: 'Pick a restaurant and add a few dishes.', action: linkButton('Browse restaurants', '#/restaurants', 'primary') }));
  const p = priceCart(cart, ctx.state.foods, rest, 'DELIVERY');
  const issues = p.lines.filter(lineIssue);
  const lines = h('ul', { class: 'fd-lines' }, p.lines.map(l => {
    if (!l.food) return h('li', { class: 'fd-line' }, h('div', null, h('b', null, 'Removed item'), h('p', { class: 'fd-warn' }, 'No longer on the menu')), button('Remove', () => saveCart(ctx, removeLine(cart, l.foodId).cart), 'ghost', { size: 'xs' }));
    const issue = lineIssue(l);
    return h('li', { class: 'fd-line' },
      foodArt(l.food, rest, 'sm'),
      h('div', { class: 'fd-line-main' }, h('b', null, l.food.name), h('small', { class: 'k-muted' }, `${etb(l.food.price)} each`),
        l.note ? h('p', { class: 'fd-note' }, h('span', { class: 'sr-only' }, 'Note: '), `“${l.note}”`) : null,
        issue ? h('p', { class: 'fd-warn' }, issue) : null,
        h('div', { class: 'fd-line-links' },
          h('button', { type: 'button', class: 'fd-link', onclick: () => editNote(ctx, l, l.food) }, l.note ? 'Edit note' : 'Add note'),
          h('button', { type: 'button', class: 'fd-link', 'data-fk': `rm-${l.food.id}`, onclick: () => changeQty(ctx, l.food, 0) }, 'Remove'))),
      h('div', { class: 'fd-line-side' }, stepper(ctx, l.food, l.qty, 'cart'), h('b', { class: 'k-amount' }, etb(l.lineTotal))));
  }));
  const summary = card({ title: 'Summary', body: [
    totalsList({ ...p, fulfillment: 'DELIVERY' }),
    p.freeDeliveryGap ? h('p', { class: 'fd-small k-muted' }, `Free delivery from ${etb(FREE_DELIVERY_OVER)}: add ${etb(p.freeDeliveryGap)} more.`) : h('p', { class: 'fd-small k-muted' }, 'Delivery is free for this order.'),
    rest && p.subtotal < rest.minOrder ? h('p', { class: 'fd-small fd-warn' }, `Minimum for delivery is ${etb(rest.minOrder)}. Pickup has no minimum.`) : null,
    rest && !rest.open ? h('p', { class: 'fd-small fd-warn' }, `${rest.name} is not taking orders right now.`) : null,
    issues.length ? h('p', { class: 'fd-small fd-warn', role: 'alert' }, 'Fix the highlighted items before checking out.') : null,
    h('div', { class: 'fd-panel-actions' }, rest ? linkButton('Add more items', `#/restaurants/${rest.id}`, 'ghost') : null,
      issues.length || (rest && !rest.open) ? button('Checkout', null, 'primary', { disabled: true }) : linkButton('Checkout', '#/checkout', 'primary'))
  ] });
  return frag(head, h('div', { class: 'k-grid side' }, card({ title: `${p.itemCount} item${p.itemCount === 1 ? '' : 's'}`, body: lines }), summary));
}
