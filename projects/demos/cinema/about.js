// Provenance for the "About this build" panel. This is the only place the UI explains what differs from the original.
export const about = {
  product: 'Millennium Cinema',
  live: 'https://cinema-demo-vmbx.onrender.com/', // the Laravel rewrite (Laravel 13, MySQL on TiDB), on fictional sample data
  origin: 'Millennium Cinema started as a HiLCoE university project: a cinema booking website written in PHP with a MySQL database. The name, the moviegoer and admin areas, standard and VIP seats and the login and sign-up forms come from that project.',
  repo: 'https://github.com/hena1ok/Cinema-Booking-System',
  stack: 'PHP (server-rendered pages, sessions), MySQL via mysqli, plain HTML, CSS and JavaScript.',
  summary: 'This build turns it into a complete ticketing front end: browsing without an account, a per-showtime seat map, a booking flow with a printable ticket, booking history with cancellation, and an admin area whose figures are computed from the bookings.',
  simulated: [
    'Payments. "Mobile money (simulated)" marks a booking as paid without contacting any provider; "Pay at counter" leaves it due. No card numbers or payment details are ever collected.',
    'Refunds when a booking or showtime is cancelled are recorded as refunded; no money moves.',
    'Box-office (walk-in) ticket sales in the sample data, so that hall occupancy looks realistic. They are part of the sample data only; there is no box-office screen.',
    'Sign-in checks the email and password against the sample data in your browser. Passwords are stored in plain text locally, which a real system must never do.'
  ],
  added: [
    'Seat availability per showtime: seats taken by existing bookings are shown as taken and cannot be picked. The original never read the bookings table, so every seat looked free, and it marked a seat reserved for every showtime at once.',
    'A seat map that follows the chosen showtime\'s hall, with row letters, seat numbers, aisles, standard and VIP prices, deselection (the original could not deselect a seat), a limit of 8 seats per booking and full keyboard operation.',
    'A booking flow with review, booking fee, payment method and a confirmation ticket with a booking reference and print button. The original only showed a receipt with seat ids and a total.',
    'My bookings (upcoming, past, cancelled), a ticket page and cancellation up to 1 hour before the show, which releases the seats. None of these existed in the original.',
    'Browsing now showing, movie details and the 7-day schedule without signing in, and continuing to the chosen showtime after sign-in or sign-up.',
    'Movie details with synopsis, rating, runtime, release date and status (now showing or coming soon), and showtimes grouped by day.',
    'Admin dashboard figures computed from the bookings: tickets sold, revenue, occupancy for every upcoming showtime, top films, revenue by day and a needs-attention list. The original dashboard showed hard-coded sample charts and lists.',
    'Schedule clash detection: a hall cannot host overlapping shows, counting the film runtime plus 15 minutes of cleaning.',
    'Cancelling a showtime instead of deleting it when it has bookings, which cancels and refunds those bookings.',
    'A bookings admin list with search, filters and cancellation. The original\'s Tickets pages were never built.',
    'A hall layout editor (rows, seats per row, VIP rows, aisles, prices) with a live preview that refuses layouts which would remove seats already sold. In the original the hall and seat update and delete pages were empty files.',
    'User deactivation, and protection against removing the last active administrator or your own admin role.',
    'Sample data: 10 fictional films, 3 halls, showtimes for the past 14 days and the next 7, about 130 online bookings and 15 users.'
  ],
  changed: [
    'Admin pages are only available to administrators. The original had no role check on any admin page.',
    'The schedule list filters by genre and search together; in the original a film matching the country stayed visible whatever was ticked, so with an empty search every film showed.',
    'The showtime list on the booking screen only shows the chosen film\'s showtimes; the original listed every schedule of every film.',
    'Editing a showtime works; the original update handler wrote to a different table and never changed the film.',
    'Validation messages are shown next to the field that needs fixing, with business rules (duplicate titles, duplicate emails, clashing showtimes, invalid layouts) checked before saving.',
    'Sign-up asks for full name, email, a password of at least 8 characters and the terms checkbox (the original required 6 characters and separate first and last names). The non-working OTP step and the placeholder social sign-in links were dropped.',
    'Profile changes no longer pre-fill the password field with the stored hash; the password is changed in its own form that asks for the current one.',
    'Prices are in Ethiopian birr (ETB) instead of dollars, and each booking keeps the seat prices it was sold at.'
  ],
  backend: [
    'An API and database for films, halls, showtimes, bookings and users, with seat holds and a unique constraint per showtime and seat so two people can never book the same seat.',
    'Password hashing, sessions or tokens, email verification and password reset.',
    'A real payment provider integration (mobile money, card at the counter) with webhooks, refunds and receipts.',
    'Booking confirmation and cancellation emails or SMS, and notifications when the cinema cancels a showtime.',
    'A box-office screen for walk-in sales and ticket scanning at the entrance.',
    'Server-side enforcement of every rule shown here: the 1-hour cancellation cutoff, the 8-seat limit, schedule clashes and admin-only access.'
  ]
};
