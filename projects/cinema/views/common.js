// Shared pieces for Millennium Cinema views: poster tiles, showtime chips, seat map, ticket, guest frame.
import { h } from '../../kit/dom.js';
import { logo, badge, linkButton, button } from '../../kit/shell.js';
import { toast } from '../../kit/ui.js';
import { date, time, ref, label } from '../../kit/format.js';
import { hallLayout, seatLabel, hallOf, movieOf, showOf, availability, availabilityLabel, etb, seatList, PAYMENT_METHODS, PAYMENT_LABEL, showStatus, userOf } from '../rules.js';

export const PRODUCT = { name: 'Millennium Cinema', mark: 'MC', tagline: 'Tickets and showtimes' };

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const weekday = ts => WD[new Date(ts).getDay()];
/** "Tue 15 Dec, 13:00" */
export const showWhen = ts => `${weekday(ts)} ${date(ts).replace(/ \d{4}$/, '')}, ${time(ts)}`;
export function dayLabel(dayStart, today) {
  const diff = Math.round((dayStart - today) / 864e5);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return `${weekday(dayStart)} ${date(dayStart).replace(/ \d{4}$/, '')}`;
}
export const runtimeText = min => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
export const movieMeta = m => `${m.genre} · ${m.rating} · ${runtimeText(m.runtime)}`;
export const bookingRef = id => ref('MC', id);
export const methodLabel = m => (PAYMENT_METHODS.find(([v]) => v === m) || [m, label(m)])[1];

/** Build a fragment from nodes (falsy entries skipped). */
export function frag(...nodes) { const f = document.createDocumentFragment(); nodes.flat().forEach(n => { if (n) f.append(n); }); return f; }

/** CSS-drawn poster tile. Decorative: the title is always also shown as text next to it. */
export function poster(movie, size = '') {
  return h('div', { class: `cn-poster ${size}`, style: `--h:${Number(movie.hue) || 0}`,'aria-hidden': 'true' },
    h('span', { class: 'cn-poster-genre' }, movie.genre),
    h('span', { class: 'cn-poster-title' }, movie.title),
    h('span', { class: 'cn-poster-rating' }, movie.rating));
}

export function bookingStatusBadge(b) { return b.status === 'CONFIRMED' ? badge('Confirmed', 'ok') : badge('Cancelled', 'bad'); }
export function paymentBadge(b) {
  const tone = { PAID: 'ok', DUE: 'warn', REFUNDED: 'info', VOID: '' }[b.payment] || '';
  return badge(PAYMENT_LABEL[b.payment] || label(b.payment), tone);
}
export function showBadge(state, show, now = Date.now()) {
  const st = showStatus(state, show, now);
  return badge({ UPCOMING: 'Upcoming', RUNNING: 'Now playing', ENDED: 'Ended', CANCELLED: 'Cancelled' }[st], { UPCOMING: 'info', RUNNING: 'ok', ENDED: '', CANCELLED: 'bad' }[st]);
}

/** Occupancy bar with the percentage as text (never colour alone). */
export function occupancyBar(rate) {
  const p = Math.round(rate * 100);
  return h('span', { class: 'cn-occ' }, h('span', { class: 'cn-occ-track', 'aria-hidden': 'true' }, h('span', { class: `cn-occ-fill ${p >= 90 ? 'hi' : p < 20 ? 'lo' : ''}`, style: { width: p + '%' } })), h('span', { class: 'cn-occ-num' }, p + '%'));
}

// ---------- Guest flow ----------
/** Where to continue after signing in (set when a guest picks a showtime). */
export const intent = { path: null, label: null };

export function guestFrame(current, content) {
  const link = (path, text) => h('a', { href: '#' + path, class: 'cn-guest-link', 'aria-current': current === path ? 'page' : null }, text);
  return h('div', { class: 'k-shell cn-guest' },
    h('header', { class: 'k-top' }, logo(PRODUCT),
      h('nav', { class: 'cn-guest-nav', 'aria-label': 'Browse' }, link('/browse', 'Now showing'), link('/browse/schedule', 'Schedule')),
      h('div', { class: 'k-top-right' },
        h('button', { type: 'button', class: 'k-btn ghost sm', 'data-about': '' }, 'About this build'),
        linkButton('Sign in', '#/signin', 'ghost', 'sm'), linkButton('Create account', '#/signup', 'primary', 'sm'))),
    h('main', { class: 'k-main', id: 'k-main', tabindex: '-1' }, content));
}

/**
 * A showtime chip: time, hall and seats left. Signed-in moviegoers get a link to the seat map;
 * guests get a button that remembers the showtime and opens sign-in.
 */
