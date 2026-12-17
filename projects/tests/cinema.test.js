// Tests for the Millennium Cinema business rules (projects/cinema/rules.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../cinema/rules.js';
import { seed } from '../cinema/data.js';

const NOW = new Date(2026, 11, 14, 10, 0).getTime();
const at = (h, m = 0, day = 0) => new Date(2026, 11, 14 + day, h, m).getTime();

function state() {
  return {
    users: [
      { id: 1, name: 'Liya Example', email: 'liya@cinema.example', password: 'sample1234', role: 'USER', active: true },
      { id: 2, name: 'Hana Mockford', email: 'admin@cinema.example', password: 'sample1234', role: 'ADMIN', active: true },
      { id: 3, name: 'Old Account', email: 'old@cinema.example', password: 'sample1234', role: 'USER', active: false }
    ],
    movies: [
      { id: 1, title: 'Highland Signal', genre: 'Thriller', rating: 'PG-13', runtime: 120, releaseDate: at(0, 0, -30), status: 'NOW_SHOWING', synopsis: 'x'.repeat(30) },
      { id: 2, title: 'Little Comet', genre: 'Animation', rating: 'G', runtime: 90, releaseDate: at(0, 0, -10), status: 'NOW_SHOWING', synopsis: 'x'.repeat(30) },
      { id: 3, title: 'Iron Meridian', genre: 'Sci-fi', rating: '16+', runtime: 100, releaseDate: at(0, 0, 5), status: 'COMING_SOON', synopsis: 'x'.repeat(30) }
    ],
    halls: [
      { id: 1, name: 'Classic Hall', rows: 4, seatsPerRow: 6, vipRows: ['D'], aisles: [3], stdPrice: 150, vipPrice: 250 },
      { id: 2, name: 'Studio', rows: 3, seatsPerRow: 4, vipRows: [], aisles: [], stdPrice: 200, vipPrice: 300 }
    ],
    showtimes: [
      { id: 1, movieId: 1, hallId: 1, start: at(14), status: 'SCHEDULED', boxOffice: { seats: ['A1', 'A2'], revenue: 300 } },
      { id: 2, movieId: 2, hallId: 1, start: at(18), status: 'SCHEDULED', boxOffice: { seats: [], revenue: 0 } },
      { id: 3, movieId: 2, hallId: 2, start: at(10, 30), status: 'SCHEDULED', boxOffice: { seats: [], revenue: 0 } },  // 30 min from NOW
      { id: 4, movieId: 1, hallId: 1, start: at(14, 0, -1), status: 'SCHEDULED', boxOffice: { seats: ['B1'], revenue: 150 } }, // yesterday
      { id: 5, movieId: 1, hallId: 2, start: at(20), status: 'CANCELLED', boxOffice: { seats: [], revenue: 0 } }
    ],
    bookings: [
      { id: 1, userId: 1, showtimeId: 1, seats: ['C4', 'C5'], lines: [], subtotal: 300, fee: 20, total: 320, method: 'MOBILE', payment: 'PAID', status: 'CONFIRMED', createdAt: NOW - 3600e3 },
      { id: 2, userId: 1, showtimeId: 1, seats: ['C6'], lines: [], subtotal: 150, fee: 10, total: 160, method: 'COUNTER', payment: 'VOID', status: 'CANCELLED', createdAt: NOW - 7200e3, cancelledAt: NOW - 3600e3 },
      { id: 3, userId: 1, showtimeId: 3, seats: ['A1'], lines: [], subtotal: 200, fee: 10, total: 210, method: 'COUNTER', payment: 'DUE', status: 'CONFIRMED', createdAt: NOW - 7200e3 },
      { id: 4, userId: 1, showtimeId: 4, seats: ['D1', 'D2'], lines: [], subtotal: 500, fee: 20, total: 520, method: 'MOBILE', payment: 'PAID', status: 'CONFIRMED', createdAt: NOW - 2 * 864e5 }
    ]
  };
}

