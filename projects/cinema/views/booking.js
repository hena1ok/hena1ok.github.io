// Booking flow: seats -> review -> payment -> ticket. The flow state lives here while the moviegoer moves between steps.
import { h, clear } from '../../kit/dom.js';
import { pageHeader, card, emptyState, linkButton, button } from '../../kit/shell.js';
import { toast } from '../../kit/ui.js';
import { plural } from '../../kit/format.js';
import {
  showOf, movieOf, hallOf, canBookShow, takenSeats, toggleSeat, priceSeats, createBooking, etb, seatList,
  MAX_SEATS, FEE_PER_SEAT, PAYMENT_METHODS, CANCEL_CUTOFF_MIN
} from '../rules.js';
import { showWhen, movieMeta, poster, frag, seatMap as drawSeatMap } from './common.js';

let flow = null;              // { showId, step, seats, method }
export let justBooked = null; // booking id to greet on the ticket page
export const clearJustBooked = () => { justBooked = null; };

const STEPS = [['seats', 'Seats'], ['review', 'Review'], ['pay', 'Payment'], ['done', 'Ticket']];

function stepper(current) {
  const idx = STEPS.findIndex(([k]) => k === current);
  return h('ol', { class: 'cn-steps', 'aria-label': 'Booking steps' }, STEPS.map(([k, l], i) =>
    h('li', { class: i < idx ? 'done' : i === idx ? 'on' : '', 'aria-current': i === idx ? 'step' : null },
      h('span', { class: 'cn-step-n', 'aria-hidden': 'true' }, i < idx ? '✓' : String(i + 1)), h('span', null, l, i < idx ? h('span', { class: 'sr-only' }, ' (done)') : null))));
}

function go(ctx, step) {
  flow.step = step;
  ctx.rerender();
  setTimeout(() => { const t = document.getElementById('cn-step-h'); if (t) t.focus(); }, 0);
}

function summaryLines(price) {
  return h('table', { class: 'cn-lines' },
    h('caption', { class: 'sr-only' }, 'Price breakdown'),
    h('thead', { class: 'sr-only' }, h('tr', null, h('th', { scope: 'col' }, 'Item'), h('th', { scope: 'col' }, 'Price'))),
    h('tbody', null,
      price.lines.map(l => h('tr', null, h('th', { scope: 'row' }, `Seat ${l.seat}`, h('small', null, l.type === 'VIP' ? ' VIP' : ' Standard')), h('td', null, etb(l.price)))),
      h('tr', { class: 'cn-lines-sub' }, h('th', { scope: 'row' }, `Booking fee (${etb(FEE_PER_SEAT)} × ${price.count})`), h('td', null, etb(price.fee)))),
    h('tfoot', null, h('tr', null, h('th', { scope: 'row' }, 'Total'), h('td', null, etb(price.total)))));
}

export function bookView(ctx) {
  const show = showOf(ctx.state, ctx.params.id);
  const movie = show && movieOf(ctx.state, show.movieId), hall = show && hallOf(ctx.state, show.hallId);
  const can = canBookShow(ctx.state, show);
  const crumbs = [{ label: 'Schedule', href: '#/schedule' }];
  if (!can.ok) {
    return frag(pageHeader({ title: 'Booking unavailable', crumbs: [...crumbs, { label: 'Book' }] }),
      emptyState({ title: can.error, text: 'Choose another showtime from the schedule.', action: linkButton('Open the schedule', '#/schedule', 'primary') }));
  }
  if (!flow || flow.showId !== show.id) flow = { showId: show.id, step: 'seats', seats: [], method: '' };
  const taken = takenSeats(ctx.state, show.id);
  // Seats someone else took since they were picked are dropped from the selection.
  const lost = flow.seats.filter(x => taken.has(x));
  if (lost.length) { flow.seats = flow.seats.filter(x => !taken.has(x)); flow.step = 'seats'; toast(`${seatList(lost)} ${lost.length === 1 ? 'is' : 'are'} no longer available.`, 'error'); }

  const head = pageHeader({
    title: movie.title, subtitle: `${showWhen(show.start)} · ${hall.name} · ${movieMeta(movie)}`,
    crumbs: [...crumbs, { label: movie.title, href: `#/movies/${movie.id}` }, { label: 'Book' }]
  });
  const body = flow.step === 'review' ? reviewStep(ctx, show, movie, hall)
    : flow.step === 'pay' ? payStep(ctx, show, movie, hall)
    : seatsStep(ctx, show, hall, taken);
  return frag(head, stepper(flow.step), body);
}

