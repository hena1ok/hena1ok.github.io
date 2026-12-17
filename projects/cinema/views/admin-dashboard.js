// Administrator dashboard: every figure is computed from showtimes and bookings in the store.
import { h } from '../../kit/dom.js';
import { pageHeader, statCards, card, emptyState, badge, linkButton } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { num, pct, relative } from '../../kit/format.js';
import { dashboardStats, upcomingOccupancy, revenueByDay, topMovies, attentionItems, etb, movieOf, showOf, seatList, userOf } from '../rules.js';
import { frag, showWhen, occupancyBar, bookingRef, weekday } from './common.js';

function revenueChart(days) {
  const max = Math.max(1, ...days.map(d => d.revenue));
  const total = days.reduce((n, d) => n + d.revenue, 0);
  return h('figure', { class: 'cn-chart' },
    h('ol', { class: 'cn-bars' }, days.map(d => {
      const dt = new Date(d.day);
      const label = `${weekday(d.day)} ${dt.getDate()}`;
      return h('li', { title: `${label}: ${etb(d.revenue)}, ${num(d.tickets)} tickets` },
        h('span', { class: 'cn-bar', style: { height: `${Math.max(2, (d.revenue / max) * 100)}%` }, 'aria-hidden': 'true' }),
        h('span', { class: 'cn-bar-day', 'aria-hidden': 'true' }, String(dt.getDate())),
        h('span', { class: 'sr-only' }, `${label}: ${etb(d.revenue)}, ${num(d.tickets)} tickets`));
    })),
    h('figcaption', { class: 'k-hint' }, `Revenue by show date, online and box office: ${etb(total)} over ${days.length} days. Day of month below each bar.`));
}

export function adminDashboard(ctx) {
  const s = ctx.state, now = Date.now();
  const st = dashboardStats(s, now);
  const occ = upcomingOccupancy(s, now, 7);
  const attention = attentionItems(s, now);
  const top = topMovies(s, 5);
  const recent = s.bookings.slice().sort((a, b) => (b.cancelledAt || b.createdAt) - (a.cancelledAt || a.createdAt)).slice(0, 6);

  return frag(
    pageHeader({ title: 'Dashboard', subtitle: 'Sales and occupancy across the last 14 days and the next 7.', actions: [linkButton('New showtime', '#/admin/schedules?new', 'primary')] }),
    statCards([
      { label: 'Tickets sold', value: num(st.tickets), hint: `${num(st.online)} online · ${num(st.boxOffice)} box office`, tone: 'info' },
      { label: 'Revenue', value: etb(st.revenue), hint: `${etb(st.onlineRevenue)} from online bookings`, tone: 'ok' },
      { label: 'Upcoming showtimes', value: num(st.upcomingShows), hint: 'Next 7 days' },
      { label: 'Average occupancy', value: pct(st.avgOccupancy, 0), hint: 'Upcoming showtimes', tone: st.avgOccupancy < 0.2 ? 'warn' : '' },
      { label: 'Cancellations', value: num(st.cancelled14), hint: 'Last 14 days', tone: st.cancelled14 ? 'warn' : '' }
    ]),
    h('div', { class: 'k-grid side' },
      card({ title: 'Revenue, last 14 days', body: revenueChart(revenueByDay(s, 14, now)) }),
      card({
        title: 'Needs attention', subtitle: 'Next 48 hours and the catalogue',
        body: attention.length ? h('ul', { class: 'cn-attn' }, attention.map(a => h('li', null,
          badge(a.kind === 'LOW' ? 'Low sales' : a.kind === 'SOLD_OUT' ? 'Sold out' : 'No showtimes', a.tone),
          a.show ? h('a', { href: `#/admin/schedules/${a.show.id}` }, a.text, h('small', null, ` · ${showWhen(a.show.start)}`)) : h('a', { href: `#/admin/movies/${a.movie.id}` }, a.text))))
          : emptyState({ title: 'All clear', text: 'No low-selling or sold-out shows in the next 48 hours.' })
      })),
    card({
      title: 'Occupancy, next 7 days', subtitle: 'Seats sold per upcoming showtime',
      body: dataTable({
        id: 'adm-occ', caption: 'Occupancy per upcoming showtime', rows: occ, pageSize: 8,
        search: { placeholder: 'Search film or hall', fields: [r => r.movie?.title, r => r.hall?.name] },
        filters: [{ key: 'hall', label: 'Halls', options: s.halls.map(x => [String(x.id), x.name]), test: (r, v) => String(r.hall?.id) === v },
          { key: 'level', label: 'Occupancy levels', options: [['low', 'Under 20%'], ['mid', '20–89%'], ['high', '90% and over']], test: (r, v) => v === 'low' ? r.rate < 0.2 : v === 'high' ? r.rate >= 0.9 : r.rate >= 0.2 && r.rate < 0.9 }],
        sort: { key: 'when', dir: 'asc' },
        columns: [
          { key: 'when', label: 'Show time', sort: r => r.show.start, render: r => h('a', { href: `#/admin/schedules/${r.show.id}` }, showWhen(r.show.start)), primary: true },
          { key: 'movie', label: 'Film', sort: r => r.movie?.title || '', render: r => r.movie?.title },
          { key: 'hall', label: 'Hall', sort: r => r.hall?.name || '', render: r => r.hall?.name },
          { key: 'sold', label: 'Sold', align: 'right', sort: r => r.sold, render: r => `${num(r.sold)} / ${num(r.capacity)}` },
          { key: 'rate', label: 'Occupancy', sort: r => r.rate, render: r => occupancyBar(r.rate) }
        ],
        empty: { title: 'No upcoming showtimes', text: 'Schedule films for the coming week.', action: linkButton('New showtime', '#/admin/schedules?new', 'primary', 'sm') }
      })
    }),
    h('div', { class: 'k-grid two' },
      card({
        title: 'Top films', subtitle: 'By tickets sold, all showtimes',
        body: top.length ? h('ol', { class: 'cn-top' }, top.map((t, i) => h('li', null,
          h('span', { class: 'cn-top-n', 'aria-hidden': 'true' }, String(i + 1)),
          h('span', { class: 'cn-top-main' }, h('a', { href: `#/admin/movies/${t.movie.id}` }, t.movie.title), h('small', null, `${num(t.shows)} shows · ${etb(t.revenue)}`)),
          h('b', null, `${num(t.tickets)} tickets`)))) : emptyState({ title: 'No sales yet' })
      }),
      card({
        title: 'Recent booking activity', actions: linkButton('All bookings', '#/admin/bookings', 'ghost', 'sm'),
        body: recent.length ? h('ul', { class: 'cn-activity' }, recent.map(b => {
          const show = showOf(s, b.showtimeId), m = show && movieOf(s, show.movieId), u = userOf(s, b.userId);
          const cancelled = b.status === 'CANCELLED';
          return h('li', null,
            h('a', { href: `#/admin/bookings/${b.id}`, class: 'k-mono' }, bookingRef(b.id)),
            h('span', null, `${u ? u.name : 'Unknown'} ${cancelled ? 'cancelled' : 'booked'} ${seatList(b.seats)} for ${m ? m.title : 'a film'}`),
            h('small', null, relative(cancelled ? b.cancelledAt : b.createdAt, now)));
        })) : emptyState({ title: 'No bookings yet' })
      })));
}
