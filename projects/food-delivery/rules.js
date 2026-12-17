// FBDS Food Ordering: pure business rules. No DOM. Views call these, then apply the result with store.update().
// Failures come back as { ok: false, error, field } so the view can show the message on the right field.
import { ref } from '../kit/format.js';

export const CURRENCY = 'ETB';
export const FREE_DELIVERY_OVER = 1000;      // subtotal at or above this: no delivery fee
export const MAX_PER_LINE = 20;              // a single cart line cannot exceed this quantity
export const NOTE_MAX = 140;
export const SCHEDULE_MIN_LEAD = 30 * 6e4;   // a scheduled order must be at least 30 minutes ahead
export const SCHEDULE_MAX_AHEAD = 3 * 864e5; // ...and at most 3 days ahead
export const PASSWORD_MIN = 8;

export const STATUSES = ['PLACED', 'CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'];
export const ACTIVE_STATUSES = ['PLACED', 'CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY'];
export const PAYMENT_METHODS = {
  CASH: 'Cash on delivery',
  MOBILE: 'Mobile money (simulated)',
  PICKUP: 'Pay at pickup'
};

const fail = (error, field = null, extra = {}) => ({ ok: false, error, field, ...extra });
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const norm = s => String(s ?? '').trim().toLowerCase();

export const orderRef = id => ref('ORD', id);
export const isActive = order => ACTIVE_STATUSES.includes(order.status);

/** Human label for a status; a collected pickup order reads "Collected". */
export function statusLabel(status, fulfillment = 'DELIVERY') {
  if (status === 'DELIVERED' && fulfillment === 'PICKUP') return 'Collected';
  if (status === 'OUT_FOR_DELIVERY') return 'Out for delivery';
  return status ? status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, ' ') : '—';
}