export function showChip(ctx, show, { guest = false, withDate = false } = {}) {
  const state = ctx.state, hall = hallOf(state, show.hallId), movie = movieOf(state, show.movieId);
  const av = availabilityLabel(availability(state, show.id));
  const inner = [h('b', null, withDate ? showWhen(show.start) : time(show.start)), h('small', null, hall ? hall.name : ''), h('small', { class: `cn-chip-av ${av.tone}` }, av.text)];
  const aria = `${movie.title}, ${showWhen(show.start)}, ${hall ? hall.name : ''}, ${av.text}`;
  if (av.tone === 'bad') return h('span', { class: 'cn-chip off', 'aria-label': aria + ', not available' }, inner);
  if (guest) return h('button', { type: 'button', class: 'cn-chip', 'aria-label': `${aria}. Sign in to book`, onclick: () => { intent.path = '/book/' + show.id; intent.label = `${movie.title}, ${showWhen(show.start)}`; ctx.go('/signin'); } }, inner);
  if (ctx.user && ctx.user.role !== 'USER') return h('span', { class: 'cn-chip off', 'aria-label': aria }, inner);
  return h('a', { class: 'cn-chip', href: '#/book/' + show.id, 'aria-label': `Book ${aria}` }, inner);
}

// ---------- Seat map ----------
/**
 * seatMap({ hall, taken: Set, selected: [], onToggle(seatId) -> result, readOnly, mine: [] })
 * Interactive seats are buttons with aria-pressed; arrow keys move between seats (one tab stop for the whole map).
 * Returns { el, update(selected) }.
 */
export function seatMap({ hall, taken = new Set(), selected = [], onToggle, readOnly = false, mine = [], caption }) {
  const rows = hallLayout(hall);
  const grid = [];   // grid[r][c] = button
  const byId = new Map();
  let focusId = null;

  const glyph = (id, info) => taken.has(id) && !mine.includes(id) ? '×' : (selected.includes(id) || mine.includes(id)) ? '✓' : String(info.num);
  function paintSeat(btn) {
    const id = btn.dataset.seat, info = btn._info;
    const isTaken = taken.has(id) && !mine.includes(id), isSel = selected.includes(id) || mine.includes(id);
    btn.className = `cn-seat ${info.type === 'VIP' ? 'vip' : 'std'}${isTaken ? ' taken' : ''}${isSel ? ' sel' : ''}`;
    btn.textContent = glyph(id, info);
    if (!readOnly) {
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.setAttribute('aria-label', seatLabel(info) + (isTaken ? ', taken' : ''));
      if (isTaken) btn.setAttribute('aria-disabled', 'true'); else btn.removeAttribute('aria-disabled');
    }
  }
  function setFocusable(id) {
    byId.forEach((b, k) => b.tabIndex = k === id ? 0 : -1);
    focusId = id;
  }
  function move(btn, dr, dc, edge) {
    const r = Number(btn.dataset.r), c = Number(btn.dataset.c);
    let nr = r, nc = c;
    if (edge === 'home') nc = 0; else if (edge === 'end') nc = grid[r].length - 1;
    else { nr = Math.max(0, Math.min(grid.length - 1, r + dr)); nc = Math.max(0, Math.min(grid[nr].length - 1, c + dc)); }
    const next = grid[nr][nc];
    if (next) { setFocusable(next.dataset.seat); next.focus(); }
  }

  const body = h('div', { class: 'cn-map', role: readOnly ? 'img' : 'group', 'aria-label': caption || `Seat map for ${hall.name}` },
    h('div', { class: 'cn-screen', 'aria-hidden': 'true' }, 'Screen'),
    rows.map((row, r) => {
      grid[r] = [];
      let c = 0;
      return h('div', { class: 'cn-row' },
        h('span', { class: 'cn-rowlbl', 'aria-hidden': 'true' }, row.row),
        row.cells.map(cell => {
          if (cell.aisle) return h('span', { class: 'cn-aisle', 'aria-hidden': 'true' });
          const info = cell.seat;
          const btn = readOnly
            ? h('span', { 'aria-hidden': 'true', 'data-seat': info.id, title: seatLabel(info) })
            : h('button', { type: 'button', 'data-seat': info.id, 'data-r': r, 'data-c': c, tabindex: '-1' });
          btn._info = info;
          grid[r][c++] = btn; byId.set(info.id, btn);
          paintSeat(btn);
          return btn;
        }),
        h('span', { class: 'cn-rowlbl', 'aria-hidden': 'true' }, row.row));
    }));

  if (!readOnly) {
    body.addEventListener('click', e => {
      const btn = e.target.closest('button[data-seat]'); if (!btn) return;
      setFocusable(btn.dataset.seat);
      const r = onToggle ? onToggle(btn.dataset.seat) : null;
      if (r && r.ok === false) toast(r.error, 'error');
    });
    body.addEventListener('keydown', e => {
      const btn = e.target.closest('button[data-seat]'); if (!btn) return;
      const map = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
      if (map[e.key]) { e.preventDefault(); move(btn, ...map[e.key]); }
      else if (e.key === 'Home') { e.preventDefault(); move(btn, 0, 0, 'home'); }
      else if (e.key === 'End') { e.preventDefault(); move(btn, 0, 0, 'end'); }
    });
    const first = selected[0] || [...byId.keys()].find(k => !taken.has(k)) || [...byId.keys()][0];
    if (first) setFocusable(first);
  }

  const el = h('div', { class: 'cn-map-box' },
    h('div', { class: 'cn-map-scroll' }, body),
    legend(hall),
    !readOnly ? h('p', { class: 'k-hint cn-map-help' }, 'Tab to the seat map, move with the arrow keys and press Enter or Space to select a seat.') : null);
  return {
    el,
    update(next) { selected = next; byId.forEach(b => paintSeat(b)); if (focusId && byId.get(focusId)) byId.get(focusId).tabIndex = 0; }
  };
}

