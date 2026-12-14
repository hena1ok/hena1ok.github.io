// Millennium Cinema business rules. Pure functions: state and inputs in, results or { ok:false, error, field } out.
// No DOM access, so everything here is importable in Node and covered by tests/cinema.test.js.
import { num, date, time } from '../kit/format.js';

export const CURRENCY = 'ETB';
export const MAX_SEATS = 8;            // seats per booking
export const CLEANING_MIN = 15;        // minutes between shows in the same hall
export const CANCEL_CUTOFF_MIN = 60;   // moviegoers can cancel up to this many minutes before the show
export const FEE_PER_SEAT = 10;        // online booking fee per seat
export const MIN = 6e4, HOUR = 36e5, DAY = 864e5;

export const GENRES = ['Action', 'Adventure', 'Animation', 'Comedy', 'Drama', 'Mystery', 'Romance', 'Sci-fi', 'Thriller'];
export const RATINGS = ['G', 'PG', 'PG-13', '16+', '18+'];
export const MOVIE_STATUS = [['NOW_SHOWING', 'Now showing'], ['COMING_SOON', 'Coming soon']];
export const PAYMENT_METHODS = [['COUNTER', 'Pay at counter'], ['MOBILE', 'Mobile money (simulated)']];
export const PAYMENT_LABEL = { PAID: 'Paid', DUE: 'Due at counter', REFUNDED: 'Refunded', VOID: 'Not charged' };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Failure result. `errors` lets views hand the result straight to createForm. */
export const fail = (error, field) => ({ ok: false, error, field: field || null, errors: field ? { [field]: error } : null });
const failMany = errors => { const keys = Object.keys(errors); return { ok: false, error: errors[keys[0]], field: keys[0], errors }; };

export const etb = n => `${num(Math.round(n))} ${CURRENCY}`;

// ---------- Lookups ----------
export const movieOf = (s, id) => s.movies.find(m => m.id === Number(id)) || null;
export const hallOf = (s, id) => s.halls.find(x => x.id === Number(id)) || null;
export const showOf = (s, id) => s.showtimes.find(x => x.id === Number(id)) || null;
export const userOf = (s, id) => s.users.find(u => u.id === Number(id)) || null;
export const bookingOf = (s, id) => s.bookings.find(b => b.id === Number(id)) || null;

export function startOfDay(ts) { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); }
/** Day starts for today and the following n-1 days. */
export function nextDays(now, n = 7) { const out = []; const d = new Date(startOfDay(now)); for (let i = 0; i < n; i++) { out.push(d.getTime()); d.setDate(d.getDate() + 1); } return out; }

// ---------- Halls and seats ----------
export const rowLetter = i => String.fromCharCode(65 + i);
export const rowIndex = letter => String(letter).toUpperCase().charCodeAt(0) - 65;

/** "G, h" -> ['G','H'];  "3, 11" -> ['3','11'] */
export const parseList = v => Array.isArray(v) ? v.map(x => String(x).trim().toUpperCase()).filter(Boolean)
  : String(v || '').split(/[\s,;]+/).map(x => x.trim().toUpperCase()).filter(Boolean);

export const hallCapacity = hall => hall.rows * hall.seatsPerRow;
export const seatType = (hall, row) => hall.vipRows.includes(row) ? 'VIP' : 'STANDARD';
export const seatPrice = (hall, type) => type === 'VIP' ? hall.vipPrice : hall.stdPrice;

/** "C7" -> { id, row, num, type, price } or null when the seat does not exist in this hall. */
export function seatInfo(hall, seatId) {
  const m = /^([A-Z])(\d{1,2})$/.exec(String(seatId));
  if (!m) return null;
  const row = m[1], n = Number(m[2]);
  if (rowIndex(row) >= hall.rows || n < 1 || n > hall.seatsPerRow) return null;
  const type = seatType(hall, row);
  return { id: row + n, row, num: n, type, price: seatPrice(hall, type) };
}

