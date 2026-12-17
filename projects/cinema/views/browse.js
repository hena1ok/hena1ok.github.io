// Browsing: now showing, movie detail and the 7-day schedule. Shared by guests (inside guestFrame) and moviegoers.
import { h, clear } from '../../kit/dom.js';
import { pageHeader, card, details, badge, emptyState, linkButton } from '../../kit/shell.js';
import { date, plural } from '../../kit/format.js';
import { GENRES, movieOf, nextDays, showsOnDay, upcomingShowsFor, startOfDay } from '../rules.js';
import { poster, movieMeta, runtimeText, showChip, showWhen, dayLabel, guestFrame, frag } from './common.js';

const base = guest => guest ? '/browse' : '';
const movieHref = (guest, id) => guest ? `#/browse/movies/${id}` : `#/movies/${id}`;

function movieTile(ctx, m, guest) {
  const next = upcomingShowsFor(ctx.state, m.id)[0];
  return h('li', null, h('a', { class: 'cn-movie', href: movieHref(guest, m.id) },
    poster(m),
    h('span', { class: 'cn-movie-text' },
      h('b', { class: 'cn-movie-title' }, m.title),
      h('small', null, movieMeta(m)),
      h('small', { class: 'cn-movie-next' }, m.status === 'COMING_SOON' ? `Opens ${date(m.releaseDate)}` : next ? `Next: ${showWhen(next.start)}` : 'No upcoming showtimes'))));
}

export function movieGrid(ctx, movies, guest) {
  return h('ul', { class: 'cn-movies' }, movies.map(m => movieTile(ctx, m, guest)));
}

function nowShowing(ctx, guest) {
  const now = ctx.state.movies.filter(m => m.status === 'NOW_SHOWING').sort((a, b) => b.releaseDate - a.releaseDate);
  const soon = ctx.state.movies.filter(m => m.status === 'COMING_SOON').sort((a, b) => a.releaseDate - b.releaseDate);
  return frag(
    pageHeader({
      title: 'Now showing', subtitle: `${plural(now.length, 'film')} in our halls this week. Pick one to see its showtimes.`,
      actions: [linkButton('Full schedule', `#${base(guest)}/schedule`, 'primary')]
    }),
    now.length ? movieGrid(ctx, now, guest) : emptyState({ title: 'Nothing is showing right now', text: 'Check back soon for new releases.' }),
    soon.length ? h('section', { class: 'cn-section', 'aria-labelledby': 'cn-soon-h' }, h('h2', { id: 'cn-soon-h', class: 'cn-h2' }, 'Coming soon'), movieGrid(ctx, soon, guest)) : null);
}

function movieDetail(ctx, guest) {
  const m = movieOf(ctx.state, ctx.params.id);
  const crumbs = [{ label: 'Now showing', href: `#${base(guest) || '/movies'}` }];
  if (!m) return frag(pageHeader({ title: 'Movie not found', crumbs: [...crumbs, { label: 'Not found' }] }),
    emptyState({ title: 'This movie is not in the catalogue', action: linkButton('See what is showing', `#${base(guest) || '/movies'}`, 'primary') }));
  const shows = upcomingShowsFor(ctx.state, m.id);
  const today = startOfDay(Date.now());
  const byDay = nextDays(Date.now(), 7).map(d => ({ day: d, shows: shows.filter(s => startOfDay(s.start) === d) })).filter(g => g.shows.length);
  return frag(
    pageHeader({ title: m.title, subtitle: movieMeta(m), crumbs: [...crumbs, { label: m.title }] }),
    h('div', { class: 'cn-detail' },
      poster(m, 'lg'),
      h('div', { class: 'cn-detail-body' },
        h('p', { class: 'cn-synopsis' }, m.synopsis),
        details([
          ['Genre', m.genre], ['Rating', m.rating], ['Runtime', runtimeText(m.runtime)],
          ['Release date', date(m.releaseDate)],
          ['Status', m.status === 'NOW_SHOWING' ? badge('Now showing', 'ok') : badge('Coming soon', 'info')]
        ]),
        card({
          title: 'Showtimes', subtitle: guest ? 'Pick a time. You will be asked to sign in before choosing seats.' : 'Pick a time to choose your seats.',
          className: 'cn-detail-shows',
          body: byDay.length
            ? h('div', { class: 'cn-days' }, byDay.map(g => h('section', { class: 'cn-day', 'aria-label': dayLabel(g.day, today) },
                h('h3', null, dayLabel(g.day, today)), h('div', { class: 'cn-chips' }, g.shows.map(s => showChip(ctx, s, { guest }))))))
            : emptyState({ title: m.status === 'COMING_SOON' ? `Opens ${date(m.releaseDate)}` : 'No upcoming showtimes', text: m.status === 'COMING_SOON' ? 'Showtimes appear here once they are scheduled.' : 'New showtimes are added every week.' })
        }))));
}

