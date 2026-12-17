// Circulation actions shared by several pages: check out, check in, renew, holds, fines, blocking.
import { h } from '../../kit/dom.js';
import { toast, formDialog, confirmDialog } from '../../kit/ui.js';
import { date } from '../../kit/format.js';
import { checkout, checkin, renew, placeHold, cancelHold, payFine, waiveFine, setBlocked, settingsOf, bookAvailability, dueDate, fineRef, PAYMENT_METHODS } from '../rules.js';
import { commit, formResult, bookTitle, userName, cash, memberOptions } from './common.js';

/** Turn a check-out / check-in result into one readable sentence. */
export function describe(state, kind, r) {
  if (kind === 'out') {
    return `Checked out “${bookTitle(state, r.loan.bookId)}” (copy ${r.copy.barcode}) to ${userName(state, r.loan.userId)}. Due back ${date(r.loan.due)}.`;
  }
  let s = `Checked in “${bookTitle(state, r.loan.bookId)}” from ${userName(state, r.loan.userId)}.`;
  if (r.fine) s += ` Returned ${r.fine.days} day${r.fine.days === 1 ? '' : 's'} late: fine ${cash(r.fine.amount)}.`;
  if (r.hold) s += ` Put it aside for ${userName(state, r.hold.userId)} (hold waiting).`;
  return s;
}

/** Staff: check a book out to a member, with either one preselected. Returns the result or null. */
export async function checkoutDialog(ctx, { userId = '', bookId = '' } = {}) {
  const state = ctx.state, s = settingsOf(state);
  const books = state.books.slice().sort((a, b) => a.title.localeCompare(b.title)).map(b => {
    const av = bookAvailability(state, b.id);
    return [b.id, `${b.title} — ${av.shelf ? `${av.shelf} on shelf` : 'none on shelf'}${av.reserved ? `, ${av.reserved} held` : ''}`];
  });
  let result = null;
  await formDialog({
    title: 'Check out a book', submitLabel: 'Check out',
    intro: h('p', { class: 'k-sub' }, `Loan period ${s.loanDays} days: due back ${date(dueDate(Date.now(), s.loanDays))}.`),
    fields: [
      { name: 'userId', label: 'Member', type: 'select', required: true, value: userId, placeholderOption: 'Choose a member', options: memberOptions(state) },
      { name: 'bookId', label: 'Book', type: 'select', required: true, value: bookId, placeholderOption: 'Choose a book', options: books }
    ],
    onSubmit: v => {
      const r = checkout(ctx.state, { userId: Number(v.userId), bookId: Number(v.bookId), actorId: ctx.user.id }, Date.now());
      if (!r.ok) return formResult(r);
      result = r; commit(ctx, r);
    }
  });
  if (result) toast(describe(ctx.state, 'out', result));
  return result;
}

export function checkinLoan(ctx, loan) {
  const r = checkin(ctx.state, { loanId: loan.id, actorId: ctx.user.id }, Date.now());
  if (!r.ok) return toast(r.error, 'error');
  commit(ctx, r);
  toast(describe(ctx.state, 'in', r), r.fine ? 'info' : 'ok');
  return r;
}

export function renewLoan(ctx, loan, { self = false } = {}) {
  const r = renew(ctx.state, { loanId: loan.id, userId: self ? ctx.user.id : undefined }, Date.now());
  if (!r.ok) return toast(r.error, 'error');
  commit(ctx, r);
  toast(`Renewed “${bookTitle(ctx.state, loan.bookId)}”. New due date ${date(r.loan.due)}.`);
}

/** Member self-service borrow (for example at a self-checkout kiosk or for a held copy). */
export async function borrowBook(ctx, book) {
  const s = settingsOf(ctx.state);
  const ok = await confirmDialog({ title: 'Borrow this book?', message: `“${book.title}” will be due back on ${date(dueDate(Date.now(), s.loanDays))} (${s.loanDays} days). Collect it from the hold shelf or the desk.`, confirmLabel: 'Borrow' });
  if (!ok) return;
  const r = checkout(ctx.state, { userId: ctx.user.id, bookId: book.id, actorId: ctx.user.id }, Date.now());
  if (!r.ok) return toast(r.error, 'error');
  commit(ctx, r);
  toast(`Borrowed “${book.title}” (copy ${r.copy.barcode}). Due back ${date(r.loan.due)}.`);
}