/** Rows of cells for drawing the map: { seat } or { aisle: true } (aisle after seat numbers listed in hall.aisles). */
export function hallLayout(hall) {
  const rows = [];
  for (let r = 0; r < hall.rows; r++) {
    const row = rowLetter(r), cells = [];
    for (let n = 1; n <= hall.seatsPerRow; n++) {
      cells.push({ seat: seatInfo(hall, row + n) });
      if (hall.aisles.includes(n) && n < hall.seatsPerRow) cells.push({ aisle: true });
    }
    rows.push({ row, type: seatType(hall, row), cells });
  }
  return rows;
}

/** Accessible label: "Row C seat 7, VIP, 250 ETB" */
export const seatLabel = info => `Row ${info.row} seat ${info.num}, ${info.type === 'VIP' ? 'VIP' : 'standard'}, ${etb(info.price)}`;

export function sortSeats(ids) {
  return ids.slice().sort((a, b) => a[0] === b[0] ? Number(a.slice(1)) - Number(b.slice(1)) : a.localeCompare(b));
}
export const seatList = ids => sortSeats(ids).join(', ');

// ---------- Showtimes and availability ----------
export const showEnd = (show, movie) => show.start + (movie ? movie.runtime : 0) * MIN;
export const blockEnd = (show, movie) => showEnd(show, movie) + CLEANING_MIN * MIN;

export function showStatus(state, show, now = Date.now()) {
  if (show.status === 'CANCELLED') return 'CANCELLED';
  const end = showEnd(show, movieOf(state, show.movieId));
  if (now >= end) return 'ENDED';
  if (now >= show.start) return 'RUNNING';
  return 'UPCOMING';
}

export const confirmedFor = (state, showId) => state.bookings.filter(b => b.showtimeId === Number(showId) && b.status === 'CONFIRMED');

/** Seats that cannot be sold for a showtime: confirmed online bookings plus box-office sales. */
export function takenSeats(state, showId, { excludeBookingId } = {}) {
  const set = new Set();
  const show = showOf(state, showId);
  if (!show) return set;
  confirmedFor(state, showId).forEach(b => { if (b.id !== excludeBookingId) b.seats.forEach(x => set.add(x)); });
  (show.boxOffice?.seats || []).forEach(x => set.add(x));
  return set;
}

export function availability(state, showId) {
  const show = showOf(state, showId);
  const hall = show && hallOf(state, show.hallId);
  if (!hall) return { capacity: 0, sold: 0, online: 0, boxOffice: 0, free: 0, rate: 0 };
  const online = confirmedFor(state, showId).reduce((n, b) => n + b.seats.length, 0);
  const boxOffice = show.boxOffice?.seats.length || 0;
  const capacity = hallCapacity(hall), sold = Math.min(capacity, online + boxOffice);
  return { capacity, sold, online, boxOffice, free: capacity - sold, rate: capacity ? sold / capacity : 0 };
}

/** Short availability text with a tone, e.g. { text: '12 seats left', tone: 'warn' }. */
export function availabilityLabel(av) {
  if (av.free <= 0) return { text: 'Sold out', tone: 'bad' };
  if (av.free <= Math.max(6, av.capacity * 0.1)) return { text: `${av.free} left`, tone: 'warn' };
  return { text: `${av.free} seats left`, tone: 'ok' };
}

export function canBookShow(state, show, now = Date.now()) {
  if (!show) return fail('This showtime does not exist.');
  if (show.status === 'CANCELLED') return fail('This showtime has been cancelled.');
  if (now >= show.start) return fail('Ticket sales for this showtime have closed.');
  if (!movieOf(state, show.movieId) || !hallOf(state, show.hallId)) return fail('This showtime is not available.');
  return { ok: true };
}