function seatsStep(ctx, show, hall, taken) {
  const summary = h('div', { class: 'cn-sum' });
  const status = h('p', { class: 'cn-sel-status', 'aria-live': 'polite' });
  const next = button('Continue to review', () => go(ctx, 'review'), 'primary');
  function paintSummary() {
    clear(summary);
    const price = priceSeats(hall, flow.seats);
    status.textContent = flow.seats.length ? `${plural(flow.seats.length, 'seat')} selected: ${seatList(flow.seats)}. ${MAX_SEATS - flow.seats.length} more allowed.` : `No seats selected. You can pick up to ${MAX_SEATS}.`;
    next.disabled = !flow.seats.length;
    summary.append(flow.seats.length ? summaryLines(price) : h('p', { class: 'k-muted' }, 'Selected seats and prices appear here.'));
  }
  const map = seatMap(hall, taken, flow.seats, id => {
    const r = toggleSeat({ hall, taken, selected: flow.seats, seatId: id });
    if (r.ok) { flow.seats = r.selected; map.update(flow.seats); paintSummary(); }
    return r;
  });
  paintSummary();
  return h('div', { class: 'cn-book' },
    card({ title: h('span', { id: 'cn-step-h', tabindex: '-1' }, 'Choose your seats'), subtitle: `${hall.name}. VIP rows have wider recliner seats.`, className: 'cn-book-map', body: map.el }),
    card({ title: 'Your selection', className: 'cn-book-side', body: h('div', null, status, summary, h('div', { class: 'cn-book-actions' }, next)) }));
}

function seatMap(hall, taken, selected, onToggle) { return drawSeatMap({ hall, taken, selected, onToggle, caption: `Seat map for ${hall.name}. Screen at the top.` }); }

function reviewStep(ctx, show, movie, hall) {
  const price = priceSeats(hall, flow.seats);
  if (!price.count) { flow.step = 'seats'; return seatsStep(ctx, show, hall, takenSeats(ctx.state, show.id)); }
  return h('div', { class: 'cn-book' },
    card({
      title: h('span', { id: 'cn-step-h', tabindex: '-1' }, 'Review your booking'), className: 'cn-book-map',
      body: h('div', { class: 'cn-review' },
        poster(movie, 'sm'),
        h('div', null,
          h('p', { class: 'cn-review-title' }, movie.title),
          h('p', { class: 'k-sub' }, `${showWhen(show.start)} · ${hall.name}`),
          h('p', { class: 'k-sub' }, `Seats ${seatList(flow.seats)}`),
          h('p', { class: 'k-hint' }, `You can cancel this booking up to ${CANCEL_CUTOFF_MIN / 60} hour before the show from My bookings.`)))
    }),
    card({
      title: 'Price', className: 'cn-book-side',
      body: h('div', null, summaryLines(price), h('div', { class: 'cn-book-actions' },
        button('Back to seats', () => go(ctx, 'seats'), 'ghost'),
        button('Continue to payment', () => go(ctx, 'pay'), 'primary')))
    }));
}

function payStep(ctx, show, movie, hall) {
  const price = priceSeats(hall, flow.seats);
  if (!price.count) { flow.step = 'seats'; return seatsStep(ctx, show, hall, takenSeats(ctx.state, show.id)); }
  const err = h('p', { class: 'k-field-error', id: 'cn-method-err', hidden: true });
  const notes = {
    COUNTER: 'Pay in cash or by card at the box office before the show. Your seats are held under this booking.',
    MOBILE: 'Simulated in this browser version: no payment request is sent and no money moves. The booking is marked as paid straight away.'
  };
  const options = PAYMENT_METHODS.map(([v, l]) => h('label', { class: 'cn-method' },
    h('input', { type: 'radio', name: 'cn-method', value: v, checked: flow.method === v, 'aria-describedby': `cn-m-${v}`, onchange: () => { flow.method = v; err.hidden = true; } }),
    h('span', null, h('b', null, l), h('small', { id: `cn-m-${v}` }, notes[v]))));
  const confirm = button(`Confirm booking · ${etb(price.total)}`, () => submit(), 'primary');

  async function submit() {
    if (!flow.method) { err.textContent = 'Choose how you want to pay.'; err.hidden = false; options[0].querySelector('input').focus(); return; }
    const r = createBooking(ctx.state, { userId: ctx.user.id, showtimeId: show.id, seats: flow.seats, method: flow.method });
    if (!r.ok) {
      toast(r.error, 'error');
      if (r.field === 'seats') go(ctx, 'seats');
      return;
    }
    confirm.disabled = true;
    confirm.textContent = flow.method === 'MOBILE' ? 'Processing simulated payment…' : 'Confirming…';
    await new Promise(res => setTimeout(res, flow.method === 'MOBILE' ? 900 : 350));
    let id;
    flow = null;
    ctx.store.update(s => { id = ctx.store.nextId('booking'); s.bookings.push({ id, ...r.booking }); });
    justBooked = id;
    toast('Booking confirmed. Your ticket is ready.');
    ctx.go('/bookings/' + id);
  }

  return h('div', { class: 'cn-book' },
    card({
      title: h('span', { id: 'cn-step-h', tabindex: '-1' }, 'Payment method'), className: 'cn-book-map',
      body: h('fieldset', { class: 'cn-methods', 'aria-describedby': 'cn-method-err' },
        h('legend', null, 'How would you like to pay?'), options, err,
        h('p', { class: 'k-hint' }, 'This browser version never asks for card numbers or other payment details.'))
    }),
    card({
      title: 'Total to pay', className: 'cn-book-side',
      body: h('div', null, summaryLines(price), h('div', { class: 'cn-book-actions' },
        button('Back', () => go(ctx, 'review'), 'ghost'), confirm))
    }));
}
