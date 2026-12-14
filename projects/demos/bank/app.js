// Online Bank Management System (OBMS) — in-browser recreation of the Spring Boot + Spring Security app.
// Customer, teller and admin portals; deposits, withdrawals and transfers follow the rules and messages
// of the original TransactionController (/transactions/create).
(() => {
  'use strict';
  const { h, clear, store, toast, modal, confirmBox, field, input, select, values, table, money, dt, day, initials, chrome, onReset } = Demo;
  const root = document.getElementById('app');
  const cur = n => money(n, 'ETB');
  const acctNo = () => String(Math.floor(Math.random() * 1e9)).padStart(10, '0'); // 10-digit, zero-padded, as AccountService does

  const now = Date.now(), daysAgo = n => new Date(now - n * 864e5).toISOString();
  const seed = () => ({
    next: { user: 6, acct: 6, tx: 9, loan: 4, atm: 4, branch: 3 },
    users: [
      { id: 1, username: 'customer', password: 'demo1234', email: 'selam.sample@bank.example', firstName: 'Selam', lastName: 'Sample', phone: '0900000001', address: 'Sample Street 1, Addis Ababa', dob: '1998-04-12', accountType: 'Savings', roles: ['ROLE_USER'], enabled: true, registered: daysAgo(40) },
      { id: 2, username: 'teller', password: 'demo1234', email: 'teller.demo@bank.example', firstName: 'Teller', lastName: 'Demo', phone: '0900000002', address: 'Branch Road 5', dob: '1990-09-30', accountType: 'Current', roles: ['ROLE_TELLER'], enabled: true, registered: daysAgo(90) },
      { id: 3, username: 'admin', password: 'demo1234', email: 'admin.demo@bank.example', firstName: 'Admin', lastName: 'Demo', phone: '0900000003', address: 'Head Office', dob: '1985-01-15', accountType: 'Current', roles: ['ROLE_ADMIN'], enabled: true, registered: daysAgo(120) },
      { id: 4, username: 'yonas', password: 'demo1234', email: 'yonas.example@bank.example', firstName: 'Yonas', lastName: 'Example', phone: '0900000004', address: 'Example Avenue 9', dob: '2000-11-02', accountType: 'Savings', roles: ['ROLE_USER'], enabled: true, registered: daysAgo(12) },
      { id: 5, username: 'marta', password: 'demo1234', email: 'marta.placeholder@bank.example', firstName: 'Marta', lastName: 'Placeholder', phone: '0900000005', address: 'Placeholder Lane 3', dob: '1995-06-21', accountType: 'Fixed Deposit', roles: ['ROLE_USER'], enabled: true, registered: daysAgo(3) }
    ],
    accounts: [
      { id: 1, number: '0482913307', name: 'Everyday savings', type: 'Savings', balance: 18450.75, opened: day(daysAgo(40)), userId: 1 },
      { id: 2, number: '0730015526', name: 'Household', type: 'Checking', balance: 3200, opened: day(daysAgo(25)), userId: 1 },
      { id: 3, number: '0119284460', name: 'Main account', type: 'Savings', balance: 9100, opened: day(daysAgo(12)), userId: 4 },
      { id: 4, number: '0904417832', name: 'Term savings', type: 'Savings', balance: 52000, opened: day(daysAgo(3)), userId: 5 },
      { id: 5, number: '0365520194', name: 'Operating', type: 'Checking', balance: 1500, opened: day(daysAgo(90)), userId: 2 }
    ],
    transactions: [
      { id: 1, amount: 20000, type: 'DEPOSIT', status: 'COMPLETED', description: 'Opening cash deposit', src: 1, dst: 1, userId: 2, date: daysAgo(39) },
      { id: 2, amount: 1549.25, type: 'WITHDRAWAL', status: 'COMPLETED', description: 'Cash withdrawal', src: 1, dst: 1, userId: 1, date: daysAgo(30) },
      { id: 3, amount: 3000, type: 'TRANSFER', status: 'COMPLETED', description: 'Monthly household budget', src: 1, dst: 2, userId: 1, date: daysAgo(24) },
      { id: 4, amount: 200, type: 'DEPOSIT', status: 'COMPLETED', description: 'Cash top-up', src: 2, dst: 2, userId: 2, date: daysAgo(20) },
      { id: 5, amount: 9100, type: 'DEPOSIT', status: 'COMPLETED', description: 'Opening deposit', src: 3, dst: 3, userId: 2, date: daysAgo(12) },
      { id: 6, amount: 1200, type: 'TRANSFER', status: 'COMPLETED', description: 'Rent share', src: 1, dst: 3, userId: 1, date: daysAgo(6) },
      { id: 7, amount: 1200, type: 'TRANSFER', status: 'COMPLETED', description: 'Rent share returned', src: 3, dst: 1, userId: 4, date: daysAgo(5) },
      { id: 8, amount: 52000, type: 'DEPOSIT', status: 'COMPLETED', description: 'Term deposit', src: 4, dst: 4, userId: 2, date: daysAgo(3) }
    ],
    loans: [
      { id: 1, userId: 1, amount: 60000, rate: 11.5, term: 36, duration: 36, type: 'PERSONAL_LOAN', purpose: 'Laptop and home office', status: 'APPROVED', start: day(daysAgo(30)) },
      { id: 2, userId: 4, amount: 250000, rate: 9.75, term: 120, duration: 120, type: 'HOME_LOAN', purpose: 'Apartment down payment', status: 'PENDING', start: day(daysAgo(2)) },
      { id: 3, userId: 5, amount: 40000, rate: 7, term: 24, duration: 24, type: 'STUDENT_LOAN', purpose: 'Postgraduate tuition', status: 'PENDING', start: day(daysAgo(1)) }
    ],
    atms: [
      { id: 1, location: 'Sample Square, main entrance', cash: 480000, maxTx: 10000, daily: 20000, status: 'ONLINE', denoms: { 100: 3200, 200: 800 } },
      { id: 2, location: 'Example Mall, ground floor', cash: 125000, maxTx: 10000, daily: 20000, status: 'MAINTENANCE', denoms: { 100: 650, 200: 300 } },
      { id: 3, location: 'Demo University campus', cash: 0, maxTx: 5000, daily: 10000, status: 'OFFLINE', denoms: {} }
    ],
    branches: [
      { id: 1, name: 'Head Office', address: 'Sample Street 100, Addis Ababa' },
      { id: 2, name: 'Example Branch', address: 'Example Avenue 21, Addis Ababa' }
    ]
  });
  const db = store('bank', seed);
  const D = () => db.data;
  const nextId = k => D().next[k]++;
  const userOf = id => D().users.find(u => u.id === id);
  const acctOf = id => D().accounts.find(a => a.id === +id);
  const full = u => u ? `${u.firstName} ${u.lastName}` : '(deleted)';

  let me = null, tab = 'dash';
  const has = r => me && me.roles.includes(r);
  const role = () => has('ROLE_ADMIN') ? 'admin' : has('ROLE_TELLER') ? 'teller' : 'customer';
  const staff = () => role() !== 'customer';
  const visibleAccounts = () => staff() ? D().accounts : D().accounts.filter(a => a.userId === me.id);

  const TABS = {
    customer: [['dash', 'Dashboard'], ['accounts', 'My Account'], ['tx', 'My Transactions'], ['loans', 'My Loans'], ['atms', 'ATMs'], ['branches', 'Branches'], ['profile', 'Profile']],
    teller: [['dash', 'Dashboard'], ['tx', 'Transactions'], ['accounts', 'Customer Accounts'], ['loans', 'Loans'], ['atms', 'ATMs'], ['branches', 'Branches']],
    admin: [['dash', 'Overview'], ['users', 'Manage Users'], ['accounts', 'Manage Accounts'], ['tx', 'Transactions'], ['loans', 'Loans'], ['atms', 'ATM Services'], ['branches', 'Branches']]
  };
  function render() {
    if (!me) return renderLogin();
    const r = role();
    const body = chrome({ root, appName: 'OBMS', mark: 'OB', user: me.username, role: { customer: 'Customer', teller: 'Teller', admin: 'Admin' }[r],
      tabs: TABS[r].map(([id, label]) => ({ id, label })), current: tab, onTab: t => { tab = t; render(); document.getElementById('app-body').focus(); },
      onSignOut: () => { me = null; tab = 'dash'; renderLogin(null, 'You have successfully logged out! Thank you for using our online banking services.'); } });
    ({ dash: r === 'admin' ? adminDash : r === 'teller' ? tellerDash : custDash, accounts: accountsView, tx: txView, loans: loansView,
      atms: atmsView, branches: branchesView, profile: profileView, users: usersView })[tab](body);
  }

  // ---------- Login & sign-up ----------
  function signIn(u) { me = u; tab = 'dash'; render(); }
  function renderLogin(msg, ok) {
    clear(root);
    const err = h('p', { class: 'form-err', role: 'alert', hidden: !msg }, msg || '');
    const form = h('form', { class: 'form', novalidate: true },
      ok ? h('p', { class: 'form-ok' }, ok) : null,
      field('Username', input('username', { autocomplete: 'username' })),
      field('Password', input('password', { type: 'password', autocomplete: 'current-password' })),
      err,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn acc', type: 'submit' }, 'Login'),
        h('button', { class: 'btn', type: 'button', onclick: renderSignup }, 'Sign up here')));
    form.addEventListener('submit', e => {
      e.preventDefault(); const v = values(form);
      const u = D().users.find(x => x.username === v.username.trim() && x.password === v.password);
      if (!u) { err.textContent = 'Invalid username or password.'; err.hidden = false; return; }
      if (!u.enabled) { err.textContent = 'This user is deactivated. Ask an administrator to activate it.'; err.hidden = false; return; }
      signIn(u);
    });
    const accts = [1, 2, 3].map(userOf).filter(Boolean).map(u => {
      const r = u.roles.includes('ROLE_ADMIN') ? 'Admin' : u.roles.includes('ROLE_TELLER') ? 'Teller' : 'Customer';
      return h('button', { type: 'button', class: 'acct', onclick: () => u.enabled ? signIn(u) : renderLogin('This user is deactivated. Ask an administrator to activate it.') },
        h('span', { class: 'av', 'aria-hidden': 'true' }, initials(full(u))), h('b', null, `${r}: ${full(u)}`),
        h('small', null, `${u.username} / ${u.password}`), h('span', { class: 'go' }, 'Sign in →'));
    });
    root.append(h('div', { class: 'app-bar' }, h('div', { class: 'app-name' }, h('i', { 'aria-hidden': 'true' }, 'OB'), 'OBMS · Online Bank Management System')),
      h('div', { class: 'app-body' }, h('div', { class: 'signin' },
        h('div', { class: 'panel2' }, h('h2', null, 'Login'), h('p', { class: 'sub-h' }, 'Each role lands on its own dashboard after login.'), form),
        h('div', null, h('h2', null, 'Demo accounts'), h('p', { class: 'sub-h' }, 'Customers move money between their own accounts. Tellers serve any customer account. Admins manage users, accounts, loans, ATMs and branches.'),
          h('div', { class: 'accounts' }, accts)))));
  }
  function renderSignup() {
    clear(root);
    const err = h('p', { class: 'form-err', role: 'alert', hidden: true });
    const form = h('form', { class: 'form', novalidate: true },
      h('div', { class: 'grid2' }, field('Username', input('username', { autocomplete: 'username' })), field('Email', input('email', { type: 'email', autocomplete: 'email' }))),
      h('div', { class: 'grid2' }, field('Password', input('password', { type: 'password', autocomplete: 'new-password' })), field('Confirm Password', input('confirm', { type: 'password', autocomplete: 'new-password' }))),
      h('div', { class: 'grid2' }, field('First Name', input('firstName')), field('Last Name', input('lastName'))),
      h('div', { class: 'grid2' }, field('Phone Number', input('phone', { inputmode: 'numeric' }), '10 to 15 digits'), field('Date of Birth', input('dob', { type: 'date' }))),
      field('Address', input('address')),
      field('Account Type', select('accountType', [['', 'Select account type'], 'Savings', 'Current', 'Fixed Deposit'], '')),
      err,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn acc', type: 'submit' }, 'Sign Up'), h('button', { class: 'btn', type: 'button', onclick: () => renderLogin() }, 'Already have an account? Login here')));
    form.addEventListener('submit', e => {
      e.preventDefault(); const v = values(form);
      const req = [['username', 'Username is required'], ['password', 'Password is required'], ['email', 'Email is required'], ['firstName', 'First name is required'], ['lastName', 'Last name is required'], ['phone', 'Phone number is required'], ['address', 'Address is required'], ['dob', 'Date of birth is required'], ['accountType', 'Account type is required']];
      let m = req.find(([k]) => !String(v[k] || '').trim());
      m = m ? m[1]
        : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim()) ? 'Email should be valid'
        : !/^\d{10,15}$/.test(v.phone.trim()) ? 'Phone number must be between 10 and 15 digits'
        : v.password !== v.confirm ? 'Passwords do not match'
        : D().users.some(u => u.username === v.username.trim()) ? 'Username is already taken'
        : D().users.some(u => u.email.toLowerCase() === v.email.trim().toLowerCase()) ? 'Email is already in use' : null;
      if (m) { err.textContent = m; err.hidden = false; return; }
      D().users.push({ id: nextId('user'), username: v.username.trim(), password: v.password, email: v.email.trim(), firstName: v.firstName.trim(), lastName: v.lastName.trim(), phone: v.phone.trim(), address: v.address.trim(), dob: v.dob, accountType: v.accountType, roles: ['ROLE_USER'], enabled: true, registered: new Date().toISOString() });
      db.save(); renderLogin(null, 'Account created. Log in, then open a bank account from My Account.');
    });
    root.append(h('div', { class: 'app-bar' }, h('div', { class: 'app-name' }, h('i', { 'aria-hidden': 'true' }, 'OB'), 'OBMS · Sign Up')),
      h('div', { class: 'app-body' }, h('div', { class: 'panel2', style: 'max-width:720px' }, h('h2', null, 'Sign Up'), h('p', { class: 'sub-h' }, 'New users get the customer role.'), form)));
  }

  // ---------- Dashboards ----------
  const go = t => () => { tab = t; render(); };
  function custDash(body) {
    const mine = visibleAccounts();
    const total = mine.reduce((a, x) => a + x.balance, 0);
    body.append(h('h2', null, `Welcome, ${me.username}!`), h('p', { class: 'sub-h' }, 'Manage your finances effortlessly.'),
      h('dl', { class: 'stats' },
        h('div', { class: 'stat' }, h('dt', null, 'Total balance'), h('dd', null, cur(total))),
        h('div', { class: 'stat' }, h('dt', null, 'Accounts'), h('dd', null, String(mine.length))),
        h('div', { class: 'stat' }, h('dt', null, 'Loans'), h('dd', null, String(D().loans.filter(l => l.userId === me.id).length)))),
      h('div', { class: 'panels' },
        h('div', { class: 'panel2' }, h('h3', null, 'Personal Banking'), h('p', { class: 'muted', style: 'margin-bottom:12px' }, 'See balances and open a new account.'), h('button', { class: 'btn sm acc', type: 'button', onclick: go('accounts') }, 'View Accounts')),
        h('div', { class: 'panel2' }, h('h3', null, 'ATM & Transactions'), h('p', { class: 'muted', style: 'margin-bottom:12px' }, 'Deposit, withdraw and transfer between your accounts.'), h('div', { class: 'btn-row' }, h('button', { class: 'btn sm acc', type: 'button', onclick: go('tx') }, 'View Transactions'), h('button', { class: 'btn sm', type: 'button', onclick: go('atms') }, 'Find ATM Locations'))),
        h('div', { class: 'panel2' }, h('h3', null, 'Loan Services'), h('p', { class: 'muted', style: 'margin-bottom:12px' }, 'Apply for a personal, home, auto, student or business loan.'), h('button', { class: 'btn sm', type: 'button', onclick: go('loans') }, 'Apply for a Loan')),
        h('div', { class: 'panel2' }, h('h3', null, 'Recent activity'), recentList(D().transactions.filter(t => mine.some(a => a.id === t.src || a.id === t.dst)).slice(-4).reverse()))));
  }
  function recentList(list) {
    if (!list.length) return h('p', { class: 'muted' }, 'No transactions yet.');
    return h('ul', { class: 'recent' }, list.map(t => h('li', null, h('span', null, `${t.type} · ${t.description}`), h('b', null, cur(t.amount)))));
  }
  function tellerDash(body) {
    body.append(h('h2', null, 'Teller Dashboard'), h('p', { class: 'sub-h' }, `Signed in as ${me.username}. Serve any customer account.`),
      h('dl', { class: 'stats' },
        h('div', { class: 'stat' }, h('dt', null, 'Customer Accounts'), h('dd', null, String(D().accounts.length), h('small', null, ' managed'))),
        h('div', { class: 'stat' }, h('dt', null, 'Transactions'), h('dd', null, String(D().transactions.length), h('small', null, ' processed'))),
        h('div', { class: 'stat' }, h('dt', null, 'Loans'), h('dd', null, String(D().loans.length), h('small', null, ' on file')))),
      h('div', { class: 'panel2' }, h('h3', null, 'Process New Transaction'), h('p', { class: 'sub-h' }, 'Deposit, withdraw or transfer on any customer account.'), txForm()));
  }
  function adminDash(body) {
    const recent = D().users.slice().sort((a, b) => b.registered.localeCompare(a.registered)).slice(0, 10);
    body.append(h('h2', null, `Welcome, ${me.username}!`), h('p', { class: 'sub-h' }, 'Here’s an overview of recent activities and system statistics.'),
      h('dl', { class: 'stats' },
        [['Users', D().users.length, 'Registered Users', 'users'], ['Loans', D().loans.length, 'Loans', 'loans'], ['Transactions', D().transactions.length, 'Processed', 'tx'], ['ATMs', D().atms.length, 'ATM Locations', 'atms']]
          .map(([k, n, s, t]) => h('div', { class: 'stat' }, h('dt', null, k), h('dd', null, String(n), h('small', null, ' ' + s)), h('button', { class: 'linkbtn', type: 'button', style: 'font-size:13px;margin-top:8px', onclick: go(t) }, 'Manage →')))),
      h('div', { class: 'panels' },
        h('div', { class: 'panel2' }, h('h3', null, 'Recent User Registrations'), h('ul', { class: 'recent' }, recent.map(u => h('li', null, h('span', null, u.username), h('span', { class: 'muted' }, day(u.registered)))))),
        h('div', { class: 'panel2' }, h('h3', null, 'Pending loan applications'),
          (() => { const p = D().loans.filter(l => l.status === 'PENDING'); return p.length ? h('ul', { class: 'recent' }, p.map(l => h('li', null, h('span', null, `${full(userOf(l.userId))} · ${l.type.replace(/_/g, ' ').toLowerCase()}`), h('b', null, cur(l.amount))))) : h('p', { class: 'muted' }, 'None.'); })(),
          h('button', { class: 'btn sm', type: 'button', style: 'margin-top:12px', onclick: go('loans') }, 'Review loans'))));
  }

  // ---------- Transactions ----------
  function txForm() {
    const accounts = visibleAccounts();
    const label = a => staff() ? `${a.number} · ${full(userOf(a.userId))} (${userOf(a.userId)?.username || '-'}) · ${cur(a.balance)}` : `${a.number} · ${a.name} · ${cur(a.balance)}`;
    const opts = list => [['', 'Select your account'], ...list.map(a => [a.id, label(a)])];
    const err = h('p', { class: 'form-err', role: 'alert', hidden: true });
    const okBox = h('p', { class: 'form-ok', role: 'status', hidden: true });
    const srcSel = select('accountId', opts(accounts), ''), dstSel = select('destinationAccountId', opts(accounts), '');
    const typeSel = select('transactionType', [['', 'Select transaction type'], ['DEPOSIT', 'Deposit'], ['WITHDRAWAL', 'Withdrawal'], ['TRANSFER', 'Transfer']], '');
    const dstField = field('Destination Account *', dstSel, 'Required for transfer transactions only.'); dstField.hidden = true;
    typeSel.addEventListener('change', () => { dstField.hidden = typeSel.value !== 'TRANSFER'; });
    let searchBox = null;
    if (staff()) {
      const s = h('input', { type: 'search', class: 'inp', placeholder: 'Filter by owner username or phone' });
      s.addEventListener('input', () => {
        const t = s.value.trim().toLowerCase();
        const list = D().accounts.filter(a => { const u = userOf(a.userId); return !t || (u && (u.username.toLowerCase().includes(t) || u.phone.includes(t))); });
        for (const sel of [srcSel, dstSel]) { const keep = sel.value; clear(sel); opts(list).forEach(([v, l]) => sel.append(h('option', { value: v, selected: String(v) === keep }, l))); }
      });
      searchBox = field('Search accounts', s);
    }
    const form = h('form', { class: 'form', novalidate: true },
      searchBox,
      h('div', { class: 'grid2' }, field('Amount *', input('amount', { type: 'number', step: '0.01', min: '0', inputmode: 'decimal' }), 'Enter a positive amount.'), field('Transaction Type *', typeSel)),
      field('Source Account *', srcSel, staff() ? 'All customer accounts.' : 'Your available accounts for deposit/withdrawal or transfer.'),
      dstField,
      field('Description', h('textarea', { name: 'description', placeholder: 'Details about the transaction (required)' })),
      err, okBox,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn acc', type: 'submit' }, 'Create Transaction')));
    form.addEventListener('submit', e => {
      e.preventDefault(); err.hidden = okBox.hidden = true;
      const v = values(form); const amt = Math.round(parseFloat(v.amount) * 100) / 100;
      const fail = m => { err.textContent = m; err.hidden = false; };
      // Same order and wording as TransactionController
      if (!(amt > 0)) return fail('Amount must be greater than zero.');
      if (!v.transactionType || !v.description.trim()) return fail('Transaction type and description are required.');
      const t = v.transactionType;
      if ((t === 'DEPOSIT' || t === 'WITHDRAWAL') && !v.accountId) return fail('Account ID is required for deposits and withdrawals.');
      if (t === 'TRANSFER' && (!v.accountId || !v.destinationAccountId)) return fail('Both source and destination account IDs are required for transfers.');
      if (t === 'TRANSFER' && v.accountId === v.destinationAccountId) return fail('Source and destination accounts cannot be the same for transfers.');
      const src = acctOf(v.accountId), dst = t === 'TRANSFER' ? acctOf(v.destinationAccountId) : src;
      if (!src) return fail('Invalid transaction data: Source account not found');
      if (!dst) return fail('Invalid transaction data: Destination account not found');
      if (t === 'WITHDRAWAL' && src.balance < amt) return fail('Invalid transaction data: Insufficient balance for withdrawal');
      if (t === 'TRANSFER' && src.balance < amt) return fail('Invalid transaction data: Insufficient balance for transfer');
      if (t === 'DEPOSIT') src.balance += amt;
      else if (t === 'WITHDRAWAL') src.balance -= amt;
      else { src.balance -= amt; dst.balance += amt; }
      src.balance = Math.round(src.balance * 100) / 100; dst.balance = Math.round(dst.balance * 100) / 100;
      D().transactions.push({ id: nextId('tx'), amount: amt, type: t, status: 'COMPLETED', description: v.description.trim(), src: src.id, dst: dst.id, userId: me.id, date: new Date().toISOString() });
      db.save(); toast('Transaction created successfully!', 'ok'); render();
    });
    if (!accounts.length) return h('div', { class: 'empty' }, 'No accounts yet. Open one under My Account first.');
    return form;
  }
  function txView(body) {
    const mineIds = new Set(visibleAccounts().map(a => a.id));
    const list = (role() === 'admin' ? D().transactions : role() === 'teller' ? D().transactions : D().transactions.filter(t => mineIds.has(t.src) || mineIds.has(t.dst))).slice().reverse();
    const sign = t => t.type === 'DEPOSIT' ? 1 : t.type === 'WITHDRAWAL' ? -1 : (role() === 'customer' && mineIds.has(t.dst) && !mineIds.has(t.src) ? 1 : role() === 'customer' && mineIds.has(t.src) && !mineIds.has(t.dst) ? -1 : 0);
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Transaction Management'), h('p', { class: 'sub-h' }, staff() ? 'All transactions. Use the form to serve any account.' : 'Deposit, withdraw and transfer between your own accounts.'))),
      h('div', { class: 'panels tx-layout' },
        h('div', { class: 'panel2' }, h('h3', null, 'Create Transaction'), txForm()),
        h('div', null, h('h3', null, staff() ? 'All Transactions' : 'Your Transactions'),
          table([
            { label: 'ID', cls: 'num', get: t => String(t.id) },
            staff() ? { label: 'User', get: t => userOf(t.userId)?.username || '(deleted)' } : null,
            { label: 'Type', get: t => h('span', { class: 'chip ' + (t.type === 'DEPOSIT' ? 'ok' : t.type === 'WITHDRAWAL' ? 'warn' : 'info') }, t.type) },
            { label: 'Accounts', get: t => h('span', { class: 'mono' }, t.type === 'TRANSFER' ? `${acctOf(t.src)?.number || '—'} → ${acctOf(t.dst)?.number || '—'}` : acctOf(t.src)?.number || '—') },
            { label: 'Amount', cls: 'num', get: t => { const s = sign(t); return h('span', { class: s > 0 ? 'pos' : s < 0 ? 'neg' : '' }, (s > 0 ? '+' : s < 0 ? '−' : '') + cur(t.amount)); } },
            { label: 'Description', get: t => t.description },
            { label: 'Date', get: t => dt(t.date) },
            { label: 'Status', get: t => h('span', { class: 'chip ok' }, t.status) }
          ].filter(Boolean), list, { empty: 'No transactions found for this user.', caption: 'Transactions' }))));
  }

  // ---------- Accounts ----------
  function accountsView(body) {
    const list = role() === 'customer' ? D().accounts.filter(a => a.userId === me.id) : D().accounts;
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Accounts'), h('p', { class: 'sub-h' }, role() === 'customer' ? 'Your bank accounts.' : 'All customer accounts.')),
      h('button', { class: 'btn sm acc', type: 'button', onclick: () => editAccount(null) }, 'Create New Account')),
      table([
        { label: 'ID', cls: 'num', get: a => String(a.id) },
        { label: 'Account Name', get: a => a.name },
        { label: 'Account Number', get: a => h('span', { class: 'mono' }, a.number) },
        staff() ? { label: 'Owner', get: a => full(userOf(a.userId)) } : null,
        { label: 'Account Type', get: a => a.type },
        { label: 'Balance', cls: 'num', get: a => cur(a.balance) },
        { label: 'Opened', get: a => a.opened },
        role() === 'admin' ? { label: 'Actions', cls: 'acts', get: a => [h('button', { class: 'btn xs', type: 'button', onclick: () => editAccount(a) }, 'Edit'), h('button', { class: 'btn xs danger', type: 'button', onclick: () => delAccount(a) }, 'Delete')] } : null
      ].filter(Boolean), list, { empty: 'No accounts yet. Create one to start.', caption: 'Accounts' }));
  }
  async function editAccount(a) {
    const isNew = !a;
    const owner = staff() && isNew ? field('Select User Email', select('owner', [['', 'Please select a user email.'], ...D().users.filter(u => u.roles.includes('ROLE_USER')).map(u => [u.id, `${u.email} (${u.username})`])], '')) : null;
    const body = h('div', { class: 'form' }, owner,
      h('div', { class: 'grid2' }, field('Account Number', input('number', { value: a ? a.number : 'Generated on save', readonly: true, class: 'mono' }), isNew ? 'Account number is generated automatically.' : null),
        field('Date Opened', input('opened', { value: a ? a.opened : day(new Date()), readonly: true }))),
      field('Account Name', input('name', { value: a ? a.name : '' })),
      h('div', { class: 'grid2' }, field('Account Type', select('type', ['Savings', 'Checking'], a ? a.type : 'Savings')),
        field(isNew ? 'Initial Deposit Amount' : 'Balance', input('balance', { type: 'number', step: '0.01', min: '0', value: a ? a.balance : '' }))));
    const r = await modal({ title: isNew ? 'Create Account' : 'Update Account', body, actions: [{ label: 'Cancel', value: null }, { label: isNew ? 'Create' : 'Update', value: 'ok', cls: 'acc', submit: true }],
      validate: f => {
        const v = values(f); const b = parseFloat(v.balance);
        if (owner && !v.owner) return 'Please select a user email.';
        if (!v.name.trim()) return 'Account name is required.';
        if (isNaN(b)) return 'Balance cannot be null';
        if (b < 0) return 'Balance must not be negative.';
        if (b === 0) return 'Balance must be positive';
        return null;
      } });
    if (!r) return;
    const v = values(r.form); const b = Math.round(parseFloat(v.balance) * 100) / 100;
    if (isNew) D().accounts.push({ id: nextId('acct'), number: acctNo(), name: v.name.trim(), type: v.type, balance: b, opened: day(new Date()), userId: owner ? +v.owner : me.id });
    else Object.assign(a, { name: v.name.trim(), type: v.type, balance: b });
    db.save(); toast(isNew ? 'Account created.' : 'Account updated successfully!', 'ok'); render();
  }
  async function delAccount(a) {
    if (!await confirmBox('Delete account?', `Are you sure you want to delete this account? ${a.number} (${cur(a.balance)}) and its transactions will be removed.`, 'Delete', true)) return;
    D().accounts = D().accounts.filter(x => x.id !== a.id); D().transactions = D().transactions.filter(t => t.src !== a.id && t.dst !== a.id);
    db.save(); toast('Account deleted successfully!', 'ok'); render();
  }

  // ---------- Loans ----------
  const LOAN_TYPES = ['PERSONAL_LOAN', 'HOME_LOAN', 'AUTO_LOAN', 'STUDENT_LOAN', 'BUSINESS_LOAN', 'CAR_LOAN'];
  const statusChip = s => h('span', { class: 'chip ' + ({ APPROVED: 'ok', PENDING: 'warn', REJECTED: 'bad', COMPLETED: 'info' }[s] || '') }, s);
  function loansView(body) {
    const list = role() === 'customer' ? D().loans.filter(l => l.userId === me.id) : D().loans;
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Loan List'), h('p', { class: 'sub-h' }, role() === 'admin' ? 'Approve or reject applications.' : role() === 'teller' ? 'All loan applications.' : 'Your loan applications.')),
      role() !== 'admin' ? h('button', { class: 'btn sm acc', type: 'button', onclick: applyLoan }, 'Apply for a New Loan') : null),
      table([
        { label: 'ID', cls: 'num', get: l => String(l.id) },
        staff() ? { label: 'Customer', get: l => full(userOf(l.userId)) } : null,
        { label: 'Type', get: l => l.type.replace(/_/g, ' ') },
        { label: 'Amount', cls: 'num', get: l => cur(l.amount) },
        { label: 'Interest Rate', cls: 'num', get: l => l.rate + '%' },
        { label: 'Term (Months)', cls: 'num', get: l => String(l.term) },
        { label: 'Start Date', get: l => l.start },
        { label: 'Purpose', get: l => l.purpose },
        { label: 'Status', get: l => statusChip(l.status) },
        role() === 'admin' ? { label: 'Actions', cls: 'acts', get: l => l.status === 'PENDING' ? [h('button', { class: 'btn xs acc', type: 'button', onclick: () => setLoan(l, 'APPROVED') }, 'Approve'), h('button', { class: 'btn xs danger', type: 'button', onclick: () => setLoan(l, 'REJECTED') }, 'Reject')] : h('span', { class: 'muted' }, '—') } : null
      ].filter(Boolean), list, { empty: 'No loans yet.', caption: 'Loans' }));
  }
  function setLoan(l, s) { l.status = s; db.save(); toast(`Loan ${l.id} ${s.toLowerCase()}.`, 'ok'); render(); }
  async function applyLoan() {
    const forWho = staff() ? field('Customer', select('userId', [['', 'Select customer'], ...D().users.filter(u => u.roles.includes('ROLE_USER')).map(u => [u.id, `${full(u)} (${u.email})`])], '')) : null;
    const body = h('div', { class: 'form' }, forWho,
      h('div', { class: 'grid2' }, field('Loan Amount', input('amount', { type: 'number', min: 1, step: '0.01' })), field('Interest Rate (%)', input('rate', { type: 'number', step: '0.01', placeholder: 'e.g. 7.5' }))),
      h('div', { class: 'grid2' }, field('Term (Months)', input('term', { type: 'number', min: 1 })), field('Duration (Months)', input('duration', { type: 'number', min: 1 }))),
      field('Loan Type', select('type', LOAN_TYPES.map(t => [t, t.replace(/_/g, ' ')]), 'PERSONAL_LOAN')),
      field('Loan Purpose', input('purpose')));
    const r = await modal({ title: 'Apply for Loan', body, actions: [{ label: 'Cancel', value: null }, { label: 'Submit Loan Application', value: 'ok', cls: 'acc', submit: true }],
      validate: f => { const v = values(f);
        if (forWho && !v.userId) return 'Selected user not found.';
        if (!(+v.amount > 0)) return 'Loan amount must be positive.';
        if (!(+v.rate > 0)) return 'Interest rate must be positive.';
        if (!(+v.term > 0)) return 'Loan term must be positive.';
        if (!(+v.duration > 0)) return 'Loan duration must be positive.';
        if (!v.purpose.trim()) return 'Loan purpose is required.';
        return null; } });
    if (!r) return; const v = values(r.form);
    D().loans.push({ id: nextId('loan'), userId: forWho ? +v.userId : me.id, amount: +v.amount, rate: +v.rate, term: +v.term, duration: +v.duration, type: v.type, purpose: v.purpose.trim(), status: 'PENDING', start: day(new Date()) });
    db.save(); toast('Loan application submitted successfully!', 'ok'); render();
  }

  // ---------- ATMs & branches ----------
  function atmsView(body) {
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'ATM List'), h('p', { class: 'sub-h' }, 'Locations, cash and limits.')),
      staff() ? h('button', { class: 'btn sm acc', type: 'button', onclick: () => editAtm(null) }, 'Add New ATM') : null),
      table([
        { label: 'ID', cls: 'num', get: a => String(a.id) }, { label: 'Location', get: a => a.location },
        { label: 'Cash Available', cls: 'num', get: a => cur(a.cash) }, { label: 'Max Withdrawal', cls: 'num', get: a => cur(a.maxTx) },
        { label: 'Daily Withdrawal Limit', cls: 'num', get: a => cur(a.daily) },
        { label: 'Status', get: a => h('span', { class: 'chip ' + ({ ONLINE: 'ok', OFFLINE: 'bad', MAINTENANCE: 'warn' }[a.status]) }, a.status) },
        { label: 'Cash Denominations', get: a => Object.keys(a.denoms).length ? Object.entries(a.denoms).map(([k, n]) => `${k} - ${n}`).join(', ') : '—' },
        staff() ? { label: 'Actions', cls: 'acts', get: a => [h('button', { class: 'btn xs', type: 'button', onclick: () => editAtm(a) }, 'Edit'), role() === 'admin' ? h('button', { class: 'btn xs danger', type: 'button', onclick: () => delAtm(a) }, 'Delete') : null] } : null
      ].filter(Boolean), D().atms, { empty: 'No ATMs.', caption: 'ATMs' }));
  }
  async function editAtm(a) {
    const body = h('div', { class: 'form' }, field('Location', input('location', { value: a ? a.location : '' })),
      h('div', { class: 'grid2' }, field('Cash Available', input('cash', { type: 'number', min: 0, value: a ? a.cash : '' })), field('Status', select('status', [['ONLINE', 'Online'], ['OFFLINE', 'Offline'], ['MAINTENANCE', 'Maintenance']], a ? a.status : 'ONLINE'))),
      h('div', { class: 'grid2' }, field('Max Withdrawal Per Transaction', input('maxTx', { type: 'number', min: 0, value: a ? a.maxTx : '' })), field('Daily Withdrawal Limit', input('daily', { type: 'number', min: 0, value: a ? a.daily : '' }))));
    const r = await modal({ title: 'ATM Form', body, actions: [{ label: 'Back to ATM List', value: null }, { label: 'Save ATM', value: 'ok', cls: 'acc', submit: true }],
      validate: f => { const v = values(f);
        if (!v.location.trim()) return 'Location is required';
        for (const [k, n] of [['cash', 'Cash available'], ['maxTx', 'Max withdrawal per transaction'], ['daily', 'Daily withdrawal limit']]) {
          if (v[k] === '') return `${n} is required`;
          if (+v[k] < 0) return k === 'maxTx' ? 'Max withdrawal must be non-negative' : `${n} must be non-negative`;
        }
        return null; } });
    if (!r) return; const v = values(r.form);
    const rec = { location: v.location.trim(), cash: +v.cash, maxTx: +v.maxTx, daily: +v.daily, status: v.status };
    if (a) Object.assign(a, rec); else D().atms.push({ id: nextId('atm'), denoms: {}, ...rec });
    db.save(); toast(a ? 'ATM updated successfully!' : 'ATM added successfully!', 'ok'); render();
  }
  async function delAtm(a) {
    if (!await confirmBox('Delete ATM?', 'Are you sure you want to delete this ATM?', 'Delete', true)) return;
    D().atms = D().atms.filter(x => x.id !== a.id); db.save(); toast('ATM deleted successfully!', 'ok'); render();
  }
  function branchesView(body) {
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Branch List'), h('p', { class: 'sub-h' }, 'Bank branches.')),
      role() === 'admin' ? h('button', { class: 'btn sm acc', type: 'button', onclick: () => editBranch(null) }, 'Add New Branch') : null),
      table([
        { label: 'ID', cls: 'num', get: b => String(b.id) }, { label: 'Name', get: b => b.name }, { label: 'Address', get: b => b.address },
        role() === 'admin' ? { label: 'Actions', cls: 'acts', get: b => [h('button', { class: 'btn xs', type: 'button', onclick: () => editBranch(b) }, 'Edit'), h('button', { class: 'btn xs danger', type: 'button', onclick: () => delBranch(b) }, 'Delete')] } : null
      ].filter(Boolean), D().branches, { empty: 'No branches found.', caption: 'Branches' }));
  }
  async function editBranch(b) {
    const r = await modal({ title: b ? 'Edit Branch' : 'Add Branch', body: h('div', { class: 'form' }, field('Name', input('name', { value: b ? b.name : '' })), field('Address', input('address', { value: b ? b.address : '' }))),
      actions: [{ label: 'Cancel', value: null }, { label: b ? 'Save Branch' : 'Add Branch', value: 'ok', cls: 'acc', submit: true }],
      validate: f => { const v = values(f);
        if (!v.name.trim()) return 'Branch name is required'; if (v.name.length > 100) return 'Branch name cannot exceed 100 characters';
        if (!v.address.trim()) return 'Branch address is required'; if (v.address.length > 255) return 'Branch address cannot exceed 255 characters';
        return null; } });
    if (!r) return; const v = values(r.form);
    if (b) Object.assign(b, { name: v.name.trim(), address: v.address.trim() }); else D().branches.push({ id: nextId('branch'), name: v.name.trim(), address: v.address.trim() });
    db.save(); toast(b ? 'Branch updated.' : 'Branch added.', 'ok'); render();
  }
  async function delBranch(b) {
    if (!await confirmBox('Delete branch?', `Delete ${b.name}?`, 'Delete', true)) return;
    D().branches = D().branches.filter(x => x.id !== b.id); db.save(); toast('Branch deleted.', 'ok'); render();
  }

  // ---------- Users (admin) & profile ----------
  let userQ = '';
  const ROLES = [['ROLE_USER', 'Customer'], ['ROLE_TELLER', 'Teller'], ['ROLE_ADMIN', 'Admin']];
  function usersView(body) {
    const box = h('div');
    const paint = () => {
      clear(box);
      const q = userQ.trim().toLowerCase();
      box.append(table([
        { label: 'ID', cls: 'num', get: u => String(u.id) }, { label: 'Username', get: u => u.username }, { label: 'Email', get: u => u.email },
        { label: 'Roles', get: u => u.roles.map(r => r.replace('ROLE_', '')).join(', ') },
        { label: 'Status', get: u => h('span', { class: 'chip ' + (u.enabled ? 'ok' : 'bad') }, u.enabled ? 'Active' : 'Inactive') },
        { label: 'Actions', cls: 'acts', get: u => u.id === me.id ? h('span', { class: 'muted' }, 'You') : [
          (() => { const s = select('role', ROLES, u.roles[0], { class: 'inp role-sel', 'aria-label': `Role for ${u.username}` });
            s.addEventListener('change', () => { u.roles = [s.value]; db.save(); toast(`${u.username} is now ${s.value.replace('ROLE_', '').toLowerCase()}.`, 'ok'); paint(); }); return s; })(),
          h('button', { class: 'btn xs', type: 'button', onclick: () => { u.enabled = !u.enabled; db.save(); paint(); } }, u.enabled ? 'Deactivate' : 'Activate'),
          h('button', { class: 'btn xs danger', type: 'button', onclick: async () => {
            if (!await confirmBox('Delete user?', `Delete ${u.username}? Their accounts, transactions and loans are removed too.`, 'Delete', true)) return;
            const ids = new Set(D().accounts.filter(a => a.userId === u.id).map(a => a.id));
            D().accounts = D().accounts.filter(a => !ids.has(a.id)); D().transactions = D().transactions.filter(t => !ids.has(t.src) && !ids.has(t.dst));
            D().loans = D().loans.filter(l => l.userId !== u.id); D().users = D().users.filter(x => x.id !== u.id); db.save(); toast('User deleted.', 'ok'); paint(); } }, 'Delete')] }
      ], D().users.filter(u => !q || u.username.toLowerCase().includes(q)), { empty: 'No users match.', caption: 'Users' }));
    };
    const s = h('input', { type: 'search', class: 'inp', id: 'u-q', placeholder: 'Search by username...', value: userQ });
    s.addEventListener('input', () => { userQ = s.value; paint(); });
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'User Management'), h('p', { class: 'sub-h' }, 'Change roles, activate or deactivate, and delete users.'))),
      h('div', { class: 'toolbar' }, h('div', { class: 'field' }, h('label', { for: 'u-q' }, 'Search'), s)), box);
    paint();
  }
  function profileView(body) {
    const form = h('form', { class: 'form', novalidate: true },
      h('div', { class: 'grid2' }, field('First Name', input('firstName', { value: me.firstName })), field('Last Name', input('lastName', { value: me.lastName }))),
      h('div', { class: 'grid2' }, field('Email', input('email', { type: 'email', value: me.email })), field('Phone', input('phone', { value: me.phone }))),
      h('div', { class: 'grid2' }, field('Address', input('address', { value: me.address })), field('Date of Birth', input('dob', { type: 'date', value: me.dob }))),
      field('Account Type', select('accountType', ['Savings', 'Current', 'Fixed Deposit'], me.accountType)),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn acc', type: 'submit' }, 'Save Changes')));
    form.addEventListener('submit', e => {
      e.preventDefault(); const v = values(form);
      if (!v.firstName.trim() || !v.lastName.trim()) return toast('First and last name are required.', 'bad');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) return toast('Email should be valid', 'bad');
      if (!/^\d{10,15}$/.test(v.phone.trim())) return toast('Phone number must be between 10 and 15 digits', 'bad');
      Object.assign(me, { firstName: v.firstName.trim(), lastName: v.lastName.trim(), email: v.email.trim(), phone: v.phone.trim(), address: v.address.trim(), dob: v.dob, accountType: v.accountType });
      db.save(); toast('Profile updated successfully!', 'ok'); render();
    });
    body.append(h('div', { class: 'panels' },
      h('div', { class: 'panel2' }, h('h2', null, 'Profile Information'), h('dl', { class: 'kv', style: 'margin-top:12px' },
        [['Username', me.username], ['Email', me.email], ['Name', full(me)], ['Phone', me.phone], ['Address', me.address], ['Date of Birth', me.dob], ['Account Type', me.accountType], ['Registration Date', dt(me.registered)]]
          .map(([k, v]) => [h('dt', null, k), h('dd', null, v)]))),
      h('div', { class: 'panel2' }, h('h2', null, 'Manage Profile'), h('p', { class: 'sub-h' }, 'Update your personal details.'), form)));
  }

  onReset(() => { db.reset(); me = null; tab = 'dash'; renderLogin(); });
  renderLogin();
})();