/** Upcoming, bookable showtimes on one day, grouped by movie. Filters: genre, q (title/genre search). */
export function showsOnDay(state, dayStart, { genre = '', q = '', now = Date.now(), movieId = null } = {}) {
  const dayEnd = new Date(dayStart); dayEnd.setDate(dayEnd.getDate() + 1);
  const needle = q.trim().toLowerCase();
  const groups = new Map();
  state.showtimes
    .filter(s => s.status !== 'CANCELLED' && s.start >= dayStart && s.start < dayEnd.getTime() && s.start > now)
    .filter(s => movieId == null || s.movieId === Number(movieId))
    .sort((a, b) => a.start - b.start)
    .forEach(s => {
      const m = movieOf(state, s.movieId);
      if (!m) return;
      if (genre && m.genre !== genre) return;
      if (needle && !(m.title.toLowerCase().includes(needle) || m.genre.toLowerCase().includes(needle))) return;
      if (!groups.has(m.id)) groups.set(m.id, { movie: m, shows: [] });
      groups.get(m.id).shows.push(s);
    });
  return [...groups.values()].sort((a, b) => a.movie.title.localeCompare(b.movie.title));
}

export function upcomingShowsFor(state, movieId, now = Date.now()) {
  return state.showtimes.filter(s => s.movieId === Number(movieId) && s.status !== 'CANCELLED' && s.start > now).sort((a, b) => a.start - b.start);
}

// ---------- Seat selection and pricing ----------
/** Toggle a seat in the current selection. Returns { ok, selected } or a failure. */
export function toggleSeat({ hall, taken, selected, seatId }) {
  const info = seatInfo(hall, seatId);
  if (!info) return fail('That seat does not exist in this hall.');
  if (selected.includes(info.id)) return { ok: true, selected: selected.filter(x => x !== info.id), added: false };
  if (taken.has(info.id)) return fail(`Row ${info.row} seat ${info.num} is already taken.`);
  if (selected.length >= MAX_SEATS) return fail(`You can book up to ${MAX_SEATS} seats at a time.`);
  return { ok: true, selected: sortSeats([...selected, info.id]), added: true };
}

export function priceSeats(hall, seatIds) {
  const lines = sortSeats(seatIds).map(id => seatInfo(hall, id)).filter(Boolean).map(i => ({ seat: i.id, type: i.type, price: i.price }));
  const subtotal = lines.reduce((n, l) => n + l.price, 0);
  const fee = lines.length * FEE_PER_SEAT;
  return { lines, count: lines.length, subtotal, fee, total: subtotal + fee };
}

// ---------- Bookings ----------
/** Validates and builds a booking (without id). */
export function createBooking(state, { userId, showtimeId, seats, method }, now = Date.now()) {
  const user = userOf(state, userId);
  if (!user) return fail('Sign in to book tickets.');
  if (!user.active) return fail('This account is deactivated.');
  const show = showOf(state, showtimeId);
  const can = canBookShow(state, show, now);
  if (!can.ok) return can;
  const hall = hallOf(state, show.hallId);
  const list = Array.isArray(seats) ? seats : [];
  if (!list.length) return fail('Choose at least one seat.', 'seats');
  if (new Set(list).size !== list.length) return fail('A seat was selected twice.', 'seats');
  if (list.length > MAX_SEATS) return fail(`You can book up to ${MAX_SEATS} seats at a time.`, 'seats');
  const bad = list.find(x => !seatInfo(hall, x));
  if (bad) return fail(`Seat ${bad} does not exist in ${hall.name}.`, 'seats');
  const taken = takenSeats(state, show.id);
  const clash = list.filter(x => taken.has(x));
  if (clash.length) return fail(`Sorry, ${seatList(clash)} ${clash.length === 1 ? 'was' : 'were'} just taken. Pick other seats.`, 'seats');
  if (!PAYMENT_METHODS.some(([v]) => v === method)) return fail('Choose how you want to pay.', 'method');
  const price = priceSeats(hall, list);
  return {
    ok: true,
    booking: {
      userId: user.id, showtimeId: show.id, seats: price.lines.map(l => l.seat), lines: price.lines,
      subtotal: price.subtotal, fee: price.fee, total: price.total,
      method, payment: method === 'MOBILE' ? 'PAID' : 'DUE', status: 'CONFIRMED', createdAt: now
    }
  };
}