test('seat info, labels and layout', () => {
  const hall = state().halls[0];
  assert.deepEqual(R.seatInfo(hall, 'D2'), { id: 'D2', row: 'D', num: 2, type: 'VIP', price: 250 });
  assert.equal(R.seatInfo(hall, 'E1'), null);
  assert.equal(R.seatInfo(hall, 'A7'), null);
  assert.equal(R.seatInfo(hall, 'A0'), null);
  assert.equal(R.seatLabel(R.seatInfo(hall, 'D2')), 'Row D seat 2, VIP, 250 ETB');
  assert.equal(R.seatLabel(R.seatInfo(hall, 'C3')), 'Row C seat 3, standard, 150 ETB');
  const rows = R.hallLayout(hall);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].cells.length, 7, 'six seats plus one aisle');
  assert.ok(rows[0].cells[3].aisle);
  assert.equal(R.hallCapacity(hall), 24);
  assert.deepEqual(R.sortSeats(['B10', 'A2', 'B2', 'A10']), ['A2', 'A10', 'B2', 'B10']);
});

test('taken seats are per showtime and include box office, not cancelled bookings', () => {
  const s = state();
  assert.deepEqual([...R.takenSeats(s, 1)].sort(), ['A1', 'A2', 'C4', 'C5']);
  assert.equal(R.takenSeats(s, 2).size, 0, 'another showtime in the same hall is unaffected');
  assert.ok(!R.takenSeats(s, 1).has('C6'), 'cancelled booking released its seat');
  assert.deepEqual([...R.takenSeats(s, 1, { excludeBookingId: 1 })].sort(), ['A1', 'A2']);
  const av = R.availability(s, 1);
  assert.deepEqual({ cap: av.capacity, sold: av.sold, free: av.free, online: av.online, box: av.boxOffice }, { cap: 24, sold: 4, free: 20, online: 2, box: 2 });
});

test('availability label', () => {
  assert.equal(R.availabilityLabel({ capacity: 100, free: 0 }).text, 'Sold out');
  assert.equal(R.availabilityLabel({ capacity: 100, free: 8 }).tone, 'warn');
  assert.equal(R.availabilityLabel({ capacity: 100, free: 50 }).text, '50 seats left');
});

test('seat selection: toggle, taken seats and the 8-seat limit', () => {
  const s = state(), hall = R.hallOf(s, 1), taken = R.takenSeats(s, 1);
  let r = R.toggleSeat({ hall, taken, selected: [], seatId: 'B2' });
  assert.ok(r.ok); assert.deepEqual(r.selected, ['B2']);
  r = R.toggleSeat({ hall, taken, selected: r.selected, seatId: 'B2' });
  assert.ok(r.ok); assert.deepEqual(r.selected, [], 'clicking again deselects');
  r = R.toggleSeat({ hall, taken, selected: [], seatId: 'C4' });
  assert.equal(r.ok, false); assert.match(r.error, /Row C seat 4 is already taken/);
  r = R.toggleSeat({ hall, taken, selected: [], seatId: 'Z9' });
  assert.equal(r.ok, false);
  const eight = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'C1', 'C2'];
  r = R.toggleSeat({ hall, taken, selected: eight, seatId: 'C3' });
  assert.equal(r.ok, false); assert.match(r.error, /up to 8 seats/);
  r = R.toggleSeat({ hall, taken, selected: eight, seatId: 'B1' });
  assert.ok(r.ok, 'deselecting is allowed at the limit');
});

test('pricing: standard and VIP prices plus booking fee per seat', () => {
  const hall = state().halls[0];
  const p = R.priceSeats(hall, ['D1', 'B2', 'B3']);
  assert.deepEqual(p.lines.map(l => [l.seat, l.type, l.price]), [['B2', 'STANDARD', 150], ['B3', 'STANDARD', 150], ['D1', 'VIP', 250]]);
  assert.equal(p.subtotal, 550);
  assert.equal(p.fee, 3 * R.FEE_PER_SEAT);
  assert.equal(p.total, 580);
  assert.equal(R.priceSeats(hall, []).total, 0);
});

