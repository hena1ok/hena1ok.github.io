// Administrator: schedules (showtimes) with clash validation, cancellation and a per-showtime seat view.
import { h } from '../../kit/dom.js';
import { pageHeader, card, emptyState, linkButton, button, statCards } from '../../kit/shell.js';
import { formDialog, confirmDialog, toast } from '../../kit/ui.js';
import { dataTable } from '../../kit/table.js';
import { isoDay, time, num, plural } from '../../kit/format.js';
import {
  showOf, movieOf, hallOf, userOf, availability, showStatus, validateShowtime, canDeleteShowtime, cancelShowtimePlan,
  cancellation, takenSeats, showRevenue, etb, seatList, confirmedFor, CLEANING_MIN, DAY
} from '../rules.js';
import { frag, showWhen, occupancyBar, showBadge, seatMap, bookingRef, paymentBadge, bookingStatusBadge, runtimeText } from './common.js';

/** Create or edit a showtime. `preset` can carry movieId for "Add showtime" from a movie page. */
export async function openShowtimeForm(ctx, show = null, preset = {}) {
  const s = ctx.state;
  const tomorrow = Date.now() + DAY;
  const v = await formDialog({
    title: show ? 'Edit showtime' : 'New showtime', submitLabel: show ? 'Save changes' : 'Add showtime',
    intro: h('p', { class: 'k-muted' }, `Each show reserves its hall for the film's runtime plus ${CLEANING_MIN} minutes of cleaning. Overlapping shows in the same hall are refused.`),
    fields: [
      { name: 'movieId', label: 'Movie', type: 'select', required: true, placeholderOption: 'Choose a movie', value: show?.movieId ?? preset.movieId ?? '',
        options: s.movies.slice().sort((a, b) => a.title.localeCompare(b.title)).map(m => [String(m.id), `${m.title} (${runtimeText(m.runtime)}${m.status === 'COMING_SOON' ? ', coming soon' : ''})`]) },
      { name: 'hallId', label: 'Hall', type: 'select', required: true, placeholderOption: 'Choose a hall', value: show?.hallId ?? '',
        options: s.halls.map(x => [String(x.id), `${x.name} (${x.rows * x.seatsPerRow} seats)`]) },
      { name: 'date', label: 'Date', type: 'date', required: true, width: 'half', value: isoDay(show ? show.start : tomorrow) },
      { name: 'time', label: 'Start time', type: 'time', required: true, width: 'half', value: show ? time(show.start) : '' }
    ],
    onSubmit: values => {
      const start = values.date && values.time ? new Date(`${values.date}T${values.time}`).getTime() : NaN;
      const r = validateShowtime(ctx.state, { id: show?.id, movieId: values.movieId, hallId: values.hallId, start });
      if (!r.ok) {
        const errors = { ...r.errors };
        if (errors.start) { errors.time = errors.start; delete errors.start; }
        return Object.keys(errors).length ? { errors } : { error: r.error };
      }
      ctx.store.update(st => {
        if (show) Object.assign(st.showtimes.find(x => x.id === show.id), r.value);
        else st.showtimes.push({ id: ctx.store.nextId('show'), ...r.value, status: 'SCHEDULED', boxOffice: { seats: [], revenue: 0 } });
      });
    }
  });
  if (v) toast(show ? 'Showtime updated.' : 'Showtime added to the schedule.');
  return v;
}

/** Delete when there are no bookings; otherwise offer to cancel (bookings cancelled and refunded). */
export async function removeShowtime(ctx, show) {
  const s = ctx.state, m = movieOf(s, show.movieId);
  const del = canDeleteShowtime(s, show.id);
  if (del.ok) {
    const ok = await confirmDialog({ title: 'Delete this showtime?', message: `${m?.title || 'This film'} on ${showWhen(show.start)} has no bookings and will be removed from the schedule. This cannot be undone.`, confirmLabel: 'Delete showtime', danger: true });
    if (!ok) return false;
    ctx.store.update(st => { st.showtimes = st.showtimes.filter(x => x.id !== show.id); });
    toast('Showtime deleted.');
    return 'deleted';
  }
  return cancelShowtime(ctx, show);
}

