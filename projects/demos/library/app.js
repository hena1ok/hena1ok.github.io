// Library Management System — in-browser recreation of the C# / Entity Framework desktop app.
// Mirrors the original's Login, Home (book cards + search + sort), Books (CRUD) and Users screens,
// and its hand-written algorithms: linear and binary search; bubble, selection and insertion sort.
(() => {
  'use strict';
  const { h, clear, store, toast, modal, confirmBox, field, input, select, values, table, initials, chrome, onReset } = Demo;
  const root = document.getElementById('app');

  const seed = () => ({
    nextBid: 13, nextUid: 5,
    users: [
      { UId: 1, FirstName: 'Admin', LastName: 'Demo', userName: 'admin', Email: 'admin@library.example', Password: 'admin123', Role: 'Administrator' },
      { UId: 2, FirstName: 'Meron', LastName: 'Sample', userName: 'meron', Email: 'meron@library.example', Password: 'manager123', Role: 'Manager' },
      { UId: 3, FirstName: 'Abel', LastName: 'Example', userName: 'abel', Email: 'abel@library.example', Password: 'reader123', Role: 'Customer' },
      { UId: 4, FirstName: 'Hana', LastName: 'Placeholder', userName: 'hana', Email: 'hana@library.example', Password: 'reader123', Role: 'Customer' }
    ],
    // Fictional catalogue made up for this demo; ISBNs are placeholders, not real book numbers.
    books: [
      { BID: 1, Title: "Rivers of the Highlands", Author: "Almaz Sample", ISBN: "978-0-000-00101-0", date: "1987-03-14" },
      { BID: 2, Title: "Clean Loops", Author: "Dawit Example", ISBN: "978-0-000-00102-1", date: "2011-08-01" },
      { BID: 3, Title: "The Practical Coder", Author: "Hanna Placeholder", ISBN: "978-0-000-00103-2", date: "2004-10-20" },
      { BID: 4, Title: "Algorithms by Hand", Author: "Tomas Fixture", ISBN: "978-0-000-00104-3", date: "1995-01-09" },
      { BID: 5, Title: "Letters from Harar", Author: "Selam Demo", ISBN: "978-0-000-00105-4", date: "1972-06-28" },
      { BID: 6, Title: "Patterns in Practice", Author: "Erik Mockdata", ISBN: "978-0-000-00106-5", date: "1999-10-21" },
      { BID: 7, Title: "Midnight in the Archive", Author: "Liya Testcase", ISBN: "978-0-000-00107-6", date: "1958-06-08" },
      { BID: 8, Title: "Refactoring the Old House", Author: "Martha Sample", ISBN: "978-0-000-00108-7", date: "2008-07-08" },
      { BID: 9, Title: "The Coffee Ceremony", Author: "Yonas Example", ISBN: "978-0-000-00109-8", date: "1934-04-10" },
      { BID: 10, Title: "Structures and Interpretations", Author: "Abel Placeholder", ISBN: "978-0-000-00110-9", date: "1989-07-01" },
      { BID: 11, Title: "Weaving Stories", Author: "Ruth Specimen", ISBN: "978-0-000-00111-0", date: "1966-05-01" },
      { BID: 12, Title: "Complete Code", Author: "Samuel Demo", ISBN: "978-0-000-00112-1", date: "1998-05-01" }
    ]
  });
  const db = store('library', seed);
  const D = () => db.data;

  // Session state (not persisted, like the original's static fields)
  let me = null, tab = 'home';
  const ui = { q: '', field: '', sortIdx: '', sorted: false, order: null, info: '' };
  const isStaff = () => me && (me.Role === 'Administrator' || me.Role === 'Manager' || me.FirstName === 'Admin');

  // ---------- Algorithms (ports of SortingAlgorithm.cs and SearchingAlgorithm.cs) ----------
  const cmpStr = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' });
  function bubbleSortByTitle(list) {
    const a = list.slice(); let comps = 0, swaps = 0;
    for (let i = 0; i < a.length - 1; i++) {
      let swapped = false;
      for (let j = 0; j < a.length - 1 - i; j++) {
        comps++;
        if (cmpStr(a[j].Title, a[j + 1].Title) > 0) { [a[j], a[j + 1]] = [a[j + 1], a[j]]; swaps++; swapped = true; }
      }
      if (!swapped) break; // early exit, as in the original
    }
    return { a, text: `Bubble sort by title: ${comps} comparisons, ${swaps} swaps` };
  }
  function selectionSortByAuthor(list) {
    const a = list.slice(); let comps = 0, swaps = 0;
    for (let i = 0; i < a.length - 1; i++) {
      let min = i;
      for (let j = i + 1; j < a.length; j++) { comps++; if (cmpStr(a[j].Author, a[min].Author) < 0) min = j; }
      if (min !== i) { [a[i], a[min]] = [a[min], a[i]]; swaps++; }
    }
    return { a, text: `Selection sort by author: ${comps} comparisons, ${swaps} swaps` };
  }
  function insertionSortByDate(list) {
    const a = list.slice(); let comps = 0, shifts = 0;
    for (let i = 1; i < a.length; i++) {
      const key = a[i]; let j = i - 1;
      while (j >= 0 && (comps++, a[j].date > key.date)) { a[j + 1] = a[j]; j--; shifts++; }
      a[j + 1] = key;
    }
    return { a, text: `Insertion sort by publication date: ${comps} comparisons, ${shifts} shifts` };
  }
  const KEY = { Title: 'Title', Author: 'Author', ISBN: 'ISBN' };
  function linearSearch(list, f, term) {
    const t = term.toLowerCase(); const hits = []; let checked = 0;
    for (const b of list) { checked++; if (String(b[KEY[f]]).toLowerCase().includes(t)) hits.push(b); }
    return { hits, text: `Linear search on ${f}: checked ${checked} of ${list.length} books, ${hits.length} match${hits.length === 1 ? '' : 'es'}` };
  }
  // Binary search needs the list ordered by the searched field, so it sorts a copy first (as the original does),
  // then compares the start of each value with the search term.
  function binarySearch(list, f, term) {
    const k = KEY[f], t = term.toLowerCase();
    const a = list.slice().sort((x, y) => cmpStr(String(x[k]), String(y[k])));
    const head = b => String(b[k]).toLowerCase().slice(0, t.length);
    let lo = 0, hi = a.length - 1, found = -1, probes = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1; probes++;
      const c = cmpStr(head(a[mid]), t);
      if (c === 0) { found = mid; hi = mid - 1; } else if (c < 0) lo = mid + 1; else hi = mid - 1;
    }
    const hits = [];
    if (found >= 0) for (let i = found; i < a.length && cmpStr(head(a[i]), t) === 0; i++) hits.push(a[i]);
    return { hits, text: `Binary search on ${f}: ${probes} probe${probes === 1 ? '' : 's'} over ${a.length} sorted books, ${hits.length} match${hits.length === 1 ? '' : 'es'} (matches from the start of the ${f.toLowerCase()})` };
  }

  // ---------- Rendering ----------
  function render() {
    if (!me) return renderLogin();
    const tabs = [{ id: 'home', label: 'Home' }];
    if (isStaff()) tabs.push({ id: 'books', label: 'Books' }, { id: 'users', label: 'Users' });
    const body = chrome({ root, appName: 'Library Management System', mark: 'LM', user: `${me.userName} · ${me.Email}`, role: me.Role,
      tabs, current: tab, onTab: t => { tab = t; render(); document.getElementById('app-body').focus(); },
      onSignOut: () => { me = null; tab = 'home'; Object.assign(ui, { q: '', field: '', sortIdx: '', sorted: false, order: null, info: '' }); render(); } });
    ({ home: renderHome, books: renderBooks, users: renderUsers })[tab](body);
  }

  function renderLogin(msg) {
    clear(root);
    const err = h('p', { class: 'form-err', role: 'alert', hidden: !msg }, msg || '');
    const form = h('form', { class: 'form', novalidate: true },
      field('Username', input('u', { autocomplete: 'username', required: true })),
      field('Password', input('p', { type: 'password', autocomplete: 'current-password', required: true })),
      err,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn acc', type: 'submit' }, 'Log in'),
        h('button', { class: 'btn', type: 'button', onclick: () => signUp() }, 'Sign up')));
    form.addEventListener('submit', e => {
      e.preventDefault();
      const v = values(form);
      const u = D().users.find(x => x.userName.toLowerCase() === v.u.trim().toLowerCase() && x.Password === v.p);
      if (!u) { err.textContent = 'Invalid username or password.'; err.hidden = false; return; }
      me = u; tab = 'home'; render();
    });
    const accts = D().users.filter(u => [1, 2, 3].includes(u.UId)).map(u =>
      h('button', { type: 'button', class: 'acct', onclick: () => { me = D().users.find(x => x.UId === u.UId); tab = 'home'; render(); } },
        h('span', { class: 'av', 'aria-hidden': 'true' }, initials(u.FirstName + ' ' + u.LastName)),
        h('b', null, `${u.Role}: ${u.FirstName} ${u.LastName}`),
        h('small', null, `${u.userName} / ${u.Password}`), h('span', { class: 'go' }, 'Sign in →')));
    root.append(
      h('div', { class: 'app-bar' }, h('div', { class: 'app-name' }, h('i', { 'aria-hidden': 'true' }, 'LM'), 'Library Management System')),
      h('div', { class: 'app-body' }, h('div', { class: 'signin' },
        h('div', { class: 'panel2' }, h('h2', null, 'Log in'), h('p', { class: 'sub-h' }, 'Use one of the demo accounts or your own sign-up.'), form),
        h('div', null, h('h2', null, 'Demo accounts'), h('p', { class: 'sub-h' }, 'Administrators and managers manage books and users. Customers browse, search and sort the catalogue.'),
          h('div', { class: 'accounts' }, accts)))));
  }

  async function signUp() {
    const r = await modal({ title: 'Sign up', body: userFields({ Role: 'Customer' }, true),
      actions: [{ label: 'Cancel', value: null }, { label: 'Sign up', value: 'ok', cls: 'acc', submit: true }],
      validate: f => validateUser(values(f), null, true) });
    if (!r) return;
    const v = values(r.form);
    const u = { UId: D().nextUid++, FirstName: v.FirstName.trim(), LastName: v.LastName.trim(), userName: v.userName.trim(), Email: v.Email.trim(), Password: v.Password, Role: 'Customer' };
    D().users.push(u); db.save();
    toast('Congratulations! You signed up successfully. You can log in now.', 'ok');
  }
  function userFields(u, isNew) {
    return h('div', { class: 'form' },
      h('div', { class: 'grid2' }, field('First name', input('FirstName', { value: u.FirstName || '', required: true })), field('Last name', input('LastName', { value: u.LastName || '', required: true }))),
      h('div', { class: 'grid2' }, field('Username', input('userName', { value: u.userName || '', required: true, autocomplete: 'off' })), field('Email', input('Email', { type: 'email', value: u.Email || '', required: true }))),
      isNew ? h('div', { class: 'grid2' }, field('Password', input('Password', { type: 'password', required: true, autocomplete: 'new-password' })), field('Confirm password', input('Confirm', { type: 'password', required: true, autocomplete: 'new-password' }))) : null,
      field('Role', select('Role', ['Customer', 'Manager', 'Administrator'], u.Role, { disabled: isNew }), isNew ? 'New accounts start as Customer, as in the original.' : null));
  }
  function validateUser(v, id, isNew) {
    if (!v.FirstName.trim() || !v.LastName.trim() || !v.userName.trim() || !v.Email.trim()) return 'Fill in every field.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.Email.trim())) return 'Enter a valid email address.';
    if (isNew && D().users.some(u => u.userName.toLowerCase() === v.userName.trim().toLowerCase()))
      return 'You have already signed up. If you forgot your username or password, contact the administrator.';
    if (!isNew && D().users.some(u => u.UId !== id && u.userName.toLowerCase() === v.userName.trim().toLowerCase())) return 'That username is taken.';
    if (isNew && (!v.Password || v.Password.length < 4)) return 'Choose a password of at least 4 characters.';
    if (isNew && v.Password !== v.Confirm) return 'The passwords do not match.';
    return null;
  }

  // ---- Home: book cards with search and sort
  const hue = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
  function cover(b) {
    const hh = hue(b.Title);
    return h('div', { class: 'cover', style: `background:linear-gradient(150deg,hsl(${hh} 55% 38%),hsl(${(hh + 40) % 360} 60% 20%))`, 'aria-hidden': 'true' },
      h('span', null, b.Title), h('small', null, b.Author));
  }
  function renderHome(body) {
    const list = ui.order ? ui.order.map(id => D().books.find(b => b.BID === id)).filter(Boolean) : D().books.slice();
    D().books.forEach(b => { if (!list.includes(b)) list.push(b); }); // books added after sorting go to the end
    let shown = list, info = ui.info;
    const q = ui.q.trim();
    if (q) {
      if (!ui.field) {
        const t = q.toLowerCase();
        shown = list.filter(b => [b.Title, b.Author, b.ISBN].some(x => x.toLowerCase().includes(t)));
        info = `Filter on title, author and ISBN: ${shown.length} match${shown.length === 1 ? '' : 'es'}. Pick a search field to use the search algorithms.`;
      } else {
        const r = ui.sorted ? binarySearch(list, ui.field, q) : linearSearch(list, ui.field, q);
        const ids = new Set(r.hits.map(b => b.BID));
        shown = list.filter(b => ids.has(b.BID)); info = r.text;
      }
    }
    const search = h('input', { type: 'search', id: 'lib-q', class: 'inp', value: ui.q, placeholder: 'Search books', autocomplete: 'off' });
    search.addEventListener('input', () => { ui.q = search.value; refresh(); });
    const fieldSel = select('field', [['', 'All fields (filter)'], 'Title', 'Author', 'ISBN'], ui.field, { id: 'lib-field', class: 'inp' });
    fieldSel.addEventListener('change', () => { ui.field = fieldSel.value; refresh(); });
    const sortSel = select('sort', [['', 'Not sorted'], ['0', 'Title (bubble sort)'], ['1', 'Author (selection sort)'], ['2', 'Publication date (insertion sort)']], ui.sortIdx, { id: 'lib-sort', class: 'inp' });
    sortSel.addEventListener('change', () => {
      ui.sortIdx = sortSel.value;
      if (sortSel.value === '') { ui.order = null; ui.sorted = false; ui.info = ''; }
      else {
        const r = [bubbleSortByTitle, selectionSortByAuthor, insertionSortByDate][+sortSel.value](D().books);
        ui.order = r.a.map(b => b.BID); ui.sorted = true; ui.info = r.text;
      }
      refresh();
    });
    function refresh() {
      const pos = search === document.activeElement ? search.selectionStart : null;
      const focusId = document.activeElement && document.activeElement.id;
      clear(body); renderHome(body);
      const el = focusId && document.getElementById(focusId);
      if (el) { el.focus(); if (pos != null && el.setSelectionRange) el.setSelectionRange(pos, pos); }
    }
    body.append(
      h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Catalogue'), h('p', { class: 'sub-h' }, `${D().books.length} books. Search, or sort first to switch searches from linear to binary.`))),
      h('div', { class: 'toolbar' },
        h('div', { class: 'field' }, h('label', { for: 'lib-q' }, 'Search'), search),
        h('div', { class: 'field narrow' }, h('label', { for: 'lib-field' }, 'Search field'), fieldSel),
        h('div', { class: 'field narrow' }, h('label', { for: 'lib-sort' }, 'Sort by'), sortSel)),
      h('p', { class: 'algo', role: 'status' }, info ? h('span', { class: 'chip info' }, 'Algorithm') : null, ' ', info || 'Showing books in the order they were added.'),
      shown.length ? h('ul', { class: 'books', 'aria-label': 'Books' }, shown.map(b => h('li', { class: 'book' }, cover(b),
        h('div', { class: 'b-meta' }, h('h3', null, b.Title), h('p', null, b.Author), h('p', { class: 'mono' }, b.ISBN + ' · ' + b.date.slice(0, 4))))))
        : h('div', { class: 'empty' }, 'No books match that search.'));
  }

  // ---- Books: create, update, delete (staff)
  function renderBooks(body) {
    const t = table([
      { label: 'BID', get: b => String(b.BID), cls: 'num' },
      { label: 'Title', get: b => b.Title },
      { label: 'Author', get: b => b.Author },
      { label: 'ISBN', get: b => h('span', { class: 'mono' }, b.ISBN) },
      { label: 'Published', get: b => b.date },
      { label: 'Actions', cls: 'acts', get: b => [h('button', { class: 'btn xs', type: 'button', onclick: () => editBook(b) }, 'Edit'),
        h('button', { class: 'btn xs danger', type: 'button', onclick: () => deleteBook(b) }, 'Delete')] }
    ], D().books, { caption: 'Books' });
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Books'), h('p', { class: 'sub-h' }, 'Add, edit and delete book records.')),
      h('button', { class: 'btn sm acc', type: 'button', onclick: () => editBook(null) }, '+ Add book')), t);
  }
  async function editBook(b) {
    const body = h('div', { class: 'form' },
      field('Title', input('Title', { value: b ? b.Title : '', required: true })),
      field('Author', input('Author', { value: b ? b.Author : '', required: true })),
      h('div', { class: 'grid2' }, field('ISBN', input('ISBN', { value: b ? b.ISBN : '', required: true, class: 'mono' })),
        field('Publication date', input('date', { type: 'date', value: b ? b.date : new Date().toISOString().slice(0, 10), required: true }))));
    const r = await modal({ title: b ? 'Edit book' : 'Add book', body,
      actions: [{ label: 'Cancel', value: null }, { label: b ? 'Save changes' : 'Save', value: 'ok', cls: 'acc', submit: true }],
      validate: f => { const v = values(f); return (!v.Title.trim() || !v.Author.trim() || !v.ISBN.trim() || !v.date) ? 'Title, author, ISBN and publication date are required.' : null; } });
    if (!r) return;
    const v = values(r.form);
    const rec = { Title: v.Title.trim(), Author: v.Author.trim(), ISBN: v.ISBN.trim(), date: v.date };
    if (b) Object.assign(b, rec); else D().books.push({ BID: D().nextBid++, ...rec });
    db.save(); toast(b ? 'Book updated.' : 'Book added.', 'ok'); render();
  }
  async function deleteBook(b) {
    const same = D().books.filter(x => x.ISBN === b.ISBN);
    const extra = same.length > 1 ? ` ${same.length} records share this ISBN and all of them will be removed, as in the original, which deletes by ISBN.` : '';
    if (!await confirmBox('Delete book?', `Delete “${b.Title}” (ISBN ${b.ISBN})?${extra}`, 'Delete', true)) return;
    D().books = D().books.filter(x => x.ISBN !== b.ISBN); db.save(); toast('Book deleted.', 'ok'); render();
  }

  // ---- Users (staff)
  let userQ = '';
  function renderUsers(body) {
    // Exact, case-insensitive match tried in the original's order: email, first name, last name, username.
    let rows = D().users;
    const q = userQ.trim().toLowerCase();
    if (q) for (const k of ['Email', 'FirstName', 'LastName', 'userName']) {
      const r = D().users.filter(u => u[k].toLowerCase() === q);
      if (r.length) { rows = r; break; }
      rows = [];
    }
    const s = h('input', { type: 'search', class: 'inp', id: 'u-q', value: userQ, placeholder: 'Exact email, first name, last name or username' });
    s.addEventListener('input', () => { userQ = s.value; clear(body); renderUsers(body); const el = document.getElementById('u-q'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); });
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Users'), h('p', { class: 'sub-h' }, 'Accounts and roles. Passwords are hidden in this demo.'))),
      h('div', { class: 'toolbar' }, h('div', { class: 'field' }, h('label', { for: 'u-q' }, 'Find user'), s)),
      table([
        { label: 'ID', get: u => String(u.UId), cls: 'num' },
        { label: 'Name', get: u => `${u.FirstName} ${u.LastName}` },
        { label: 'Username', get: u => u.userName },
        { label: 'Email', get: u => u.Email },
        { label: 'Role', get: u => h('span', { class: 'chip' + (u.Role === 'Customer' ? '' : ' info') }, u.Role) },
        { label: 'Actions', cls: 'acts', get: u => [h('button', { class: 'btn xs', type: 'button', onclick: () => editUser(u) }, 'Edit'),
          h('button', { class: 'btn xs danger', type: 'button', disabled: u.UId === me.UId, onclick: () => deleteUser(u) }, 'Delete')] }
      ], rows, { empty: 'No user matches that exactly.', caption: 'Users' }));
  }
  async function editUser(u) {
    const r = await modal({ title: 'Edit user', body: userFields(u, false),
      actions: [{ label: 'Cancel', value: null }, { label: 'Save changes', value: 'ok', cls: 'acc', submit: true }],
      validate: f => validateUser(values(f), u.UId, false) });
    if (!r) return;
    const v = values(r.form);
    Object.assign(u, { FirstName: v.FirstName.trim(), LastName: v.LastName.trim(), userName: v.userName.trim(), Email: v.Email.trim(), Role: v.Role });
    db.save(); toast('You have edited the user successfully.', 'ok');
    if (u.UId === me.UId) me = u;
    if (!isStaff()) tab = 'home';
    render();
  }
  async function deleteUser(u) {
    if (!await confirmBox('Delete user?', `Delete ${u.FirstName} ${u.LastName} (${u.userName})?`, 'Delete', true)) return;
    D().users = D().users.filter(x => x.UId !== u.UId); db.save(); toast('User deleted.', 'ok'); render();
  }

  onReset(() => { db.reset(); me = null; tab = 'home'; Object.assign(ui, { q: '', field: '', sortIdx: '', sorted: false, order: null, info: '' }); render(); });
  render();
})();