// Schedule filter state survives re-renders while browsing.
const sched = { day: 0, genre: '', q: '' };

function schedule(ctx, guest) {
  const now = Date.now(), today = startOfDay(now);
  const days = nextDays(now, 7);
  if (sched.day >= days.length) sched.day = 0;
  const results = h('div', { class: 'cn-sched-results', 'aria-live': 'polite' });
  const dayBtns = days.map((d, i) => h('button', { type: 'button', class: 'cn-daybtn', 'aria-pressed': String(i === sched.day), onclick: () => { sched.day = i; paint(); } },
    h('b', null, dayLabel(d, today)), h('small', null, date(d).replace(/ \d{4}$/, ''))));
  const search = h('input', { type: 'search', class: 'k-input', value: sched.q, placeholder: 'Search by title or genre', 'aria-label': 'Search by title or genre', oninput: e => { sched.q = e.target.value; paint(); } });
  const genre = h('select', { class: 'k-input', 'aria-label': 'Genre', onchange: e => { sched.genre = e.target.value; paint(); } },
    h('option', { value: '' }, 'All genres'), GENRES.map(g => h('option', { value: g, selected: sched.genre === g }, g)));

  function paint() {
    dayBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === sched.day)));
    clear(results);
    const groups = showsOnDay(ctx.state, days[sched.day], { genre: sched.genre, q: sched.q, now });
    if (!groups.length) {
      const filtered = sched.genre || sched.q.trim();
      results.append(emptyState({
        title: filtered ? 'No showtimes match' : 'No more showtimes on this day',
        text: filtered ? 'Try another genre, another day or a different search.' : 'Pick another day above.',
        action: filtered ? h('button', { type: 'button', class: 'k-btn ghost sm', onclick: () => { sched.genre = ''; sched.q = ''; search.value = ''; genre.value = ''; paint(); search.focus(); } }, 'Clear filters') : null
      }));
      return;
    }
    const count = groups.reduce((n, g) => n + g.shows.length, 0);
    const dl = dayLabel(days[sched.day], today);
    const when = dl === 'Today' || dl === 'Tomorrow' ? dl.toLowerCase() : 'on ' + dl;
    results.append(h('p', { class: 'k-table-count' }, `${plural(count, 'showtime')} for ${plural(groups.length, 'film')} ${when}`),
      h('ul', { class: 'cn-sched' }, groups.map(g => h('li', { class: 'cn-sched-item' },
        poster(g.movie, 'sm'),
        h('div', { class: 'cn-sched-body' },
          h('h3', null, h('a', { href: movieHref(guest, g.movie.id) }, g.movie.title)),
          h('p', { class: 'k-sub' }, movieMeta(g.movie)),
          h('div', { class: 'cn-chips' }, g.shows.map(s => showChip(ctx, s, { guest }))))))));
  }
  paint();
  return frag(
    pageHeader({ title: 'Schedule', subtitle: guest ? 'Showtimes for the next 7 days. Sign in when you are ready to pick seats.' : 'Showtimes for the next 7 days.' }),
    h('div', { class: 'cn-daybar', role: 'group', 'aria-label': 'Choose a day' }, dayBtns),
    h('div', { class: 'k-table-bar cn-sched-bar' }, h('div', { class: 'k-table-filters' }, search, genre)),
    results);
}

// Signed-in versions (rendered inside the app shell) and guest versions (inside the guest frame).
export const nowShowingView = ctx => nowShowing(ctx, false);
export const movieDetailView = ctx => movieDetail(ctx, false);
export const scheduleView = ctx => schedule(ctx, false);
export const guestNowShowing = ctx => guestFrame('/browse', nowShowing(ctx, true));
export const guestMovieDetail = ctx => guestFrame('/browse', movieDetail(ctx, true));
export const guestSchedule = ctx => guestFrame('/browse/schedule', schedule(ctx, true));
