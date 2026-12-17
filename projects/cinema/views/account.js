// Moviegoer area: home, My bookings, ticket page and profile.
import { h } from '../../kit/dom.js';
import { pageHeader, statCards, card, details, emptyState, linkButton, button } from '../../kit/shell.js';
import { createForm, toast, confirmDialog, formDialog } from '../../kit/ui.js';
import { dataTable } from '../../kit/table.js';
import { date, dateTime, relative, plural, num } from '../../kit/format.js';
import {
  userStats, bookingOf, showOf, movieOf, hallOf, cancelCheck, cancelBooking, etb, seatList,
  validateProfile, validatePasswordChange, CANCEL_CUTOFF_MIN, nextDays, showsOnDay, startOfDay
} from '../rules.js';
import { frag, ticket, printButton, bookingRef, bookingStatusBadge, paymentBadge, showWhen, methodLabel, showChip, poster, dayLabel } from './common.js';
import { movieGrid } from './browse.js';
import { justBooked, clearJustBooked } from './booking.js';

const showStart = (state, b) => showOf(state, b.showtimeId)?.start || 0;

/** Cancel a booking after confirmation. Moviegoers: up to 1 hour before; admins: until the show starts (with a reason). */
export async function cancelFlow(ctx, booking, { byAdmin = false } = {}) {
  const chk = cancelCheck(ctx.state, booking, Date.now(), { byAdmin });
  if (!chk.ok) { toast(chk.error, 'error'); return false; }
  const refund = booking.payment === 'PAID' ? `The ${etb(booking.total)} mobile money payment is refunded (simulated).` : 'Nothing was charged, so there is nothing to refund.';
  let reason = '';
  if (byAdmin) {
    const v = await formDialog({
      title: `Cancel booking ${bookingRef(booking.id)}?`, submitLabel: 'Cancel booking',
      intro: h('p', { class: 'k-muted' }, `Seats ${seatList(booking.seats)} are released for sale again. ${refund}`),
      fields: [{ name: 'reason', label: 'Reason (shown to the customer)', type: 'textarea', rows: 2, maxlength: 200, placeholder: 'e.g. Customer called the box office' }]
    });
    if (!v) return false;
    reason = v.reason;
  } else {
    const ok = await confirmDialog({
      title: `Cancel booking ${bookingRef(booking.id)}?`, danger: true, confirmLabel: 'Cancel booking', cancelLabel: 'Keep booking',
      message: `Seats ${seatList(booking.seats)} will be released for other moviegoers. ${refund} This cannot be undone.`
    });
    if (!ok) return false;
  }
  const r = cancelBooking(ctx.state, booking, Date.now(), { by: byAdmin ? 'ADMIN' : 'USER', reason });
  if (!r.ok) { toast(r.error, 'error'); return false; }
  ctx.store.update(s => { Object.assign(s.bookings.find(b => b.id === booking.id), r.changes); });
  toast(`Booking ${bookingRef(booking.id)} cancelled. Seats released.`);
  return true;
}

