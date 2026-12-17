// Sample data for Millennium Cinema. Deterministic (same on every reset) and relative to today, so the schedule
// always covers the past 14 days and the next 7. Every film, person and email here is fictional.
import { seeded, DAY, HOUR } from '../kit/random.js';
import { seatInfo, hallCapacity, rowLetter, priceSeats, startOfDay, sortSeats } from './rules.js';

const PASSWORD = 'sample1234';

const USERS = [
  ['Liya Example', 'liya@cinema.example', 'USER'],
  ['Hana Mockford', 'admin@cinema.example', 'ADMIN'],
  ['Dawit Sample', 'dawit@cinema.example', 'USER'],
  ['Abebe Sample', 'abebe@cinema.example', 'USER'],
  ['Sara Example', 'sara@cinema.example', 'USER'],
  ['Yonas Mockford', 'yonas@cinema.example', 'USER'],
  ['Mahlet Sample', 'mahlet@cinema.example', 'USER'],
  ['Kebede Example', 'kebede@cinema.example', 'USER'],
  ['Tigist Mockford', 'tigist@cinema.example', 'USER'],
  ['Bereket Sample', 'bereket@cinema.example', 'USER'],
  ['Ruth Example', 'ruth@cinema.example', 'USER'],
  ['Samuel Mockford', 'samuel@cinema.example', 'USER'],
  ['Feven Sample', 'feven@cinema.example', 'USER'],
  ['Elias Mockford', 'elias@cinema.example', 'ADMIN'],
  ['Natnael Example', 'natnael@cinema.example', 'USER', false]
];

// Invented films. hue drives the CSS-drawn poster tile.
const MOVIES = [
  ['Highland Signal', 'Thriller', 'PG-13', 112, -40, 'NOW_SHOWING', 205, 'A radio operator in a mountain town picks up a broadcast that should not exist, and has one night to trace it before the storm cuts the line.'],
  ['Orbit of Ash', 'Sci-fi', 'PG-13', 128, -26, 'NOW_SHOWING', 265, 'The crew of a failing mining station must decide who boards the last shuttle home as the station starts falling out of orbit.'],
  ['Coffee & Kin', 'Comedy', 'PG', 98, -19, 'NOW_SHOWING', 28, 'Three cousins inherit their grandmother’s café and discover they cannot agree on anything, least of all the recipe.'],
  ['The Last Caravan', 'Adventure', 'PG', 135, -33, 'NOW_SHOWING', 38, 'A salt trader and a runaway apprentice cross the desert with a caravan that everyone says will never arrive.'],
  ['Night Shift Protocol', 'Action', '16+', 107, -12, 'NOW_SHOWING', 350, 'A hospital security guard is the only one awake when a quiet night turns into a siege.'],
  ['Paper Lanterns', 'Drama', 'PG', 118, -8, 'NOW_SHOWING', 320, 'A retired teacher and her estranged son spend one festival week repairing the lantern shop they both left behind.'],
  ['Little Comet', 'Animation', 'G', 92, -5, 'NOW_SHOWING', 180, 'A small comet who is afraid of the dark sets out to find the brightest star in the sky and learns to shine on its own.'],
  ['The Quiet Archive', 'Mystery', 'PG-13', 121, 6, 'COMING_SOON', 160, 'A night archivist notices that one catalogue card changes every evening, and follows its clues through a city that keeps rewriting its history.'],
  ['Salt and Starlight', 'Romance', 'PG-13', 110, 12, 'COMING_SOON', 300, 'Two rival tour guides on a lake island are forced to share one boat for a season, and one very small cabin.'],
  ['Iron Meridian', 'Sci-fi', '16+', 139, 20, 'COMING_SOON', 220, 'When the satellite that keeps a city’s clocks in sync goes dark, a junior engineer has hours to climb to it by hand.']
];

const HALLS = [
  { name: 'Grand Hall', rows: 8, seatsPerRow: 12, aisles: [3, 9], vipRows: ['G', 'H'], stdPrice: 180, vipPrice: 280, slots: [[13, 0], [16, 15], [19, 30]] },
  { name: 'Classic Hall', rows: 7, seatsPerRow: 10, aisles: [5], vipRows: ['F', 'G'], stdPrice: 150, vipPrice: 250, slots: [[14, 0], [17, 30]] },
  { name: 'Studio', rows: 5, seatsPerRow: 8, aisles: [4], vipRows: ['D', 'E'], stdPrice: 220, vipPrice: 320, slots: [[15, 30], [19, 0]] }
];