test('createBooking validates user, showtime, seats and payment method', () => {
  const s = state();
  const ok = R.createBooking(s, { userId: 1, showtimeId: 2, seats: ['D1', 'A1'], method: 'MOBILE' }, NOW);
  assert.ok(ok.ok);
  assert.deepEqual(ok.booking.seats, ['A1', 'D1']);
  assert.equal(ok.booking.total, 150 + 250 + 20);
  assert.equal(ok.booking.payment, 'PAID');
  assert.equal(ok.booking.status, 'CONFIRMED');
  assert.equal(R.createBooking(s, { userId: 1, showtimeId: 2, seats: ['A1'], method: 'COUNTER' }, NOW).booking.payment, 'DUE');

  const cases = [
    [{ userId: 99, showtimeId: 2, seats: ['A1'], method: 'MOBILE' }, /Sign in/],
    [{ userId: 3, showtimeId: 2, seats: ['A1'], method: 'MOBILE' }, /deactivated/],
    [{ userId: 1, showtimeId: 4, seats: ['A3'], method: 'MOBILE' }, /closed/],
    [{ userId: 1, showtimeId: 5, seats: ['A1'], method: 'MOBILE' }, /cancelled/],
    [{ userId: 1, showtimeId: 2, seats: [], method: 'MOBILE' }, /at least one seat/],
    [{ userId: 1, showtimeId: 2, seats: ['A1', 'A1'], method: 'MOBILE' }, /twice/],
    [{ userId: 1, showtimeId: 2, seats: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'B1', 'B2', 'B3'], method: 'MOBILE' }, /up to 8/],
    [{ userId: 1, showtimeId: 2, seats: ['F1'], method: 'MOBILE' }, /does not exist/],
    [{ userId: 1, showtimeId: 1, seats: ['C4', 'B1'], method: 'MOBILE' }, /C4 was just taken/],
    [{ userId: 1, showtimeId: 2, seats: ['A1'], method: 'CARD' }, /how you want to pay/]
  ];
  for (const [input, re] of cases) {
    const r = R.createBooking(s, input, NOW);
    assert.equal(r.ok, false, JSON.stringify(input));
    assert.match(r.error, re);
  }
  assert.equal(R.createBooking(s, { userId: 1, showtimeId: 2, seats: ['A1'], method: 'CARD' }, NOW).field, 'method');
});

test('cancellation: up to 1 hour before for moviegoers, until start for admins', () => {
  const s = state();
  const b1 = R.bookingOf(s, 1), b2 = R.bookingOf(s, 2), b3 = R.bookingOf(s, 3), b4 = R.bookingOf(s, 4);
  assert.ok(R.cancelCheck(s, b1, NOW).ok);
  assert.match(R.cancelCheck(s, b2, NOW).error, /already cancelled/);
  assert.match(R.cancelCheck(s, b3, NOW).error, /1 hour before/, '30 minutes before the show');
  assert.ok(R.cancelCheck(s, b3, NOW, { byAdmin: true }).ok, 'admin can still cancel');
  assert.match(R.cancelCheck(s, b4, NOW, { byAdmin: true }).error, /already started/);
  // exactly at the cutoff is still allowed
  assert.ok(R.cancelCheck(s, b1, at(13)).ok);
  assert.equal(R.cancelCheck(s, b1, at(13, 1)).ok, false);

  const r = R.cancelBooking(s, b1, NOW, { by: 'USER' });
  assert.ok(r.ok);
  assert.equal(r.changes.status, 'CANCELLED');
  assert.equal(r.changes.payment, 'REFUNDED', 'mobile money payment is refunded');
  assert.equal(R.cancellation(b3, NOW).payment, 'VOID', 'unpaid counter booking is voided');
  // applying it releases the seats
  Object.assign(b1, r.changes);
  assert.deepEqual([...R.takenSeats(s, 1)].sort(), ['A1', 'A2']);
});

test('schedule clash detection includes runtime and 15 minutes of cleaning', () => {
  const s = state();
  // Show 1: 14:00 + 120 min + 15 = 16:15 block end in hall 1
  assert.ok(R.findClash(s, { hallId: 1, movieId: 2, start: at(16, 0) }), 'starts during cleaning');
  assert.equal(R.findClash(s, { hallId: 1, movieId: 2, start: at(16, 15) }), null, 'right after cleaning is fine');
  // 12:30 + 90 + 15 = 14:15 overlaps the 14:00 show
  assert.ok(R.findClash(s, { hallId: 1, movieId: 2, start: at(12, 30) }));
  assert.equal(R.findClash(s, { hallId: 1, movieId: 2, start: at(12, 15) }), null, 'ends with cleaning exactly at 14:00');
  assert.equal(R.findClash(s, { hallId: 2, movieId: 2, start: at(14) }), null, 'other hall is free');
  assert.equal(R.findClash(s, { hallId: 2, movieId: 1, start: at(20) }), null, 'cancelled shows do not block');
  assert.equal(R.findClash(s, { id: 1, hallId: 1, movieId: 1, start: at(14, 10) }), null, 'a show does not clash with itself');
});