/** The steps shown in the order timeline for this fulfillment type. */
export function timelineSteps(fulfillment = 'DELIVERY') {
  return fulfillment === 'PICKUP' ? ['PLACED', 'CONFIRMED', 'PREPARING', 'DELIVERED'] : ['PLACED', 'CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
}

// ---------------------------------------------------------------- cart

export const emptyCart = () => ({ restaurantId: null, lines: [] });

/** Add qty of a food to the cart. Respects availability, stock, the per-line cap and one restaurant per cart. */
export function addToCart(cart, food, qty = 1) {
  cart = cart || emptyCart();
  if (!food) return fail('This item no longer exists.');
  if (!Number.isInteger(qty) || qty < 1) return fail('Quantity must be a whole number of at least 1.', 'qty');
  if (!food.available) return fail(`${food.name} is not available right now.`);
  if (cart.restaurantId != null && cart.lines.length && cart.restaurantId !== food.restaurantId)
    return fail('Your cart has items from another restaurant. Clear it to order from this one.', null, { code: 'OTHER_RESTAURANT' });
  const line = cart.lines.find(l => l.foodId === food.id);
  const next = (line ? line.qty : 0) + qty;
  if (next > food.stock) return fail(food.stock === 0 ? `${food.name} is sold out.` : `Only ${food.stock} ${food.name} left in stock.`, 'qty');
  if (next > MAX_PER_LINE) return fail(`You can order at most ${MAX_PER_LINE} of one item.`, 'qty');
  const lines = line ? cart.lines.map(l => l.foodId === food.id ? { ...l, qty: next } : l) : [...cart.lines, { foodId: food.id, qty, note: '' }];
  return { ok: true, cart: { restaurantId: food.restaurantId, lines } };
}

/** Set the quantity of a line; 0 or less removes it. */
export function setQty(cart, food, qty) {
  if (!cart || !food) return fail('This item is not in your cart.');
  if (!cart.lines.some(l => l.foodId === food.id)) return fail('This item is not in your cart.');
  if (!Number.isInteger(qty)) return fail('Quantity must be a whole number.', 'qty');
  if (qty <= 0) return removeLine(cart, food.id);
  if (qty > food.stock) return fail(`Only ${food.stock} ${food.name} left in stock.`, 'qty');
  if (qty > MAX_PER_LINE) return fail(`You can order at most ${MAX_PER_LINE} of one item.`, 'qty');
  return { ok: true, cart: { ...cart, lines: cart.lines.map(l => l.foodId === food.id ? { ...l, qty } : l) } };
}

export function removeLine(cart, foodId) {
  const lines = (cart?.lines || []).filter(l => l.foodId !== foodId);
  return { ok: true, cart: { restaurantId: lines.length ? cart.restaurantId : null, lines } };
}

export function setLineNote(cart, foodId, note) {
  const text = String(note ?? '').trim();
  if (text.length > NOTE_MAX) return fail(`Keep the note under ${NOTE_MAX} characters.`, 'note');
  if (!cart?.lines.some(l => l.foodId === foodId)) return fail('This item is not in your cart.');
  return { ok: true, cart: { ...cart, lines: cart.lines.map(l => l.foodId === foodId ? { ...l, note: text } : l) } };
}

export const cartCount = cart => (cart?.lines || []).reduce((n, l) => n + l.qty, 0);

// ---------------------------------------------------------------- pricing

/** Delivery fee: 0 for pickup or when the subtotal reaches FREE_DELIVERY_OVER; otherwise the restaurant's fee. */
export function deliveryFee(subtotal, restaurant, fulfillment = 'DELIVERY') {
  if (fulfillment === 'PICKUP' || !restaurant) return 0;
  if (subtotal <= 0) return 0;
  if (subtotal >= FREE_DELIVERY_OVER) return 0;
  return r2(restaurant.deliveryFee);
}

/** Price a cart against current menu prices. */
export function priceCart(cart, foods, restaurant, fulfillment = 'DELIVERY') {
  const byId = new Map((foods || []).map(f => [f.id, f]));
  const lines = (cart?.lines || []).map(l => { const food = byId.get(l.foodId) || null; return { ...l, food, lineTotal: food ? r2(food.price * l.qty) : 0 }; });
  const subtotal = r2(lines.reduce((s, l) => s + l.lineTotal, 0));
  const fee = deliveryFee(subtotal, restaurant, fulfillment);
  return {
    lines, subtotal, deliveryFee: fee, total: r2(subtotal + fee),
    itemCount: lines.reduce((n, l) => n + l.qty, 0),
    freeDeliveryGap: fulfillment === 'DELIVERY' && subtotal > 0 && subtotal < FREE_DELIVERY_OVER ? r2(FREE_DELIVERY_OVER - subtotal) : 0
  };
}

// ---------------------------------------------------------------- checkout

export function validateAddress(a) {
  if (!a) return fail('Choose a delivery address.', 'addressId');
  if (!String(a.subcity || '').trim()) return fail('Enter the sub-city.', 'subcity');
  if (!String(a.woreda || '').trim()) return fail('Enter the woreda.', 'woreda');
  if (String(a.details || '').trim().length < 5) return fail('Describe the house or landmark (at least 5 characters).', 'details');
  return { ok: true };
}

/** Is a scheduled time valid for this restaurant? hours: { opens: 8, closes: 22 } (local hours). */
export function validateSchedule(at, restaurant, now = Date.now()) {
  const t = new Date(at).getTime();
  if (!at || isNaN(t)) return fail('Choose a delivery time.', 'at');
  if (t < now + SCHEDULE_MIN_LEAD) return fail('Choose a time at least 30 minutes from now.', 'at');
  if (t > now + SCHEDULE_MAX_AHEAD) return fail('You can schedule up to 3 days ahead.', 'at');
  const hr = new Date(t).getHours() + new Date(t).getMinutes() / 60;
  if (restaurant && (hr < restaurant.opens || hr >= restaurant.closes)) return fail(`${restaurant.name} takes orders between ${pad2(restaurant.opens)}:00 and ${pad2(restaurant.closes)}:00.`, 'at');
  return { ok: true };
}
const pad2 = n => String(n).padStart(2, '0');

/**
 * Validate a checkout. input: { fulfillment: 'DELIVERY'|'PICKUP', address, when: 'ASAP'|'SCHEDULED', at, payment, note }
 * Returns { ok: true, pricing } or { ok: false, error, field }.
 */
export function validateCheckout({ cart, foods, restaurant, user, input, now = Date.now() }) {
  if (!user || user.status !== 'ACTIVE') return fail('Your account cannot place orders.');
  if (!cart || !cart.lines.length) return fail('Your cart is empty.');
  if (!restaurant) return fail('This restaurant is no longer available.');
  if (!restaurant.open) return fail(`${restaurant.name} is not taking orders right now.`);
  const byId = new Map(foods.map(f => [f.id, f]));
  for (const l of cart.lines) {
    const f = byId.get(l.foodId);
    if (!f || f.restaurantId !== restaurant.id) return fail('An item in your cart is no longer on the menu. Remove it to continue.');
    if (!f.available) return fail(`${f.name} is not available right now. Remove it to continue.`);
    if (l.qty > f.stock) return fail(f.stock === 0 ? `${f.name} has sold out. Remove it to continue.` : `Only ${f.stock} ${f.name} left. Lower the quantity to continue.`);
  }
  const fulfillment = input.fulfillment === 'PICKUP' ? 'PICKUP' : 'DELIVERY';
  if (!PAYMENT_METHODS[input.payment]) return fail('Choose a payment method.', 'payment');
  if (fulfillment === 'DELIVERY' && input.payment === 'PICKUP') return fail('Pay at pickup is only for pickup orders.', 'payment');
  if (fulfillment === 'PICKUP' && input.payment === 'CASH') return fail('Cash on delivery is only for delivery orders. Choose Pay at pickup.', 'payment');
  if (fulfillment === 'DELIVERY') { const a = validateAddress(input.address); if (!a.ok) return a; }
  if (input.when === 'SCHEDULED') { const s = validateSchedule(input.at, restaurant, now); if (!s.ok) return s; }
  else if (input.when !== 'ASAP') return fail('Choose when you want the order.', 'when');
  if (String(input.note || '').length > NOTE_MAX * 2) return fail(`Keep the note under ${NOTE_MAX * 2} characters.`, 'note');
  const pricing = priceCart(cart, foods, restaurant, fulfillment);
  if (fulfillment === 'DELIVERY' && pricing.subtotal < restaurant.minOrder) return fail(`${restaurant.name} delivers orders from ${CURRENCY} ${restaurant.minOrder}. Add items or choose pickup.`, 'fulfillment');
  return { ok: true, pricing, fulfillment };
}

/** Build the order record from a valid checkout. Payment by mobile money is approved instantly (simulated). */
export function createOrder({ id, cart, foods, restaurant, user, input, now = Date.now() }) {
  const v = validateCheckout({ cart, foods, restaurant, user, input, now });
  if (!v.ok) return v;
  const { pricing, fulfillment } = v;
  const order = {
    id, customerId: user.id, restaurantId: restaurant.id, createdAt: now,
    items: pricing.lines.map(l => ({ foodId: l.foodId, name: l.food.name, price: l.food.price, qty: l.qty, note: l.note || '' })),
    subtotal: pricing.subtotal, deliveryFee: pricing.deliveryFee, total: pricing.total,
    fulfillment,
    address: fulfillment === 'DELIVERY' ? { label: input.address.label || '', subcity: input.address.subcity.trim(), woreda: String(input.address.woreda).trim(), details: input.address.details.trim() } : null,
    schedule: input.when === 'SCHEDULED' ? { type: 'SCHEDULED', at: new Date(input.at).getTime() } : { type: 'ASAP', at: null },
    payment: { method: input.payment, status: input.payment === 'MOBILE' ? 'PAID' : 'PENDING', paidAt: input.payment === 'MOBILE' ? now : null },
    status: 'PLACED', driverId: null, cancelReason: '', note: String(input.note || '').trim(),
    history: [{ status: 'PLACED', at: now, by: 'Customer' }]
  };
  return { ok: true, order };
}

/** Apply a created order to state: save it, take stock, empty the cart. */
export function applyNewOrder(state, order) {
  state.orders.push(order);
  for (const it of order.items) { const f = state.foods.find(x => x.id === it.foodId); if (f) f.stock = Math.max(0, f.stock - it.qty); }
  state.carts[order.customerId] = emptyCart();
  return order;
}

// ---------------------------------------------------------------- order status

/** Statuses an order may move to next (ignores who is asking). */
export function nextStatuses(order) {
  const pickup = order.fulfillment === 'PICKUP';
  switch (order.status) {
    case 'PLACED': return ['CONFIRMED', 'CANCELLED'];
    case 'CONFIRMED': return ['PREPARING', 'CANCELLED'];
    case 'PREPARING': return pickup ? ['DELIVERED', 'CANCELLED'] : ['OUT_FOR_DELIVERY', 'CANCELLED'];
    case 'OUT_FOR_DELIVERY': return ['DELIVERED'];
    default: return [];
  }
}

/**
 * Check a status change. actor: { role: 'CUSTOMER'|'ADMIN'|'RESTAURANT_MANAGER', id }.
 * Customers may only cancel their own order while it is Placed. Staff must give a reason to cancel.
 * Delivery orders need a driver before going out for delivery.
 */
export function canTransition(order, to, actor, reason = '') {
  if (!order) return fail('Order not found.');
  if (!STATUSES.includes(to)) return fail('Unknown status.', 'status');
  if (actor.role === 'CUSTOMER') {
    if (order.customerId !== actor.id) return fail('You can only change your own orders.');
    if (to !== 'CANCELLED') return fail('Only the restaurant can update the order status.');
    if (order.status !== 'PLACED') return fail('This order can no longer be cancelled: the restaurant has already confirmed it.');
    return { ok: true };
  }
  if (actor.role === 'RESTAURANT_MANAGER' && actor.restaurantId !== order.restaurantId) return fail('This order belongs to another restaurant.');
  if (!nextStatuses(order).includes(to)) return fail(`An order that is ${statusLabel(order.status, order.fulfillment).toLowerCase()} cannot move to ${statusLabel(to, order.fulfillment).toLowerCase()}.`, 'status');
  if (to === 'CANCELLED' && String(reason).trim().length < 3) return fail('Give a reason for the cancellation.', 'reason');
  if (to === 'OUT_FOR_DELIVERY' && !order.driverId) return fail('Assign a delivery person before sending the order out.', 'driverId');
  return { ok: true };
}

/** Apply a validated status change to state (mutates the given state). Restocks on cancel, settles payment. */
export function applyTransition(state, orderId, to, { by = 'Staff', reason = '', now = Date.now() } = {}) {
  const o = state.orders.find(x => x.id === orderId);
  if (!o) return null;
  o.status = to;
  o.history.push({ status: to, at: now, by, note: to === 'CANCELLED' ? String(reason).trim() : undefined });
  if (to === 'CANCELLED') {
    o.cancelReason = String(reason).trim() || 'Cancelled by customer';
    for (const it of o.items) { const f = state.foods.find(x => x.id === it.foodId); if (f) f.stock += it.qty; }
    o.payment.status = o.payment.status === 'PAID' ? 'REFUNDED' : 'VOID';
    o.driverId = null;
  }
  if (to === 'DELIVERED' && o.payment.status === 'PENDING') { o.payment.status = 'PAID'; o.payment.paidAt = now; }
  return o;
}

// ---------------------------------------------------------------- delivery staff

/** 'OFF_DUTY' | 'BUSY' | 'AVAILABLE'. A driver is busy while assigned to an active order. */
export function driverAvailability(driver, orders) {
  if (!driver || !driver.active || !driver.onDuty) return 'OFF_DUTY';
  return orders.some(o => o.driverId === driver.id && isActive(o)) ? 'BUSY' : 'AVAILABLE';
}

/** Check assigning a driver to an order. Re-assigning to the same driver is a no-op success. */
export function canAssignDriver(order, driver, orders) {
  if (!order) return fail('Order not found.');
  if (order.fulfillment === 'PICKUP') return fail('Pickup orders do not need a delivery person.', 'driverId');
  if (!['CONFIRMED', 'PREPARING'].includes(order.status)) return fail('A delivery person can be assigned once the order is confirmed and before it goes out.', 'driverId');
  if (!driver) return fail('Choose a delivery person.', 'driverId');
  if (order.driverId === driver.id) return { ok: true, same: true };
  const a = driverAvailability(driver, orders);
  if (a === 'OFF_DUTY') return fail(`${driver.name} is off duty.`, 'driverId');
  if (a === 'BUSY') return fail(`${driver.name} is already on another order.`, 'driverId');
  return { ok: true };
}

export function validateDriver(drivers, v, id = null) {
  if (String(v.name || '').trim().length < 3) return fail('Enter the full name.', 'name');
  if (v.phone && !/^0900000\d{3}$/.test(v.phone)) return fail('Use the sample phone format 0900000xxx.', 'phone');
  if (!['MOTORBIKE', 'BICYCLE', 'CAR'].includes(v.vehicle)) return fail('Choose a vehicle.', 'vehicle');
  if (drivers.some(d => d.id !== id && norm(d.name) === norm(v.name))) return fail('A delivery person with this name already exists.', 'name');
  return { ok: true };
}

export function canDeleteDriver(driver, orders) {
  if (orders.some(o => o.driverId === driver.id && isActive(o))) return fail(`${driver.name} is on an active order. Wait until it is delivered or reassign it first.`);
  return { ok: true };
}

// ---------------------------------------------------------------- reorder

/** Rebuild a cart from a past order using current prices, skipping what cannot be ordered now. */
export function buildReorder(order, foods, restaurant) {
  if (!restaurant || !restaurant.open) return fail(`${restaurant ? restaurant.name : 'This restaurant'} is not taking orders right now.`);
  let cart = { restaurantId: restaurant.id, lines: [] };
  const added = [], skipped = [];
  for (const it of order.items) {
    const f = foods.find(x => x.id === it.foodId);
    if (!f) { skipped.push({ name: it.name, reason: 'no longer on the menu' }); continue; }
    const qty = Math.min(it.qty, f.stock, MAX_PER_LINE);
    if (!f.available || qty < 1) { skipped.push({ name: it.name, reason: f.available ? 'sold out' : 'not available' }); continue; }
    const r = addToCart(cart, f, qty);
    if (!r.ok) { skipped.push({ name: it.name, reason: r.error }); continue; }
    cart = r.cart;
    if (it.note) cart = setLineNote(cart, f.id, it.note).cart;
    added.push({ name: f.name, qty, reduced: qty < it.qty });
  }
  if (!added.length) return fail('None of the items from this order can be ordered right now.', null, { skipped });
  return { ok: true, cart, added, skipped };
}

// ---------------------------------------------------------------- accounts

export function signIn(users, email, password) {
  const e = norm(email);
  if (!e) return fail('Enter your email.', 'email');
  if (!password) return fail('Enter your password.', 'password');
  const u = users.find(x => norm(x.email) === e);
  if (!u || u.password !== password) return fail('Invalid email or password.', 'password');
  if (u.status !== 'ACTIVE') return fail('This account has been deactivated. Contact the administrator.', 'email');
  return { ok: true, user: u };
}

export function validatePassword(password, confirm) {
  if (!password || password.length < PASSWORD_MIN) return fail(`Use at least ${PASSWORD_MIN} characters.`, 'password');
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) return fail('Use letters and at least one number.', 'password');
  if (confirm !== undefined && confirm !== password) return fail('The passwords do not match.', 'confirm');
  return { ok: true };
}

