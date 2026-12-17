// Administrator: every online booking, with search, filters and cancellation.
import { h } from '../../kit/dom.js';
import { pageHeader, card, linkButton, button } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { dateTime } from '../../kit/format.js';
import { showOf, movieOf, hallOf, userOf, cancelCheck, etb, seatList, PAYMENT_METHODS } from '../rules.js';
import { frag, showWhen, bookingRef, paymentBadge, bookingStatusBadge, methodLabel } from './common.js';
import { cancelFlow, bookingDetail } from './account.js';

export function bookingsTable(ctx, rows, { id, caption, pageSize = 12, withCustomer = true }) {
  const s = ctx.state, now = Date.now();
  const show = b => showOf(s, b.showtimeId), movie = b => movieOf(s, show(b)?.movieId);
  return dataTable({
    id, caption, rows, pageSize,
    search: { placeholder: 'Search reference, customer, film or seat', fields: [b => bookingRef(b.id), b => userOf(s, b.userId)?.name, b => userOf(s, b.userId)?.email, b => movie(b)?.title, b => b.seats.join(' ')] },
    filters: [
      { key: 'status', label: 'Statuses', options: [['CONFIRMED', 'Confirmed'], ['CANCELLED', 'Cancelled']], test: (b, v) => b.status === v },
      { key: 'when', label: 'Show dates', options: [['up', 'Upcoming shows'], ['past', 'Past shows']], test: (b, v) => v === 'up' ? (show(b)?.start || 0) > now : (show(b)?.start || 0) <= now },
      { key: 'method', label: 'Payment methods', options: PAYMENT_METHODS, test: (b, v) => b.method === v },
      { key: 'hall', label: 'Halls', options: s.halls.map(x => [String(x.id), x.name]), test: (b, v) => String(show(b)?.hallId) === v }
    ],
    sort: { key: 'booked', dir: 'desc' },
    columns: [
      { key: 'ref', label: 'Reference', primary: true, sort: b => b.id, render: b => h('a', { href: `#/admin/bookings/${b.id}`, class: 'k-mono' }, bookingRef(b.id)) },
      withCustomer ? { key: 'customer', label: 'Customer', sort: b => userOf(s, b.userId)?.name || '', render: b => { const u = userOf(s, b.userId); return u ? h('a', { href: `#/admin/users/${u.id}` }, u.name) : '—'; } } : null,
      { key: 'movie', label: 'Film', sort: b => movie(b)?.title || '', render: b => movie(b)?.title },
      { key: 'show', label: 'Show time', sort: b => show(b)?.start || 0, render: b => show(b) ? showWhen(show(b).start) : '—' },
      { key: 'hall', label: 'Hall', hideSm: true, render: b => hallOf(s, show(b)?.hallId)?.name },
      { key: 'seats', label: 'Seats', render: b => seatList(b.seats) },
      { key: 'total', label: 'Total', align: 'right', sort: b => b.total, render: b => h('span', { class: 'k-amount' }, etb(b.total)) },
      { key: 'payment', label: 'Payment', render: b => h('span', { class: 'cn-pay' }, h('small', null, methodLabel(b.method).replace(' (simulated)', '')), paymentBadge(b)) },
      { key: 'status', label: 'Status', render: b => bookingStatusBadge(b) },
      { key: 'booked', label: 'Booked', sort: b => b.createdAt, hideSm: true, render: b => dateTime(b.createdAt) }
    ].filter(Boolean),
    actions: b => [
      linkButton('View', `#/admin/bookings/${b.id}`, 'ghost', 'xs'),
      cancelCheck(s, b, now, { byAdmin: true }).ok ? button('Cancel', () => cancelFlow(ctx, b, { byAdmin: true }), 'danger', { size: 'xs', aria: `Cancel booking ${bookingRef(b.id)}` }) : null
    ],
    empty: { title: 'No bookings yet', text: 'Online bookings appear here as soon as moviegoers book.' }
  });
}

export function adminBookings(ctx) {
  return frag(
    pageHeader({ title: 'Bookings', subtitle: 'Online bookings by moviegoers. Admins can cancel any booking until its show starts.' }),
    card({ body: bookingsTable(ctx, ctx.state.bookings, { id: 'adm-bookings', caption: 'All bookings' }) }));
}

export const adminBookingDetail = ctx => bookingDetail(ctx, { admin: true });