/** Can this booking be cancelled now? Moviegoers: up to 1 hour before. Admins: any time before the show starts. */
export function cancelCheck(state, booking, now = Date.now(), { byAdmin = false } = {}) {
  if (!booking) return fail('Booking not found.');
  if (booking.status === 'CANCELLED') return fail('This booking is already cancelled.');
  const show = showOf(state, booking.showtimeId);
  if (!show) return fail('The showtime for this booking no longer exists.');
  if (now >= show.start) return fail('The show has already started, so this booking can no longer be cancelled.');
  if (!byAdmin && show.start - now < CANCEL_CUTOFF_MIN * MIN) return fail('Bookings can be cancelled up to 1 hour before the show. Please contact the box office.');
  return { ok: true };
}

/** Fields to apply to a booking when it is cancelled (payment is refunded or voided). */
export function cancellation(booking, now = Date.now(), { by = 'USER', reason = '' } = {}) {
  return {
    status: 'CANCELLED', cancelledAt: now, cancelledBy: by, cancelReason: reason || null,
    payment: booking.payment === 'PAID' ? 'REFUNDED' : 'VOID'
  };
}

export function cancelBooking(state, booking, now = Date.now(), opts = {}) {
  const chk = cancelCheck(state, booking, now, { byAdmin: opts.by === 'ADMIN' });
  if (!chk.ok) return chk;
  return { ok: true, changes: cancellation(booking, now, opts) };
}

// ---------- Scheduling ----------
/**
 * First showtime in the same hall whose block (runtime + cleaning) overlaps the proposed one, or null.
 * input: { id?, hallId, movieId, start }; runtimeOf lets a caller test a changed movie runtime.
 */
export function findClash(state, { id = null, hallId, movieId, start }, { runtimeOf } = {}) {
  const rt = mid => runtimeOf ? runtimeOf(mid) : (movieOf(state, mid)?.runtime || 0);
  const newEnd = start + (rt(movieId) + CLEANING_MIN) * MIN;
  for (const s of state.showtimes) {
    if (s.id === id || s.status === 'CANCELLED' || s.hallId !== Number(hallId)) continue;
    const otherEnd = s.start + (rt(s.movieId) + CLEANING_MIN) * MIN;
    if (start < otherEnd && s.start < newEnd) return { show: s, movie: movieOf(state, s.movieId), start: s.start, end: otherEnd };
  }
  return null;
}

export function clashMessage(state, clash) {
  const hall = hallOf(state, clash.show.hallId);
  return `${hall ? hall.name : 'This hall'} is busy with ${clash.movie ? clash.movie.title : 'another show'} on ${date(clash.start)} from ${time(clash.start)} until ${time(clash.end)} (including ${CLEANING_MIN} min cleaning).`;
}

/** input: { id?, movieId, hallId, start } with start as a timestamp. Returns { ok, value } or failure with errors. */
export function validateShowtime(state, input, now = Date.now()) {
  const errors = {};
  const movie = movieOf(state, input.movieId), hall = hallOf(state, input.hallId);
  const existing = input.id ? showOf(state, input.id) : null;
  const start = Number(input.start);
  if (!movie) errors.movieId = 'Choose a movie.';
  if (!hall) errors.hallId = 'Choose a hall.';
  if (!start || isNaN(start)) errors.start = 'Choose a date and time.';
  else if (start <= now && (!existing || existing.start !== start)) errors.start = 'Choose a time in the future.';
  else if (movie && movie.status === 'COMING_SOON' && movie.releaseDate && start < startOfDay(movie.releaseDate)) errors.start = `${movie.title} opens on ${date(movie.releaseDate)}. Schedule it on or after that day.`;
  if (existing) {
    if (existing.status === 'CANCELLED') return fail('A cancelled showtime cannot be edited.');
    if (showStatus(state, existing, now) !== 'UPCOMING') return fail('Only upcoming showtimes can be edited.');
    const hasSales = confirmedFor(state, existing.id).length || existing.boxOffice?.seats.length;
    if (hasSales && hall && hall.id !== existing.hallId) errors.hallId = 'This showtime already has bookings, so it cannot move to another hall.';
    if (hasSales && movie && movie.id !== existing.movieId) errors.movieId = 'This showtime already has bookings, so the movie cannot change.';
  }
  if (!Object.keys(errors).length) {
    const clash = findClash(state, { id: existing ? existing.id : null, hallId: hall.id, movieId: movie.id, start });
    if (clash) errors.start = clashMessage(state, clash);
  }
  if (Object.keys(errors).length) return failMany(errors);
  return { ok: true, value: { movieId: movie.id, hallId: hall.id, start } };
}