/** Step 1 of the reset: find the security question for an email. */
export function securityQuestionFor(users, email) {
  const u = users.find(x => norm(x.email) === norm(email));
  if (!u) return fail('No account uses this email.', 'email');
  if (!u.question) return fail('This account has no security question. Contact the administrator.', 'email');
  return { ok: true, userId: u.id, question: u.question };
}

/** Step 2: the answer must match the account for that email (case and spacing ignored). */
export function resetPassword(users, { email, answer, password, confirm }) {
  const q = securityQuestionFor(users, email);
  if (!q.ok) return q;
  const u = users.find(x => x.id === q.userId);
  if (!String(answer || '').trim()) return fail('Enter the answer.', 'answer');
  if (norm(answer).replace(/\s+/g, ' ') !== norm(u.answer).replace(/\s+/g, ' ')) return fail('That answer does not match our records.', 'answer');
  const p = validatePassword(password, confirm);
  if (!p.ok) return p;
  return { ok: true, userId: u.id, password };
}

export function validateSignUp(users, v) {
  if (!String(v.first || '').trim()) return fail('Enter your first name.', 'first');
  if (!String(v.last || '').trim()) return fail('Enter your last name.', 'last');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v.email || '').trim())) return fail('Enter a valid email address.', 'email');
  if (users.some(u => norm(u.email) === norm(v.email))) return fail('An account with this email already exists. Sign in or reset your password.', 'email');
  if (v.phone && !/^0900000\d{3}$/.test(v.phone)) return fail('Use the sample phone format 0900000xxx.', 'phone');
  if (String(v.question || '').trim().length < 5) return fail('Write a security question.', 'question');
  if (String(v.answer || '').trim().length < 2) return fail('Enter the answer to your question.', 'answer');
  return validatePassword(v.password, v.confirm);
}