// ---------- Home ----------
export function userHome(ctx) {
  const s = ctx.state, me = ctx.user, now = Date.now();
  const st = userStats(s, me.id, now);
  const upcoming = s.bookings.filter(b => b.userId === me.id && b.status === 'CONFIRMED' && showStart(s, b) > now).sort((a, b) => showStart(s, a) - showStart(s, b));
  const next = upcoming[0];
  const today = startOfDay(now);
  const soon = nextDays(now, 2).flatMap(d => showsOnDay(s, d, { now }).flatMap(g => g.shows)).sort((a, b) => a.start - b.start).slice(0, 6);
  const nowShowing = s.movies.filter(m => m.status === 'NOW_SHOWING').sort((a, b) => b.releaseDate - a.releaseDate).slice(0, 4);

  let nextBody;
  if (next) {
    const show = showOf(s, next.showtimeId), movie = movieOf(s, show.movieId), hall = hallOf(s, show.hallId);
    nextBody = h('div', { class: 'cn-next' }, poster(movie, 'sm'), h('div', null,
      h('p', { class: 'cn-review-title' }, movie.title),
      h('p', { class: 'k-sub' }, `${showWhen(show.start)} (${relative(show.start, now)}) · ${hall.name}`),
      h('p', { class: 'k-sub' }, `Seats ${seatList(next.seats)} · `, paymentBadge(next)),
      h('div', { class: 'cn-book-actions start' }, linkButton('View ticket', `#/bookings/${next.id}`, 'primary', 'sm'), upcoming.length > 1 ? linkButton(`All ${upcoming.length} upcoming`, '#/bookings', 'ghost', 'sm') : null)));
  } else {
    nextBody = emptyState({ title: 'No upcoming shows', text: 'Find a film and pick your seats.', action: linkButton('Browse the schedule', '#/schedule', 'primary', 'sm') });
  }

  return frag(
    pageHeader({ title: `Hi, ${me.name.split(' ')[0]}`, subtitle: 'Your tickets and what is on this week.', actions: [linkButton('Book tickets', '#/schedule', 'primary')] }),
    statCards([
      { label: 'Upcoming bookings', value: num(st.upcoming), tone: st.upcoming ? 'info' : '' },
      { label: 'Tickets booked', value: num(st.tickets), hint: 'Confirmed bookings' },
      { label: 'Total spent', value: etb(st.spent), hint: 'Including booking fees' },
      { label: 'Cancelled', value: num(st.cancelled) }
    ]),
    h('div', { class: 'k-grid side' },
      card({ title: 'Your next show', body: nextBody }),
      card({
        title: 'Starting soon', subtitle: 'Today and tomorrow',
        body: soon.length ? h('ul', { class: 'cn-soon' }, soon.map(sh => { const m = movieOf(s, sh.movieId); return h('li', null, h('span', null, h('a', { href: `#/movies/${m.id}` }, m.title), h('small', null, `${dayLabel(startOfDay(sh.start), today)} · ${hallOf(s, sh.hallId).name}`)), showChip(ctx, sh)); }))
          : emptyState({ title: 'No more showtimes today or tomorrow' })
      })),
    h('section', { class: 'cn-section', 'aria-labelledby': 'cn-now-h' },
      h('div', { class: 'cn-section-head' }, h('h2', { id: 'cn-now-h', class: 'cn-h2' }, 'Now showing'), linkButton('See all films', '#/movies', 'ghost', 'sm')),
      movieGrid(ctx, nowShowing, false)));
}

// ---------- My bookings ----------
const tabs = { current: 'upcoming' };