export async function cancelShowtime(ctx, show) {
  const s = ctx.state, m = movieOf(s, show.movieId);
  const plan = cancelShowtimePlan(s, show.id);
  if (!plan.ok) { toast(plan.error, 'error'); return false; }
  const ok = await confirmDialog({
    title: 'Cancel this showtime?', danger: true, confirmLabel: 'Cancel showtime', cancelLabel: 'Keep showtime',
    message: `${m?.title || 'This film'} on ${showWhen(show.start)} has bookings, so it cannot be deleted. Cancelling it cancels ${plural(plan.bookingIds.length, 'online booking')} (${plural(plan.seats, 'seat')} including box-office sales) and refunds ${etb(plan.refund)} (simulated). This cannot be undone.`
  });
  if (!ok) return false;
  const now = Date.now();
  ctx.store.update(st => {
    const sh = st.showtimes.find(x => x.id === show.id);
    sh.status = 'CANCELLED'; sh.cancelledAt = now;
    st.bookings.filter(b => plan.bookingIds.includes(b.id)).forEach(b => Object.assign(b, cancellation(b, now, { by: 'ADMIN', reason: 'Showtime cancelled by the cinema' })));
  });
  toast(`Showtime cancelled. ${plural(plan.bookingIds.length, 'booking')} cancelled and refunded.`);
  return 'cancelled';
}

const tab = { current: 'upcoming' };

export function adminSchedules(ctx) {
  const s = ctx.state, now = Date.now();
  if (location.hash.includes('?new')) { history.replaceState(null, '', '#/admin/schedules'); setTimeout(() => openShowtimeForm(ctx), 0); }
  const groups = {
    upcoming: s.showtimes.filter(x => x.status !== 'CANCELLED' && showStatus(s, x, now) !== 'ENDED'),
    past: s.showtimes.filter(x => x.status !== 'CANCELLED' && showStatus(s, x, now) === 'ENDED'),
    cancelled: s.showtimes.filter(x => x.status === 'CANCELLED')
  };
  const labels = { upcoming: 'Upcoming', past: 'Past', cancelled: 'Cancelled' };
  const rows = groups[tab.current];
  return frag(
    pageHeader({ title: 'Schedules', subtitle: 'Showtimes per hall. Clashes, including cleaning time, are blocked.', actions: [button('New showtime', () => openShowtimeForm(ctx), 'primary')] }),
    h('div', { class: 'cn-tabs', role: 'group', 'aria-label': 'Show showtimes' }, Object.keys(groups).map(k =>
      h('button', { type: 'button', class: 'cn-tab', 'aria-pressed': String(tab.current === k), onclick: () => { tab.current = k; ctx.rerender(); } }, `${labels[k]} (${groups[k].length})`))),
    card({
      body: dataTable({
        id: `adm-shows-${tab.current}`, caption: `${labels[tab.current]} showtimes`, rows, pageSize: 12,
        search: { placeholder: 'Search film', fields: [x => movieOf(s, x.movieId)?.title] },
        filters: [
          { key: 'hall', label: 'Halls', options: s.halls.map(x => [String(x.id), x.name]), test: (x, v) => String(x.hallId) === v },
          { key: 'movie', label: 'Films', options: s.movies.map(m => [String(m.id), m.title]), test: (x, v) => String(x.movieId) === v }
        ],
        sort: { key: 'when', dir: tab.current === 'upcoming' ? 'asc' : 'desc' },
        columns: [
          { key: 'when', label: 'Show time', primary: true, sort: x => x.start, render: x => h('a', { href: `#/admin/schedules/${x.id}` }, showWhen(x.start)) },
          { key: 'movie', label: 'Film', sort: x => movieOf(s, x.movieId)?.title || '', render: x => movieOf(s, x.movieId)?.title },
          { key: 'hall', label: 'Hall', sort: x => hallOf(s, x.hallId)?.name || '', render: x => hallOf(s, x.hallId)?.name },
          { key: 'sold', label: 'Sold', align: 'right', sort: x => availability(s, x.id).sold, render: x => { const a = availability(s, x.id); return `${num(a.sold)} / ${num(a.capacity)}`; } },
          { key: 'occ', label: 'Occupancy', sort: x => availability(s, x.id).rate, render: x => x.status === 'CANCELLED' ? '—' : occupancyBar(availability(s, x.id).rate) },
          { key: 'status', label: 'Status', render: x => showBadge(s, x, now) }
        ],
        actions: x => {
          const st = showStatus(s, x, now);
          return [
            linkButton('View', `#/admin/schedules/${x.id}`, 'ghost', 'xs'),
            st === 'UPCOMING' ? button('Edit', () => openShowtimeForm(ctx, x), 'ghost', { size: 'xs', aria: `Edit showtime ${showWhen(x.start)}` }) : null,
            st === 'UPCOMING' ? button(canDeleteShowtime(s, x.id).ok ? 'Delete' : 'Cancel', () => removeShowtime(ctx, x), 'danger', { size: 'xs', aria: `${canDeleteShowtime(s, x.id).ok ? 'Delete' : 'Cancel'} showtime ${showWhen(x.start)}` }) : null
          ];
        },
        empty: { title: `No ${labels[tab.current].toLowerCase()} showtimes`, action: tab.current === 'upcoming' ? button('New showtime', () => openShowtimeForm(ctx), 'primary', { size: 'sm' }) : null }
      })
    }));
}