export function validateProfile(users, userId, v) {
  if (!String(v.first || '').trim()) return fail('Enter your first name.', 'first');
  if (!String(v.last || '').trim()) return fail('Enter your last name.', 'last');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v.email || '').trim())) return fail('Enter a valid email address.', 'email');
  if (users.some(u => u.id !== userId && norm(u.email) === norm(v.email))) return fail('Another account already uses this email.', 'email');
  if (v.phone && !/^0900000\d{3}$/.test(v.phone)) return fail('Use the sample phone format 0900000xxx.', 'phone');
  return { ok: true };
}

/** Change password from the profile: the current one must match. */
export function changePassword(user, { current, password, confirm }) {
  if (!user || user.password !== current) return fail('Your current password is not correct.', 'current');
  if (password === current) return fail('Choose a password different from the current one.', 'password');
  return validatePassword(password, confirm);
}

export function setCustomerStatus(user, status, orders) {
  if (!user || user.role !== 'CUSTOMER') return fail('Only customer accounts can be changed here.');
  if (!['ACTIVE', 'INACTIVE'].includes(status)) return fail('Unknown status.');
  if (status === 'INACTIVE' && orders.some(o => o.customerId === user.id && isActive(o))) return fail(`${user.first} has an active order. Deactivate the account after it is delivered or cancelled.`);
  return { ok: true };
}

