// Tests for the FBDS Food Ordering business rules (projects/food-delivery/rules.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../food-delivery/rules.js';
import { seed } from '../food-delivery/data.js';

const NOW = new Date(2026, 11, 14, 12, 0, 0).getTime(); // a Monday at noon, local time
const rest = { id: 1, name: 'Test Kitchen', open: true, deliveryFee: 60, minOrder: 200, opens: 8, closes: 22, prepMinutes: 20 };
const food = (id, over = {}) => ({ id, restaurantId: 1, name: `Dish ${id}`, price: 100, stock: 10, available: true, categoryId: 1, ...over });
const foods = [food(1, { price: 150 }), food(2, { price: 90, stock: 2 }), food(3, { available: false }), food(4, { stock: 0 }), food(9, { restaurantId: 2 })];
const user = { id: 7, role: 'CUSTOMER', status: 'ACTIVE', first: 'Test', password: 'sample1234', email: 'test@example.com', question: 'Pet?', answer: 'Buchi', addresses: [] };
const address = { label: 'Home', subcity: 'Bole', woreda: '03', details: 'House 12, blue gate' };
const input = (over = {}) => ({ fulfillment: 'DELIVERY', address, when: 'ASAP', payment: 'CASH', note: '', ...over });
const cartOf = (...lines) => ({ restaurantId: 1, lines: lines.map(([foodId, qty]) => ({ foodId, qty, note: '' })) });

// ---------------------------------------------------------------- cart
test('addToCart adds a line and then increases its quantity', () => {
  let r = R.addToCart(R.emptyCart(), foods[0]);
  assert.equal(r.ok, true);
  assert.deepEqual(r.cart, { restaurantId: 1, lines: [{ foodId: 1, qty: 1, note: '' }] });
  r = R.addToCart(r.cart, foods[0], 2);
  assert.equal(r.cart.lines[0].qty, 3);
});

test('addToCart refuses unavailable, sold-out and over-stock items', () => {
  assert.match(R.addToCart(R.emptyCart(), foods[2]).error, /not available/);
  assert.match(R.addToCart(R.emptyCart(), foods[3]).error, /sold out/);
  const r = R.addToCart(cartOf([2, 2]), foods[1]);
  assert.equal(r.ok, false);
  assert.match(r.error, /Only 2/);
});

test('addToCart keeps one restaurant per cart', () => {
  const r = R.addToCart(cartOf([1, 1]), foods[4]);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'OTHER_RESTAURANT');
});

test('addToCart caps a line at MAX_PER_LINE', () => {
  const big = food(5, { stock: 100 });
  const r = R.addToCart(cartOf([5, R.MAX_PER_LINE]), big);
  assert.equal(r.ok, false);
  assert.equal(r.field, 'qty');
});

test('setQty changes, limits and removes', () => {
  const c = cartOf([1, 1], [2, 1]);
  assert.equal(R.setQty(c, foods[0], 4).cart.lines[0].qty, 4);
  assert.equal(R.setQty(c, foods[1], 3).ok, false);
  const removed = R.setQty(c, foods[1], 0).cart;
  assert.deepEqual(removed.lines.map(l => l.foodId), [1]);
  assert.equal(R.removeLine(cartOf([1, 1]), 1).cart.restaurantId, null, 'empty cart forgets its restaurant');
});

test('setLineNote trims and limits length', () => {
  assert.equal(R.setLineNote(cartOf([1, 1]), 1, '  no onions  ').cart.lines[0].note, 'no onions');
  assert.equal(R.setLineNote(cartOf([1, 1]), 1, 'x'.repeat(R.NOTE_MAX + 1)).ok, false);
});

// ---------------------------------------------------------------- pricing
test('priceCart sums lines and adds the restaurant delivery fee', () => {
  const p = R.priceCart(cartOf([1, 2], [2, 1]), foods, rest);
  assert.equal(p.subtotal, 390);
  assert.equal(p.deliveryFee, 60);
  assert.equal(p.total, 450);
  assert.equal(p.itemCount, 3);
  assert.equal(p.freeDeliveryGap, 610);
});