export function seed(now = Date.now()) {
  const rnd = seeded(2026);
  const today = startOfDay(now);
  const at = (dayOffset, hh, mm) => { const d = new Date(today); d.setDate(d.getDate() + dayOffset); d.setHours(hh, mm, 0, 0); return d.getTime(); };

  const users = USERS.map(([name, email, role, active = true], i) => ({
    id: i + 1, name, email, password: PASSWORD, role, active, createdAt: now - (180 - i * 9) * DAY
  }));
  const movies = MOVIES.map(([title, genre, rating, runtime, rel, status, hue, synopsis], i) => ({
    id: i + 1, title, genre, rating, runtime, releaseDate: startOfDay(now + rel * DAY), status, hue, synopsis
  }));
  const halls = HALLS.map(({ slots, ...h }, i) => ({ id: i + 1, ...h }));

  // Showtimes: every hall, every slot, from 14 days ago to 6 days ahead. Films rotate so each hall varies by day.
  const showing = movies.filter(m => m.status === 'NOW_SHOWING');
  const showtimes = [];
  let sid = 1;
  for (let d = -14; d <= 6; d++) {
    HALLS.forEach((hc, hi) => hc.slots.forEach(([hh, mm], si) => {
      const pool = showing.filter(m => now + d * DAY >= m.releaseDate);
      const movie = pool[(d + 14 + hi * 3 + si * 2) % pool.length];
      showtimes.push({ id: sid++, movieId: movie.id, hallId: halls[hi].id, start: at(d, hh, mm), status: 'SCHEDULED', boxOffice: { seats: [], revenue: 0 } });
    }));
  }
  const hallById = id => halls.find(x => x.id === id);
  const taken = new Map(showtimes.map(s => [s.id, new Set()]));

  function pickSeats(show, n) {
    const hall = hallById(show.hallId), used = taken.get(show.id);
    for (let tries = 0; tries < 25; tries++) {
      const r = Math.min(hall.rows - 1, Math.floor(hall.rows * (0.25 + rnd() * 0.75)));
      const start = rnd.int(1, hall.seatsPerRow - n + 1);
      const ids = Array.from({ length: n }, (_, k) => rowLetter(r) + (start + k));
      if (ids.every(x => seatInfo(hall, x) && !used.has(x))) { ids.forEach(x => used.add(x)); return ids; }
    }
    const free = [];
    for (let r = 0; r < hall.rows; r++) for (let c = 1; c <= hall.seatsPerRow; c++) { const x = rowLetter(r) + c; if (!used.has(x)) free.push(x); }
    const ids = free.slice(0, n);
    ids.forEach(x => used.add(x));
    return ids;
  }

  // Online bookings by sample moviegoers.
  const bookings = [];
  let bid = 1;
  function book(userId, show, n, method, opts = {}) {
    const hall = hallById(show.hallId);
    if (hallCapacity(hall) - taken.get(show.id).size < n) return null;
    const seats = sortSeats(pickSeats(show, n));
    const price = priceSeats(hall, seats);
    const past = show.start <= now;
    const createdAt = past ? show.start - rnd.int(2, 120) * HOUR : Math.min(now - rnd.int(1, 96) * HOUR, show.start - 2 * HOUR);
    const b = {
      id: bid++, userId, showtimeId: show.id, seats: price.lines.map(l => l.seat), lines: price.lines,
      subtotal: price.subtotal, fee: price.fee, total: price.total, method,
      payment: method === 'MOBILE' || past ? 'PAID' : 'DUE', status: 'CONFIRMED', createdAt
    };
    if (opts.cancel) {
      const latest = Math.min(now, show.start - 2 * HOUR);
      b.status = 'CANCELLED'; b.cancelledBy = 'USER'; b.cancelReason = null;
      b.cancelledAt = Math.min(now, Math.max(createdAt + HOUR, latest - rnd.int(1, 24) * HOUR));
      b.payment = method === 'MOBILE' ? 'REFUNDED' : 'VOID';
      b.seats.forEach(x => taken.get(show.id).delete(x));
    }
    bookings.push(b);
    return b;
  }
  const showAt = (d, hallId, slot) => showtimes.find(s => s.hallId === hallId && s.start === at(d, ...HALLS[hallId - 1].slots[slot]));

  // Liya's history: two upcoming shows, several past ones and one cancellation.
  book(1, showAt(1, 1, 2), 2, 'MOBILE');
  book(1, showAt(4, 2, 1), 3, 'COUNTER');
  book(1, showAt(2, 3, 0), 2, 'MOBILE', { cancel: true });
  [[-2, 1, 1], [-5, 3, 1], [-8, 2, 0], [-11, 1, 2], [-13, 3, 0]].forEach(([d, h, s], i) => book(1, showAt(d, h, s), 1 + (i % 3), i % 2 ? 'COUNTER' : 'MOBILE'));

  const sizes = [1, 2, 2, 2, 2, 3, 3, 4, 4, 5, 6];
  users.filter(u => u.role === 'USER' && u.id !== 1).forEach(u => {
    const count = u.active ? rnd.int(8, 13) : 3;
    for (let i = 0; i < count; i++) {
      const pool = u.active ? showtimes : showtimes.filter(s => s.start < now - 6 * DAY);
      const show = rnd.pick(pool);
      if (show.start > now && show.start - now < 3 * HOUR) continue;
      book(u.id, show, rnd.pick(sizes), rnd.chance(0.55) ? 'MOBILE' : 'COUNTER', { cancel: rnd.chance(0.08) });
    }
  });

  // One upcoming showtime was cancelled by the cinema: its bookings were cancelled and refunded.
  const cancelledShow = showAt(3, 3, 1);
  book(3, cancelledShow, 2, 'MOBILE'); book(5, cancelledShow, 3, 'COUNTER');
  cancelledShow.status = 'CANCELLED'; cancelledShow.cancelledAt = now - 20 * HOUR;
  bookings.filter(b => b.showtimeId === cancelledShow.id && b.status === 'CONFIRMED').forEach(b => {
    Object.assign(b, { status: 'CANCELLED', cancelledAt: now - 20 * HOUR, cancelledBy: 'ADMIN', cancelReason: 'Showtime cancelled by the cinema', payment: b.payment === 'PAID' ? 'REFUNDED' : 'VOID' });
  });

  // Box-office (walk-in) sales so halls fill up realistically: busier in the past and in the next couple of days.
  showtimes.filter(s => s.status !== 'CANCELLED').forEach(s => {
    const hall = hallById(s.hallId), cap = hallCapacity(hall);
    const days = (s.start - today) / DAY;
    const evening = new Date(s.start).getHours() >= 19;
    let target = days < 0 ? 0.3 + rnd() * 0.5 : Math.max(0.04, 0.55 - days * 0.08 + (rnd() - 0.5) * 0.3);
    if (evening) target += 0.12;
    target = Math.min(0.98, target);
    const want = Math.round(cap * target) - taken.get(s.id).size;
    let added = 0;
    while (added < want) {
      const ids = pickSeats(s, Math.min(want - added, rnd.int(1, 4)));
      if (!ids.length) break;
      s.boxOffice.seats.push(...ids); added += ids.length;
    }
    s.boxOffice.seats = sortSeats(s.boxOffice.seats);
    s.boxOffice.revenue = priceSeats(hall, s.boxOffice.seats).subtotal;
  });
  // Tomorrow's evening show in the Grand Hall is a sell-out and one show today is nearly empty, for the dashboard.
  const full = showAt(1, 1, 2);
  if (full) { const hall = hallById(1); const rest = []; for (let r = 0; r < hall.rows; r++) for (let c = 1; c <= hall.seatsPerRow; c++) { const x = rowLetter(r) + c; if (!taken.get(full.id).has(x)) rest.push(x); } full.boxOffice.seats = sortSeats([...full.boxOffice.seats, ...rest.slice(0, rest.length - 3)]); full.boxOffice.revenue = priceSeats(hall, full.boxOffice.seats).subtotal; }
  const quiet = showtimes.find(s => s.start > now + 2 * HOUR && s.start < now + 26 * HOUR && s.hallId === 2 && s.status !== 'CANCELLED');
  if (quiet) { quiet.boxOffice.seats = quiet.boxOffice.seats.slice(0, 3); quiet.boxOffice.revenue = priceSeats(hallById(2), quiet.boxOffice.seats).subtotal; }

  return {
    users, movies, halls, showtimes, bookings,
    __ids: { user: users.length + 1, movie: movies.length + 1, hall: halls.length + 1, show: showtimes.length + 1, booking: bookings.length + 1 }
  };
}