// ---------------------------------------------------------------- addresses

export function upsertAddress(addresses, v, id = null) {
  if (String(v.label || '').trim().length < 2) return fail('Give the address a short name, such as Home or Office.', 'label');
  const a = validateAddress(v);
  if (!a.ok) return a;
  if (addresses.some(x => x.id !== id && norm(x.label) === norm(v.label))) return fail('You already have an address with this name.', 'label');
  const nextId = id ?? (addresses.reduce((m, x) => Math.max(m, x.id), 0) + 1);
  const rec = { id: nextId, label: v.label.trim(), subcity: v.subcity.trim(), woreda: String(v.woreda).trim(), details: v.details.trim(), isDefault: !!v.isDefault || addresses.length === 0 };
  let list = id == null ? [...addresses, rec] : addresses.map(x => x.id === id ? rec : x);
  if (rec.isDefault) list = list.map(x => ({ ...x, isDefault: x.id === rec.id }));
  else if (!list.some(x => x.isDefault)) list = list.map((x, i) => ({ ...x, isDefault: i === 0 }));
  return { ok: true, addresses: list, address: rec };
}

export function removeAddress(addresses, id) {
  let list = addresses.filter(x => x.id !== id);
  if (list.length && !list.some(x => x.isDefault)) list = list.map((x, i) => ({ ...x, isDefault: i === 0 }));
  return { ok: true, addresses: list };
}

