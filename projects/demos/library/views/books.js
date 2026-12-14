// Staff: manage books and copies.
import { h } from '../../kit/dom.js';
import { pageHeader, card, button, linkButton } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { toast, formDialog, confirmDialog } from '../../kit/ui.js';
import { isoDay, plural } from '../../kit/format.js';
import { saveBook, deleteBook, bookAvailability, validateIsbn, formatIsbn, GENRES, COVER_COLOURS } from '../rules.js';
import { frag, commit, formResult, cover } from './common.js';

export async function bookDialog(ctx, book = null) {
  const total = book ? ctx.state.copies.filter(c => c.bookId === book.id).length : 1;
  let saved = null;
  await formDialog({
    title: book ? `Edit “${book.title}”` : 'Add a book', submitLabel: book ? 'Save changes' : 'Add book', size: 'lg',
    fields: [
      { name: 'title', label: 'Title', required: true, value: book?.title, maxlength: 120 },
      { name: 'author', label: 'Author', required: true, value: book?.author, width: 'half' },
      { name: 'genre', label: 'Genre', type: 'select', required: true, value: book?.genre, placeholderOption: 'Choose a genre', options: GENRES, width: 'half' },
      { name: 'isbn', label: 'ISBN', required: true, value: book ? formatIsbn(book.isbn) : '', width: 'half', hint: 'ISBN-10 or ISBN-13; the check digit is verified.',
        validate: v => { const r = validateIsbn(v); return r.ok ? null : r.error; } },
      { name: 'published', label: 'Publication date', type: 'date', required: true, value: book?.published, max: isoDay(Date.now()), width: 'half' },
      { name: 'copies', label: 'Copies', type: 'number', required: true, min: 1, max: 20, step: 1, value: total, width: 'third', hint: book ? 'Only copies on the shelf can be removed.' : null },
      { name: 'pages', label: 'Pages', type: 'number', min: 1, max: 5000, step: 1, value: book?.pages ?? '', width: 'third' },
      { name: 'color', label: 'Cover colour', type: 'select', value: book?.color || COVER_COLOURS[0][0], options: COVER_COLOURS, width: 'third' },
      { name: 'description', label: 'Description', type: 'textarea', rows: 3, value: book?.description, maxlength: 400 }
    ],
    onSubmit: v => {
      const r = saveBook(ctx.state, v, book ? book.id : null, Date.now());
      if (!r.ok) return formResult(r);
      saved = r; commit(ctx, r);
    }
  });
  if (!saved) return;
  const extra = [saved.added ? `${plural(saved.added, 'copy', 'copies')} added` : '', saved.removed ? `${plural(saved.removed, 'copy', 'copies')} removed` : ''].filter(Boolean).join(', ');
  toast(`${book ? 'Saved' : 'Added'} “${saved.book.title}”${extra ? ` (${extra})` : ''}.`);
  if (!book) ctx.go(`/catalogue/${saved.book.id}`);
}

export async function removeBook(ctx, book, after) {
  const ok = await confirmDialog({ title: `Delete “${book.title}”?`, message: 'The book and its copies are removed from the catalogue. Loan history is kept; waiting holds are cancelled. This cannot be undone.', confirmLabel: 'Delete book', danger: true });
  if (!ok) return;
  const r = deleteBook(ctx.state, { bookId: book.id }, Date.now());
  if (!r.ok) return toast(r.error, 'error');
  commit(ctx, r);
  toast(`Deleted “${book.title}”.${r.cancelled ? ` ${plural(r.cancelled, 'hold')} cancelled.` : ''}`, 'info');
  after && after();
}

export function books(ctx) {
  const state = ctx.state;
  const rows = state.books.map(b => ({ ...b, av: bookAvailability(state, b.id) }));
  const addBtn = button('Add book', () => bookDialog(ctx), 'primary', { size: 'sm' });
  return frag(
    pageHeader({ title: 'Books', subtitle: `${plural(state.books.length, 'title')}, ${plural(state.copies.length, 'copy', 'copies')}.`, actions: [linkButton('Open catalogue', '#/catalogue')] }),
    card({ body: dataTable({
      id: 'books', caption: 'Books in the catalogue', rows, pageSize: 12, sort: { key: 'title', dir: 'asc' },
      search: { placeholder: 'Search title, author or ISBN', fields: ['title', 'author', 'isbn', r => formatIsbn(r.isbn)] },
      filters: [
        { key: 'genre', label: 'Genres', options: GENRES, test: (r, v) => r.genre === v },
        { key: 'stock', label: 'Stock', options: [['shelf', 'On the shelf'], ['out', 'All copies out'], ['holds', 'Has waiting holds']], test: (r, v) => v === 'shelf' ? r.av.shelf > 0 : v === 'out' ? r.av.shelf === 0 : r.av.waiting > 0 }
      ],
      toolbar: addBtn,
      columns: [
        { key: 'title', label: 'Title', primary: true, sort: true, render: r => h('span', { class: 'lib-title-cell' }, cover(r, 'xs'), h('a', { href: `#/catalogue/${r.id}`, class: 'lib-link' }, r.title)) },
        { key: 'author', label: 'Author', sort: true },
        { key: 'genre', label: 'Genre', sort: true, hideSm: true },
        { key: 'published', label: 'Year', sort: true, render: r => r.published.slice(0, 4) },
        { key: 'isbn', label: 'ISBN', render: r => h('span', { class: 'k-mono lib-isbn' }, formatIsbn(r.isbn)), hideSm: true },
        { key: 'copies', label: 'On shelf', align: 'right', sort: r => r.av.shelf, render: r => `${r.av.shelf} / ${r.av.total}` }
      ],
      actions: r => [button('Edit', () => bookDialog(ctx, r), 'ghost', { size: 'xs', aria: `Edit ${r.title}` }), button('Delete', () => removeBook(ctx, r), 'danger', { size: 'xs', aria: `Delete ${r.title}` })],
      empty: { title: 'No books yet', text: 'Add the first book to start the catalogue.', action: button('Add book', () => bookDialog(ctx), 'primary', { size: 'sm' }) }
    }) }));
}