export function myBookings(ctx) {
  const s = ctx.state, now = Date.now();
  const mine = s.bookings.filter(b => b.userId === ctx.user.id);
  const groups = {
    upcoming: mine.filter(b => b.status === 'CONFIRMED' && showStart(s, b) > now),
    past: mine.filter(b => b.status === 'CONFIRMED' && showStart(s, b) <= now),
    cancelled: mine.filter(b => b.status === 'CANCELLED')
  };
  const labels = { upcoming: 'Upcoming', past: 'Past', cancelled: 'Cancelled' };
  const tabBar = h('div', { class: 'cn-tabs', role: 'group', 'aria-label': 'Show bookings' }, Object.keys(groups).map(k =>
    h('button', { type: 'button', class: 'cn-tab', 'aria-pressed': String(tabs.current === k), onclick: () => { tabs.current = k; ctx.rerender(); } }, `${labels[k]} (${groups[k].length})`)));
  const rows = groups[tabs.current];
  const empties = {
    upcoming: { title: 'No upcoming bookings', text: 'Pick a showtime and choose your seats.', action: linkButton('Browse the schedule', '#/schedule', 'primary', 'sm') },
    past: { title: 'No past bookings yet', text: 'Films you have seen will be listed here.' },
    cancelled: { title: 'No cancelled bookings' }
  };
  const table = dataTable({
    id: `my-bookings-${tabs.current}`, caption: `${labels[tabs.current]} bookings`, rows,
    search: { placeholder: 'Search by film, reference or seat', fields: [b => bookingRef(b.id), b => movieOf(s, showOf(s, b.showtimeId)?.movieId)?.title, b => b.seats.join(' ')] },
    sort: { key: 'when', dir: tabs.current === 'upcoming' ? 'asc' : 'desc' },
    pageSize: 8,
    columns: [
      { key: 'ref', label: 'Reference', primary: true, sort: b => b.id, render: b => h('a', { href: `#/bookings/${b.id}`, class: 'k-mono' }, bookingRef(b.id)) },
      { key: 'movie', label: 'Film', sort: b => movieOf(s, showOf(s, b.showtimeId)?.movieId)?.title || '', render: b => movieOf(s, showOf(s, b.showtimeId)?.movieId)?.title },
      { key: 'when', label: 'Show time', sort: b => showStart(s, b), render: b => showWhen(showStart(s, b)) },
      { key: 'hall', label: 'Hall', hideSm: true, render: b => hallOf(s, showOf(s, b.showtimeId)?.hallId)?.name },
      { key: 'seats', label: 'Seats', render: b => seatList(b.seats) },
      { key: 'total', label: 'Total', align: 'right', sort: b => b.total, render: b => h('span', { class: 'k-amount' }, etb(b.total)) },
      { key: 'status', label: 'Status', render: b => b.status === 'CANCELLED' ? bookingStatusBadge(b) : paymentBadge(b) }
    ],
    actions: b => [
      linkButton('Ticket', `#/bookings/${b.id}`, 'ghost', 'xs'),
      cancelCheck(s, b, now).ok ? button('Cancel', () => cancelFlow(ctx, b), 'danger', { size: 'xs', aria: `Cancel booking ${bookingRef(b.id)}` }) : null
    ],
    empty: empties[tabs.current]
  });
  return frag(
    pageHeader({ title: 'My bookings', subtitle: `Cancel up to ${CANCEL_CUTOFF_MIN / 60} hour before the show to release your seats.`, actions: [linkButton('Book tickets', '#/schedule', 'primary')] }),
    tabBar, card({ body: table }));
}

// ---------- Ticket ----------
export function bookingDetail(ctx, { admin = false } = {}) {
  const s = ctx.state, b = bookingOf(s, ctx.params.id), now = Date.now();
  const crumbs = admin ? [{ label: 'Bookings', href: '#/admin/bookings' }] : [{ label: 'My bookings', href: '#/bookings' }];
  if (!b || (!admin && b.userId !== ctx.user.id)) {
    return frag(pageHeader({ title: 'Booking not found', crumbs: [...crumbs, { label: 'Not found' }] }),
      emptyState({ title: 'We could not find this booking', text: 'It may belong to another account.', action: linkButton(admin ? 'All bookings' : 'My bookings', admin ? '#/admin/bookings' : '#/bookings', 'primary') }));
  }
  const show = showOf(s, b.showtimeId), movie = show && movieOf(s, show.movieId);
  const chk = cancelCheck(s, b, now, { byAdmin: admin });
  const fresh = !admin && justBooked === b.id;
  if (fresh) clearJustBooked();
  const customer = s.users.find(u => u.id === b.userId);
  const cancelBtn = chk.ok ? button('Cancel booking', () => cancelFlow(ctx, b, { byAdmin: admin }), 'danger') : null;
  const cancelNote = b.status === 'CONFIRMED' && !chk.ok ? h('p', { class: 'k-hint' }, chk.error) : null;

  return frag(
    pageHeader({
      title: `Booking ${bookingRef(b.id)}`, subtitle: movie ? `${movie.title} · ${showWhen(show.start)}` : null,
      crumbs: [...crumbs, { label: bookingRef(b.id) }],
      actions: [printButton(), cancelBtn].filter(Boolean)
    }),
    fresh ? h('div', { class: 'k-callout cn-confirmed', role: 'status' }, h('b', null, 'Booking confirmed. '),
      b.payment === 'DUE' ? 'Pay at the counter before the show and show this ticket at the entrance.' : 'Payment marked as paid (simulated). Show this ticket at the entrance.') : null,
    b.status === 'CANCELLED' ? h('div', { class: 'k-callout warn' }, h('b', null, 'Cancelled '), `${dateTime(b.cancelledAt)}${b.cancelledBy === 'ADMIN' ? ' by the cinema' : ''}. `, b.cancelReason ? `Reason: ${b.cancelReason}. ` : '', b.payment === 'REFUNDED' ? `${etb(b.total)} refunded (simulated).` : '') : null,
    h('div', { class: 'cn-ticket-wrap' }, ticket(s, b)),
    h('div', { class: 'k-grid two' },
      card({
        title: 'Payment', body: h('div', null,
          details([['Method', methodLabel(b.method)], ['Status', paymentBadge(b)], ['Booked', dateTime(b.createdAt)]]),
          h('table', { class: 'cn-lines' }, h('caption', { class: 'sr-only' }, 'Price breakdown'),
            h('tbody', null, b.lines.map(l => h('tr', null, h('th', { scope: 'row' }, `Seat ${l.seat}`, h('small', null, l.type === 'VIP' ? ' VIP' : ' Standard')), h('td', null, etb(l.price)))),
              h('tr', { class: 'cn-lines-sub' }, h('th', { scope: 'row' }, 'Booking fee'), h('td', null, etb(b.fee)))),
            h('tfoot', null, h('tr', null, h('th', { scope: 'row' }, 'Total'), h('td', null, etb(b.total))))))
      }),
      card({
        title: admin ? 'Customer and show' : 'Show', body: h('div', null,
          details([
            admin ? ['Customer', customer ? h('a', { href: `#/admin/users/${customer.id}` }, customer.name) : '—'] : null,
            admin && customer ? ['Email', customer.email] : null,
            ['Film', movie ? (admin ? h('a', { href: `#/admin/movies/${movie.id}` }, movie.title) : h('a', { href: `#/movies/${movie.id}` }, movie.title)) : '—'],
            ['Show', show ? (admin ? h('a', { href: `#/admin/schedules/${show.id}` }, showWhen(show.start)) : showWhen(show.start)) : '—'],
            ['Hall', hallOf(s, show?.hallId)?.name],
            ['Status', bookingStatusBadge(b)]
          ]),
          cancelNote)
      })));
}

