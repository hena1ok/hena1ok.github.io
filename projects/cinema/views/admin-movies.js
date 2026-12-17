// Administrator: movie catalogue (create, edit, delete) and movie detail with its showtimes.
import { h } from '../../kit/dom.js';
import { pageHeader, card, details, badge, emptyState, linkButton, button, statCards } from '../../kit/shell.js';
import { formDialog, confirmDialog, toast } from '../../kit/ui.js';
import { dataTable } from '../../kit/table.js';
import { date, isoDay, num } from '../../kit/format.js';
import { GENRES, RATINGS, MOVIE_STATUS, validateMovie, canDeleteMovie, movieOf, upcomingShowsFor, availability, hallOf, showRevenue, etb } from '../rules.js';
import { frag, poster, runtimeText, showWhen, occupancyBar, showBadge } from './common.js';
import { openShowtimeForm } from './admin-schedules.js';

const statusBadge = m => m.status === 'NOW_SHOWING' ? badge('Now showing', 'ok') : badge('Coming soon', 'info');

function hueFor(title) { let x = 0; for (const c of title) x = (x * 31 + c.charCodeAt(0)) % 360; return x; }

export async function openMovieForm(ctx, movie = null) {
  const v = await formDialog({
    title: movie ? `Edit ${movie.title}` : 'New movie', submitLabel: movie ? 'Save changes' : 'Add movie', size: 'lg',
    fields: [
      { name: 'title', label: 'Title', required: true, value: movie?.title, maxlength: 80 },
      { name: 'genre', label: 'Genre', type: 'select', required: true, options: GENRES, value: movie?.genre, placeholderOption: 'Choose a genre', width: 'half' },
      { name: 'rating', label: 'Rating', type: 'select', required: true, options: RATINGS, value: movie?.rating, placeholderOption: 'Choose a rating', width: 'half' },
      { name: 'runtime', label: 'Runtime (minutes)', type: 'number', required: true, min: 40, max: 240, step: 1, value: movie?.runtime, width: 'third' },
      { name: 'releaseDate', label: 'Release date', type: 'date', required: true, value: movie ? isoDay(movie.releaseDate) : '', width: 'third' },
      { name: 'status', label: 'Status', type: 'select', required: true, options: MOVIE_STATUS, value: movie?.status || 'COMING_SOON', width: 'third' },
      { name: 'synopsis', label: 'Synopsis', type: 'textarea', required: true, rows: 4, maxlength: 600, value: movie?.synopsis, hint: '20 to 600 characters.' }
    ],
    onSubmit: values => {
      const rel = values.releaseDate ? new Date(values.releaseDate + 'T00:00').getTime() : '';
      const r = validateMovie(ctx.state, { ...values, releaseDate: rel, id: movie?.id });
      if (!r.ok) return { errors: r.errors };
      ctx.store.update(s => {
        if (movie) Object.assign(s.movies.find(m => m.id === movie.id), r.value);
        else s.movies.push({ id: ctx.store.nextId('movie'), hue: hueFor(r.value.title), ...r.value });
      });
    }
  });
  if (v) toast(movie ? `${v.title} updated.` : `${v.title} added to the catalogue.`);
  return v;
}

export async function deleteMovie(ctx, m) {
  const chk = canDeleteMovie(ctx.state, m.id);
  if (!chk.ok) { toast(chk.error, 'error'); return false; }
  const ok = await confirmDialog({ title: `Delete ${m.title}?`, message: 'The movie is removed from the catalogue. It has no showtimes, so no bookings are affected. This cannot be undone.', confirmLabel: 'Delete movie', danger: true });
  if (!ok) return false;
  ctx.store.update(s => { s.movies = s.movies.filter(x => x.id !== m.id); });
  toast(`${m.title} deleted.`);
  return true;
}

