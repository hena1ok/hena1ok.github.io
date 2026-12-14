// Food & Beverage Delivery System (FBDS): in-browser recreation of the C# Windows Forms + Entity Framework app.
// Up to the cart this follows the original forms: login, sign-up, security-question password reset, the Menu2 POS
// screen (category buttons, search, read-only cart grid with an N2 total) and the admin screens.
// The original defines Order, Payment and Reciept1 entities but no screen ever saves them. Checkout, the saved
// order and the receipt are completed here using only those entities' fields, and every such screen says so.
(() => {
  'use strict';
  const { h, clear, store, toast, modal, confirmBox, field, input, select, values, table, dt, initials, chrome, onReset, gap } = Demo;
  const root = document.getElementById('app');
  const br = n => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); // "N2", as Menu2 formats the total
  const lineTotal = (price, qty) => `${price * qty}$`; // Reciept1.Total: string.Format("{0}$", Price * Quantity)

  const GAP_CHECKOUT = 'The original defines Order, Payment and Reciept1 entities, but no screen saves them: the New, Bill List and Delivery buttons on the POS screen do nothing. Checkout, saved orders and the receipt are completed in this demo from those entities, using only their fields.';

  const seed = () => ({
    next: { user: 5, food: 15, cat: 6, rest: 4, order: 2, pay: 2, line: 3 },
    roles: ['Customer', 'Admin', 'RM'], // the role values the code checks
    users: [
      { id: 1, first: 'Customer', last: 'Demo', email: 'customer@fbds.example', password: 'demo123', phone: '0900000101', kebele: '07', woreda: '03', house: 214, q: 'Name of your first school?', a: 'sample school', role: 'Customer', status: 'Active' },
      { id: 2, first: 'Admin', last: 'Demo', email: 'admin@fbds.example', password: 'demo123', phone: '0900000102', kebele: '01', woreda: '01', house: 1, q: 'Favourite colour?', a: 'blue', role: 'Admin', status: 'Active' },
      { id: 3, first: 'Bereket', last: 'Sample', email: 'bereket@fbds.example', password: 'demo123', phone: '0900000103', kebele: '11', woreda: '05', house: 88, q: 'Favourite colour?', a: 'green', role: 'Customer', status: 'Active' },
      { id: 4, first: 'Rahel', last: 'Manager', email: 'rahel.manager@fbds.example', password: 'demo123', phone: '0900000106', kebele: '02', woreda: '01', house: 5, q: 'Favourite colour?', a: 'gold', role: 'RM', status: 'Active' }
    ],
    cats: [{ id: 1, name: 'Breakfast' }, { id: 2, name: 'Traditional' }, { id: 3, name: 'Burgers & Pizza' }, { id: 4, name: 'Hot Drinks' }, { id: 5, name: 'Juices' }],
    // Fictional restaurants; Branch.Status is free text in the original
    rests: [
      { id: 1, name: 'Sample Kitchen', stars: 4, web: 'samplekitchen.example', branch: { subcity: 'Bole', woreda: '03', phone: '0110000001', status: 'Open', manager: { id: 101, name: 'Rahel Manager', phone: '0900000106' } } },
      { id: 2, name: 'Demo Burger House', stars: 3, web: 'demoburger.example', branch: { subcity: 'Kirkos', woreda: '08', phone: '0110000002', status: 'Open', manager: { id: 102, name: 'Yared Example', phone: '0900000202' } } },
      { id: 3, name: 'Placeholder Juice Bar', stars: 5, web: 'juicebar.example', branch: { subcity: 'Arada', woreda: '01', phone: '0110000003', status: 'Closed', manager: { id: 103, name: 'Lulit Sample', phone: '0900000203' } } }
    ],
    // Food: FoodId, FoodName, FoodPrice, FoodQty, CatagoryId (no restaurant link in the original)
    foods: [
      { id: 1, name: 'Firfir', price: 140, qty: 30, cat: 1 }, { id: 2, name: 'Chechebsa', price: 160, qty: 25, cat: 1 },
      { id: 3, name: 'Scrambled eggs & bread', price: 120, qty: 40, cat: 1 }, { id: 4, name: 'Shiro', price: 180, qty: 50, cat: 2 },
      { id: 5, name: 'Beyaynetu', price: 220, qty: 35, cat: 2 }, { id: 6, name: 'Tibs', price: 340, qty: 20, cat: 2 },
      { id: 7, name: 'Classic burger', price: 290, qty: 30, cat: 3 }, { id: 8, name: 'Cheese burger', price: 320, qty: 25, cat: 3 },
      { id: 9, name: 'Margherita pizza', price: 380, qty: 15, cat: 3 }, { id: 10, name: 'Macchiato', price: 60, qty: 100, cat: 4 },
      { id: 11, name: 'Tea with spices', price: 40, qty: 100, cat: 4 }, { id: 12, name: 'Avocado juice', price: 110, qty: 40, cat: 5 },
      { id: 13, name: 'Mango juice', price: 100, qty: 40, cat: 5 }, { id: 14, name: 'Mixed layer juice', price: 130, qty: 30, cat: 5 }
    ],
    // Demo-completed records, one per checkout. Only fields the entities define:
    //   Order { OrderId, OrderDate, OrderStatus, user }   Payment { PaymentId, PaymentMethod, Amount, Customer, PaymentDate, Orders }
    //   Reciept1 { Id, ProductName, Price, Quantity, date } (Total is computed)
    orders: [
      { id: 1, date: new Date(Date.now() - 864e5).toISOString(), status: null, userId: 3,
        payment: { id: 1, method: 'Cash', amount: 800, date: new Date(Date.now() - 864e5).toISOString() },
        lines: [{ id: 1, name: 'Classic burger', price: 290, qty: 2 }, { id: 2, name: 'Avocado juice', price: 110, qty: 2 }] }
    ]
  });
  const db = store('food-delivery-v2', seed);
  const D = () => db.data;
  const nextId = k => D().next[k]++;
  const user = id => D().users.find(u => u.id === id);
  const catName = id => (D().cats.find(c => c.id === id) || { name: '(none)' }).name;
  const full = u => u ? `${u.first} ${u.last}` : '(deleted)';
  const total = items => items.reduce((a, i) => a + i.price * i.qty, 0);

  let me = null, tab = 'menu', lastOrder = null;
  const cart = []; // rows: { food, name, price, qty }, like the Menu2 DataGridView
  const posUi = { cat: null, q: '' };

  function render() {
    if (!me) return renderLogin();
    const admin = me.role === 'Admin';
    // Admin nav as in Admin.cs (Orders opens the POS screen); customer and RM use MainForm (Menu opens the POS screen)
    const tabs = admin
      ? [['orders', 'Orders'], ['records', 'Saved orders'], ['customers', 'Customers'], ['restaurants', 'Restaurant'], ['foods', 'Food & Beverage'], ['delivery', 'Delivery Person'], ['settings', 'Settings']]
      : [['menu', 'Menu'], ['myorders', 'My orders'], ['settings', 'Settings']];
    if (!tabs.some(([id]) => id === tab) && tab !== 'receipt') tab = tabs[0][0];
    const body = chrome({ root, appName: 'FBDS', mark: 'FB', user: me.email, role: me.role === 'RM' ? 'RM' : me.role,
      tabs: tabs.map(([id, label]) => ({ id, label })), current: tab, onTab: t => { tab = t; render(); document.getElementById('app-body').focus(); },
      onSignOut: () => { me = null; cart.length = 0; renderLogin(); } });
    ({ menu: menuView, orders: menuView, myorders: myOrdersView, records: recordsView, settings: settingsView, customers: customersView, restaurants: restaurantsView, foods: foodsView, delivery: deliveryView, receipt: receiptView })[tab](body);
  }

  // ---------- Login, sign-up, password reset ----------
  function signIn(u) { me = u; tab = u.role === 'Admin' ? 'orders' : 'menu'; render(); }
  function renderLogin(msg) {
    clear(root);
    const err = h('p', { class: 'form-err', role: 'alert', hidden: !msg }, msg || '');
    const form = h('form', { class: 'form', novalidate: true },
      field('Email', input('email', { type: 'email', autocomplete: 'username' })),
      field('Password', input('password', { type: 'password', autocomplete: 'current-password' })),
      err,
      h('div', { class: 'btn-row' }, h('button', { class: 'btn acc', type: 'submit' }, 'Log in'), h('button', { class: 'btn', type: 'button', onclick: () => signUp() }, 'Sign up')),
      h('button', { class: 'linkbtn', type: 'button', onclick: resetPassword, style: 'justify-self:start' }, 'Did You Forget ur password?'));
    form.addEventListener('submit', e => {
      e.preventDefault(); const v = values(form);
      // Exact match on email and password, as in LogIn.cs
      const u = D().users.find(x => x.email === v.email && x.password === v.password);
      if (!u) { clear(err); err.append('Invalid UserName Or Password! ', gap('In the original a wrong login shows nothing: this message exists in the code but is never reached.', true)); err.hidden = false; return; }
      signIn(u);
    });
    root.append(h('div', { class: 'app-bar' }, h('div', { class: 'app-name' }, h('i', { 'aria-hidden': 'true' }, 'FB'), 'FBDS · Food & Beverage Delivery')),
      h('div', { class: 'app-body' }, h('div', { class: 'signin' },
        h('div', { class: 'panel2' }, h('h2', null, 'Log in'), h('p', { class: 'sub-h' }, 'Email is the user name, as in the original.'), form),
        h('div', null, h('h2', null, 'Demo accounts'), h('p', { class: 'sub-h' }, 'Customers order from the POS menu. The admin manages customers, restaurants and food items, and also gets the POS screen under Orders.'),
          h('div', { class: 'accounts' }, [1, 2].map(user).map(u => h('button', { type: 'button', class: 'acct', onclick: () => signIn(u) },
            h('span', { class: 'av', 'aria-hidden': 'true' }, initials(full(u))), h('b', null, `${u.role}: ${full(u)}`), h('small', null, `${u.email} / ${u.password}`), h('span', { class: 'go' }, 'Sign in →'))))))));
  }
  function personFields(u = {}, adminMode = false) {
    return h('div', { class: 'form' },
      h('div', { class: 'grid2' }, field('First name', input('first', { value: u.first || '' })), field('Last name', input('last', { value: u.last || '' }))),
      h('div', { class: 'grid2' }, field('Email', input('email', { type: 'email', value: u.email || '' })), field('Phone number', input('phone', { value: u.phone || '', inputmode: 'numeric' }))),
      h('div', { class: 'grid3' }, field('Kebele', input('kebele', { value: u.kebele || '' })), field('Woreda', input('woreda', { value: u.woreda || '' })), field('House no.', input('house', { type: 'number', min: 1, value: u.house || '' }))),
      h('div', { class: 'grid2' }, field('Security question', input('q', { value: u.q || '' })), field('Security answer', input('a', { value: u.a || '' }))),
      u.id ? null : h('div', { class: 'grid2' }, field('Password', input('password', { type: 'password', autocomplete: 'new-password' })), field('Confirm password', input('confirm', { type: 'password', autocomplete: 'new-password' }))),
      adminMode ? h('div', { class: 'grid2' }, field('Role', select('role', D().roles, u.role || 'Customer')), field('Status', input('status', { value: u.status || '' }))) : null);
  }
  const GAP_VALIDATION = 'The original form has no validation (bad input makes it throw). The checks for required fields, email format, a unique email, a numeric house number and matching passwords are added in this demo.';
  function validatePerson(v, id, isNew) {
    if (!v.first.trim() || !v.last.trim() || !v.phone.trim() || !v.kebele.trim() || !v.woreda.trim()) return 'Fill in every field.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) return 'Enter a valid email.';
    if (D().users.some(u => u.id !== id && u.email.toLowerCase() === v.email.trim().toLowerCase())) return 'That email is already registered.';
    if (!/^\d+$/.test(String(v.house))) return 'House no. must be a number.';
    if (!v.q.trim() || !v.a.trim()) return 'Enter a security question and answer.';
    if (isNew && !v.password) return 'Enter a password.';
    if (isNew && v.password !== v.confirm) return 'Passwords do not match.';
    return null;
  }
  async function signUp() {
    const body = h('div', null, gap(GAP_VALIDATION + ' New accounts get the Customer role here; in the original a self-registered user is saved with no role and is sent to the admin screens.'), personFields());
    const r = await modal({ title: 'Sign up', body, actions: [{ label: 'Cancel', value: null }, { label: 'Sign up', value: 'ok', cls: 'acc', submit: true }], validate: f => validatePerson(values(f), null, true) });
    if (!r) return; const v = values(r.form);
    D().users.push({ id: nextId('user'), first: v.first.trim(), last: v.last.trim(), email: v.email.trim(), password: v.password, phone: v.phone.trim(), kebele: v.kebele.trim(), woreda: v.woreda.trim(), house: +v.house, q: v.q.trim(), a: v.a.trim(), role: 'Customer', status: '' });
    db.save(); toast('Account created. Log in with your email.', 'ok');
  }
  async function resetPassword() {
    const qLabel = h('p', { class: 'muted', id: 'rq' }, 'Enter your email to see your security question.');
    const email = input('email', { type: 'email' });
    email.addEventListener('change', () => { const u = D().users.find(x => x.email === email.value.trim()); qLabel.textContent = u ? u.q : 'No account with that email.'; });
    const body = h('div', { class: 'form' },
      gap('Here the answer is checked against the account for the email entered, and an empty new password is refused. The original accepts any user’s security answer and an empty password.'),
      field('Email', email), qLabel, field('Security answer', input('answer')),
      h('div', { class: 'grid2' }, field('New password', input('npw', { type: 'password', autocomplete: 'new-password' })), field('Confirm', input('cpw', { type: 'password', autocomplete: 'new-password' }))));
    const r = await modal({ title: 'Change password', body, actions: [{ label: 'Cancel', value: null }, { label: 'Save', value: 'ok', cls: 'acc', submit: true }],
      validate: f => { const v = values(f); const u = D().users.find(x => x.email === v.email.trim());
        if (!u) return 'Please Enter Your Email';
        if (u.a !== v.answer) return 'That answer does not match the security question for this email.';
        if (!v.npw) return 'Enter a new password.';
        if (v.npw !== v.cpw) return 'The new passwords do not match.'; // the original shows its mismatch label here
        return null; } });
    if (!r) return; const v = values(r.form);
    D().users.find(x => x.email === v.email.trim()).password = v.npw; db.save();
    toast('Change Have Been Made Successfully!', 'ok');
  }

  // ---------- POS menu and cart (Menu2 + ucFood) ----------
  const hue = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 5);
  function menuView(body) {
    const grid = h('div', { class: 'foods', 'aria-label': 'Menu items' });
    const cartBox = h('div', { class: 'cart' });
    const search = h('input', { type: 'search', class: 'inp', id: 'pos-q', value: posUi.q || 'Search Here' }); // real text, not a placeholder, as in Menu2
    const catBtns = h('div', { class: 'catcol', role: 'group', 'aria-label': 'Categories' });
    // One button per category; there is no "All" button in the original. Typing in Search clears the category filter.
    const paintCats = () => { clear(catBtns); D().cats.forEach(c => catBtns.append(h('button', { type: 'button', class: 'catbtn', 'aria-pressed': String(posUi.cat === c.id), onclick: () => { posUi.cat = c.id; posUi.q = ''; paintCats(); paintFoods(); } }, c.name))); };
    const paintFoods = () => {
      clear(grid);
      const t = posUi.q.trim().toLowerCase();
      const list = D().foods.filter(f => posUi.cat != null ? f.cat === posUi.cat : (!t || f.name.toLowerCase().includes(t)));
      if (!list.length) grid.append(h('div', { class: 'empty' }, 'No items match.'));
      list.forEach(f => grid.append(h('button', { type: 'button', class: 'food', 'aria-label': `Add ${f.name}, ${br(f.price)}`, onclick: () => addToCart(f) },
        h('span', { class: 'f-art', style: `background:linear-gradient(140deg,hsl(${hue(f.name)} 55% 40%),hsl(${(hue(f.name) + 40) % 360} 60% 22%))`, 'aria-hidden': 'true' }, f.name.slice(0, 1)),
        h('b', null, f.name), h('small', null, catName(f.cat)), h('span', { class: 'price' }, br(f.price)))));
    };
    const paintCart = () => {
      clear(cartBox);
      cartBox.append(h('h3', null, 'Order'),
        cart.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('caption', { class: 'sr-only' }, 'Cart'),
          h('thead', null, h('tr', null, ['#', 'Name', 'Qty', 'Price', 'Amount'].map(x => h('th', { scope: 'col', class: ['Qty', 'Price', 'Amount'].includes(x) ? 'num' : null }, x)))),
          h('tbody', null, cart.map((c, i) => h('tr', null, h('td', null, String(i + 1)), h('td', null, c.name), h('td', { class: 'num' }, String(c.qty)),
            h('td', { class: 'num' }, br(c.price)), h('td', { class: 'num' }, br(c.price * c.qty)))))))
          : h('div', { class: 'empty' }, 'Click a menu item to add it. Clicking it again adds one more.'),
        h('div', { class: 'tot' }, h('span', null, 'Total'), h('b', null, br(total(cart)))),
        h('p', { class: 'muted', style: 'font-size:12.5px;margin:6px 0 0' }, 'As in the original, the cart grid is read-only: items cannot be removed.'),
        h('div', { class: 'btn-row' }, h('button', { type: 'button', class: 'btn acc', disabled: !cart.length, onclick: checkout }, 'Checkout'), gap(GAP_CHECKOUT, true)));
    };
    function addToCart(f) {
      const row = cart.find(c => c.food === f.id);
      if (row) row.qty++; else cart.push({ food: f.id, name: f.name, price: f.price, qty: 1 });
      paintCart();
      if (matchMedia('(max-width: 1000px)').matches) toast(`${f.name} added. Total ${br(total(cart))}`, 'ok'); // the cart sits below the menu on small screens
    }
    search.addEventListener('focus', () => { if (search.value === 'Search Here') search.select(); });
    search.addEventListener('input', () => { posUi.q = search.value; posUi.cat = null; paintCats(); paintFoods(); });
    body.append(h('div', { class: 'pos' },
      h('div', { class: 'pos-top' }, h('label', { for: 'pos-q', class: 'sr-only' }, 'Search menu'), search),
      catBtns, grid, cartBox));
    paintCats(); paintFoods(); paintCart();
  }

  // ---------- Demo-completed: checkout, saved orders, receipt ----------
  async function checkout() {
    if (!cart.length) return;
    const body = h('div', { class: 'form' }, gap(GAP_CHECKOUT),
      h('dl', { class: 'kv' }, h('dt', null, 'Customer'), h('dd', null, full(me)), h('dt', null, 'Items'), h('dd', null, cart.map(c => `${c.qty} × ${c.name}`).join(', ')), h('dt', null, 'Amount'), h('dd', null, br(total(cart)))),
      field('Payment method', input('method', { placeholder: 'e.g. Cash' }), 'PaymentMethod is a free-text field in the original; it defines no fixed list of methods.'));
    const r = await modal({ title: 'Checkout', body, actions: [{ label: 'Back to menu', value: null }, { label: 'Save order and payment', value: 'ok', cls: 'acc', submit: true }],
      validate: f => values(f).method.trim() ? null : 'Enter a payment method.' });
    if (!r) return; const v = values(r.form);
    const now = new Date().toISOString();
    const order = { id: nextId('order'), date: now, status: null, userId: me.id,
      payment: { id: nextId('pay'), method: v.method.trim(), amount: total(cart), date: now },
      lines: cart.map(c => ({ id: nextId('line'), name: c.name, price: c.price, qty: c.qty })) };
    D().orders.push(order); db.save(); cart.length = 0;
    lastOrder = order.id; tab = 'receipt'; render();
  }
  function receiptView(body) {
    const o = D().orders.find(x => x.id === lastOrder);
    if (!o) { tab = me.role === 'Admin' ? 'orders' : 'menu'; return render(); }
    body.append(gap(GAP_CHECKOUT), receipt(o), h('div', { class: 'btn-row', style: 'margin-top:16px' },
      h('button', { class: 'btn sm acc', type: 'button', onclick: () => { tab = me.role === 'Admin' ? 'orders' : 'menu'; render(); } }, 'New order'),
      h('button', { class: 'btn sm', type: 'button', onclick: () => { tab = me.role === 'Admin' ? 'records' : 'myorders'; render(); } }, me.role === 'Admin' ? 'Saved orders' : 'My orders')));
  }
  // Receipt rows use the Reciept1 fields (ProductName, Price, Quantity, Total as "<n>$", date); the rest comes from Order and Payment.
  function receipt(o) {
    return h('div', { class: 'receipt' }, h('h3', null, 'Receipt'), h('p', { class: 'c' }, `Order #${o.id} · ${dt(o.date)}`), h('hr'),
      o.lines.map(l => h('div', { class: 'ln' }, h('span', null, `${l.name} · ${br(l.price)} × ${l.qty}`), h('span', null, lineTotal(l.price, l.qty)))),
      h('hr'), h('div', { class: 'ln tot' }, h('span', null, 'Amount'), h('span', null, br(o.payment.amount))),
      h('div', { class: 'ln' }, h('span', null, 'Payment method'), h('span', null, o.payment.method)),
      h('div', { class: 'ln' }, h('span', null, 'Payment #'), h('span', null, `${o.payment.id} · ${dt(o.payment.date)}`)),
      h('div', { class: 'ln' }, h('span', null, 'Customer'), h('span', null, full(user(o.userId)))),
      h('div', { class: 'ln' }, h('span', null, 'Order status'), h('span', null, o.status || 'not set')));
  }
  const orderCols = withCustomer => [
    { label: 'OrderId', get: o => '#' + o.id }, withCustomer ? { label: 'Customer', get: o => full(user(o.userId)) } : null, { label: 'OrderDate', get: o => dt(o.date) },
    { label: 'Items', get: o => o.lines.map(l => `${l.qty} × ${l.name}`).join(', ') },
    { label: 'Amount', cls: 'num', get: o => br(o.payment.amount) }, { label: 'PaymentMethod', get: o => o.payment.method },
    { label: 'OrderStatus', get: o => o.status || h('span', { class: 'muted' }, 'not set') },
    { label: '', cls: 'acts', get: o => h('button', { class: 'btn xs', type: 'button', onclick: () => modal({ title: `Receipt #${o.id}`, body: h('div', null, gap(GAP_CHECKOUT), receipt(o)) }) }, 'Receipt') }
  ].filter(Boolean);
  const STATUS_NOTE = 'OrderStatus is a free-text field with no values anywhere in the code, so it is left unset. There is no delivery assignment: the Order entity has no delivery-person field.';
  function myOrdersView(body) {
    const mine = D().orders.filter(o => o.userId === me.id).slice().reverse();
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'My orders'), h('p', { class: 'sub-h' }, 'Orders saved from your checkouts.'))), gap(GAP_CHECKOUT + ' ' + STATUS_NOTE),
      table(orderCols(false), mine, { empty: 'No orders yet. Order from the Menu.', caption: 'My orders' }));
  }
  function recordsView(body) {
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Saved orders'), h('p', { class: 'sub-h' }, 'Every Order with its Payment.'))), gap(GAP_CHECKOUT + ' ' + STATUS_NOTE),
      table(orderCols(true), D().orders.slice().reverse(), { caption: 'Orders', empty: 'No orders yet.' }));
  }

  function settingsView(body) {
    const form = h('form', { class: 'form', novalidate: true },
      field('Email', input('email', { type: 'email', value: me.email })),
      h('div', { class: 'grid2' }, field('Password', input('pw', { type: 'password', autocomplete: 'new-password' }), 'Leave blank to keep your password.'), field('Confirm', input('cpw', { type: 'password', autocomplete: 'new-password' }))),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn acc', type: 'submit' }, 'Save'), gap('The email-format, unique-email and matching-password checks are added in this demo; the original saves whatever is typed.', true)));
    form.addEventListener('submit', e => {
      e.preventDefault(); const v = values(form);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) return toast('Enter a valid email.', 'bad');
      if (D().users.some(u => u.id !== me.id && u.email.toLowerCase() === v.email.trim().toLowerCase())) return toast('That email is already registered.', 'bad');
      if (v.pw && v.pw !== v.cpw) return toast('Passwords do not match.', 'bad');
      me.email = v.email.trim(); if (v.pw) me.password = v.pw; db.save(); toast('Change Have Been Made Successfully!', 'ok'); render();
    });
    body.append(h('div', { class: 'panels' }, h('div', { class: 'panel2' }, h('h2', null, 'Settings'), h('p', { class: 'sub-h' }, 'Change your login email and password.'), form),
      h('div', { class: 'panel2' }, h('h2', null, full(me)), h('dl', { class: 'kv', style: 'margin-top:10px' }, [['Phone', me.phone], ['Kebele', me.kebele], ['Woreda', me.woreda], ['House no.', me.house], ['Role', me.role]].map(([k, v]) => [h('dt', null, k), h('dd', null, String(v))])))));
  }

  // ---------- Admin ----------
  function customersView(body) {
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Customers'), h('p', { class: 'sub-h' }, 'All user accounts, with role and status. Passwords and security answers are hidden in this demo.')),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn sm', type: 'button', onclick: manageRoles }, 'Roles'), h('button', { class: 'btn sm acc', type: 'button', onclick: () => editPerson(null) }, '+ Add user'))),
      table([
        { label: 'ID', cls: 'num', get: u => String(u.id) }, { label: 'Name', get: u => full(u) }, { label: 'Phone', get: u => u.phone },
        { label: 'Address', get: u => `Kebele ${u.kebele}, Woreda ${u.woreda}, House ${u.house}` }, { label: 'Email', get: u => u.email },
        { label: 'Role', get: u => h('span', { class: 'chip' + (u.role === 'Admin' ? ' info' : '') }, u.role || '(none)') }, { label: 'Status', get: u => u.status || '—' },
        { label: 'Actions', cls: 'acts', get: u => [h('button', { class: 'btn xs', type: 'button', onclick: () => editPerson(u) }, 'Edit'),
          h('button', { class: 'btn xs danger', type: 'button', disabled: u.id === me.id, onclick: async () => { if (await confirmBox('Delete user?', `Delete ${full(u)}?`, 'Delete', true)) { D().users = D().users.filter(x => x.id !== u.id); db.save(); render(); } } }, 'Delete')] }
      ], D().users, { caption: 'Users' }));
  }
  async function editPerson(u) {
    const r = await modal({ title: u ? 'Edit user' : 'Add user', body: h('div', null, gap(GAP_VALIDATION), personFields(u || {}, true)), actions: [{ label: 'Cancel', value: null }, { label: u ? 'Save changes' : 'Add user', value: 'ok', cls: 'acc', submit: true }],
      validate: f => validatePerson(values(f), u ? u.id : null, !u) });
    if (!r) return; const v = values(r.form);
    const rec = { first: v.first.trim(), last: v.last.trim(), email: v.email.trim(), phone: v.phone.trim(), kebele: v.kebele.trim(), woreda: v.woreda.trim(), house: +v.house, q: v.q.trim(), a: v.a.trim(), role: v.role, status: v.status.trim() };
    if (u) Object.assign(u, rec); else D().users.push({ id: nextId('user'), password: v.password, ...rec });
    db.save(); toast(u ? 'Change Have Been Made Successfully!' : 'User added.', 'ok');
    if (u && u.id === me.id && u.role !== 'Admin') { me = null; renderLogin('Your role changed. Log in again.'); return; }
    render();
  }
  async function manageRoles() {
    const list = h('ul', { class: 'roles' }, D().roles.map(r => h('li', null, h('span', null, r), h('small', { class: 'muted' }, `${D().users.filter(u => u.role === r).length} users`))));
    const r = await modal({ title: 'Roles', body: h('div', { class: 'form' }, list, field('New role name', input('name'))), actions: [{ label: 'Close', value: null }, { label: 'Save', value: 'ok', cls: 'acc', submit: true }],
      validate: f => values(f).name.trim() ? null : 'Enter a role name.' });
    if (!r) return; D().roles.push(values(r.form).name.trim()); db.save(); toast('Role saved.', 'ok');
  }
  function restaurantsView(body) {
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Restaurant'), h('p', { class: 'sub-h' }, 'Restaurants with their branch and branch manager.')), h('button', { class: 'btn sm acc', type: 'button', onclick: () => editRest(null) }, '+ Add restaurant')),
      table([
        { label: 'ID', cls: 'num', get: r => String(r.id) }, { label: 'Restaurant', get: r => r.name }, { label: 'Stars', get: r => '★'.repeat(r.stars) + '☆'.repeat(Math.max(0, 5 - r.stars)) },
        { label: 'Web page', get: r => r.web }, { label: 'Manager', get: r => `${r.branch.manager.name} · ${r.branch.manager.phone}` },
        { label: 'Branch', get: r => `${r.branch.subcity}, Woreda ${r.branch.woreda} · ${r.branch.phone}` },
        { label: 'Branch status', get: r => r.branch.status || '—' },
        { label: 'Actions', cls: 'acts', get: r => [h('button', { class: 'btn xs', type: 'button', onclick: () => editRest(r) }, 'Edit'), h('button', { class: 'btn xs danger', type: 'button', onclick: async () => { if (await confirmBox('Delete restaurant?', `Delete ${r.name} with its branch and manager?`, 'Delete', true)) { D().rests = D().rests.filter(x => x.id !== r.id); db.save(); render(); } } }, 'Delete')] }
      ], D().rests, { caption: 'Restaurants' }));
  }
  async function editRest(r) {
    const b = r ? r.branch : { manager: {} };
    const body = h('div', { class: 'form' }, gap('The original has no validation messages here; the required-field and number checks are added in this demo.'),
      h('div', { class: 'grid3' }, field('Restaurant name', input('name', { value: r ? r.name : '' })), field('Stars', input('stars', { type: 'number', min: 0, step: 1, value: r ? r.stars : 3 })), field('Web page', input('web', { value: r ? r.web : '' }))),
      h('h3', { style: 'margin:4px 0 0;font-size:15px' }, 'Branch'),
      h('div', { class: 'grid3' }, field('Manager name', input('mname', { value: b.manager.name || '' })), field('Manager ID', input('mid', { type: 'number', value: b.manager.id || '' })), field('Manager phone', input('mphone', { value: b.manager.phone || '' }))),
      h('div', { class: 'grid3' }, field('Sub-city', input('subcity', { value: b.subcity || '' })), field('Woreda', input('woreda', { value: b.woreda || '' })), field('Branch phone', input('phone', { value: b.phone || '' }))),
      field('Branch status', input('status', { value: b.status || '' })));
    const res = await modal({ title: r ? 'Edit restaurant' : 'Add restaurant', body, actions: [{ label: 'Cancel', value: null }, { label: 'Save', value: 'ok', cls: 'acc', submit: true }],
      validate: f => { const v = values(f);
        if (!v.name.trim()) return 'Enter a restaurant name.';
        if (!/^\d+$/.test(String(v.stars))) return 'Stars must be a whole number.';
        if (!v.mname.trim() || !/^\d+$/.test(String(v.mid))) return 'Enter a manager name and a numeric manager ID.';
        return null; } });
    if (!res) return; const v = values(res.form);
    const rec = { name: v.name.trim(), stars: +v.stars, web: v.web.trim(), branch: { subcity: v.subcity.trim(), woreda: v.woreda.trim(), phone: v.phone.trim(), status: v.status.trim(), manager: { id: +v.mid, name: v.mname.trim(), phone: v.mphone.trim() } } };
    if (r) Object.assign(r, rec); else D().rests.push({ id: nextId('rest'), ...rec });
    db.save(); toast('Restaurant saved.', 'ok'); render();
  }
  function foodsView(body) {
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Food & Beverage'), h('p', { class: 'sub-h' }, 'Menu items with price, quantity and category.')),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn sm', type: 'button', onclick: manageCats }, 'Categories'), h('button', { class: 'btn sm acc', type: 'button', onclick: () => editFood(null) }, '+ Add item'))),
      table([
        { label: 'FoodId', cls: 'num', get: f => String(f.id) }, { label: 'FoodName', get: f => f.name },
        { label: 'FoodQty', cls: 'num', get: f => String(f.qty) }, { label: 'FoodPrice', cls: 'num', get: f => br(f.price) },
        { label: 'CatagoryName', get: f => catName(f.cat) },
        { label: 'Actions', cls: 'acts', get: f => [h('button', { class: 'btn xs', type: 'button', onclick: () => editFood(f) }, 'Edit'), h('button', { class: 'btn xs danger', type: 'button', onclick: async () => { if (await confirmBox('Delete item?', `Delete ${f.name}?`, 'Delete', true)) { D().foods = D().foods.filter(x => x.id !== f.id); db.save(); render(); } } }, 'Delete')] }
      ], D().foods, { caption: 'Food and beverage items' }));
  }
  async function editFood(f) {
    const body = h('div', { class: 'form' }, gap('The original shows no validation messages and throws on bad input (editing a decimal price throws too). The checks here are added in this demo.'),
      field('Name', input('name', { value: f ? f.name : '' })),
      h('div', { class: 'grid2' }, field('Price', input('price', { type: 'number', min: 0, step: '0.01', value: f ? f.price : '' })), field('Quantity', input('qty', { type: 'number', min: 0, step: 1, value: f ? f.qty : '' }))),
      field('Category', select('cat', D().cats.map(c => [c.id, c.name]), f ? f.cat : D().cats[0]?.id)));
    const r = await modal({ title: f ? 'Edit item' : 'Add item', body, actions: [{ label: 'Cancel', value: null }, { label: 'Save', value: 'ok', cls: 'acc', submit: true }],
      validate: x => { const v = values(x); if (!v.name.trim()) return 'Enter a name.'; if (!(+v.price > 0)) return 'Price must be a number.'; if (!/^\d+$/.test(v.qty)) return 'Quantity must be a whole number.'; if (!v.cat) return 'Add a category first.'; return null; } });
    if (!r) return; const v = values(r.form);
    const rec = { name: v.name.trim(), price: Math.round(+v.price * 100) / 100, qty: +v.qty, cat: +v.cat };
    if (f) Object.assign(f, rec); else D().foods.push({ id: nextId('food'), ...rec });
    db.save(); toast('Item saved.', 'ok'); render();
  }
  // AddCatagory: Add and Delete. (The original Edit button does nothing, so it is left out.)
  async function manageCats() {
    const list = h('ul', { class: 'roles' });
    const paint = () => { clear(list); D().cats.forEach(c => list.append(h('li', null, h('span', null, c.name),
      h('button', { class: 'btn xs danger', type: 'button', onclick: () => { D().cats = D().cats.filter(x => x.name !== c.name); db.save(); paint(); render(); } }, 'Delete')))); };
    paint();
    const r = await modal({ title: 'Categories', body: h('div', { class: 'form' }, h('p', { class: 'muted' }, 'As in the original, deleting a category leaves its food items in place without a category.'), list, field('New category', input('name'))),
      actions: [{ label: 'Close', value: null }, { label: 'Add', value: 'ok', cls: 'acc', submit: true }],
      validate: f => values(f).name.trim() ? null : 'Enter a category name.' });
    if (!r) return; D().cats.push({ id: nextId('cat'), name: values(r.form).name.trim() }); db.save(); toast('Category added.', 'ok'); render();
  }
  function deliveryView(body) {
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Delivery Person'))),
      h('div', { class: 'empty' }, 'In the original, this button only hides the side menu: it has no screen behind it, and the code has no delivery assignment. The User entity does store a driver’s licence photo, but nothing uses it.'));
  }

  onReset(() => { db.reset(); me = null; cart.length = 0; posUi.cat = null; posUi.q = ''; renderLogin(); });
  renderLogin();
})();