test('validateShowtime: fields, future time, release date, clashes and booked shows', () => {
  const s = state();
  assert.ok(R.validateShowtime(s, { movieId: 2, hallId: 2, start: at(15) }, NOW).ok);
  let r = R.validateShowtime(s, { movieId: '', hallId: '', start: NaN }, NOW);
  assert.deepEqual(Object.keys(r.errors).sort(), ['hallId', 'movieId', 'start']);
  r = R.validateShowtime(s, { movieId: 2, hallId: 2, start: at(9) }, NOW);
  assert.match(r.errors.start, /future/);
  r = R.validateShowtime(s, { movieId: 3, hallId: 2, start: at(15, 0, 1) }, NOW);
  assert.match(r.errors.start, /opens on/);
  assert.ok(R.validateShowtime(s, { movieId: 3, hallId: 2, start: at(15, 0, 5) }, NOW).ok);
  r = R.validateShowtime(s, { movieId: 2, hallId: 1, start: at(15) }, NOW);
  assert.match(r.errors.start, /Classic Hall is busy with Highland Signal/);
  r = R.validateShowtime(s, { id: 1, movieId: 1, hallId: 2, start: at(14) }, NOW);
  assert.match(r.errors.hallId, /cannot move/);
  assert.ok(R.validateShowtime(s, { id: 1, movieId: 1, hallId: 1, start: at(14, 15) }, NOW).ok, 'shifting a booked show within its hall is fine');
  assert.match(R.validateShowtime(s, { id: 4, movieId: 1, hallId: 1, start: at(14, 0, -1) }, NOW).error, /Only upcoming/);
});

test('showtimes with bookings cannot be deleted; cancelling plans refunds', () => {
  const s = state();
  assert.equal(R.canDeleteShowtime(s, 1).ok, false);
  assert.ok(R.canDeleteShowtime(s, 2).ok);
  const plan = R.cancelShowtimePlan(s, 1, NOW);
  assert.ok(plan.ok);
  assert.deepEqual(plan.bookingIds, [1]);
  assert.equal(plan.seats, 4);
  assert.equal(plan.refund, 320 + 300);
  assert.match(R.cancelShowtimePlan(s, 5, NOW).error, /already cancelled/);
  assert.match(R.cancelShowtimePlan(s, 4, NOW).error, /already started/);
});

test('movie validation and deletion', () => {
  const s = state();
  const good = { title: 'Paper Lanterns', genre: 'Drama', rating: 'PG', runtime: 118, releaseDate: '2026-12-20', synopsis: 'A long enough synopsis here.', status: 'COMING_SOON' };
  assert.ok(R.validateMovie(s, good, NOW).ok);
  const bad = R.validateMovie(s, { ...good, title: 'highland signal', genre: 'Western', rating: 'X', runtime: 20, releaseDate: '', synopsis: 'short', status: 'GONE' }, NOW);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['genre', 'rating', 'releaseDate', 'runtime', 'status', 'synopsis', 'title']);
  assert.match(bad.errors.title, /already exists/);
  assert.ok(R.validateMovie(s, { ...good, id: 1, title: 'Highland Signal', runtime: 120 }, NOW).ok, 'keeping its own title is fine');
  // Highland Signal at 14:00 in hall 1; Little Comet at 18:00. 225 min + 15 cleaning ends exactly at 18:00; 240 runs past it.
  assert.ok(R.validateMovie(s, { ...good, id: 1, title: 'Highland Signal', runtime: 225 }, NOW).ok);
  const longer = R.validateMovie(s, { ...good, id: 1, title: 'Highland Signal', runtime: 240 }, NOW);
  assert.match(longer.errors.runtime, /overlap/);
  assert.equal(R.canDeleteMovie(s, 1).ok, false);
  assert.ok(R.canDeleteMovie(s, 3).ok);
});