// ---------------------------------------------------------------- catalogue

export function validateCategory(categories, name, id = null) {
  const n = String(name || '').trim();
  if (n.length < 2) return fail('Enter a category name.', 'name');
  if (n.length > 30) return fail('Keep the name under 30 characters.', 'name');
  if (categories.some(c => c.id !== id && norm(c.name) === norm(n))) return fail('A category with this name already exists.', 'name');
  return { ok: true };
}

export function canDeleteCategory(category, foods) {
  const n = foods.filter(f => f.categoryId === category.id).length;
  if (n) return fail(`${n} menu item${n === 1 ? ' uses' : 's use'} ${category.name}. Move them to another category first.`);
  return { ok: true };
}

export function validateFood(foods, categories, restaurants, v, id = null) {
  if (String(v.name || '').trim().length < 2) return fail('Enter the item name.', 'name');
  if (!restaurants.some(r => r.id === Number(v.restaurantId))) return fail('Choose a restaurant.', 'restaurantId');
  if (!categories.some(c => c.id === Number(v.categoryId))) return fail('Choose a category.', 'categoryId');
  if (v.price === '' || isNaN(v.price) || Number(v.price) <= 0) return fail('Enter a price above 0.', 'price');
  if (Number(v.price) > 100000) return fail('That price looks too high.', 'price');
  if (Math.abs(Math.round(Number(v.price) * 100) - Number(v.price) * 100) > 1e-6) return fail('Use at most two decimal places.', 'price');
  if (v.stock === '' || !Number.isInteger(Number(v.stock)) || Number(v.stock) < 0) return fail('Stock must be a whole number, 0 or more.', 'stock');
  if (foods.some(f => f.id !== id && f.restaurantId === Number(v.restaurantId) && norm(f.name) === norm(v.name))) return fail('This restaurant already has an item with this name.', 'name');
  return { ok: true };
}

