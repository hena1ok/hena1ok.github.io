// Shelf Library Manager — product demo entry point.
import { createStore } from '../kit/store.js';
import { createApp } from '../kit/app.js';
import { seed } from './data.js';
import { about } from './about.js';
import { expireHolds, ROLE_LABEL, memberRef } from './rules.js';
import { ALL, STAFF } from './views/common.js';
import { product, signIn, signUpPage } from './views/auth.js';
import { dashboard } from './views/dashboard.js';
import { catalogue, bookDetail } from './views/catalogue.js';
import { myLoans, myHolds, myFines } from './views/member.js';
import { desk, loans } from './views/desk.js';
import { books } from './views/books.js';
import { members, memberDetail } from './views/members.js';
import { holdsQueue, overdue } from './views/reports.js';
import { users, settings } from './views/admin.js';

const store = createStore({ key: 'library', version: 3, seed });
const pending = expireHolds(store.state, Date.now());
if (pending.changed) store.update(s => { Object.assign(s, pending.state); });

const NAV = {
  dash: { path: '/', label: 'Dashboard', icon: '◧' }, cat: { path: '/catalogue', label: 'Catalogue', icon: '▤' },
  desk: { path: '/desk', label: 'Circulation desk', icon: '⇆' }, loans: { path: '/loans', label: 'Loans', icon: '↻' },
  holds: { path: '/holds', label: 'Holds', icon: '◷' }, books: { path: '/books', label: 'Books', icon: '▥' },
  members: { path: '/members', label: 'Members', icon: '◉' }, overdue: { path: '/overdue', label: 'Overdue', icon: '!' },
  users: { path: '/users', label: 'Users and roles', icon: '⚑' }, settings: { path: '/settings', label: 'Settings', icon: '⚙' }
};
const staffNav = [NAV.dash, NAV.desk, NAV.cat, NAV.loans, NAV.holds, NAV.books, NAV.members, NAV.overdue];
const byRole = (member, staff) => ctx => (ctx.user.role === 'MEMBER' ? member : staff)(ctx);

createApp({
  root: document.getElementById('app'), product, store, sessionKey: 'library', about,
  findUser: (s, id) => s.users.find(u => u.id === id) || null,
  userLabel: u => ({ name: u.name, role: u.role === 'MEMBER' ? `Member · ${memberRef(u.id)}` : ROLE_LABEL[u.role] }),
  roles: {
    MEMBER: { home: '/', nav: [NAV.dash, NAV.cat, { ...NAV.loans, label: 'My loans' }, NAV.holds, { path: '/fines', label: 'Fines', icon: '¤' }] },
    LIBRARIAN: { home: '/', nav: staffNav },
    ADMIN: { home: '/', nav: [...staffNav, NAV.users, NAV.settings] }
  },
  routes: {
    '/': { roles: ALL, view: dashboard },
    '/catalogue': { roles: ALL, view: catalogue },
    '/catalogue/:id': { roles: ALL, view: bookDetail },
    '/loans': { roles: ALL, view: byRole(myLoans, loans) },
    '/holds': { roles: ALL, view: byRole(myHolds, holdsQueue) },
    '/fines': { roles: ['MEMBER'], view: myFines },
    '/desk': { roles: STAFF, view: desk },
    '/books': { roles: STAFF, view: books },
    '/members': { roles: STAFF, view: members },
    '/members/:id': { roles: STAFF, view: memberDetail },
    '/overdue': { roles: STAFF, view: overdue },
    '/users': { roles: ['ADMIN'], view: users },
    '/settings': { roles: ['ADMIN'], view: settings }
  },
  publicRoutes: { '/signup': { view: signUpPage } },
  signIn
}).start();