test('hall validation and layout conflicts', () => {
  const s = state();
  const base = { id: 1, name: 'Classic Hall', rows: 4, seatsPerRow: 6, vipRows: 'd', aisles: '3', stdPrice: 150, vipPrice: 250 };
  const ok = R.validateHall(s, base, NOW);
  assert.ok(ok.ok);
  assert.deepEqual(ok.value.vipRows, ['D']);
  assert.deepEqual(ok.value.aisles, [3]);
  let r = R.validateHall(s, { ...base, name: 'studio' }, NOW);
  assert.match(r.errors.name, /already has this name/);
  r = R.validateHall(s, { ...base, vipRows: 'H' }, NOW);
  assert.match(r.errors.vipRows, /Row H does not exist/);
  r = R.validateHall(s, { ...base, aisles: '6' }, NOW);
  assert.match(r.errors.aisles, /between 1 and 5/);
  r = R.validateHall(s, { ...base, aisles: 'x' }, NOW);
  assert.ok(r.errors.aisles);
  r = R.validateHall(s, { ...base, vipPrice: 100 }, NOW);
  assert.match(r.errors.vipPrice, /less than standard/);
  r = R.validateHall(s, { ...base, seatsPerRow: 30 }, NOW);
  assert.ok(r.errors.seatsPerRow);
  // C4 and C5 are sold for an upcoming show: shrinking to 4 seats per row would remove C5
  r = R.validateHall(s, { ...base, seatsPerRow: 4 }, NOW);
  assert.match(r.errors.rows, /C5/);
  assert.equal(R.canDeleteHall(s, 1).ok, false);
  const s2 = state(); s2.showtimes = s2.showtimes.filter(x => x.hallId !== 2);
  assert.ok(R.canDeleteHall(s2, 2).ok);
});

test('occupancy, revenue and top movies are computed from bookings', () => {
  const s = state();
  assert.equal(R.showRevenue(s, 1), 320 + 300);
  const occ = R.upcomingOccupancy(s, NOW, 7);
  assert.deepEqual(occ.map(o => o.show.id), [3, 1, 2], 'sorted by start, cancelled and past excluded');
  assert.equal(occ.find(o => o.show.id === 1).rate, 4 / 24);
  const st = R.dashboardStats(s, NOW);
  assert.equal(st.tickets, 4 + 1 + 3);       // show 1: 4, show 3: 1, show 4: 3
  assert.equal(st.revenue, 620 + 210 + 670);
  assert.equal(st.onlineRevenue, 320 + 210 + 520);
  assert.equal(st.cancelled14, 1);
  const top = R.topMovies(s, 2);
  assert.equal(top[0].movie.title, 'Highland Signal');
  assert.equal(top[0].tickets, 7);
  const days = R.revenueByDay(s, 2, NOW);
  assert.equal(days.length, 2);
  assert.equal(days[0].revenue, 670, 'yesterday');
  assert.equal(days[1].revenue, 620 + 210, 'today');
  const us = R.userStats(s, 1, NOW);
  assert.deepEqual(us, { total: 4, upcoming: 2, past: 1, cancelled: 1, tickets: 5, spent: 1050 });
});

test('schedule by day: upcoming only, genre and search filters', () => {
  const s = state();
  const day = R.startOfDay(NOW);
  const all = R.showsOnDay(s, day, { now: NOW });
  assert.deepEqual(all.map(g => g.movie.title), ['Highland Signal', 'Little Comet']);
  assert.equal(all.find(g => g.movie.id === 2).shows.length, 2);
  assert.deepEqual(R.showsOnDay(s, day, { now: NOW, genre: 'Animation' }).map(g => g.movie.id), [2]);
  assert.deepEqual(R.showsOnDay(s, day, { now: NOW, q: 'signal' }).map(g => g.movie.id), [1]);
  assert.equal(R.showsOnDay(s, day, { now: at(19) }).length, 0, 'past shows are hidden');
  assert.equal(R.nextDays(NOW, 7).length, 7);
});