// ---------- Profile ----------
export function profileView(ctx) {
  const me = ctx.user, st = userStats(ctx.state, me.id);
  const details_ = createForm({
    id: 'cn-profile', submitLabel: 'Save changes',
    fields: [
      { name: 'name', label: 'Full name', required: true, value: me.name, autocomplete: 'name', maxlength: 60 },
      { name: 'email', label: 'Email', type: 'email', required: true, value: me.email, autocomplete: 'email' }
    ],
    onSubmit: v => {
      const r = validateProfile(ctx.state, me.id, v);
      if (!r.ok) return { errors: r.errors };
      ctx.store.update(s => { Object.assign(s.users.find(u => u.id === me.id), r.value); });
      toast('Profile updated.');
    }
  });
  const pw = createForm({
    id: 'cn-password', submitLabel: 'Change password',
    fields: [
      { name: 'current', label: 'Current password', type: 'password', required: true, autocomplete: 'current-password' },
      { name: 'next', label: 'New password', type: 'password', required: true, autocomplete: 'new-password', hint: 'At least 8 characters.', width: 'half' },
      { name: 'confirm', label: 'Confirm new password', type: 'password', required: true, autocomplete: 'new-password', width: 'half' }
    ],
    onSubmit: v => {
      const r = validatePasswordChange(ctx.state.users.find(u => u.id === me.id), v);
      if (!r.ok) return { errors: r.errors };
      ctx.store.update(s => { s.users.find(u => u.id === me.id).password = r.value; });
      pw.reset();
      toast('Password changed.');
    }
  });
  return frag(
    pageHeader({ title: 'Profile', subtitle: 'Your account details.' }),
    h('div', { class: 'k-grid side' },
      h('div', null, card({ title: 'Your details', body: details_.el }), card({ title: 'Password', body: pw.el })),
      card({
        title: 'Account', body: details([
          ['Member since', date(me.createdAt)],
          ['Account type', me.role === 'ADMIN' ? 'Administrator' : 'Moviegoer'],
          ['Bookings', plural(st.total, 'booking')],
          ['Upcoming', plural(st.upcoming, 'booking')],
          ['Tickets booked', num(st.tickets)],
          ['Total spent', etb(st.spent)]
        ])
      })));
}