export function canDeleteFood(food, orders) {
  if (orders.some(o => isActive(o) && o.items.some(i => i.foodId === food.id))) return fail(`${food.name} is in an active order. Mark it unavailable instead, or wait until those orders finish.`);
  return { ok: true };
}

export function validateRestaurant(restaurants, v, id = null) {
  if (String(v.name || '').trim().length < 3) return fail('Enter the restaurant name.', 'name');
  if (restaurants.some(r => r.id !== id && norm(r.name) === norm(v.name))) return fail('A restaurant with this name already exists.', 'name');
  if (!String(v.cuisine || '').trim()) return fail('Enter the cuisine.', 'cuisine');
  const stars = Number(v.rating);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return fail('Rating is a whole number from 1 to 5.', 'rating');
  if (v.deliveryFee === '' || Number(v.deliveryFee) < 0) return fail('Delivery fee must be 0 or more.', 'deliveryFee');
  if (v.minOrder === '' || Number(v.minOrder) < 0) return fail('Minimum order must be 0 or more.', 'minOrder');
  const o = Number(v.opens), c = Number(v.closes);
  if (!Number.isInteger(o) || o < 0 || o > 23) return fail('Opening hour is 0–23.', 'opens');
  if (!Number.isInteger(c) || c < 1 || c > 24 || c <= o) return fail('Closing hour must be after the opening hour (up to 24).', 'closes');
  if (!String(v.subcity || '').trim()) return fail('Enter the branch sub-city.', 'subcity');
  if (!String(v.managerName || '').trim()) return fail('Enter the branch manager.', 'managerName');
  if (v.branchPhone && !/^0900000\d{3}$/.test(v.branchPhone)) return fail('Use the sample phone format 0900000xxx.', 'branchPhone');
  if (v.website && !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.example$/i.test(v.website)) return fail('Use a fictional address ending in .example.', 'website');
  return { ok: true };
}

export function canDeleteRestaurant(restaurant, orders) {
  if (restaurant.manager?.userId) return fail(`${restaurant.name} has a manager sign-in account. Close it to new orders instead.`);
  if (orders.some(o => o.restaurantId === restaurant.id && isActive(o))) return fail(`${restaurant.name} has active orders. Close it to new orders instead and delete it later.`);
  return { ok: true };
}

// ---------------------------------------------------------------- dashboards

const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Figures for the staff dashboard, computed from the orders given (already scoped by the caller). */
export function dashboardStats(orders, now = Date.now(), days = 30) {
  const today = startOfDay(now), from = now - days * 864e5;
  const todays = orders.filter(o => o.createdAt >= today);
  const recent = orders.filter(o => o.createdAt >= from);
  const delivered = recent.filter(o => o.status === 'DELIVERED');
  const revenue = r2(delivered.reduce((s, o) => s + o.total, 0));
  const byStatus = Object.fromEntries(STATUSES.map(s => [s, recent.filter(o => o.status === s).length]));
  const items = new Map();
  for (const o of recent) if (o.status !== 'CANCELLED') for (const it of o.items) {
    const e = items.get(it.foodId) || { foodId: it.foodId, name: it.name, qty: 0, revenue: 0 };
    e.qty += it.qty; e.revenue = r2(e.revenue + it.qty * it.price); items.set(it.foodId, e);
  }
  return {
    todayCount: todays.length,
    todayRevenue: r2(todays.filter(o => o.status === 'DELIVERED').reduce((s, o) => s + o.total, 0)),
    active: orders.filter(isActive).length,
    revenue, deliveredCount: delivered.length,
    aov: delivered.length ? r2(revenue / delivered.length) : 0,
    cancelRate: recent.length ? recent.filter(o => o.status === 'CANCELLED').length / recent.length : 0,
    byStatus,
    topItems: [...items.values()].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue).slice(0, 5)
  };
}

/** Orders that need a person to act: unconfirmed for over 10 minutes, or ready to dispatch without a driver. */
export function needsAttention(orders, now = Date.now()) {
  const out = [];
  for (const o of orders) {
    if (o.status === 'PLACED' && now - o.createdAt > 10 * 6e4) out.push({ order: o, reason: 'Waiting for confirmation' });
    else if (o.fulfillment === 'DELIVERY' && ['CONFIRMED', 'PREPARING'].includes(o.status) && !o.driverId) out.push({ order: o, reason: 'No delivery person assigned' });
  }
  return out.sort((a, b) => a.order.createdAt - b.order.createdAt);
}