test('sign-in and sign-up validation', () => {
  const s = state();
  assert.ok(R.validateSignIn(s, { email: 'LIYA@cinema.example', password: 'sample1234' }).ok);
  assert.equal(R.validateSignIn(s, { email: 'liya@cinema.example', password: 'nope' }).error, 'Wrong email or password.');
  assert.equal(R.validateSignIn(s, { email: 'nobody@cinema.example', password: 'sample1234' }).field, 'password');
  assert.equal(R.validateSignIn(s, { email: 'bad', password: 'x' }).field, 'email');
  assert.match(R.validateSignIn(s, { email: 'old@cinema.example', password: 'sample1234' }).error, /deactivated/);

  const good = { name: 'Sara Example', email: 'sara@cinema.example', password: 'longenough', terms: true };
  const r = R.validateSignUp(s, good);
  assert.ok(r.ok);
  assert.equal(R.newUser(r.value, NOW).role, 'USER');
  const bad = R.validateSignUp(s, { name: 'S', email: 'liya@cinema.example', password: 'short', terms: false });
  assert.deepEqual(Object.keys(bad.errors).sort(), ['email', 'name', 'password', 'terms']);
  assert.match(bad.errors.email, /already exists/);
});

test('profile, password and admin user rules', () => {
  const s = state();
  assert.match(R.validateProfile(s, 1, { name: 'Liya', email: 'admin@cinema.example' }).errors.email, /Another account/);
  assert.ok(R.validateProfile(s, 1, { name: 'Liya E', email: 'liya@cinema.example' }).ok);
  const u = s.users[0];
  assert.equal(R.validatePasswordChange(u, { current: 'x', next: 'newpassword', confirm: 'newpassword' }).field, 'current');
  assert.equal(R.validatePasswordChange(u, { current: 'sample1234', next: 'short', confirm: 'short' }).field, 'next');
  assert.equal(R.validatePasswordChange(u, { current: 'sample1234', next: 'newpassword', confirm: 'other' }).field, 'confirm');
  assert.ok(R.validatePasswordChange(u, { current: 'sample1234', next: 'newpassword', confirm: 'newpassword' }).ok);

  assert.match(R.validateRoleChange(s, 2, 2, 'USER').error, /your own/);
  assert.ok(R.validateRoleChange(s, 2, 1, 'ADMIN').ok);
  assert.match(R.validateActiveChange(s, 2, 2, false).error, /your own/);
  s.users.push({ id: 4, name: 'Second Admin', email: 'b@cinema.example', password: 'x', role: 'ADMIN', active: true });
  assert.ok(R.validateRoleChange(s, 4, 2, 'USER').ok, 'another admin remains');
  s.users[3].active = false;
  assert.match(R.validateRoleChange(s, 4, 2, 'USER').error, /at least one active administrator/);
  assert.match(R.validateActiveChange(s, 4, 2, false).error, /at least one active administrator/);
});

test('sample data is consistent', () => {
  const now = Date.now();
  const s = seed(now);
  assert.equal(s.users.length, 15);
  assert.equal(s.movies.length, 10);
  assert.equal(s.halls.length, 3);
  assert.ok(s.bookings.length >= 100 && s.bookings.length <= 160, `bookings: ${s.bookings.length}`);
  assert.deepEqual(seed(now), s, 'deterministic');
  for (const sh of s.showtimes) {
    const hall = R.hallOf(s, sh.hallId);
    const sold = [...R.confirmedFor(s, sh.id).flatMap(b => b.seats), ...sh.boxOffice.seats];
    assert.equal(new Set(sold).size, sold.length, `no double-sold seats in show ${sh.id}`);
    assert.ok(sold.every(x => R.seatInfo(hall, x)), 'every sold seat exists');
    if (sh.status !== 'CANCELLED') assert.equal(R.findClash(s, { id: sh.id, hallId: sh.hallId, movieId: sh.movieId, start: sh.start }), null, `no clash for show ${sh.id}`);
  }
  for (const b of s.bookings) {
    assert.ok(b.seats.length >= 1 && b.seats.length <= R.MAX_SEATS);
    assert.equal(b.total, b.subtotal + b.fee);
    assert.ok(b.createdAt <= now);
  }
  const liya = R.userStats(s, 1, now);
  assert.ok(liya.upcoming >= 2 && liya.cancelled >= 1 && liya.past >= 3);
  assert.ok(s.showtimes.some(x => x.start < now - 13 * R.DAY) && s.showtimes.some(x => x.start > now + 5 * R.DAY));
  assert.equal(s.__ids.booking, Math.max(...s.bookings.map(b => b.id)) + 1);
});
