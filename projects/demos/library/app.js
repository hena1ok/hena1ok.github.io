// Library Management System — in-browser recreation of the C# / Entity Framework desktop app.
// Mirrors the original's Login, Home (book cards + search + sort), Books (CRUD) and Users screens,
// and its hand-written algorithms: linear and binary search; bubble, selection and insertion sort.
// Anything the original code does not do is marked on screen with Demo.gap().
(() => {
  'use strict';
  const { h, clear, store, toast, modal, field, input, select, values, table, initials, chrome, onReset, gap } = Demo;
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
  const freshUi = () => ({ q: '', field: '', sortIdx: '', sorted: false, order: null });
  const ui = freshUi();
  // Home shows Books/Users to Administrator, Manager, or anyone whose first name is "Admin" (Home.cs Home_Load).
  const isStaff = () => me && (me.Role === 'Administrator' || me.Role === 'Manager' || me.FirstName === 'Admin');

  // ---------- Algorithms (ports of SortingAlgorithm.cs and SearchingAlgorithm.cs) ----------
  const cmpStr = (a, b) => a.localeCompare(b, 'en'); // C# culture-aware string.Compare / CompareTo
  function bubbleSortByTitle(list) {
    const a = list.slice();
    for (let i = 0; i < a.length - 1; i++) {
      let swapped = false;
      for (let j = 0; j < a.length - 1 - i; j++)
        if (cmpStr(a[j].Title, a[j + 1].Title) > 0) { [a[j], a[j + 1]] = [a[j + 1], a[j]]; swapped = true; }
      if (!swapped) break; // early exit, as in the original
    }
    return a;
  }
  function selectionSortByAuthor(list) {
    const a = list.slice();
    for (let i = 0; i < a.length - 1; i++) {
      let min = i;
      for (let j = i + 1; j < a.length; j++) if (cmpStr(a[j].Author, a[min].Author) < 0) min = j;
      if (min !== i) [a[i], a[min]] = [a[min], a[i]];
    }
    return a;
  }
  function insertionSortByDate(list) {
    const a = list.slice();
    for (let i = 1; i < a.length; i++) {
      const key = a[i]; let j = i - 1;
      while (j >= 0 && a[j].date > key.date) { a[j + 1] = a[j]; j--; }
      a[j + 1] = key;
    }
    return a;
  }
  const SORTS = [['Bubble sort by title', bubbleSortByTitle], ['Selection sort by author', selectionSortByAuthor], ['Insertion sort by publication date', insertionSortByDate]];

  // Both searches return ONE value (the chosen field of the first result) or "". Home then shows every card whose
  // field contains that value, so "" (no match) leaves every card visible. Both quirks are copied from the original.
  // LinearSearchResults: books in database order, case-insensitive "contains" (the ISBN itself is not lowercased).
  function linearSearch(f, term) {
    const t = term.toLowerCase();
    const hit = D().books.find(b => (f === 'ISBN' ? b.ISBN : b[f].toLowerCase()).includes(t));
    return hit ? hit[f] : '';
  }
  // BinarySearchResult: loads books in database order and reads books[mid] BEFORE sorting the list on each pass,
  // so the first probe is on the unsorted list. Title compares only the first 10 characters, ignoring case;
  // Author and ISBN compare the whole trimmed value, ignoring case.
  function binarySearch(f, key) {
    const books = D().books.slice(), results = [];
    const ord = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    let left = 0, right = books.length - 1;
    while (left <= right) {
      const mid = left + ((right - left) >> 1);
      const book = books[mid];
      books.sort((a, b) => cmpStr(a[f], b[f]));
      const c = f === 'Title' ? Math.sign(book.Title.slice(0, 10).localeCompare(key.slice(0, 10), 'en', { sensitivity: 'accent' }))
        : ord(book[f].trim().toLowerCase(), key.trim().toLowerCase());
      if (c === 0) results.push(book);
      if (c < 0) left = mid + 1; else right = mid - 1;
    }
    return results.length ? results[0][f] : '';
  }

  // ---------- Rendering ----------
  function render() {
    if (!me) return renderLogin();
    const tabs = [{ id: 'home', label: 'Home' }];
    if (isStaff()) tabs.push({ id: 'books', label: 'Books' }, { id: 'users', label: 'Users' });
    const body = chrome({ root, appName: 'Library Management System', mark: 'LM', user: `${me.userName} · ${me.Email}`, role: me.Role,
      tabs, current: tab, onTab: t => { tab = t; render(); document.getElementById('app-body').focus(); },
      onSignOut: () => { me = null; tab = 'home'; Object.assign(ui, freshUi()); render(); } });
    ({ home: renderHome, books: renderBooks, users: renderUsers })[tab](body);
  }

  const SIGNUP_GAP = 'In the original, the login screen\'s Sign up button only shows the "already signed up" message: the branch that opens the sign-up form can never run, so new customers could not sign up there. The demo opens the form when the username box does not match an existing user, which is what the code was meant to do.';

  function renderLogin(msg) {
    clear(root);
    const err = h('p', { class: 'form-err', role: 'alert', hidden: !msg }, msg || '');
    const form = h('form', { class: 'form', novalidate: true },
      field('Username', input('u', { autocomplete: 'username' })),
      field('Password', input('p', { type: 'password', autocomplete: 'current-password' })),
      err,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn acc', type: 'submit' }, 'Log in'),
        h('button', { class: 'btn', type: 'button', onclick: () => signUpButton(values(form).u) }, 'Sign up'), gap(SIGNUP_GAP, true)));
    form.addEventListener('input', () => { err.hidden = true; }); // typing hides the error label, as in the original
    form.addEventListener('submit', e => {
      e.preventDefault();
      const v = values(form);
      // Exact match on username and password (SQL Server's default collation ignores case).
      const u = D().users.find(x => x.userName.toLowerCase() === v.u.toLowerCase() && x.Password.toLowerCase() === v.p.toLowerCase());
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
      h('div', { class: 'app-body' },
        gap('The demo-account list with one-click sign-in, and the role labels on it, are added so you can try each role.'),
        h('div', { class: 'signin' },
          h('div', { class: 'panel2' }, h('h2', null, 'Log in'), h('p', { class: 'sub-h' }, 'Use one of the demo accounts or your own sign-up.'), form),
          h('div', null, h('h2', null, 'Demo accounts'), h('p', { class: 'sub-h' }, 'Administrators and managers manage books and users. Customers browse, search and sort the catalogue.'),
            h('div', { class: 'accounts' }, accts)))));
  }

  // Login.cs guna2GradientTileButton2_Click: if the typed username exists, show this message.
  function signUpButton(typed) {
    if (D().users.some(u => u.userName.toLowerCase() === (typed || '').toLowerCase()))
      return toast('You have already signed up. If you forgot your username and password, please contact the administrator!');
    signUp();
  }
  async function signUp() {
    const r = await modal({ title: 'Sign up',
      body: [gap(SIGNUP_GAP + ' The profile picture is left out, so signing up works without one; the original throws an error if no picture is chosen.'), userFields({ Role: 'Customer' }, true)],
      actions: [{ label: 'Cancel', value: null }, { label: 'Sign up', value: 'ok', cls: 'acc', submit: true }] });
    if (!r) return;
    // No validation, as in the original: empty fields, unchecked confirm password and duplicate usernames are all saved.
    const v = values(r.form);
    D().users.push({ UId: D().nextUid++, FirstName: v.FirstName, LastName: v.LastName, userName: v.userName, Email: v.Email, Password: v.Password, Role: 'Customer' });
    db.save();
    toast('Congratulation! You signed up successfully!', 'ok');
  }
  function userFields(u, isNew) {
    return h('div', { class: 'form' },
      h('div', { class: 'grid2' }, field('First name', input('FirstName', { value: u.FirstName || '' })), field('Last name', input('LastName', { value: u.LastName || '' }))),
      h('div', { class: 'grid2' }, field('Username', input('userName', { value: u.userName || '', autocomplete: 'off' })), field('Email', input('Email', { value: u.Email || '' }))),
      isNew ? h('div', { class: 'grid2' }, field('Password', input('Password', { type: 'password', autocomplete: 'new-password' })), field('Confirm password', input('Confirm', { type: 'password', autocomplete: 'new-password' }))) : null,
      // The original always locks the role box (SignUp.cs Disable), also for administrators.
      field('Role', select('Role', ['Customer', 'Manager', 'Administrator'], u.Role, { disabled: true }), isNew ? 'New accounts start as Customer, as in the original.' : 'The role box is locked, as in the original.'));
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
    let shown = list, info = '';
    if (ui.sortIdx !== '') info = `${SORTS[+ui.sortIdx][0]}.`;
    if (ui.q.trim()) {
      if (!ui.field) {
        const t = ui.q.trim().toLowerCase();
        shown = list.filter(b => [b.Title, b.Author, b.ISBN].some(x => x.toLowerCase().includes(t)));
        info = 'No search field picked: plain filter on title, author and ISBN.';
      } else {
        const f = ui.field, name = ui.sorted ? 'Binary search' : 'Linear search';
        const found = (ui.sorted ? binarySearch : linearSearch)(f, ui.q);
        const t = found.trim().toLowerCase();
        shown = list.filter(b => b[f].toLowerCase().includes(t));
        info = found ? `${name} on ${f} returned “${found}”; showing books whose ${f === 'ISBN' ? 'ISBN' : f.toLowerCase()} contains it.`
          : `${name} on ${f} found nothing, so every book stays visible (as in the original).`;
      }
    }
    const search = h('input', { type: 'search', id: 'lib-q', class: 'inp', value: ui.q, placeholder: 'Search books', autocomplete: 'off' });
    search.addEventListener('input', () => { ui.q = search.value; refresh(); });
    const fieldSel = select('field', [['', 'None (plain filter)'], 'Title', 'Author', 'ISBN'], ui.field, { id: 'lib-field', class: 'inp' });
    fieldSel.addEventListener('change', () => { ui.field = fieldSel.value; refresh(); });
    // No "unsorted" option: as in the original, once any sort is applied, search stays binary for this session.
    const sortSel = select('sort', [['', 'Choose a sort'], ['0', 'Title (bubble sort)'], ['1', 'Author (selection sort)'], ['2', 'Publication date (insertion sort)']], ui.sortIdx, { id: 'lib-sort', class: 'inp' });
    sortSel.options[0].disabled = true;
    sortSel.addEventListener('change', () => {
      ui.sortIdx = sortSel.value;
      ui.order = SORTS[+sortSel.value][1](D().books).map(b => b.BID); ui.sorted = true;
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
      gap('Book cards also show the author, ISBN and year, and use generated covers; the original cards show only the uploaded cover image and the title. The line naming the algorithm that ran, and the role badge in the header, are added to explain what is happening.'),
      h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Catalogue'), h('p', { class: 'sub-h' }, `${D().books.length} books. Pick a search field to use the search algorithms; sort first to switch from linear to binary search.`))),
      h('div', { class: 'toolbar' },
        h('div', { class: 'field' }, h('label', { for: 'lib-q' }, 'Search'), search),
        h('div', { class: 'field narrow' }, h('label', { for: 'lib-field' }, 'Search field'), fieldSel),
        h('div', { class: 'field narrow' }, h('label', { for: 'lib-sort' }, 'Sort by'), sortSel)),
      h('p', { class: 'algo', role: 'status' }, info ? [h('span', { class: 'chip info' }, 'Algorithm'), gap('The original shows no status line; the demo names the algorithm and the value it returned.', true)] : null, ' ', info || 'Showing books in the order they were added.'),
      shown.length ? h('ul', { class: 'books', 'aria-label': 'Books' }, shown.map(b => h('li', { class: 'book' }, cover(b),
        h('div', { class: 'b-meta' }, h('h3', null, b.Title), h('p', null, b.Author), h('p', { class: 'mono' }, b.ISBN + ' · ' + b.date.slice(0, 4))))))
        : h('div', { class: 'empty' }, 'No books match that search.'));
  }

  // ---- Books: create, update, delete (staff). As in the original: no validation, no messages, no confirmation.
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
    body.append(
      gap('Cover images are left out, so books save without one; the original throws an error if no cover is picked.'),
      h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Books'), h('p', { class: 'sub-h' }, 'Add, edit and delete book records. Delete removes every book with that ISBN, as in the original.')),
        h('button', { class: 'btn sm acc', type: 'button', onclick: () => editBook(null) }, '+ Add book')), t);
  }
  async function editBook(b) {
    const body = h('div', { class: 'form' },
      field('Title', input('Title', { value: b ? b.Title : '' })),
      field('Author', input('Author', { value: b ? b.Author : '' })),
      h('div', { class: 'grid2' }, field('ISBN', input('ISBN', { value: b ? b.ISBN : '', class: 'mono' })),
        field('Publication date', input('date', { type: 'date', value: b ? b.date : new Date().toISOString().slice(0, 10) }))));
    const r = await modal({ title: b ? 'Edit book' : 'Add book', body,
      actions: [{ label: 'Cancel', value: null }, { label: b ? 'Save changes' : 'Save', value: 'ok', cls: 'acc', submit: true }] });
    if (!r) return;
    const v = values(r.form);
    const rec = { Title: v.Title, Author: v.Author, ISBN: v.ISBN, date: v.date || new Date().toISOString().slice(0, 10) };
    if (b) Object.assign(b, rec); else D().books.push({ BID: D().nextBid++, ...rec });
    db.save(); render();
  }
  function deleteBook(b) {
    D().books = D().books.filter(x => x.ISBN !== b.ISBN); db.save(); render();
  }

  // ---- Users (staff)
  let userQ = '', lastUserIds = null;
  function renderUsers(body) {
    // Exact, case-insensitive match tried in the original's order: email, first name, last name, username.
    // If nothing matches, the grid keeps what it showed before, as in the original.
    const q = userQ.trim().toLowerCase();
    if (!q) lastUserIds = null;
    else for (const k of ['Email', 'FirstName', 'LastName', 'userName']) {
      const r = D().users.filter(u => u[k].toLowerCase() === q);
      if (r.length) { lastUserIds = r.map(u => u.UId); break; }
    }
    const rows = lastUserIds ? D().users.filter(u => lastUserIds.includes(u.UId)) : D().users;
    const s = h('input', { type: 'search', class: 'inp', id: 'u-q', value: userQ, placeholder: 'Exact email, first name, last name or username' });
    s.addEventListener('input', () => { userQ = s.value; clear(body); renderUsers(body); const el = document.getElementById('u-q'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); });
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Users'), h('p', { class: 'sub-h' }, 'Accounts and roles. Passwords are hidden in this demo.'))),
      h('div', { class: 'toolbar' }, h('div', { class: 'field' }, h('label', { for: 'u-q' }, 'Find user ', gap('The original has this search box, but its panel is never made visible, so it cannot be used there.', true)), s)),
      table([
        { label: 'ID', get: u => String(u.UId), cls: 'num' },
        { label: 'Name', get: u => `${u.FirstName} ${u.LastName}` },
        { label: 'Username', get: u => u.userName },
        { label: 'Email', get: u => u.Email },
        { label: 'Role', get: u => h('span', { class: 'chip' + (u.Role === 'Customer' ? '' : ' info') }, u.Role) },
        { label: 'Actions', cls: 'acts', get: u => [h('button', { class: 'btn xs', type: 'button', onclick: () => editUser(u) }, 'Edit'),
          h('button', { class: 'btn xs danger', type: 'button', onclick: () => deleteUser(u) }, 'Delete')] }
      ], rows, { caption: 'Users' }));
  }
  async function editUser(u) {
    const r = await modal({ title: 'Edit user', body: userFields(u, false),
      actions: [{ label: 'Cancel', value: null }, { label: 'Save changes', value: 'ok', cls: 'acc', submit: true }] });
    if (!r) return;
    const v = values(r.form); // no validation, as in the original; the role cannot change (its box is locked)
    Object.assign(u, { FirstName: v.FirstName, LastName: v.LastName, userName: v.userName, Email: v.Email });
    db.save(); toast('You have edited successfully!', 'ok');
    if (u.UId === me.UId) me = u;
    render();
  }
  function deleteUser(u) {
    // No confirmation and no message, as in the original.
    D().users = D().users.filter(x => x.UId !== u.UId); db.save(); render();
  }

  onReset(() => { db.reset(); me = null; tab = 'home'; userQ = ''; lastUserIds = null; Object.assign(ui, freshUi()); render(); });
  render();
})();