export function canDeleteShowtime(state, id) {
  const show = showOf(state, id);
  if (!show) return fail('Showtime not found.');
  if (state.bookings.some(b => b.showtimeId === show.id) || show.boxOffice?.seats.length)
    return fail('This showtime has bookings, so it cannot be deleted. Cancel it instead: its bookings are cancelled and refunded.');
  return { ok: true };
}

/** What cancelling a showtime would do: the bookings to cancel and the amount to refund. */
export function cancelShowtimePlan(state, id, now = Date.now()) {
  const show = showOf(state, id);
  if (!show) return fail('Showtime not found.');
  if (show.status === 'CANCELLED') return fail('This showtime is already cancelled.');
  if (now >= show.start) return fail('This showtime has already started.');
  const bookings = confirmedFor(state, id);
  return {
    ok: true,
    bookingIds: bookings.map(b => b.id),
    seats: bookings.reduce((n, b) => n + b.seats.length, 0) + (show.boxOffice?.seats.length || 0),
    refund: bookings.filter(b => b.payment === 'PAID').reduce((n, b) => n + b.total, 0) + (show.boxOffice?.revenue || 0)
  };
}

// ---------- Movies ----------
export function validateMovie(state, input, now = Date.now()) {
  const errors = {};
  const title = String(input.title || '').trim();
  if (!title) errors.title = 'Enter a title.';
  else if (title.length > 80) errors.title = 'Keep the title under 80 characters.';
  else if (state.movies.some(m => m.id !== Number(input.id) && m.title.toLowerCase() === title.toLowerCase())) errors.title = 'A movie with this title already exists.';
  if (!GENRES.includes(input.genre)) errors.genre = 'Choose a genre.';
  if (!RATINGS.includes(input.rating)) errors.rating = 'Choose a rating.';
  const rt = Number(input.runtime);
  if (!Number.isInteger(rt) || rt < 40 || rt > 240) errors.runtime = 'Runtime must be a whole number of minutes between 40 and 240.';
  const rel = typeof input.releaseDate === 'number' ? input.releaseDate : Date.parse(input.releaseDate);
  if (!input.releaseDate || isNaN(rel)) errors.releaseDate = 'Enter the release date.';
  const syn = String(input.synopsis || '').trim();
  if (syn.length < 20) errors.synopsis = 'Write a synopsis of at least 20 characters.';
  else if (syn.length > 600) errors.synopsis = 'Keep the synopsis under 600 characters.';
  if (!MOVIE_STATUS.some(([v]) => v === input.status)) errors.status = 'Choose a status.';
  // A longer runtime must not make existing upcoming showtimes overlap.
  if (input.id && !errors.runtime) {
    const old = movieOf(state, input.id);
    if (old && rt > old.runtime) {
      const runtimeOf = mid => mid === old.id ? rt : (movieOf(state, mid)?.runtime || 0);
      for (const s of upcomingShowsFor(state, old.id, now)) {
        const c = findClash(state, { id: s.id, hallId: s.hallId, movieId: s.movieId, start: s.start }, { runtimeOf });
        if (c) { errors.runtime = `At ${rt} min, the ${date(s.start)} ${time(s.start)} showing would overlap the next show in ${hallOf(state, s.hallId)?.name || 'its hall'}.`; break; }
      }
    }
  }
  if (Object.keys(errors).length) return failMany(errors);
  return { ok: true, value: { title, genre: input.genre, rating: input.rating, runtime: rt, releaseDate: rel, synopsis: syn, status: input.status } };
}

export function canDeleteMovie(state, id) {
  const n = state.showtimes.filter(s => s.movieId === Number(id)).length;
  if (n) return fail(`This movie has ${n} showtime${n === 1 ? '' : 's'} (with booking history), so it cannot be deleted. Set it to coming soon or leave it in the catalogue instead.`);
  return { ok: true };
}

