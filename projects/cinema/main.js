// Millennium Cinema: wires the kit, sample data, rules and views together.
import { createStore } from '../kit/store.js';
import { createApp } from '../kit/app.js';
import { seed } from './data.js';
import { about } from './about.js';
import { PRODUCT } from './views/common.js';
import { signInView, signUpView } from './views/auth.js';
import { nowShowingView, movieDetailView, scheduleView, guestNowShowing, guestMovieDetail, guestSchedule } from './views/browse.js';
import { bookView } from './views/booking.js';
import { userHome, myBookings, bookingDetail, profileView } from './views/account.js';
import { adminDashboard } from './views/admin-dashboard.js';
import { adminMovies, adminMovieDetail } from './views/admin-movies.js';
import { adminSchedules, adminScheduleDetail } from './views/admin-schedules.js';
import { adminHalls, adminHallDetail } from './views/admin-halls.js';
import { adminBookings, adminBookingDetail } from './views/admin-bookings.js';
import { adminUsers, adminUserDetail } from './views/admin-users.js';

const store = createStore({ key: 'cinema', version: 3, seed });
const USER = ['USER'], ADMIN = ['ADMIN'];

// Visitors without a route start on "Now showing" (signed-in users are redirected to their home by the guard).
if (!location.hash.startsWith('#/')) history.replaceState(null, '', '#/browse');

createApp({
  root: document.getElementById('app'),
  product: PRODUCT, store, sessionKey: 'cinema',
  findUser: (s, id) => s.users.find(u => u.id === id && u.active) || null,
  userLabel: u => ({ name: u.name, role: u.role === 'ADMIN' ? 'Administrator' : 'Moviegoer' }),
  roles: {
    USER: { home: '/', nav: [
      { path: '/', label: 'Home', icon: '⌂' },
      { path: '/movies', label: 'Now showing', icon: '▶' },
      { path: '/schedule', label: 'Schedule', icon: '◷' },
      { path: '/bookings', label: 'My bookings', icon: '▤' },
      { path: '/profile', label: 'Profile', icon: '◉' }
    ] },
    ADMIN: { home: '/dashboard', nav: [
      { path: '/dashboard', label: 'Dashboard', icon: '◧' },
      { path: '/admin/movies', label: 'Movies', icon: '▶' },
      { path: '/admin/schedules', label: 'Schedules', icon: '◷' },
      { path: '/admin/halls', label: 'Halls', icon: '▦' },
      { path: '/admin/bookings', label: 'Bookings', icon: '▤' },
      { path: '/admin/users', label: 'Users', icon: '◉' }
    ] }
  },
  routes: {
    '/': { roles: USER, view: userHome },
    '/movies': { roles: USER, view: nowShowingView },
    '/movies/:id': { roles: USER, view: movieDetailView },
    '/schedule': { roles: USER, view: scheduleView },
    '/book/:id': { roles: USER, view: bookView },
    '/bookings': { roles: USER, view: myBookings },
    '/bookings/:id': { roles: USER, view: ctx => bookingDetail(ctx) },
    '/profile': { roles: USER, view: profileView },
    '/dashboard': { roles: ADMIN, view: adminDashboard },
    '/admin/movies': { roles: ADMIN, view: adminMovies },
    '/admin/movies/:id': { roles: ADMIN, view: adminMovieDetail },
    '/admin/schedules': { roles: ADMIN, view: adminSchedules },
    '/admin/schedules/:id': { roles: ADMIN, view: adminScheduleDetail },
    '/admin/halls': { roles: ADMIN, view: adminHalls },
    '/admin/halls/:id': { roles: ADMIN, view: adminHallDetail },
    '/admin/bookings': { roles: ADMIN, view: adminBookings },
    '/admin/bookings/:id': { roles: ADMIN, view: adminBookingDetail },
    '/admin/users': { roles: ADMIN, view: adminUsers },
    '/admin/users/:id': { roles: ADMIN, view: adminUserDetail }
  },
  publicRoutes: {
    '/browse': { view: guestNowShowing },
    '/browse/movies/:id': { view: guestMovieDetail },
    '/browse/schedule': { view: guestSchedule },
    '/signup': { view: signUpView }
  },
  signIn: signInView,
  about
}).start();
