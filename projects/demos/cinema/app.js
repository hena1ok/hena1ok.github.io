// Cinema Booking System — in-browser recreation of the PHP + MySQL web app.
// User area: home, movie schedule with search and category filter, seat selection, receipt, profile.
// Admin area: overview stats and management of movies, schedules, halls and seats, and users.
(() => {
  'use strict';
  const { h, clear, store, toast, modal, confirmBox, field, input, select, values, table, initials, chrome, onReset } = Demo;
  const root = document.getElementById('app');
  const APP = 'Millennium Cinema';
  const CATS = ['Adventure', 'Comedy', 'Sci-fi', 'Thriller', 'Action', 'American', 'Ethiopian', 'Others'];
  const usd = n => '$' + Number(n).toFixed(2);

  // Seats per hall, laid out like the original booking page: left and right blocks of 5 columns,
  // a middle block of 6 columns (hall 1 has none) and a VIP block of 10 columns.
  function seatsFor(hall, startId) {
    const out = []; let id = startId;
    const addBlock = (side, n, price) => { for (let i = 0; i < n; i++) out.push({ Id: id++, Hall: hall, Side: side, Price: price }); };
    addBlock('L', 20, 4); if (hall !== 1) addBlock('M', 24, 5); addBlock('R', 20, 4); addBlock('VIP', 10, 8);
    return out;
  }
  const d = new Date(); const ymd = off => { const x = new Date(d); x.setDate(x.getDate() + off); return x.toISOString().slice(0, 10); };
  const seed = () => {
    const seats = [...seatsFor(1, 1)]; seats.push(...seatsFor(2, seats.length + 1));
    return {
      nextUser: 4,
      users: [
        { id: 1, firstName: 'Liya', lastName: 'Sample', email: 'liya@cinema.demo', password: 'viewer123', role: 'user' },
        { id: 2, firstName: 'Admin', lastName: 'Demo', email: 'admin@cinema.demo', password: 'admin123', role: 'admin' },
        { id: 3, firstName: 'Dawit', lastName: 'Example', email: 'dawit@cinema.demo', password: 'viewer123', role: 'user' }
      ],
      halls: [{ Id: 1, HallName: 'Hall 1', AmountOfSeats: 50 }, { Id: 2, HallName: 'Hall 2', AmountOfSeats: 74 }],
      seats,
      // Fictional films made up for this demo
      movies: [
        { Id: 1, Title: 'Highland Signal', Release_date: '2024-03-08', Category: 'Thriller,Ethiopian', Runtime: '01:52', Country: 'Ethiopia', Description: 'A radio operator in a mountain town picks up a broadcast that should not exist, and has one night to trace where it comes from before the storm cuts the line.' },
        { Id: 2, Title: 'Orbit of Ash', Release_date: '2023-11-17', Category: 'Sci-fi,American', Runtime: '02:08', Country: 'USA', Description: 'The crew of a mining station must decide who boards the last shuttle home when the station starts falling out of orbit.' },
        { Id: 3, Title: 'Coffee & Kin', Release_date: '2024-01-26', Category: 'Comedy,Ethiopian', Runtime: '01:38', Country: 'Ethiopia', Description: 'Three cousins inherit their grandmother’s café and discover they cannot agree on anything, least of all the recipe.' },
        { Id: 4, Title: 'The Last Caravan', Release_date: '2023-08-04', Category: 'Adventure', Runtime: '02:15', Country: 'Kenya', Description: 'A salt trader and a runaway apprentice cross the desert with a caravan that everyone says will never arrive.' },
        { Id: 5, Title: 'Night Shift Protocol', Release_date: '2024-05-10', Category: 'Action,American', Runtime: '01:47', Country: 'USA', Description: 'A hospital security guard is the only one awake when a quiet night turns into a siege.' }
      ],
      schedules: [
        { Id: 1, Movie: 1, Date: ymd(1), Time: '18:30', Hall: 2 }, { Id: 2, Movie: 1, Date: ymd(2), Time: '21:00', Hall: 1 },
        { Id: 3, Movie: 2, Date: ymd(1), Time: '15:00', Hall: 1 }, { Id: 4, Movie: 2, Date: ymd(3), Time: '20:15', Hall: 2 },
        { Id: 5, Movie: 3, Date: ymd(1), Time: '12:30', Hall: 2 }, { Id: 6, Movie: 4, Date: ymd(2), Time: '16:45', Hall: 2 },
        { Id: 7, Movie: 5, Date: ymd(2), Time: '19:00', Hall: 1 }, { Id: 8, Movie: 5, Date: ymd(4), Time: '22:00', Hall: 2 }
      ],
      bookings: [
        ...[55, 56, 57, 58, 80, 81].map((s, i) => ({ id: i + 1, user_id: 3, schedule_id: 1, seat_number: s, booking_date: ymd(0) + ' 10:12:00' })),
        ...[1, 2].map((s, i) => ({ id: i + 7, user_id: 1, schedule_id: 3, seat_number: s, booking_date: ymd(0) + ' 11:40:00' }))
      ],
      nextBooking: 9
    };
  };
  const db = store('cinema', seed);
  const D = () => db.data;
  const movie = id => D().movies.find(m => m.Id === +id);

  let me = null, tab = 'home', pending = null; // pending: { movieId } when "Book Ticket" is pressed while signed out
  const booking = { movieId: null, scheduleId: null, sel: [] };

  function render() {
    if (!me) return renderAuth();
    const user = [{ id: 'home', label: 'Home' }, { id: 'schedule', label: 'Schedule' }, { id: 'book', label: 'Book' }, { id: 'profile', label: 'My Profile' }];
    const admin = [{ id: 'a-home', label: 'Dashboard' }, { id: 'a-movies', label: 'Movies' }, { id: 'a-schedules', label: 'Schedules' }, { id: 'a-halls', label: 'Halls & seats' }, { id: 'a-users', label: 'Users' }];
    const body = chrome({ root, appName: APP, mark: 'MC', user: `${me.firstName} ${me.lastName}`, role: me.role === 'admin' ? 'Admin' : 'User',
      tabs: me.role === 'admin' ? admin : user, current: tab, onTab: go,
      onSignOut: () => { me = null; tab = 'home'; renderAuth('login'); } });
    ({ home: uHome, schedule: uSchedule, book: uBook, profile: uProfile, receipt: uReceipt,
      'a-home': aHome, 'a-movies': aMovies, 'a-schedules': aSchedules, 'a-halls': aHalls, 'a-users': aUsers })[tab](body);
  }
  function go(t) { tab = t; render(); document.getElementById('app-body')?.focus(); }

  // ---------- Auth (login, sign up, welcome redirect) ----------
  const EMAIL_RE = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,6}$/;
  function signIn(u) {
    me = u;
    if (u.role === 'admin') { tab = 'a-home'; }
    else if (pending) { booking.movieId = pending.movieId; booking.scheduleId = null; booking.sel = []; pending = null; tab = 'book'; }
    else tab = 'home';
    render();
    toast(`Welcome, ${u.firstName} ${u.lastName}! Enjoy your time at ${APP}.`, 'ok');
  }
  function renderAuth(mode = 'login', msg) {
    clear(root);
    const err = h('p', { class: 'form-err', role: 'alert', hidden: !msg }, msg || '');
    let form;
    if (mode === 'login') {
      form = h('form', { class: 'form', novalidate: true },
        field('Email', input('email', { type: 'email', autocomplete: 'username', required: true })),
        field('Password', input('password', { type: 'password', autocomplete: 'current-password', required: true })),
        err, h('button', { class: 'btn acc', type: 'submit' }, 'Login'),
        h('p', { class: 'sub-h' }, 'Don’t have an account? ', h('button', { type: 'button', class: 'linkbtn', onclick: () => renderAuth('signup') }, 'Sign Up')));
      form.addEventListener('submit', e => {
        e.preventDefault(); const v = values(form);
        if (!EMAIL_RE.test(v.email.trim())) return show('Please enter a valid email address.');
        if (v.password.length < 6) return show('Password must be at least 6 characters long.');
        const u = D().users.find(x => x.email.toLowerCase() === v.email.trim().toLowerCase() && x.password === v.password);
        if (!u) return show('Invalid email or password.');
        signIn(u);
      });
    } else {
      form = h('form', { class: 'form', novalidate: true },
        h('div', { class: 'grid2' }, field('First Name', input('firstName', { required: true })), field('Last Name', input('lastName', { required: true }))),
        field('Email', input('email', { type: 'email', required: true, autocomplete: 'email' })),
        h('div', { class: 'grid2' }, field('Password', input('password', { type: 'password', required: true, autocomplete: 'new-password' })),
          field('Confirm Password', input('confirm', { type: 'password', required: true, autocomplete: 'new-password' }))),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'terms' }), 'I agree to the terms and conditions!'),
        err, h('button', { class: 'btn acc', type: 'submit' }, 'Sign Up'),
        h('p', { class: 'sub-h' }, 'Already have an account? ', h('button', { type: 'button', class: 'linkbtn', onclick: () => renderAuth('login') }, 'Sign In')));
      form.addEventListener('submit', e => {
        e.preventDefault(); const v = values(form);
        const bad = validatePerson(v, true) || (!v.terms ? 'You must agree to the terms and conditions.' : null);
        if (bad) return show(bad);
        D().users.push({ id: D().nextUser++, firstName: v.firstName.trim(), lastName: v.lastName.trim(), email: v.email.trim(), password: v.password, role: 'user' });
        db.save(); renderAuth('login'); toast('Account created. Log in with your email and password.', 'ok');
      });
    }
    function show(m) { err.textContent = m; err.hidden = false; }
    const accts = [1, 2].map(id => D().users.find(u => u.id === id)).filter(Boolean).map(u =>
      h('button', { type: 'button', class: 'acct', onclick: () => signIn(u) },
        h('span', { class: 'av', 'aria-hidden': 'true' }, initials(u.firstName + ' ' + u.lastName)),
        h('b', null, (u.role === 'admin' ? 'Admin: ' : 'Moviegoer: ') + u.firstName + ' ' + u.lastName),
        h('small', null, `${u.email} / ${u.password}`), h('span', { class: 'go' }, 'Sign in →')));
    root.append(
      h('div', { class: 'app-bar' }, h('div', { class: 'app-name' }, h('i', { 'aria-hidden': 'true' }, 'MC'), APP),
        h('button', { class: 'btn xs', type: 'button', onclick: () => { me = null; guest(); } }, 'Browse as guest')),
      h('div', { class: 'app-body' }, h('div', { class: 'signin' },
        h('div', { class: 'panel2' }, h('h2', null, mode === 'login' ? 'Login' : 'Sign Up'),
          pending ? h('p', { class: 'form-ok' }, 'Please login to book tickets!') : null, form),
        h('div', null, h('h2', null, 'Demo accounts'),
          h('p', { class: 'sub-h' }, 'Moviegoers browse the schedule, pick seats and get a receipt. Admins manage movies, schedules, halls, seats and users.'),
          h('div', { class: 'accounts' }, accts)))));
  }
  function validatePerson(v, isNew, id) {
    if (!v.firstName || !v.firstName.trim()) return 'First name is required.';
    if (!v.lastName || !v.lastName.trim()) return 'Last name is required.';
    if (!EMAIL_RE.test((v.email || '').trim())) return 'Please enter a valid email address.';
    if (D().users.some(u => u.id !== id && u.email.toLowerCase() === v.email.trim().toLowerCase())) return 'An account with that email already exists.';
    if ((isNew || v.password) && (v.password || '').length < 6) return 'Password must be at least 6 characters long.';
    if ((isNew || v.password) && v.password !== v.confirm) return 'Passwords do not match.';
    return null;
  }

  // Guest view: the public pages without an account
  function guest() {
    const body = chrome({ root, appName: APP, mark: 'MC', tabs: [{ id: 'home', label: 'Home' }, { id: 'schedule', label: 'Schedule' }], current: tab === 'schedule' ? 'schedule' : 'home',
      onTab: t => { tab = t; guest(); }, extra: h('button', { class: 'btn xs acc', type: 'button', onclick: () => renderAuth('login') }, 'Log In') });
    (tab === 'schedule' ? uSchedule : uHome)(body);
  }

  // ---------- User area ----------
  const poster = (m, cls = 'poster') => {
    const hh = [...m.Title].reduce((a, c) => (a * 29 + c.charCodeAt(0)) % 360, 11);
    return h('div', { class: cls, style: `background:linear-gradient(160deg,hsl(${hh} 60% 34%),hsl(${(hh + 50) % 360} 70% 14%))`, 'aria-hidden': 'true' }, h('span', null, m.Title));
  };
  function uHome(body) {
    body.append(
      h('div', { class: 'hero-band' }, h('h2', null, 'Experience the Magic of Movies'),
        h('p', null, 'Pick a film, choose a showtime and your seats, and you are done.'),
        h('button', { class: 'btn sm acc', type: 'button', onclick: () => me ? go('schedule') : (tab = 'schedule', guest()) }, 'Book Now')),
      h('h2', { class: 'sec-h' }, 'Now Showing'),
      D().movies.length ? h('div', { class: 'tiles' }, D().movies.map(m => {
        const p = h('p', null, m.Description.length > 50 ? m.Description.slice(0, 50) + '… ' : m.Description);
        let open = false;
        const more = h('button', { type: 'button', class: 'linkbtn', 'aria-expanded': 'false' }, 'Read More');
        more.addEventListener('click', () => { open = !open; p.firstChild.textContent = open ? m.Description + ' ' : m.Description.slice(0, 50) + '… '; more.textContent = open ? 'Read Less' : 'Read More'; more.setAttribute('aria-expanded', String(open)); });
        if (m.Description.length > 50) p.append(more);
        return h('div', { class: 'tile' }, poster(m), h('h3', null, m.Title), p);
      })) : h('div', { class: 'empty' }, 'No movies found'));
  }
  const filt = { q: '', cats: new Set() };
  function uSchedule(body) {
    const q = h('input', { type: 'search', class: 'inp', id: 'c-q', placeholder: 'Search...', value: filt.q });
    const grid = h('div', { class: 'tiles' });
    const paint = () => {
      clear(grid);
      const t = filt.q.trim().toLowerCase();
      const list = D().movies.filter(m => {
        const cats = m.Category.split(',').map(s => s.trim());
        const catOk = !filt.cats.size || cats.some(c => filt.cats.has(c));
        return catOk && (!t || m.Title.toLowerCase().includes(t) || m.Country.toLowerCase().includes(t));
      });
      if (!list.length) grid.append(h('div', { class: 'empty' }, 'No movies match.'));
      list.forEach(m => {
        const next = D().schedules.filter(s => s.Movie === m.Id).sort((a, b) => (a.Date + a.Time).localeCompare(b.Date + b.Time))[0];
        grid.append(h('div', { class: 'tile' }, poster(m), h('h3', null, m.Title),
          h('p', null, `${m.Release_date} · ${m.Runtime.replace(':', 'h ')}m · ${m.Country}`),
          h('p', null, m.Category.split(',').map(c => h('span', { class: 'chip' }, c.trim())).reduce((a, c) => (a.push(c, ' '), a), [])),
          h('div', { class: 't-foot' }, h('small', { class: 'muted' }, next ? `Next: ${next.Date} ${next.Time}` : 'No showtimes'),
            h('button', { class: 'btn xs acc', type: 'button', onclick: () => bookTicket(m) }, 'Book Ticket'))));
      });
    };
    q.addEventListener('input', () => { filt.q = q.value; paint(); });
    body.append(h('div', { class: 'sched' },
      h('aside', { class: 'side' }, h('div', { class: 'field' }, h('label', { for: 'c-q' }, 'Search title or country'), q),
        h('fieldset', { class: 'cats' }, h('legend', null, 'Categories'), CATS.map(c => {
          const cb = h('input', { type: 'checkbox', checked: filt.cats.has(c) });
          cb.addEventListener('change', () => { cb.checked ? filt.cats.add(c) : filt.cats.delete(c); paint(); });
          return h('label', { class: 'check' }, cb, c);
        }))),
      h('div', null, h('h2', { class: 'sec-h first' }, 'Movies'), grid)));
    paint();
  }
  function bookTicket(m) {
    if (!me) { pending = { movieId: m.Id }; renderAuth('login'); return; }
    booking.movieId = m.Id; booking.scheduleId = null; booking.sel = []; go('book');
  }
  const taken = sid => new Set(D().bookings.filter(b => b.schedule_id === sid).map(b => b.seat_number));
  function uBook(body) {
    const m = movie(booking.movieId);
    if (!m) { body.append(h('div', { class: 'empty' }, 'Choose a movie on the Schedule page first. ', h('button', { class: 'linkbtn', type: 'button', onclick: () => go('schedule') }, 'Go to Schedule'))); return; }
    const scheds = D().schedules.filter(s => s.Movie === m.Id).sort((a, b) => (a.Date + a.Time).localeCompare(b.Date + b.Time));
    const s = D().schedules.find(x => x.Id === booking.scheduleId);
    const info = h('div', { class: 'b-info' }, poster(m, 'poster tall'),
      h('dl', { class: 'kv' }, h('dt', null, 'Title:'), h('dd', null, m.Title), h('dt', null, 'Release date:'), h('dd', null, m.Release_date), h('dt', null, 'Genre:'), h('dd', null, m.Category.replace(/,/g, ', '))));
    const schedTbl = scheds.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
      h('caption', { class: 'sr-only' }, 'Showtimes'),
      h('thead', null, h('tr', null, ['Date', 'Time', 'Hall', ''].map(x => h('th', { scope: 'col' }, x)))),
      h('tbody', null, scheds.map(x => h('tr', { class: x.Id === booking.scheduleId ? 'on' : null },
        h('td', null, x.Date), h('td', null, x.Time), h('td', null, 'Hall ' + x.Hall),
        h('td', { class: 'acts' }, h('button', { type: 'button', class: 'btn xs' + (x.Id === booking.scheduleId ? ' acc' : ''), 'aria-pressed': String(x.Id === booking.scheduleId),
          onclick: () => { booking.scheduleId = x.Id; booking.sel = []; go('book'); } }, x.Id === booking.scheduleId ? 'Selected' : 'Select'))))))) : h('div', { class: 'empty' }, 'No showtimes for this movie yet.');
    let seatArea;
    if (!s) seatArea = h('div', { class: 'empty' }, 'Select a showtime to see the seats.');
    else {
      const busy = taken(s.Id);
      const seats = D().seats.filter(x => x.Hall === s.Hall);
      const total = () => booking.sel.reduce((a, id) => a + D().seats.find(x => x.Id === id).Price, 0);
      const summary = h('p', { class: 'sel-sum', role: 'status' });
      const pay = h('button', { class: 'btn acc', type: 'button' }, 'Pay');
      const upd = () => { summary.textContent = booking.sel.length ? `${booking.sel.length} seat${booking.sel.length > 1 ? 's' : ''} selected: ${booking.sel.join(', ')} · Total ${usd(total())}` : 'No seats selected.'; pay.disabled = !booking.sel.length; };
      const block = (side, cols, label) => {
        const list = seats.filter(x => side === 'VIP' ? !['L', 'M', 'R'].includes(x.Side) : x.Side === side);
        if (!list.length) return null;
        return h('div', { class: 'block', style: `--cols:${cols}`, role: 'group', 'aria-label': label }, list.map(x => {
          const isTaken = busy.has(x.Id), on = booking.sel.includes(x.Id);
          const b = h('button', { type: 'button', class: 'seat' + (side === 'VIP' ? ' vip' : '') + (isTaken ? ' taken' : on ? ' sel' : ''), disabled: isTaken,
            'aria-pressed': isTaken ? null : String(on), 'aria-label': `Seat ${x.Id}, ${label}, ${usd(x.Price)}${isTaken ? ', reserved' : ''}`, title: `Seat ${x.Id} · ${usd(x.Price)}` }, String(x.Id));
          b.addEventListener('click', () => {
            const i = booking.sel.indexOf(x.Id);
            if (i >= 0) booking.sel.splice(i, 1); else booking.sel.push(x.Id);
            b.classList.toggle('sel'); b.setAttribute('aria-pressed', String(i < 0)); upd();
          });
          return b;
        }));
      };
      pay.addEventListener('click', () => {
        if (!booking.sel.length) return;
        const busyNow = taken(s.Id);
        if (booking.sel.some(id => busyNow.has(id))) { toast('One of those seats was just reserved. Pick again.', 'bad'); booking.sel = []; return go('book'); }
        const stamp = new Date(); const when = `${stamp.toISOString().slice(0, 10)} ${stamp.toTimeString().slice(0, 8)}`;
        booking.sel.forEach(id => D().bookings.push({ id: D().nextBooking++, user_id: me.id, schedule_id: s.Id, seat_number: id, booking_date: when }));
        db.save();
        lastReceipt = { seats: booking.sel.slice().sort((a, b) => a - b), total: total(), movie: m.Title, sched: s, when };
        booking.sel = []; go('receipt');
      });
      seatArea = h('div', null,
        h('div', { class: 'screen', 'aria-hidden': 'true' }, 'SCREEN'),
        h('div', { class: 'seatmap' }, h('div', { class: 'normal' }, block('L', 5, 'left block'), block('M', 6, 'middle block'), block('R', 5, 'right block')), block('VIP', 10, 'VIP block')),
        h('ul', { class: 'legend2', 'aria-label': 'Seat legend' }, h('li', null, h('i', { class: 'seat' }), 'Available'), h('li', null, h('i', { class: 'seat sel' }), 'Selected'),
          h('li', null, h('i', { class: 'seat taken' }), 'Reserved'), h('li', null, h('i', { class: 'seat vip' }), 'VIP')),
        summary, h('div', { class: 'btn-row' }, pay, h('button', { class: 'btn', type: 'button', onclick: () => { booking.sel = []; go('schedule'); } }, 'Exit')));
      upd();
    }
    body.append(h('div', { class: 'booking' }, info, h('div', null, h('h2', null, 'Book'), h('p', { class: 'sub-h' }, 'Pick a showtime, then click seats to select or deselect them.'), schedTbl, h('div', { class: 'seat-wrap' }, seatArea))));
  }
  let lastReceipt = null;
  function uReceipt(body) {
    const r = lastReceipt;
    if (!r) return go('home');
    body.append(h('div', { class: 'receipt' }, h('h3', null, 'Receipt'), h('p', { class: 'c' }, APP),
      h('hr'), h('p', { class: 'form-ok', style: 'font-family:var(--sans)' }, 'Booking successful! Your seats are reserved.'),
      h('div', { class: 'ln' }, h('span', null, 'Movie'), h('span', null, r.movie)),
      h('div', { class: 'ln' }, h('span', null, 'Showtime'), h('span', null, `${r.sched.Date} ${r.sched.Time}`)),
      h('div', { class: 'ln' }, h('span', null, 'Hall'), h('span', null, 'Hall ' + r.sched.Hall)),
      h('div', { class: 'ln' }, h('span', null, 'Selected Seats'), h('span', null, r.seats.join(', '))),
      h('div', { class: 'ln' }, h('span', null, 'Booked'), h('span', null, r.when)),
      h('hr'), h('div', { class: 'ln tot' }, h('span', null, 'Total Amount'), h('span', null, usd(r.total)))),
      h('div', { class: 'btn-row', style: 'margin-top:16px' }, h('button', { class: 'btn sm acc', type: 'button', onclick: () => go('schedule') }, 'Book another'), h('button', { class: 'btn sm', type: 'button', onclick: () => go('home') }, 'Home')));
  }
  function uProfile(body) {
    const form = h('form', { class: 'form', novalidate: true },
      h('div', { class: 'grid2' }, field('First Name', input('firstName', { value: me.firstName, required: true })), field('Last Name', input('lastName', { value: me.lastName }))),
      field('Email', input('email', { type: 'email', value: me.email })),
      h('div', { class: 'grid2' }, field('Password', input('password', { type: 'password', autocomplete: 'new-password' }), 'Leave blank to keep your password.'),
        field('Confirm Password', input('confirm', { type: 'password', autocomplete: 'new-password' }))),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn acc', type: 'submit' }, 'Confirm Changes'),
        h('button', { class: 'btn danger', type: 'button', onclick: delProfile }, 'Delete Profile')));
    form.addEventListener('submit', e => {
      e.preventDefault(); const v = values(form);
      const bad = validatePerson(v, false, me.id); if (bad) return toast(bad, 'bad');
      Object.assign(me, { firstName: v.firstName.trim(), lastName: v.lastName.trim(), email: v.email.trim() });
      if (v.password) me.password = v.password;
      db.save(); toast('Profile updated.', 'ok'); render();
    });
    body.append(h('div', { class: 'panels' }, h('div', { class: 'panel2 prof' }, h('span', { class: 'av big', 'aria-hidden': 'true' }, initials(me.firstName + ' ' + me.lastName)), h('h2', null, `${me.firstName} ${me.lastName}`), h('p', { class: 'muted' }, me.email)),
      h('div', { class: 'panel2' }, h('h2', null, 'My Profile'), h('p', { class: 'sub-h' }, 'Update your details.'), form)));
  }
  async function delProfile() {
    if (!await confirmBox('Delete profile?', 'This deletes your bookings and your account, then signs you out.', 'Delete Profile', true)) return;
    D().bookings = D().bookings.filter(b => b.user_id !== me.id); D().users = D().users.filter(u => u.id !== me.id);
    db.save(); me = null; tab = 'home'; renderAuth('login'); toast('Profile deleted.', 'ok');
  }

  // ---------- Admin area ----------
  const seatPrice = id => (D().seats.find(s => s.Id === id) || { Price: 0 }).Price;
  function aHome(body) {
    const revenue = D().bookings.reduce((a, b) => a + seatPrice(b.seat_number), 0);
    const stats = [['Total Movies', D().movies.length], ['Total Screens', D().halls.length], ['Total Schedules', D().schedules.length], ['Tickets Sold', D().bookings.length], ['Registered Users', D().users.length], ['Revenue', usd(revenue)]];
    const occ = D().schedules.map(s => {
      const cap = D().seats.filter(x => x.Hall === s.Hall).length;
      const sold = D().bookings.filter(b => b.schedule_id === s.Id).length;
      return { s, sold, cap, pct: cap ? Math.round(sold / cap * 100) : 0 };
    }).sort((a, b) => (a.s.Date + a.s.Time).localeCompare(b.s.Date + b.s.Time));
    body.append(h('h2', null, `Welcome, ${me.firstName}!`), h('p', { class: 'sub-h' }, 'Manage your cinema bookings efficiently and effectively'),
      h('dl', { class: 'stats' }, stats.map(([k, v]) => h('div', { class: 'stat' }, h('dt', null, k), h('dd', null, String(v))))),
      h('h3', null, 'Upcoming schedules'),
      table([
        { label: 'Movie', get: o => (movie(o.s.Movie) || { Title: '(deleted movie)' }).Title },
        { label: 'Screen', get: o => 'Hall ' + o.s.Hall },
        { label: 'When', get: o => `${o.s.Date} ${o.s.Time}` },
        { label: 'Tickets sold', cls: 'num', get: o => `${o.sold} / ${o.cap}` },
        { label: 'Occupancy', get: o => h('span', { class: 'chip ' + (o.pct < 15 ? 'warn' : 'ok') }, o.pct + '%') }
      ], occ, { caption: 'Upcoming schedules' }));
  }
  function crud({ body, title, sub, rows, cols, search, onAdd, addLabel }) {
    let q = '';
    const box = h('div');
    const s = h('input', { type: 'search', class: 'inp', id: 'a-q', placeholder: search });
    const paint = () => { clear(box); const t = q.trim().toLowerCase(); box.append(table(cols, rows().filter(r => !t || cols.some(c => c.text && String(c.text(r)).toLowerCase().includes(t))), { empty: 'No data available', caption: title })); };
    s.addEventListener('input', () => { q = s.value; paint(); });
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, title), h('p', { class: 'sub-h' }, sub)), onAdd ? h('button', { class: 'btn sm acc', type: 'button', onclick: onAdd }, addLabel) : null),
      h('div', { class: 'toolbar' }, h('div', { class: 'field' }, h('label', { for: 'a-q' }, 'Search'), s)), box);
    paint();
  }
  const actions = (edit, del) => ({ label: 'Actions', cls: 'acts', get: r => [h('button', { class: 'btn xs', type: 'button', onclick: () => edit(r) }, 'Update'), h('button', { class: 'btn xs danger', type: 'button', onclick: () => del(r) }, 'Delete')] });

  function aMovies(body) {
    crud({ body, title: 'Movies', sub: 'Create, update and delete movies. Posters and trailers are not included in this demo.', search: 'Search by title...', addLabel: '+ Create Movie', onAdd: () => editMovie(null),
      rows: () => D().movies,
      cols: [
        { label: 'Id', cls: 'num', get: m => String(m.Id), text: m => m.Id }, { label: 'Title', get: m => m.Title, text: m => m.Title },
        { label: 'Release Date', get: m => m.Release_date, text: m => m.Release_date }, { label: 'Category', get: m => m.Category.replace(/,/g, ', '), text: m => m.Category },
        { label: 'Run Time', get: m => m.Runtime, text: m => m.Runtime }, { label: 'Country', get: m => m.Country, text: m => m.Country },
        actions(editMovie, async m => {
          const n = D().schedules.filter(s => s.Movie === m.Id).length;
          if (!await confirmBox('Delete movie?', `Delete “${m.Title}”?${n ? ` It still has ${n} schedule${n > 1 ? 's' : ''}.` : ''}`, 'Delete', true)) return;
          D().movies = D().movies.filter(x => x.Id !== m.Id); db.save(); toast('Movie deleted.', 'ok'); render();
        })] });
  }
  async function editMovie(m) {
    const cats = m ? m.Category.split(',').map(s => s.trim()) : [];
    const body = h('div', { class: 'form' },
      h('div', { class: 'grid2' }, field('ID', input('Id', { type: 'number', min: 1, value: m ? m.Id : Math.max(0, ...D().movies.map(x => x.Id)) + 1, required: true, readonly: !!m })), field('Title', input('Title', { value: m ? m.Title : '', required: true }))),
      h('div', { class: 'grid3' }, field('Release Date', input('Release_date', { type: 'date', value: m ? m.Release_date : '', required: true })), field('Run Time', input('Runtime', { type: 'time', value: m ? m.Runtime : '', required: true })), field('Country', input('Country', { value: m ? m.Country : '', required: true }))),
      h('fieldset', { class: 'cats inline' }, h('legend', null, 'Category'), CATS.map(c => h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'cat', value: c, checked: cats.includes(c) }), c))),
      field('Description', h('textarea', { name: 'Description' }, m ? m.Description : '')));
    const r = await modal({ title: m ? 'Update Movie' : 'Create Movie', body, actions: [{ label: 'Cancel', value: null }, { label: m ? 'Update' : 'Create Movie', value: 'ok', cls: 'acc', submit: true }],
      validate: f => {
        const v = values(f); const c = new FormData(f).getAll('cat');
        if (!v.Id || !v.Title.trim() || !v.Release_date || !v.Runtime || !v.Country.trim()) return 'All fields are required.';
        if (!c.length) return 'Pick at least one category.';
        if (!m && D().movies.some(x => x.Id === +v.Id)) return 'A movie with that ID already exists.';
        return null;
      } });
    if (!r) return;
    const v = values(r.form); const c = new FormData(r.form).getAll('cat');
    const rec = { Title: v.Title.trim(), Release_date: v.Release_date, Runtime: v.Runtime, Country: v.Country.trim(), Category: c.join(','), Description: (v.Description || '').trim() || 'No description yet.' };
    if (m) Object.assign(m, rec); else D().movies.push({ Id: +v.Id, ...rec });
    db.save(); toast(m ? 'Movie updated.' : 'Movie created.', 'ok'); render();
  }
  function aSchedules(body) {
    crud({ body, title: 'Schedules', sub: 'Showtimes: which movie plays in which hall, and when.', search: 'Search by any parameter...', addLabel: '+ Create Schedule', onAdd: () => editSched(null),
      rows: () => D().schedules.slice().sort((a, b) => a.Id - b.Id),
      cols: [
        { label: 'Id', cls: 'num', get: s => String(s.Id), text: s => s.Id }, { label: 'MovieID', get: s => `${s.Movie} · ${(movie(s.Movie) || { Title: '?' }).Title}`, text: s => s.Movie + ' ' + (movie(s.Movie) || {}).Title },
        { label: 'Date', get: s => s.Date, text: s => s.Date }, { label: 'Time', get: s => s.Time, text: s => s.Time }, { label: 'Hall', get: s => String(s.Hall), text: s => s.Hall },
        actions(editSched, async s => {
          const n = D().bookings.filter(b => b.schedule_id === s.Id).length;
          if (!await confirmBox('Delete schedule?', `Delete schedule ${s.Id}?${n ? ` ${n} booked seat${n > 1 ? 's' : ''} will be released.` : ''}`, 'Delete', true)) return;
          D().schedules = D().schedules.filter(x => x.Id !== s.Id); D().bookings = D().bookings.filter(b => b.schedule_id !== s.Id); db.save(); toast('Schedule deleted.', 'ok'); render();
        })] });
  }
  async function editSched(s) {
    const body = h('div', { class: 'form' },
      h('div', { class: 'grid2' }, field('Id', input('Id', { type: 'number', min: 1, value: s ? s.Id : Math.max(0, ...D().schedules.map(x => x.Id)) + 1, readonly: !!s })),
        field('Movie', select('Movie', D().movies.map(m => [m.Id, `${m.Id} · ${m.Title}`]), s ? s.Movie : ''))),
      h('div', { class: 'grid3' }, field('Date', input('Date', { type: 'date', value: s ? s.Date : '' })), field('Time', input('Time', { type: 'time', value: s ? s.Time : '' })),
        field('Hall', select('Hall', D().halls.map(x => [x.Id, x.HallName]), s ? s.Hall : 1))));
    const r = await modal({ title: s ? 'Update Schedule' : 'Create Schedule', body, actions: [{ label: 'Cancel', value: null }, { label: 'Upload', value: 'ok', cls: 'acc', submit: true }],
      validate: f => { const v = values(f); if (!v.Id || !v.Movie || !v.Date || !v.Time || !v.Hall) return 'Fill in every field.'; if (!s && D().schedules.some(x => x.Id === +v.Id)) return 'A schedule with that Id already exists.'; return null; } });
    if (!r) return;
    const v = values(r.form);
    const rec = { Movie: +v.Movie, Date: v.Date, Time: v.Time, Hall: +v.Hall };
    if (s) { if (s.Hall !== rec.Hall) D().bookings = D().bookings.filter(b => b.schedule_id !== s.Id); Object.assign(s, rec); } else D().schedules.push({ Id: +v.Id, ...rec });
    db.save(); toast(s ? 'Record updated successfully!' : 'Schedule created.', 'ok'); render();
  }
  function aHalls(body) {
    const sides = { L: 'Left', M: 'Middle', R: 'Right', VIP: 'VIP' };
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Halls & seats'), h('p', { class: 'sub-h' }, 'Each hall’s seats by block, with the ticket price for each seat.')),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn sm', type: 'button', onclick: addHall }, '+ Create Hall'), h('button', { class: 'btn sm acc', type: 'button', onclick: addSeat }, '+ Create Seat'))),
      table([
        { label: 'Id', cls: 'num', get: x => String(x.Id) }, { label: 'name', get: x => x.HallName },
        { label: 'Seats', cls: 'num', get: x => String(D().seats.filter(s => s.Hall === x.Id).length) },
        { label: 'Blocks', get: x => Object.keys(sides).map(k => { const n = D().seats.filter(s => s.Hall === x.Id && (k === 'VIP' ? !['L', 'M', 'R'].includes(s.Side) : s.Side === k)); return n.length ? `${sides[k]} ${n.length} × ${usd(n[0].Price)}` : null; }).filter(Boolean).join(' · ') || 'No seats yet' }
      ], D().halls, { caption: 'Halls', empty: 'Empty' }));
  }
  async function addHall() {
    const r = await modal({ title: 'Create Hall', body: h('div', { class: 'form' }, field('HallName', input('HallName', { required: true })), field('Seats', input('Seats', { type: 'number', min: 1, required: true }), 'Planned capacity. Add the seats themselves with Create Seat.')),
      actions: [{ label: 'Cancel', value: null }, { label: 'Upload', value: 'ok', cls: 'acc', submit: true }], validate: f => { const v = values(f); return !v.HallName.trim() || !(+v.Seats > 0) ? 'Enter a hall name and a seat count.' : null; } });
    if (!r) return; const v = values(r.form);
    D().halls.push({ Id: Math.max(0, ...D().halls.map(x => x.Id)) + 1, HallName: v.HallName.trim(), AmountOfSeats: +v.Seats }); db.save(); toast('Hall created.', 'ok'); render();
  }
  async function addSeat() {
    const r = await modal({ title: 'Create Seat', body: h('div', { class: 'form' },
      h('div', { class: 'grid3' }, field('Hall', select('Hall', D().halls.map(x => [x.Id, x.HallName]), 1)), field('Block', select('Side', [['L', 'Left'], ['M', 'Middle'], ['R', 'Right'], ['VIP', 'VIP']], 'L')), field('Price ($)', input('Price', { type: 'number', min: 0, step: '0.5', value: 4 }))),
      field('How many', input('n', { type: 'number', min: 1, max: 30, value: 1 }))),
      actions: [{ label: 'Cancel', value: null }, { label: 'Upload', value: 'ok', cls: 'acc', submit: true }], validate: f => { const v = values(f); return !(+v.Price >= 0) || !(+v.n >= 1 && +v.n <= 30) ? 'Enter a price and between 1 and 30 seats.' : null; } });
    if (!r) return; const v = values(r.form);
    let id = Math.max(0, ...D().seats.map(s => s.Id)) + 1;
    for (let i = 0; i < +v.n; i++) D().seats.push({ Id: id++, Hall: +v.Hall, Side: v.Side, Price: +v.Price });
    db.save(); toast(`${v.n} seat${+v.n > 1 ? 's' : ''} created.`, 'ok'); render();
  }
  function aUsers(body) {
    crud({ body, title: 'Users', sub: 'Accounts and roles. Passwords are never shown.', search: 'Search users...', addLabel: '+ Create User', onAdd: () => editUser(null),
      rows: () => D().users,
      cols: [
        { label: 'Id', cls: 'num', get: u => String(u.id), text: u => u.id }, { label: 'First Name', get: u => u.firstName, text: u => u.firstName },
        { label: 'Last Name', get: u => u.lastName, text: u => u.lastName }, { label: 'Email', get: u => u.email, text: u => u.email },
        { label: 'Role', get: u => h('span', { class: 'chip' + (u.role === 'admin' ? ' info' : '') }, u.role === 'admin' ? 'Admin' : 'User'), text: u => u.role },
        actions(editUser, async u => {
          if (u.id === me.id) return toast('You cannot delete the account you are signed in with.', 'bad');
          if (!await confirmBox('Delete user?', `Delete ${u.firstName} ${u.lastName} and their bookings?`, 'Delete User', true)) return;
          D().bookings = D().bookings.filter(b => b.user_id !== u.id); D().users = D().users.filter(x => x.id !== u.id); db.save(); toast('User deleted.', 'ok'); render();
        })] });
  }
  async function editUser(u) {
    const body = h('div', { class: 'form' },
      h('div', { class: 'grid2' }, field('First Name', input('firstName', { value: u ? u.firstName : '' })), field('Last Name', input('lastName', { value: u ? u.lastName : '' }))),
      field('Email', input('email', { type: 'email', value: u ? u.email : '' })),
      h('div', { class: 'grid2' }, field('Password', input('password', { type: 'password', autocomplete: 'new-password' }), u ? 'Leave blank to keep the current password.' : null), field('Confirm Password', input('confirm', { type: 'password', autocomplete: 'new-password' }))),
      field('Role', select('role', [['user', 'User'], ['admin', 'Admin']], u ? u.role : 'user')));
    const r = await modal({ title: u ? 'Update User' : 'Create User', body, actions: [{ label: 'Cancel', value: null }, { label: u ? 'Update User' : 'Create User', value: 'ok', cls: 'acc', submit: true }],
      validate: f => validatePerson(values(f), !u, u ? u.id : null) });
    if (!r) return; const v = values(r.form);
    const rec = { firstName: v.firstName.trim(), lastName: v.lastName.trim(), email: v.email.trim(), role: v.role };
    if (v.password) rec.password = v.password;
    if (u) Object.assign(u, rec); else D().users.push({ id: D().nextUser++, ...rec });
    db.save(); toast(u ? 'User updated.' : 'User created.', 'ok');
    if (u && u.id === me.id && u.role !== 'admin') { tab = 'home'; }
    render();
  }

  onReset(() => { db.reset(); me = null; tab = 'home'; pending = null; Object.assign(booking, { movieId: null, scheduleId: null, sel: [] }); renderAuth('login'); });
  renderAuth('login');
})();