// ---------- Halls ----------
/** Seats sold for upcoming shows in this hall that would not exist in the new layout. */
export function layoutConflicts(state, hallId, layout, now = Date.now()) {
  const out = [];
  state.showtimes.filter(s => s.hallId === Number(hallId) && s.status !== 'CANCELLED' && showEnd(s, movieOf(state, s.movieId)) > now).forEach(s => {
    const lost = [...takenSeats(state, s.id)].filter(x => !seatInfo(layout, x));
    if (lost.length) out.push({ show: s, seats: sortSeats(lost) });
  });
  return out;
}

/** input: { id?, name, rows, seatsPerRow, vipRows ('H, I' or array), aisles ('3, 11' or array), stdPrice, vipPrice } */
export function validateHall(state, input, now = Date.now()) {
  const errors = {};
  const name = String(input.name || '').trim();
  if (!name) errors.name = 'Enter a hall name.';
  else if (state.halls.some(x => x.id !== Number(input.id) && x.name.toLowerCase() === name.toLowerCase())) errors.name = 'Another hall already has this name.';
  const rows = Number(input.rows), per = Number(input.seatsPerRow);
  if (!Number.isInteger(rows) || rows < 1 || rows > 20) errors.rows = 'Rows must be between 1 and 20.';
  if (!Number.isInteger(per) || per < 4 || per > 24) errors.seatsPerRow = 'Seats per row must be between 4 and 24.';
  const vipRows = [...new Set(parseList(input.vipRows))];
  if (!errors.rows) {
    const badRow = vipRows.find(r => !/^[A-Z]$/.test(r) || rowIndex(r) >= rows);
    if (badRow) errors.vipRows = `Row ${badRow} does not exist. Use row letters A to ${rowLetter(rows - 1)}.`;
  }
  const aislesRaw = parseList(input.aisles);
  const aisles = [...new Set(aislesRaw.map(Number))].sort((a, b) => a - b);
  if (aislesRaw.some(a => !/^\d+$/.test(a))) errors.aisles = 'List aisle positions as seat numbers, e.g. 3, 11.';
  else if (!errors.seatsPerRow && aisles.some(a => a < 1 || a >= per)) errors.aisles = `Aisles go after a seat number between 1 and ${per - 1}.`;
  else if (aisles.length > 3) errors.aisles = 'Use at most 3 aisles.';
  const std = Number(input.stdPrice), vip = Number(input.vipPrice);
  if (!(std >= 50 && std <= 2000)) errors.stdPrice = 'Standard price must be between 50 and 2,000 ETB.';
  if (!(vip >= 50 && vip <= 3000)) errors.vipPrice = 'VIP price must be between 50 and 3,000 ETB.';
  else if (!errors.stdPrice && vip < std) errors.vipPrice = 'VIP seats cannot cost less than standard seats.';
  const value = { name, rows, seatsPerRow: per, vipRows: vipRows.slice().sort(), aisles, stdPrice: std, vipPrice: vip };
  if (!errors.rows && !errors.seatsPerRow && input.id) {
    const conflicts = layoutConflicts(state, input.id, value, now);
    if (conflicts.length) {
      const seats = [...new Set(conflicts.flatMap(c => c.seats))];
      errors.rows = `Seats ${seats.slice(0, 6).join(', ')}${seats.length > 6 ? '…' : ''} are sold for upcoming shows and would disappear with this layout.`;
    }
  }
  if (Object.keys(errors).length) return failMany(errors);
  return { ok: true, value };
}

export function canDeleteHall(state, id) {
  const n = state.showtimes.filter(s => s.hallId === Number(id)).length;
  if (n) return fail(`This hall has ${n} showtime${n === 1 ? '' : 's'}, so it cannot be deleted.`);
  if (state.halls.length <= 1) return fail('The cinema needs at least one hall.');
  return { ok: true };
}

// ---------- Statistics (computed from bookings) ----------
export function showRevenue(state, showId) {
  const show = showOf(state, showId);
  return confirmedFor(state, showId).reduce((n, b) => n + b.total, 0) + (show?.boxOffice?.revenue || 0);
}

