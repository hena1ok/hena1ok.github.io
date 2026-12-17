// FBDS Food Ordering: wires the kit app shell to this demo's data, rules and views.
import { createStore } from '../kit/store.js';
import { createApp } from '../kit/app.js';
import { seed } from './data.js';
import { about } from './about.js';
import { cartCount, isActive } from './rules.js';
import { product, roleName, signInView, signUpView, resetView } from './views/auth.js';
import { homeView } from './views/home.js';
import { restaurantsView, menuView } from './views/browse.js';
import { cartView } from './views/cart.js';
import { checkoutView } from './views/checkout.js';
import { ordersView, orderDetailView, receiptView } from './views/orders.js';
import { profileView } from './views/profile.js';
import { staffDashboardView } from './views/staff-dashboard.js';
import { staffOrdersView, staffOrderDetailView } from './views/staff-orders.js';
import { restaurantsAdminView, restaurantDetailView, menuAdminView, categoriesView } from './views/staff-catalogue.js';
import { customersView, customerDetailView, driversView } from './views/staff-people.js';

const store = createStore({ key: 'food-delivery', version: 3, seed });
let me = null; // the signed-in user, for nav badges

const C = ['CUSTOMER'], A = ['ADMIN'], S = ['ADMIN', 'RESTAURANT_MANAGER'], ALL = ['CUSTOMER', 'ADMIN', 'RESTAURANT_MANAGER'];
const activeFor = filter => store.state.orders.filter(o => isActive(o) && filter(o)).length || null;

createApp({
  root: document.getElementById('app'), product, store, sessionKey: 'food-delivery',
  findUser: (s, id) => (me = s.users.find(u => u.id === id && u.status === 'ACTIVE') || null),
  userLabel: u => ({ name: `${u.first} ${u.last}`, role: roleName(u.role) }),
  roles: {
    CUSTOMER: { home: '/', get nav() { return [
      { path: '/', label: 'Home', icon: '⌂' },
      { path: '/restaurants', label: 'Restaurants', icon: '◫' },
      { path: '/cart', label: 'Cart', icon: '◍', badge: me ? cartCount(store.state.carts[me.id]) || null : null },
      { path: '/orders', label: 'Orders', icon: '≡', badge: me ? activeFor(o => o.customerId === me.id) : null },
      { path: '/profile', label: 'Profile', icon: '◔' }]; } },
    ADMIN: { home: '/dashboard', get nav() { return [
      { path: '/dashboard', label: 'Dashboard', icon: '◧' },
      { path: '/manage/orders', label: 'Orders', icon: '≡', badge: activeFor(() => true) },
      { path: '/manage/restaurants', label: 'Restaurants', icon: '◫' },
      { path: '/manage/menu', label: 'Menu items', icon: '◉' },
      { path: '/manage/categories', label: 'Categories', icon: '▦' },
      { path: '/manage/customers', label: 'Customers', icon: '◔' },
      { path: '/manage/drivers', label: 'Delivery staff', icon: '➜' },
      { path: '/profile', label: 'Profile', icon: '⚙' }]; } },
    RESTAURANT_MANAGER: { home: '/dashboard', get nav() { return [
      { path: '/dashboard', label: 'Dashboard', icon: '◧' },
      { path: '/manage/orders', label: 'Orders', icon: '≡', badge: me ? activeFor(o => o.restaurantId === me.restaurantId) : null },
      { path: '/manage/menu', label: 'Menu items', icon: '◉' },
      { path: `/manage/restaurants/${me ? me.restaurantId : 0}`, label: 'My restaurant', icon: '◫' },
      { path: '/profile', label: 'Profile', icon: '⚙' }]; } }
  },
  routes: {
    '/': { roles: C, view: homeView },
    '/restaurants': { roles: C, view: restaurantsView },
    '/restaurants/:id': { roles: C, view: menuView },
    '/cart': { roles: C, view: cartView },
    '/checkout': { roles: C, view: checkoutView },
    '/orders': { roles: C, view: ordersView },
    '/orders/:id': { roles: C, view: orderDetailView },
    '/orders/:id/receipt': { roles: C, view: ctx => receiptView(ctx, false) },
    '/profile': { roles: ALL, view: profileView },
    '/dashboard': { roles: S, view: staffDashboardView },
    '/manage/orders': { roles: S, view: staffOrdersView },
    '/manage/orders/:id': { roles: S, view: staffOrderDetailView },
    '/manage/orders/:id/receipt': { roles: S, view: ctx => receiptView(ctx, true) },
    '/manage/menu': { roles: S, view: menuAdminView },
    '/manage/restaurants': { roles: A, view: restaurantsAdminView },
    '/manage/restaurants/:id': { roles: S, view: restaurantDetailView },
    '/manage/categories': { roles: A, view: categoriesView },
    '/manage/customers': { roles: A, view: customersView },
    '/manage/customers/:id': { roles: A, view: customerDetailView },
    '/manage/drivers': { roles: A, view: driversView }
  },
  signIn: signInView,
  publicRoutes: { '/signup': { view: signUpView }, '/reset': { view: resetView } },
  about
}).start();