export function adminScheduleDetail(ctx) {
  const s = ctx.state, show = showOf(s, ctx.params.id), now = Date.now();
  const crumbs = [{ label: 'Schedules', href: '#/admin/schedules' }];
  if (!show) return frag(pageHeader({ title: 'Showtime not found', crumbs: [...crumbs, { label: 'Not found' }] }), emptyState({ title: 'This showtime does not exist', action: linkButton('All showtimes', '#/admin/schedules', 'primary') }));
  const m = movieOf(s, show.movieId), hall = hallOf(s, show.hallId);
  const av = availability(s, show.id), st = showStatus(s, show, now);
  const bookings = s.bookings.filter(b => b.showtimeId === show.id);
  const actions = st === 'UPCOMING' ? [
    button('Edit', () => openShowtimeForm(ctx, show), 'ghost'),
    button(canDeleteShowtime(s, show.id).ok ? 'Delete showtime' : 'Cancel showtime', async () => { if ((await removeShowtime(ctx, show)) === 'deleted') ctx.go('/admin/schedules'); }, 'danger')
  ] : [];
  return frag(
    pageHeader({ title: `${m?.title || 'Showtime'}`, subtitle: `${showWhen(show.start)} · ${hall?.name} · ends ${time(show.start + (m?.runtime || 0) * 6e4)}`, crumbs: [...crumbs, { label: showWhen(show.start) }], actions }),
    statCards([
      { label: 'Status', value: showBadge(s, show, now) },
      { label: 'Seats sold', value: `${num(av.sold)} / ${num(av.capacity)}`, hint: `${num(av.online)} online · ${num(av.boxOffice)} box office`, tone: 'info' },
      { label: 'Occupancy', value: occupancyBar(av.rate) },
      { label: 'Revenue', value: etb(show.status === 'CANCELLED' ? 0 : showRevenue(s, show.id)), tone: 'ok' }
    ]),
    hall ? card({ title: 'Seat map', subtitle: show.status === 'CANCELLED' ? 'Cancelled: all seats released.' : `${num(av.free)} seats free. Taken seats are marked ×.`, body: seatMap({ hall, taken: show.status === 'CANCELLED' ? new Set() : takenSeats(s, show.id), readOnly: true, caption: `Seat map for ${hall.name}: ${av.sold} of ${av.capacity} seats taken` }).el }) : null,
    card({
      title: 'Online bookings', subtitle: `${plural(confirmedFor(s, show.id).length, 'confirmed booking')}`,
      body: dataTable({
        id: `adm-show-bookings-${show.id}`, caption: 'Bookings for this showtime', rows: bookings, pageSize: 8,
        search: { placeholder: 'Search customer, reference or seat', fields: [b => bookingRef(b.id), b => userOf(s, b.userId)?.name, b => b.seats.join(' ')] },
        sort: { key: 'ref', dir: 'asc' },
        columns: [
          { key: 'ref', label: 'Reference', primary: true, sort: b => b.id, render: b => h('a', { href: `#/admin/bookings/${b.id}`, class: 'k-mono' }, bookingRef(b.id)) },
          { key: 'customer', label: 'Customer', sort: b => userOf(s, b.userId)?.name || '', render: b => userOf(s, b.userId)?.name },
          { key: 'seats', label: 'Seats', render: b => seatList(b.seats) },
          { key: 'total', label: 'Total', align: 'right', sort: b => b.total, render: b => etb(b.total) },
          { key: 'payment', label: 'Payment', render: b => paymentBadge(b) },
          { key: 'status', label: 'Status', render: b => bookingStatusBadge(b) }
        ],
        empty: { title: 'No online bookings for this showtime' }
      })
    }));
}