/** Totals over every non-cancelled showtime in the data. */
export function dashboardStats(state, now = Date.now()) {
  let tickets = 0, revenue = 0, online = 0, boxOffice = 0;
  state.showtimes.filter(s => s.status !== 'CANCELLED').forEach(s => {
    const av = availability(state, s.id);
    tickets += av.sold; online += av.online; boxOffice += av.boxOffice;
    revenue += showRevenue(state, s.id);
  });
  const upcoming = upcomingOccupancy(state, now);
  const avg = upcoming.length ? upcoming.reduce((n, r) => n + r.rate, 0) / upcoming.length : 0;
  const cancelled = state.bookings.filter(b => b.status === 'CANCELLED' && b.cancelledAt >= now - 14 * DAY).length;
  const onlineRevenue = state.bookings.filter(b => b.status === 'CONFIRMED').reduce((n, b) => n + b.total, 0);
  return { tickets, online, boxOffice, revenue, onlineRevenue, upcomingShows: upcoming.length, avgOccupancy: avg, cancelled14: cancelled };
}

/** Occupancy for every scheduled showtime starting in the next `days` days. */
export function upcomingOccupancy(state, now = Date.now(), days = 7) {
  const until = startOfDay(now) + days * DAY;
  return state.showtimes.filter(s => s.status !== 'CANCELLED' && s.start > now && s.start < until)
    .sort((a, b) => a.start - b.start)
    .map(s => { const av = availability(state, s.id); return { show: s, movie: movieOf(state, s.movieId), hall: hallOf(state, s.hallId), ...av }; });
}

/** Revenue and tickets per day (by show date) for the last `days` days including today. */
export function revenueByDay(state, days = 14, now = Date.now()) {
  const today = startOfDay(now);
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today); d.setDate(d.getDate() - i);
    const from = d.getTime(); d.setDate(d.getDate() + 1); const to = d.getTime();
    let revenue = 0, tickets = 0;
    state.showtimes.filter(s => s.status !== 'CANCELLED' && s.start >= from && s.start < to).forEach(s => { revenue += showRevenue(state, s.id); tickets += availability(state, s.id).sold; });
    out.push({ day: from, revenue, tickets });
  }
  return out;
}

export function topMovies(state, n = 5) {
  const map = new Map();
  state.showtimes.filter(s => s.status !== 'CANCELLED').forEach(s => {
    const m = movieOf(state, s.movieId); if (!m) return;
    const r = map.get(m.id) || { movie: m, tickets: 0, revenue: 0, shows: 0 };
    r.tickets += availability(state, s.id).sold; r.revenue += showRevenue(state, s.id); r.shows++;
    map.set(m.id, r);
  });
  return [...map.values()].sort((a, b) => b.tickets - a.tickets).slice(0, n);
}

/** Things an administrator should look at: near-empty shows soon, sold-out shows, coming-soon films without showtimes. */
export function attentionItems(state, now = Date.now()) {
  const items = [];
  upcomingOccupancy(state, now, 2).forEach(r => {
    if (r.show.start - now < 30 * HOUR && r.rate < 0.15) items.push({ tone: 'warn', kind: 'LOW', show: r.show, text: `${r.movie.title}, ${hallLabel(r.hall)}: only ${r.sold} of ${r.capacity} seats sold` });
    else if (r.free === 0) items.push({ tone: 'ok', kind: 'SOLD_OUT', show: r.show, text: `${r.movie.title}, ${hallLabel(r.hall)}: sold out` });
  });
  state.movies.filter(m => m.status === 'COMING_SOON' && !state.showtimes.some(s => s.movieId === m.id && s.status !== 'CANCELLED'))
    .forEach(m => items.push({ tone: 'info', kind: 'NO_SHOWS', movie: m, text: `${m.title} opens ${date(m.releaseDate)} and has no showtimes yet` }));
  return items;
}
const hallLabel = hall => hall ? hall.name : 'unknown hall';