test('delivery is free from the threshold and for pickup', () => {
  assert.equal(R.deliveryFee(R.FREE_DELIVERY_OVER, rest), 0);
  assert.equal(R.deliveryFee(R.FREE_DELIVERY_OVER - 0.01, rest), 60);
  assert.equal(R.deliveryFee(300, rest, 'PICKUP'), 0);
  assert.equal(R.deliveryFee(0, rest), 0);
  const p = R.priceCart(cartOf([1, 7]), foods, rest);
  assert.equal(p.subtotal, 1050);
  assert.equal(p.total, 1050);
});

test('priceCart avoids floating point drift', () => {
  const f = [food(1, { price: 0.1 }), food(2, { price: 0.2 })];
  assert.equal(R.priceCart(cartOf([1, 1], [2, 1]), f, rest, 'PICKUP').total, 0.3);
});

// ---------------------------------------------------------------- checkout
test('validateCheckout accepts a valid delivery order', () => {
  const r = R.validateCheckout({ cart: cartOf([1, 2]), foods, restaurant: rest, user, input: input(), now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.pricing.total, 360);
});

test('validateCheckout rejects empty carts, closed restaurants and inactive users', () => {
  assert.match(R.validateCheckout({ cart: R.emptyCart(), foods, restaurant: rest, user, input: input(), now: NOW }).error, /empty/);
  assert.match(R.validateCheckout({ cart: cartOf([1, 2]), foods, restaurant: { ...rest, open: false }, user, input: input(), now: NOW }).error, /not taking orders/);
  assert.equal(R.validateCheckout({ cart: cartOf([1, 2]), foods, restaurant: rest, user: { ...user, status: 'INACTIVE' }, input: input(), now: NOW }).ok, false);
});

test('validateCheckout checks stock and availability again', () => {
  assert.match(R.validateCheckout({ cart: cartOf([2, 3]), foods, restaurant: rest, user, input: input(), now: NOW }).error, /Only 2/);
  assert.match(R.validateCheckout({ cart: cartOf([3, 1], [1, 2]), foods, restaurant: rest, user, input: input(), now: NOW }).error, /not available/);
});

test('validateCheckout enforces the delivery minimum but not for pickup', () => {
  const small = cartOf([1, 1]); // 150 < 200
  const d = R.validateCheckout({ cart: small, foods, restaurant: rest, user, input: input(), now: NOW });
  assert.equal(d.ok, false);
  assert.equal(d.field, 'fulfillment');
  const p = R.validateCheckout({ cart: small, foods, restaurant: rest, user, input: input({ fulfillment: 'PICKUP', payment: 'PICKUP', address: null }), now: NOW });
  assert.equal(p.ok, true);
  assert.equal(p.pricing.deliveryFee, 0);
});

test('validateCheckout matches payment method to fulfillment', () => {
  const c = cartOf([1, 2]);
  assert.equal(R.validateCheckout({ cart: c, foods, restaurant: rest, user, input: input({ payment: '' }), now: NOW }).field, 'payment');
  assert.equal(R.validateCheckout({ cart: c, foods, restaurant: rest, user, input: input({ payment: 'PICKUP' }), now: NOW }).field, 'payment');
  assert.equal(R.validateCheckout({ cart: c, foods, restaurant: rest, user, input: input({ fulfillment: 'PICKUP', payment: 'CASH' }), now: NOW }).field, 'payment');
  assert.equal(R.validateCheckout({ cart: c, foods, restaurant: rest, user, input: input({ payment: 'MOBILE' }), now: NOW }).ok, true);
});

test('validateCheckout requires a complete delivery address', () => {
  const c = cartOf([1, 2]);
  assert.equal(R.validateCheckout({ cart: c, foods, restaurant: rest, user, input: input({ address: null }), now: NOW }).field, 'addressId');
  assert.equal(R.validateCheckout({ cart: c, foods, restaurant: rest, user, input: input({ address: { ...address, subcity: ' ' } }), now: NOW }).field, 'subcity');
  assert.equal(R.validateCheckout({ cart: c, foods, restaurant: rest, user, input: input({ address: { ...address, details: 'abc' } }), now: NOW }).field, 'details');
});

test('scheduled time must be 30 min to 3 days ahead and within opening hours', () => {
  const at = h => new Date(2026, 11, 14, h, 0, 0).getTime();
  assert.equal(R.validateSchedule(NOW + 20 * 6e4, rest, NOW).ok, false);
  assert.equal(R.validateSchedule(at(14), rest, NOW).ok, true);
  assert.match(R.validateSchedule(at(23), rest, NOW).error, /between 08:00 and 22:00/);
  assert.equal(R.validateSchedule(NOW + 4 * 864e5, rest, NOW).ok, false);
  assert.equal(R.validateSchedule('', rest, NOW).field, 'at');
});

test('createOrder builds the record and applyNewOrder takes stock and empties the cart', () => {
  const state = { orders: [], foods: foods.map(f => ({ ...f })), carts: { 7: cartOf([1, 2], [2, 2]) } };
  const r = R.createOrder({ id: 1001, cart: state.carts[7], foods: state.foods, restaurant: rest, user, input: input({ payment: 'MOBILE' }), now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.order.status, 'PLACED');
  assert.equal(r.order.total, 480 + 60);
  assert.equal(r.order.payment.status, 'PAID', 'simulated mobile money is approved at placement');
  assert.deepEqual(r.order.items.map(i => [i.foodId, i.qty, i.price]), [[1, 2, 150], [2, 2, 90]]);
  R.applyNewOrder(state, r.order);
  assert.equal(state.orders.length, 1);
  assert.equal(state.foods.find(f => f.id === 1).stock, 8);
  assert.equal(state.foods.find(f => f.id === 2).stock, 0);
  assert.deepEqual(state.carts[7], R.emptyCart());
});

test('cash orders stay unpaid until delivered', () => {
  const r = R.createOrder({ id: 1, cart: cartOf([1, 2]), foods, restaurant: rest, user, input: input(), now: NOW });
  assert.equal(r.order.payment.status, 'PENDING');
});

// ---------------------------------------------------------------- statuses
const order = (over = {}) => ({ id: 1, customerId: 7, restaurantId: 1, status: 'PLACED', fulfillment: 'DELIVERY', driverId: null, items: [{ foodId: 1, qty: 2, price: 150, name: 'Dish 1' }], payment: { method: 'CASH', status: 'PENDING', paidAt: null }, history: [{ status: 'PLACED', at: NOW, by: 'Customer' }], ...over });
const admin = { role: 'ADMIN', id: 2 };

test('nextStatuses follows the delivery and pickup flows', () => {
  assert.deepEqual(R.nextStatuses(order()), ['CONFIRMED', 'CANCELLED']);
  assert.deepEqual(R.nextStatuses(order({ status: 'PREPARING' })), ['OUT_FOR_DELIVERY', 'CANCELLED']);
  assert.deepEqual(R.nextStatuses(order({ status: 'PREPARING', fulfillment: 'PICKUP' })), ['DELIVERED', 'CANCELLED']);
  assert.deepEqual(R.nextStatuses(order({ status: 'OUT_FOR_DELIVERY' })), ['DELIVERED']);
  assert.deepEqual(R.nextStatuses(order({ status: 'DELIVERED' })), []);
  assert.deepEqual(R.nextStatuses(order({ status: 'CANCELLED' })), []);
});

test('staff can only make allowed moves', () => {
  assert.equal(R.canTransition(order(), 'CONFIRMED', admin).ok, true);
  assert.equal(R.canTransition(order(), 'PREPARING', admin).ok, false, 'cannot skip a step');
  assert.equal(R.canTransition(order({ status: 'DELIVERED' }), 'CANCELLED', admin, 'late').ok, false);
  assert.equal(R.canTransition(order({ status: 'OUT_FOR_DELIVERY' }), 'CANCELLED', admin, 'late').ok, false, 'cannot cancel once out');
});

test('going out for delivery needs a driver; cancelling needs a reason', () => {
  assert.equal(R.canTransition(order({ status: 'PREPARING' }), 'OUT_FOR_DELIVERY', admin).field, 'driverId');
  assert.equal(R.canTransition(order({ status: 'PREPARING', driverId: 3 }), 'OUT_FOR_DELIVERY', admin).ok, true);
  assert.equal(R.canTransition(order(), 'CANCELLED', admin, '').field, 'reason');
  assert.equal(R.canTransition(order(), 'CANCELLED', admin, 'Item ran out').ok, true);
});

test('customers can cancel only their own order and only while placed', () => {
  const me = { role: 'CUSTOMER', id: 7 };
  assert.equal(R.canTransition(order(), 'CANCELLED', me).ok, true);
  assert.equal(R.canTransition(order({ status: 'CONFIRMED' }), 'CANCELLED', me).ok, false);
  assert.equal(R.canTransition(order(), 'CANCELLED', { role: 'CUSTOMER', id: 8 }).ok, false);
  assert.equal(R.canTransition(order(), 'CONFIRMED', me).ok, false);
});

test('restaurant managers are limited to their restaurant', () => {
  assert.equal(R.canTransition(order(), 'CONFIRMED', { role: 'RESTAURANT_MANAGER', id: 3, restaurantId: 1 }).ok, true);
  assert.equal(R.canTransition(order(), 'CONFIRMED', { role: 'RESTAURANT_MANAGER', id: 3, restaurantId: 2 }).ok, false);
});

test('cancelling restocks, frees the driver and settles payment', () => {
  const state = { foods: [food(1, { stock: 3 })], orders: [order({ status: 'CONFIRMED', driverId: 4, payment: { method: 'MOBILE', status: 'PAID', paidAt: NOW } })] };
  const o = R.applyTransition(state, 1, 'CANCELLED', { by: 'Administrator', reason: 'Item ran out', now: NOW });
  assert.equal(state.foods[0].stock, 5);
  assert.equal(o.driverId, null);
  assert.equal(o.payment.status, 'REFUNDED');
  assert.equal(o.cancelReason, 'Item ran out');
  assert.equal(o.history.at(-1).status, 'CANCELLED');
  const cash = { foods: [food(1)], orders: [order()] };
  assert.equal(R.applyTransition(cash, 1, 'CANCELLED', { now: NOW }).payment.status, 'VOID');
});

test('delivering collects a pending payment', () => {
  const state = { foods: [], orders: [order({ status: 'OUT_FOR_DELIVERY', driverId: 1 })] };
  const o = R.applyTransition(state, 1, 'DELIVERED', { now: NOW });
  assert.equal(o.payment.status, 'PAID');
  assert.equal(o.payment.paidAt, NOW);
});

test('statusLabel reads naturally', () => {
  assert.equal(R.statusLabel('OUT_FOR_DELIVERY'), 'Out for delivery');
  assert.equal(R.statusLabel('DELIVERED', 'PICKUP'), 'Collected');
  assert.equal(R.statusLabel('PLACED'), 'Placed');
});

// ---------------------------------------------------------------- drivers
const drivers = [
  { id: 1, name: 'Rider One', active: true, onDuty: true },
  { id: 2, name: 'Rider Two', active: true, onDuty: false },
  { id: 3, name: 'Rider Three', active: true, onDuty: true }
];

test('driver availability depends on duty and active orders', () => {
  const orders = [order({ id: 5, status: 'OUT_FOR_DELIVERY', driverId: 3 }), order({ id: 6, status: 'DELIVERED', driverId: 1 })];
  assert.equal(R.driverAvailability(drivers[0], orders), 'AVAILABLE');
  assert.equal(R.driverAvailability(drivers[1], orders), 'OFF_DUTY');
  assert.equal(R.driverAvailability(drivers[2], orders), 'BUSY');
});

test('canAssignDriver checks order state, duty and one order per driver', () => {
  const busy = [order({ id: 5, status: 'PREPARING', driverId: 3 })];
  const o = order({ status: 'CONFIRMED' });
  assert.equal(R.canAssignDriver(o, drivers[0], busy).ok, true);
  assert.match(R.canAssignDriver(o, drivers[1], busy).error, /off duty/);
  assert.match(R.canAssignDriver(o, drivers[2], busy).error, /another order/);
  assert.equal(R.canAssignDriver(order(), drivers[0], busy).ok, false, 'not before confirmation');
  assert.equal(R.canAssignDriver(order({ status: 'CONFIRMED', fulfillment: 'PICKUP' }), drivers[0], busy).ok, false);
  assert.equal(R.canAssignDriver(busy[0], drivers[2], busy).same, true, 're-assigning the same driver is fine');
  assert.equal(R.canAssignDriver(o, null, busy).field, 'driverId');
});

test('drivers on an active order cannot be deleted', () => {
  assert.equal(R.canDeleteDriver(drivers[2], [order({ status: 'PREPARING', driverId: 3 })]).ok, false);
  assert.equal(R.canDeleteDriver(drivers[2], [order({ status: 'DELIVERED', driverId: 3 })]).ok, true);
});

test('validateDriver checks name, phone pattern, vehicle and duplicates', () => {
  assert.equal(R.validateDriver(drivers, { name: 'New Rider', phone: '0900000123', vehicle: 'CAR' }).ok, true);
  assert.equal(R.validateDriver(drivers, { name: 'New Rider', phone: '12-34', vehicle: 'CAR' }).field, 'phone');
  assert.equal(R.validateDriver(drivers, { name: 'rider one', vehicle: 'CAR' }).field, 'name');
  assert.equal(R.validateDriver(drivers, { name: 'Rider One', vehicle: 'CAR' }, 1).ok, true);
});

// ---------------------------------------------------------------- reorder
test('buildReorder uses current prices and skips what cannot be ordered', () => {
  const past = order({ items: [{ foodId: 1, qty: 2, price: 120, name: 'Dish 1' }, { foodId: 3, qty: 1, price: 100, name: 'Dish 3' }, { foodId: 2, qty: 5, price: 90, name: 'Dish 2' }, { foodId: 99, qty: 1, price: 50, name: 'Gone' }] });
  const r = R.buildReorder(past, foods, rest);
  assert.equal(r.ok, true);
  assert.deepEqual(r.cart.lines.map(l => [l.foodId, l.qty]), [[1, 2], [2, 2]]);
  assert.deepEqual(r.skipped.map(s => s.name), ['Dish 3', 'Gone']);
  assert.equal(r.added.find(a => a.name === 'Dish 2').reduced, true);
  assert.equal(R.buildReorder(past, foods, { ...rest, open: false }).ok, false);
});

// ---------------------------------------------------------------- accounts
const users = [user, { ...user, id: 8, email: 'off@example.com', status: 'INACTIVE' }];

test('signIn matches email case-insensitively and password exactly', () => {
  assert.equal(R.signIn(users, '  TEST@example.com ', 'sample1234').ok, true);
  assert.equal(R.signIn(users, 'test@example.com', 'SAMPLE1234').error, 'Invalid email or password.');
  assert.equal(R.signIn(users, 'nobody@example.com', 'sample1234').ok, false);
  assert.equal(R.signIn(users, '', 'x').field, 'email');
  assert.equal(R.signIn(users, 'test@example.com', '').field, 'password');
  assert.match(R.signIn(users, 'off@example.com', 'sample1234').error, /deactivated/);
});

test('password reset checks the answer for that email only', () => {
  const both = [user, { ...user, id: 9, email: 'other@example.com', answer: 'something else' }];
  assert.equal(R.securityQuestionFor(both, 'test@example.com').question, 'Pet?');
  assert.equal(R.securityQuestionFor(both, 'x@example.com').field, 'email');
  assert.equal(R.resetPassword(both, { email: 'other@example.com', answer: 'buchi', password: 'newpass12', confirm: 'newpass12' }).field, 'answer', "another user's answer is not accepted");
  const ok = R.resetPassword(both, { email: 'test@example.com', answer: '  BUCHI ', password: 'newpass12', confirm: 'newpass12' });
  assert.equal(ok.ok, true);
  assert.equal(ok.userId, 7);
  assert.equal(R.resetPassword(both, { email: 'test@example.com', answer: 'buchi', password: 'short1', confirm: 'short1' }).field, 'password');
  assert.equal(R.resetPassword(both, { email: 'test@example.com', answer: 'buchi', password: 'newpass12', confirm: 'newpass13' }).field, 'confirm');
  assert.equal(R.resetPassword(both, { email: 'test@example.com', answer: 'buchi', password: '', confirm: '' }).ok, false, 'empty password is rejected');
});

test('validateSignUp rejects duplicates and weak passwords', () => {
  const v = { first: 'A', last: 'B', email: 'new@example.com', question: 'Favourite food?', answer: 'tibs', password: 'abcd1234', confirm: 'abcd1234' };
  assert.equal(R.validateSignUp(users, v).ok, true);
  assert.equal(R.validateSignUp(users, { ...v, email: 'TEST@example.com' }).field, 'email');
  assert.equal(R.validateSignUp(users, { ...v, password: 'abcdefgh', confirm: 'abcdefgh' }).field, 'password');
  assert.equal(R.validateSignUp(users, { ...v, phone: 'not-a-phone' }).field, 'phone');
});

test('changePassword needs the current password', () => {
  assert.equal(R.changePassword(user, { current: 'nope', password: 'abcd12345', confirm: 'abcd12345' }).field, 'current');
  assert.equal(R.changePassword(user, { current: 'sample1234', password: 'sample1234', confirm: 'sample1234' }).field, 'password');
  assert.equal(R.changePassword(user, { current: 'sample1234', password: 'abcd12345', confirm: 'abcd12345' }).ok, true);
});

test('customers with an active order cannot be deactivated', () => {
  assert.equal(R.setCustomerStatus(user, 'INACTIVE', [order()]).ok, false);
  assert.equal(R.setCustomerStatus(user, 'INACTIVE', [order({ status: 'DELIVERED' })]).ok, true);
  assert.equal(R.setCustomerStatus({ ...user, role: 'ADMIN' }, 'INACTIVE', []).ok, false);
});

test('addresses keep exactly one default', () => {
  let r = R.upsertAddress([], { label: 'Home', ...address });
  assert.equal(r.addresses[0].isDefault, true, 'first address becomes default');
  r = R.upsertAddress(r.addresses, { ...address, label: 'Office', isDefault: true });
  assert.deepEqual(r.addresses.map(a => a.isDefault), [false, true]);
  assert.equal(R.upsertAddress(r.addresses, { ...address, label: 'home' }).field, 'label');
  const after = R.removeAddress(r.addresses, 2).addresses;
  assert.equal(after.length, 1);
  assert.equal(after[0].isDefault, true);
});

// ---------------------------------------------------------------- catalogue
test('categories: unique names, cannot delete when in use', () => {
  const cats = [{ id: 1, name: 'Pizza' }, { id: 2, name: 'Juices' }];
  assert.equal(R.validateCategory(cats, ' pizza ').field, 'name');
  assert.equal(R.validateCategory(cats, 'Pizza', 1).ok, true, 'renaming to itself is fine');
  assert.equal(R.canDeleteCategory(cats[0], foods).ok, false);
  assert.equal(R.canDeleteCategory(cats[1], foods).ok, true);
});

test('validateFood checks price, stock and duplicate names per restaurant', () => {
  const cats = [{ id: 1, name: 'Pizza' }], rests = [{ id: 1 }, { id: 2 }];
  const v = { name: 'New pie', restaurantId: '1', categoryId: '1', price: 120.5, stock: 4 };
  assert.equal(R.validateFood(foods, cats, rests, v).ok, true);
  assert.equal(R.validateFood(foods, cats, rests, { ...v, price: 0 }).field, 'price');
  assert.equal(R.validateFood(foods, cats, rests, { ...v, price: 12.345 }).field, 'price');
  assert.equal(R.validateFood(foods, cats, rests, { ...v, price: 19.99 }).ok, true);
  assert.equal(R.validateFood(foods, cats, rests, { ...v, stock: 1.5 }).field, 'stock');
  assert.equal(R.validateFood(foods, cats, rests, { ...v, name: 'dish 1' }).field, 'name');
  assert.equal(R.validateFood(foods, cats, rests, { ...v, name: 'Dish 1', restaurantId: '2' }).ok, true);
});

test('validateRestaurant checks hours, rating and fictional web address', () => {
  const v = { name: 'Another Place', cuisine: 'Grill', rating: '4', deliveryFee: 50, minOrder: 100, opens: '9', closes: '21', subcity: 'Bole', managerName: 'Sample Person', website: 'another.example' };
  assert.equal(R.validateRestaurant([rest], v).ok, true);
  assert.equal(R.validateRestaurant([rest], { ...v, closes: '8' }).field, 'closes');
  assert.equal(R.validateRestaurant([rest], { ...v, rating: '6' }).field, 'rating');
  assert.equal(R.validateRestaurant([rest], { ...v, website: 'real-site.com' }).field, 'website');
  assert.equal(R.validateRestaurant([rest], { ...v, name: 'test kitchen' }).field, 'name');
});

test('restaurants and foods in active orders cannot be deleted', () => {
  assert.equal(R.canDeleteRestaurant({ ...rest, manager: {} }, [order()]).ok, false);
  assert.equal(R.canDeleteRestaurant({ ...rest, manager: {} }, [order({ status: 'DELIVERED' })]).ok, true);
  assert.equal(R.canDeleteRestaurant({ ...rest, manager: { userId: 3 } }, []).ok, false);
  assert.equal(R.canDeleteFood(foods[0], [order()]).ok, false);
  assert.equal(R.canDeleteFood(foods[0], [order({ status: 'CANCELLED' })]).ok, true);
});

// ---------------------------------------------------------------- dashboard + sample data
test('dashboardStats counts today, revenue from delivered orders and top items', () => {
  const orders = [
    order({ id: 1, status: 'DELIVERED', total: 300, createdAt: NOW - 3600e3 }),
    order({ id: 2, status: 'DELIVERED', total: 500, createdAt: NOW - 3 * 864e5 }),
    order({ id: 3, status: 'CANCELLED', total: 900, createdAt: NOW - 864e5 }),
    order({ id: 4, status: 'PLACED', total: 200, createdAt: NOW - 60e3 })
  ];
  const s = R.dashboardStats(orders, NOW);
  assert.equal(s.todayCount, 2);
  assert.equal(s.revenue, 800);
  assert.equal(s.aov, 400);
  assert.equal(s.active, 1);
  assert.equal(s.byStatus.CANCELLED, 1);
  assert.equal(s.topItems[0].qty, 6, 'cancelled orders do not count toward top items');
});

test('needsAttention flags stale placed orders and missing drivers', () => {
  const list = R.needsAttention([order({ createdAt: NOW - 20 * 6e4 }), order({ id: 2, status: 'PREPARING', createdAt: NOW }), order({ id: 3, createdAt: NOW - 60e3 })], NOW);
  assert.deepEqual(list.map(x => x.order.id), [1, 2]);
});

test('sample data is consistent', () => {
  const s = seed();
  assert.ok(s.orders.length >= 55 && s.orders.length <= 70);
  assert.ok(s.foods.length >= 38);
  assert.equal(s.users.filter(u => u.role === 'CUSTOMER').length, 16);
  for (const o of s.orders) {
    assert.ok(s.restaurants.some(r => r.id === o.restaurantId));
    assert.equal(o.total, o.subtotal + o.deliveryFee);
    if (o.status === 'OUT_FOR_DELIVERY') assert.ok(o.driverId, 'out for delivery orders have a driver');
    assert.ok(o.items.every(i => s.foods.find(f => f.id === i.foodId)?.restaurantId === o.restaurantId));
  }
  const busy = s.drivers.filter(d => R.driverAvailability(d, s.orders) === 'BUSY').map(d => d.id);
  assert.equal(new Set(busy).size, busy.length);
  assert.ok(s.drivers.some(d => R.driverAvailability(d, s.orders) === 'AVAILABLE'), 'at least one rider is free to assign');
  for (const u of s.users) assert.ok(/(@fbds\.example|@example\.com)$/.test(u.email) && u.password === 'sample1234');
  assert.ok(s.users.every(u => !u.phone || /^0900000\d{3}$/.test(u.phone)));
});
