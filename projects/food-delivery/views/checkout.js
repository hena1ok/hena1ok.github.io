// Customer checkout: fulfillment, address, time, payment method (simulated where it applies) → order + receipt.
import { h, clear } from '../../kit/dom.js';
import { createForm, toast, confirmDialog } from '../../kit/ui.js';
import { pageHeader, card, emptyState, linkButton } from '../../kit/shell.js';
import { isoMinute } from '../../kit/format.js';
import { validateCheckout, createOrder, applyNewOrder, priceCart, upsertAddress, PAYMENT_METHODS, orderRef } from '../rules.js';
import { etb, frag, byId, totalsList, addressLine } from './util.js';
import { getCart } from './cart.js';

export let justPlaced = null;   // id of the order placed in this visit, for the confirmation banner
export const clearJustPlaced = () => { justPlaced = null; };

function defaultTime(now = Date.now()) {
  const t = new Date(now + 75 * 6e4); t.setMinutes(Math.ceil(t.getMinutes() / 15) * 15, 0, 0);
  return isoMinute(t);
}

export function checkoutView(ctx) {
  const user = ctx.user;
  const cart = getCart(ctx.state, user.id);
  const rest = byId(ctx.state.restaurants, cart.restaurantId);
  const crumbs = [{ label: 'Home', href: '#/' }, { label: 'Cart', href: '#/cart' }, { label: 'Checkout' }];
  if (!cart.lines.length) return frag(pageHeader({ title: 'Checkout', crumbs }), emptyState({ title: 'Nothing to check out', text: 'Your cart is empty.', action: linkButton('Browse restaurants', '#/restaurants', 'primary') }));

  const addresses = user.addresses || [];
  const def = addresses.find(a => a.isDefault) || addresses[0];
  const summaryBody = h('div');

  const toInput = v => {
    const address = v.fulfillment === 'DELIVERY'
      ? (v.addressId === 'NEW' ? { label: v.label || 'Other', subcity: v.subcity || '', woreda: v.woreda || '', details: v.details || '' } : addresses.find(a => String(a.id) === String(v.addressId)) || null)
      : null;
    return { fulfillment: v.fulfillment, address, when: v.when, at: v.when === 'SCHEDULED' ? v.at : null, payment: v.payment, note: v.note };
  };

  const paintSummary = fulfillment => {
    clear(summaryBody);
    const p = priceCart(cart, ctx.state.foods, rest, fulfillment);
    summaryBody.append(
      h('p', { class: 'fd-small k-muted' }, rest ? `From ${rest.name} · ${rest.branch.name}` : ''),
      h('ul', { class: 'fd-sum-lines' }, p.lines.map(l => h('li', null, h('span', null, `${l.qty} × ${l.food ? l.food.name : 'Removed item'}`, l.note ? h('small', null, l.note) : null), h('span', { class: 'k-amount' }, etb(l.lineTotal))))),
      totalsList({ ...p, fulfillment }),
      p.freeDeliveryGap ? h('p', { class: 'fd-small k-muted' }, `Add ${etb(p.freeDeliveryGap)} more for free delivery.`) : null,
      h('p', { class: 'fd-small' }, linkButton('Edit cart', '#/cart', 'ghost', 'sm')));
  };

  const form = createForm({
    id: 'fd-checkout',
    fields: [
      { heading: 'How do you want it?' },
      { name: 'fulfillment', label: 'Delivery or pickup', type: 'select', required: true, value: 'DELIVERY', options: [['DELIVERY', 'Deliver to me'], ['PICKUP', `Pick up from ${rest ? rest.branch.name : 'the restaurant'}`]] },
      { name: 'addressId', label: 'Delivery address', type: 'select', required: true, value: def ? def.id : 'NEW', showIf: v => v.fulfillment === 'DELIVERY',
        options: [...addresses.map(a => [a.id, `${a.label}: ${addressLine(a)}`]), ['NEW', 'Use a different address…']] },
      { name: 'label', label: 'Address name', placeholder: 'e.g. Friend\'s place', width: 'half', showIf: v => v.fulfillment === 'DELIVERY' && v.addressId === 'NEW' },
      { name: 'subcity', label: 'Sub-city', required: true, width: 'half', showIf: v => v.fulfillment === 'DELIVERY' && v.addressId === 'NEW' },
      { name: 'woreda', label: 'Woreda', required: true, width: 'half', showIf: v => v.fulfillment === 'DELIVERY' && v.addressId === 'NEW' },
      { name: 'details', label: 'House number and landmark', required: true, width: 'half', showIf: v => v.fulfillment === 'DELIVERY' && v.addressId === 'NEW' },
      { name: 'save', label: 'Save this address to my profile', type: 'checkbox', showIf: v => v.fulfillment === 'DELIVERY' && v.addressId === 'NEW' },
      { name: 'when', label: 'When', type: 'select', required: true, value: 'ASAP', options: [['ASAP', `As soon as possible (about ${rest ? rest.prepMinutes + 15 : 40} min)`], ['SCHEDULED', 'Schedule for later']] },
      { name: 'at', label: 'Date and time', type: 'datetime-local', required: true, value: defaultTime(), showIf: v => v.when === 'SCHEDULED',
        hint: rest ? `Between ${String(rest.opens).padStart(2, '0')}:00 and ${String(rest.closes).padStart(2, '0')}:00, from 30 minutes to 3 days ahead.` : null },
      { heading: 'Payment' },
      { name: 'payment', label: 'Payment method', type: 'select', required: true, placeholderOption: 'Choose a payment method', value: '',
        options: Object.entries(PAYMENT_METHODS), hint: 'No card details are collected. Mobile money is simulated: the payment is marked approved without contacting any provider.' },
      { name: 'note', label: 'Note for the restaurant or rider (optional)', type: 'textarea', rows: 2, maxlength: 280, placeholder: 'e.g. Call when you reach the gate' }
    ],
    submitLabel: 'Place order',
    onSubmit: async v => {
      const input = toInput(v);
      const now = Date.now();
      const check = validateCheckout({ cart, foods: ctx.state.foods, restaurant: rest, user, input, now });
      if (!check.ok) {
        const field = check.field === 'addressId' && v.addressId === 'NEW' ? 'details' : check.field;
        return field ? { errors: { [field]: check.error } } : { error: check.error };
      }
      if (input.payment === 'MOBILE') {
        const ok = await confirmDialog({ title: 'Mobile money (simulated)', message: `This step is simulated. In a real build you would approve ${etb(check.pricing.total)} in your mobile money app. Here no money moves and the payment is simply marked approved.`, confirmLabel: `Approve ${etb(check.pricing.total)}` });
        if (!ok) return { error: 'Payment was not approved. Your order has not been placed.' };
      }
      const order = ctx.store.update(s => {
        const id = ctx.store.nextId('order');
        const r = createOrder({ id, cart, foods: s.foods, restaurant: s.restaurants.find(x => x.id === rest.id), user: s.users.find(u => u.id === user.id), input, now });
        if (!r.ok) return null;
        applyNewOrder(s, r.order);
        if (v.addressId === 'NEW' && v.save && input.address) {
          const u = s.users.find(x => x.id === user.id);
          const a = upsertAddress(u.addresses, { ...input.address, label: v.label || 'Other', isDefault: false });
          if (a.ok) u.addresses = a.addresses;
        }
        return r.order;
      });
      if (!order) return { error: 'The order could not be placed. Check your cart and try again.' };
      justPlaced = order.id;
      toast(`Order ${orderRef(order.id)} placed.`);
      ctx.go(`/orders/${order.id}/receipt`);
    }
  });
  form.el.addEventListener('change', () => paintSummary(form.values().fulfillment));
  paintSummary('DELIVERY');

  return frag(pageHeader({ title: 'Checkout', crumbs, subtitle: rest && !rest.open ? `${rest.name} is not taking orders right now.` : 'Check the details, then place your order.' }),
    h('div', { class: 'k-grid side' }, card({ title: 'Order details', body: form.el }), card({ title: 'Order summary', className: 'fd-sticky', body: summaryBody })));
}
