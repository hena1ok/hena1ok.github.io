// Small helpers shared by the FBDS views.
import { h } from '../../kit/dom.js';
import { money, initials, dateTime, time } from '../../kit/format.js';
import { badge } from '../../kit/shell.js';
import { CURRENCY, PAYMENT_METHODS, statusLabel, timelineSteps, orderRef } from '../rules.js';

export const etb = n => money(n, CURRENCY);
export const frag = (...kids) => { const f = document.createDocumentFragment(); kids.flat().forEach(k => k && f.append(k)); return f; };
export const fullName = u => u ? `${u.first} ${u.last}` : '—';
export const byId = (list, id) => list.find(x => x.id === Number(id)) || null;

const STATUS_TONE = { PLACED: 'info', CONFIRMED: 'info', PREPARING: 'warn', OUT_FOR_DELIVERY: 'warn', DELIVERED: 'ok', CANCELLED: 'bad' };
export const statusBadge = o => badge(statusLabel(o.status, o.fulfillment), STATUS_TONE[o.status]);
export const PAYMENT_STATUS = { PAID: ['Paid', 'ok'], PENDING: ['To collect', 'warn'], REFUNDED: ['Refunded (simulated)', 'info'], VOID: ['Not charged', ''] };
export const paymentBadge = p => { const [t, tone] = PAYMENT_STATUS[p.status] || [p.status, '']; return badge(t, tone); };
export const paymentLabel = m => PAYMENT_METHODS[m] || m;
export const fulfillmentLabel = f => f === 'PICKUP' ? 'Pickup' : 'Delivery';
export const vehicleLabel = v => ({ MOTORBIKE: 'Motorbike', BICYCLE: 'Bicycle', CAR: 'Car' })[v] || v;
export const AVAIL = { AVAILABLE: ['Available', 'ok'], BUSY: ['On a delivery', 'warn'], OFF_DUTY: ['Off duty', ''] };
export const availBadge = a => badge(...AVAIL[a]);
export const stars = n => h('span', { class: 'fd-stars', 'aria-label': `Rated ${n} out of 5` }, h('span', { 'aria-hidden': 'true' }, '★'.repeat(n) + '☆'.repeat(5 - n)));
export const addressLine = a => a ? `${a.details}, Woreda ${a.woreda}, ${a.subcity}` : '—';
export const whenLabel = o => o.schedule?.type === 'SCHEDULED' ? `Scheduled for ${dateTime(o.schedule.at)}` : 'As soon as possible';
export { orderRef };

/** Food "photo": a CSS-drawn plate tinted by the restaurant hue, with the item's initials. */
export function foodArt(food, restaurant, size = '') {
  const hue = ((restaurant?.hue ?? 30) + (food.id * 37) % 60) % 360;
  return h('div', { class: `fd-art ${size}`, style: `--h:${hue}`, 'aria-hidden': 'true' }, h('span', { class: 'fd-plate' }, h('span', null, initials(food.name))));
}
/** Restaurant logo tile. */
export const restLogo = (r, size = '') => h('span', { class: `fd-logo ${size}`, style: `--h:${r.hue}`, 'aria-hidden': 'true' }, initials(r.name.replace(/&/g, '')));

/**
 * Store updates re-render the page, which drops keyboard focus. Mark controls with data-fk="key" and wrap the update:
 * keepFocus(() => store.update(...)) puts focus back on the control with the same key afterwards.
 */
export function keepFocus(fn) {
  const key = document.activeElement?.dataset?.fk;
  const r = fn();
  if (key) {
    const el = document.querySelector(`[data-fk="${CSS.escape(key)}"]`);
    if (el && !el.disabled) el.focus(); else document.getElementById('k-main')?.focus({ preventScroll: true });
  }
  return r;
}

/** Status timeline for an order. */
export function timeline(o) {
  const steps = timelineSteps(o.fulfillment);
  const at = s => o.history.find(x => x.status === s)?.at;
  const cancelled = o.status === 'CANCELLED';
  const reached = cancelled ? o.history.map(x => x.status) : steps.slice(0, steps.indexOf(o.status) + 1);
  const items = steps.map(s => {
    const done = reached.includes(s);
    const current = !cancelled && s === o.status;
    return h('li', { class: `fd-step ${done ? 'done' : ''} ${current ? 'current' : ''}`, 'aria-current': current ? 'step' : null },
      h('span', { class: 'fd-dot', 'aria-hidden': 'true' }, done ? '✓' : ''),
      h('span', { class: 'fd-step-text' }, h('b', null, statusLabel(s, o.fulfillment)), h('small', null, done && at(s) ? time(at(s)) : current ? 'Now' : done ? '' : 'Pending'),
        h('span', { class: 'sr-only' }, done ? ' (done)' : ' (not yet)')));
  });
  if (cancelled) {
    const c = o.history.find(x => x.status === 'CANCELLED');
    items.push(h('li', { class: 'fd-step cancelled current', 'aria-current': 'step' }, h('span', { class: 'fd-dot', 'aria-hidden': 'true' }, '×'),
      h('span', { class: 'fd-step-text' }, h('b', null, 'Cancelled'), h('small', null, c ? time(c.at) : ''))));
  }
  return h('ol', { class: `fd-timeline ${cancelled ? 'is-cancelled' : ''}`, 'aria-label': 'Order progress' }, items);
}

/** Itemised totals table used in cart, checkout, order detail and receipt. */
export function totalsList({ subtotal, deliveryFee, total, fulfillment }) {
  return h('dl', { class: 'fd-totals' },
    h('div', null, h('dt', null, 'Subtotal'), h('dd', { class: 'k-amount' }, etb(subtotal))),
    h('div', null, h('dt', null, fulfillment === 'PICKUP' ? 'Delivery fee (pickup)' : 'Delivery fee'), h('dd', { class: 'k-amount' }, deliveryFee ? etb(deliveryFee) : 'Free')),
    h('div', { class: 'grand' }, h('dt', null, 'Total'), h('dd', { class: 'k-amount' }, etb(total))));
}