export function adminMovies(ctx) {
  const s = ctx.state;
  return frag(
    pageHeader({ title: 'Movies', subtitle: 'The catalogue moviegoers browse.', actions: [button('New movie', () => openMovieForm(ctx), 'primary')] }),
    card({
      body: dataTable({
        id: 'adm-movies', caption: 'Movies', rows: s.movies, pageSize: 10,
        search: { placeholder: 'Search title or genre', fields: ['title', 'genre'] },
        filters: [
          { key: 'status', label: 'Statuses', options: MOVIE_STATUS, test: (m, v) => m.status === v },
          { key: 'genre', label: 'Genres', options: GENRES, test: (m, v) => m.genre === v }
        ],
        sort: { key: 'title', dir: 'asc' },
        columns: [
          { key: 'title', label: 'Title', primary: true, sort: true, render: m => h('span', { class: 'cn-cell-movie' }, poster(m, 'xs'), h('a', { href: `#/admin/movies/${m.id}` }, m.title)) },
          { key: 'genre', label: 'Genre', sort: true },
          { key: 'rating', label: 'Rating', sort: true },
          { key: 'runtime', label: 'Runtime', sort: true, render: m => runtimeText(m.runtime) },
          { key: 'releaseDate', label: 'Release', sort: true, render: m => date(m.releaseDate), hideSm: true },
          { key: 'shows', label: 'Upcoming shows', align: 'right', sort: m => upcomingShowsFor(s, m.id).length, render: m => num(upcomingShowsFor(s, m.id).length) },
          { key: 'status', label: 'Status', sort: true, render: statusBadge }
        ],
        actions: m => [
          button('Edit', () => openMovieForm(ctx, m), 'ghost', { size: 'xs', aria: `Edit ${m.title}` }),
          button('Delete', () => deleteMovie(ctx, m), 'danger', { size: 'xs', aria: `Delete ${m.title}` })
        ],
        empty: { title: 'No movies yet', text: 'Add the first film to the catalogue.', action: button('New movie', () => openMovieForm(ctx), 'primary', { size: 'sm' }) }
      })
    }));
}

export function adminMovieDetail(ctx) {
  const s = ctx.state, m = movieOf(s, ctx.params.id);
  const crumbs = [{ label: 'Movies', href: '#/admin/movies' }];
  if (!m) return frag(pageHeader({ title: 'Movie not found', crumbs: [...crumbs, { label: 'Not found' }] }), emptyState({ title: 'This movie does not exist', action: linkButton('All movies', '#/admin/movies', 'primary') }));
  const shows = s.showtimes.filter(x => x.movieId === m.id);
  const live = shows.filter(x => x.status !== 'CANCELLED');
  const sold = live.reduce((n, x) => n + availability(s, x.id).sold, 0);
  const revenue = live.reduce((n, x) => n + showRevenue(s, x.id), 0);
  return frag(
    pageHeader({
      title: m.title, subtitle: `${m.genre} · ${m.rating} · ${runtimeText(m.runtime)}`, crumbs: [...crumbs, { label: m.title }],
      actions: [
        button('Add showtime', () => openShowtimeForm(ctx, null, { movieId: m.id }), 'primary'),
        button('Edit', () => openMovieForm(ctx, m), 'ghost'),
        button('Delete', async () => { if (await deleteMovie(ctx, m)) ctx.go('/admin/movies'); }, 'danger')
      ]
    }),
    statCards([
      { label: 'Showtimes', value: num(live.length), hint: `${num(upcomingShowsFor(s, m.id).length)} upcoming` },
      { label: 'Tickets sold', value: num(sold), tone: 'info' },
      { label: 'Revenue', value: etb(revenue), tone: 'ok' }
    ]),
    h('div', { class: 'cn-detail' }, poster(m, 'lg'), h('div', { class: 'cn-detail-body' },
      h('p', { class: 'cn-synopsis' }, m.synopsis),
      details([['Release date', date(m.releaseDate)], ['Status', statusBadge(m)], ['Genre', m.genre], ['Rating', m.rating], ['Runtime', runtimeText(m.runtime)]]))),
    card({
      title: 'Showtimes',
      body: dataTable({
        id: `adm-movie-shows-${m.id}`, caption: `Showtimes for ${m.title}`, rows: shows, pageSize: 8,
        filters: [{ key: 'when', label: 'Showtimes', options: [['up', 'Upcoming'], ['past', 'Past'], ['cancelled', 'Cancelled']], test: (x, v) => v === 'cancelled' ? x.status === 'CANCELLED' : x.status !== 'CANCELLED' && (v === 'up' ? x.start > Date.now() : x.start <= Date.now()) }],
        sort: { key: 'when', dir: 'desc' },
        columns: [
          { key: 'when', label: 'Show time', primary: true, sort: x => x.start, render: x => h('a', { href: `#/admin/schedules/${x.id}` }, showWhen(x.start)) },
          { key: 'hall', label: 'Hall', render: x => hallOf(s, x.hallId)?.name },
          { key: 'occ', label: 'Occupancy', sort: x => availability(s, x.id).rate, render: x => x.status === 'CANCELLED' ? '—' : occupancyBar(availability(s, x.id).rate) },
          { key: 'status', label: 'Status', render: x => showBadge(s, x) }
        ],
        empty: { title: 'No showtimes yet', text: m.status === 'COMING_SOON' ? `Opens ${date(m.releaseDate)}.` : 'Schedule this film in a hall.', action: button('Add showtime', () => openShowtimeForm(ctx, null, { movieId: m.id }), 'primary', { size: 'sm' }) }
      })
    }));
}