export function holdBook(ctx, book) {
  const r = placeHold(ctx.state, { userId: ctx.user.id, bookId: book.id }, Date.now());
  if (!r.ok) return toast(r.error, 'error');
  commit(ctx, r);
  toast(r.hold.status === 'READY' ? `A copy of “${book.title}” is ready for you to collect.` : `Hold placed on “${book.title}”. You are number ${r.position} in the queue.`);
}

export async function cancelHoldAction(ctx, hold, { self = false } = {}) {
  const title = bookTitle(ctx.state, hold.bookId);
  const ok = await confirmDialog({ title: 'Cancel this hold?', message: self ? `You will lose your place in the queue for “${title}”.` : `Cancel ${userName(ctx.state, hold.userId)}’s hold on “${title}”? ${hold.status === 'READY' ? 'The copy goes to the next member in the queue.' : ''}`, confirmLabel: 'Cancel hold', cancelLabel: 'Keep hold', danger: true });
  if (!ok) return;
  const r = cancelHold(ctx.state, { holdId: hold.id, userId: self ? ctx.user.id : undefined }, Date.now());
  if (!r.ok) return toast(r.error, 'error');
  commit(ctx, r);
  toast(`Hold on “${title}” cancelled.${r.passedTo ? ` The copy is now held for ${userName(ctx.state, r.passedTo.userId)}.` : ''}`);
}

/** Member pays a fine online (simulated) or staff records a payment taken at the desk. */
export async function payFineDialog(ctx, fine, { self = false } = {}) {
  const methods = self ? ['MOBILE', 'TRANSFER'] : ['CASH', 'MOBILE'];
  const v = await formDialog({
    title: `${self ? 'Pay' : 'Record payment for'} ${fineRef(fine.id)}`, submitLabel: self ? `Pay ${cash(fine.amount)}` : 'Record payment', size: 'sm',
    intro: h('div', { class: 'k-callout' }, self
      ? 'Payments are simulated in this browser version: no money moves and no payment details are collected. You can also pay in cash at the circulation desk.'
      : 'Record a payment the member has made. Mobile money is simulated in this browser version.'),
    fields: [
      { name: 'amount', label: 'Amount', value: cash(fine.amount), readonly: true },
      { name: 'method', label: 'Payment method', type: 'select', required: true, value: methods[0], options: methods.map(m => [m, PAYMENT_METHODS[m]]) }
    ],
    onSubmit: val => {
      const r = payFine(ctx.state, { fineId: fine.id, method: val.method, userId: self ? ctx.user.id : undefined, actorId: ctx.user.id }, Date.now());
      if (!r.ok) return formResult(r);
      commit(ctx, r);
    }
  });
  if (v) toast(`${fineRef(fine.id)} paid: ${cash(fine.amount)} by ${PAYMENT_METHODS[v.method].toLowerCase()}.`);
}

export async function waiveFineDialog(ctx, fine) {
  const v = await formDialog({
    title: `Waive ${fineRef(fine.id)}`, submitLabel: `Waive ${cash(fine.amount)}`, size: 'sm',
    fields: [{ name: 'reason', label: 'Reason', type: 'textarea', required: true, rows: 2, placeholder: 'For example: first late return, book returned in a drop box' }],
    onSubmit: val => {
      const r = waiveFine(ctx.state, { fineId: fine.id, reason: val.reason, actorId: ctx.user.id }, Date.now());
      if (!r.ok) return formResult(r);
      commit(ctx, r);
    }
  });
  if (v) toast(`${fineRef(fine.id)} waived.`);
}

export async function toggleBlock(ctx, member) {
  if (member.blocked) {
    const ok = await confirmDialog({ title: `Unblock ${member.name}?`, message: 'They will be able to borrow, renew and place holds again (subject to the usual limits).', confirmLabel: 'Unblock' });
    if (!ok) return;
    const r = setBlocked(ctx.state, { userId: member.id, blocked: false });
    if (!r.ok) return toast(r.error, 'error');
    commit(ctx, r); toast(`${member.name} is unblocked.`);
    return;
  }
  const v = await formDialog({
    title: `Block ${member.name}?`, submitLabel: 'Block member', size: 'sm',
    intro: h('p', { class: 'k-sub' }, 'A blocked member cannot borrow, renew or place holds. Current loans stay open.'),
    fields: [{ name: 'reason', label: 'Reason (shown to the member)', type: 'textarea', required: true, rows: 2 }],
    onSubmit: val => {
      const r = setBlocked(ctx.state, { userId: member.id, blocked: true, reason: val.reason });
      if (!r.ok) return formResult(r);
      commit(ctx, r);
    }
  });
  if (v) toast(`${member.name} is blocked.`, 'info');
}