function legend(hall) {
  const item = (cls, glyphText, text) => h('li', null, h('span', { class: `cn-seat demo ${cls}`, 'aria-hidden': 'true' }, glyphText), h('span', null, text));
  return h('ul', { class: 'cn-legend', 'aria-label': 'Seat legend' },
    item('std', '', `Standard · ${etb(hall.stdPrice)}`),
    item('vip', '', `VIP · ${etb(hall.vipPrice)}`),
    item('std sel', '✓', 'Selected'),
    item('std taken', '×', 'Taken'));
}

// ---------- Ticket ----------
function hashOf(s) { let x = 2166136261; for (const ch of s) { x ^= ch.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; }

/** Decorative barcode-style pattern derived from the booking reference (not scannable). */
export function codePattern(text) {
  let seed = hashOf(text);
  const next = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; };
  const bars = [];
  let x = 0;
  while (x < 116) { const w = 1 + Math.floor(next() * 3); if (next() > 0.38) bars.push(h('rect', { x, y: 0, width: w, height: 40 })); x += w + 1 + Math.floor(next() * 2); }
  return h('svg', { class: 'cn-code', viewBox: '0 0 120 40', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' }, bars);
}

export function ticket(state, booking) {
  const show = showOf(state, booking.showtimeId), movie = show && movieOf(state, show.movieId), hall = show && hallOf(state, show.hallId);
  const code = bookingRef(booking.id);
  const holder = userOf(state, booking.userId);
  return h('article', { class: `cn-ticket${booking.status === 'CANCELLED' ? ' void' : ''}`, 'aria-label': `Ticket ${code}` },
    h('div', { class: 'cn-ticket-main' },
      h('p', { class: 'cn-ticket-brand' }, h('span', { class: 'cn-ticket-mark', 'aria-hidden': 'true' }, 'MC'), 'Millennium Cinema',
        h('span', { class: 'cn-ticket-admit' }, `Admit ${booking.seats.length}`)),
      h('h2', { class: 'cn-ticket-title' }, movie ? movie.title : 'Unknown movie'),
      movie ? h('p', { class: 'cn-ticket-meta' }, movieMeta(movie)) : null,
      h('dl', { class: 'cn-ticket-grid' },
        h('div', null, h('dt', null, 'Date'), h('dd', null, show ? `${weekday(show.start)} ${date(show.start)}` : '—')),
        h('div', null, h('dt', null, 'Time'), h('dd', null, show ? time(show.start) : '—')),
        h('div', null, h('dt', null, 'Hall'), h('dd', null, hall ? hall.name : '—')),
        h('div', null, h('dt', null, 'Seats'), h('dd', null, seatList(booking.seats))),
        holder ? h('div', null, h('dt', null, 'Name'), h('dd', null, holder.name)) : null,
        h('div', null, h('dt', null, 'Total'), h('dd', null, etb(booking.total)))),
      booking.status === 'CANCELLED' ? h('p', { class: 'cn-ticket-void' }, 'Cancelled — not valid for entry') : null),
    h('div', { class: 'cn-ticket-stub' },
      codePattern(code),
      h('p', { class: 'cn-ticket-ref' }, h('span', { class: 'sr-only' }, 'Booking reference '), code),
      h('p', { class: 'cn-ticket-note' }, booking.payment === 'DUE' ? 'Pay at the counter' : PAYMENT_LABEL[booking.payment])));
}

export const printButton = () => button('Print ticket', () => window.print(), 'ghost');