export function userStats(state, userId, now = Date.now()) {
  const mine = state.bookings.filter(b => b.userId === Number(userId));
  const conf = mine.filter(b => b.status === 'CONFIRMED');
  const upcoming = conf.filter(b => (showOf(state, b.showtimeId)?.start || 0) > now);
  return {
    total: mine.length, upcoming: upcoming.length, past: conf.length - upcoming.length,
    cancelled: mine.length - conf.length, tickets: conf.reduce((n, b) => n + b.seats.length, 0),
    spent: conf.reduce((n, b) => n + b.total, 0)
  };
}

// ---------- Accounts ----------
export function validateSignIn(state, { email, password }) {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return fail('Enter your email address.', 'email');
  if (!EMAIL_RE.test(e)) return fail('Enter a valid email address.', 'email');
  if (!password) return fail('Enter your password.', 'password');
  const user = state.users.find(u => u.email.toLowerCase() === e);
  if (!user || user.password !== password) return fail('Wrong email or password.', 'password');
  if (!user.active) return fail('This account has been deactivated. Contact the cinema to restore it.', 'email');
  return { ok: true, user };
}

export function validateSignUp(state, { name, email, password, terms }) {
  const errors = {};
  const n = String(name || '').trim(), e = String(email || '').trim().toLowerCase();
  if (n.length < 2) errors.name = 'Enter your full name.';
  else if (n.length > 60) errors.name = 'Keep your name under 60 characters.';
  if (!e) errors.email = 'Enter your email address.';
  else if (!EMAIL_RE.test(e)) errors.email = 'Enter a valid email address.';
  else if (state.users.some(u => u.email.toLowerCase() === e)) errors.email = 'An account with this email already exists. Sign in instead.';
  if (!password || password.length < 8) errors.password = 'Use at least 8 characters.';
  if (!terms) errors.terms = 'Accept the terms to create an account.';
  if (Object.keys(errors).length) return failMany(errors);
  return { ok: true, value: { name: n, email: e, password } };
}

export const newUser = (value, now = Date.now()) => ({ name: value.name, email: value.email, password: value.password, role: 'USER', active: true, createdAt: now });

export function validateProfile(state, userId, { name, email }) {
  const errors = {};
  const n = String(name || '').trim(), e = String(email || '').trim().toLowerCase();
  if (n.length < 2) errors.name = 'Enter your full name.';
  if (!EMAIL_RE.test(e)) errors.email = 'Enter a valid email address.';
  else if (state.users.some(u => u.id !== Number(userId) && u.email.toLowerCase() === e)) errors.email = 'Another account already uses this email.';
  if (Object.keys(errors).length) return failMany(errors);
  return { ok: true, value: { name: n, email: e } };
}

export function validatePasswordChange(user, { current, next, confirm }) {
  if (!user || current !== user.password) return fail('Your current password is not correct.', 'current');
  if (!next || next.length < 8) return fail('Use at least 8 characters.', 'next');
  if (next === current) return fail('Choose a password different from the current one.', 'next');
  if (confirm !== next) return fail('The passwords do not match.', 'confirm');
  return { ok: true, value: next };
}

const activeAdmins = state => state.users.filter(u => u.role === 'ADMIN' && u.active);

export function validateRoleChange(state, actorId, targetId, role) {
  const target = userOf(state, targetId);
  if (!target) return fail('User not found.', 'role');
  if (!['USER', 'ADMIN'].includes(role)) return fail('Choose a role.', 'role');
  if (target.id === Number(actorId) && role !== 'ADMIN') return fail('You cannot remove your own administrator role.', 'role');
  if (target.role === 'ADMIN' && role !== 'ADMIN' && target.active && activeAdmins(state).length <= 1) return fail('The cinema needs at least one active administrator.', 'role');
  return { ok: true };
}

export function validateActiveChange(state, actorId, targetId, active) {
  const target = userOf(state, targetId);
  if (!target) return fail('User not found.');
  if (!active && target.id === Number(actorId)) return fail('You cannot deactivate your own account.');
  if (!active && target.role === 'ADMIN' && target.active && activeAdmins(state).length <= 1) return fail('The cinema needs at least one active administrator.');
  return { ok: true };
}
