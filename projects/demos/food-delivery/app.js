// Food & Beverage Delivery System (FBDS) — in-browser recreation of the C# Windows Forms + Entity Framework app.
// From the original forms: login, sign-up, security-question password reset, POS menu with categories, search and cart,
// admin screens for customers, restaurants (branch + manager), food & beverage items, categories and roles.
// Checkout, payment, delivery assignment and the receipt are completed here from the original's Order, Payment and
// Reciept entities; the page marks those steps.
(() => {
  'use strict';
  const { h, clear, store, toast, modal, confirmBox, field, input, select, values, table, dt, initials, chrome, onReset } = Demo;
  const root = document.getElementById('app');
  const br = n => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); // "N2", as Menu2 formats the total
  const ETB = n => 'ETB ' + br(n);
  const tag = () => h('span', { class: 'chip warn tag-new', title: 'Completed in this demo from the original data model' }, 'demo-completed');

  const seed = () => ({
    next: { user: 7, food: 15, cat: 6, rest: 4, order: 3 },
    roles: ['Customer', 'Admin', 'RM', 'Delivery'],
    users: [
      { id: 1, first: 'Customer', last: 'Demo', email: 'customer@fbds.example', password: 'demo123', phone: '0900000101', kebele: '07', woreda: '03', house: 214, q: 'Name of your first school?', a: 'sample school', role: 'Customer', status: 'Active' },
      { id: 2, first: 'Admin', last: 'Demo', email: 'admin@fbds.example', password: 'demo123', phone: '0900000102', kebele: '01', woreda: '01', house: 1, q: 'Favourite colour?', a: 'blue', role: 'Admin', status: 'Active' },
      { id: 3, first: 'Bereket', last: 'Sample', email: 'bereket@fbds.example', password: 'demo123', phone: '0900000103', kebele: '11', woreda: '05', house: 88, q: 'Favourite colour?', a: 'green', role: 'Customer', status: 'Active' },
      { id: 4, first: 'Kidist', last: 'Rider', email: 'kidist.rider@fbds.example', password: 'demo123', phone: '0900000104', kebele: '04', woreda: '02', house: 19, q: 'Favourite colour?', a: 'red', role: 'Delivery', status: 'Available' },
      { id: 5, first: 'Samuel', last: 'Rider', email: 'samuel.rider@fbds.example', password: 'demo123', phone: '0900000105', kebele: '09', woreda: '06', house: 47, q: 'Favourite colour?', a: 'red', role: 'Delivery', status: 'Available' },
      { id: 6, first: 'Rahel', last: 'Manager', email: 'rahel.manager@fbds.example', password: 'demo123', phone: '0900000106', kebele: '02', woreda: '01', house: 5, q: 'Favourite colour?', a: 'gold', role: 'RM', status: 'Active' }
    ],
    cats: [{ id: 1, name: 'Breakfast' }, { id: 2, name: 'Traditional' }, { id: 3, name: 'Burgers & Pizza' }, { id: 4, name: 'Hot Drinks' }, { id: 5, name: 'Juices' }],
    // Fictional restaurants and branches
    rests: [
      { id: 1, name: 'Sample Kitchen', stars: 4, web: 'samplekitchen.example', branch: { subcity: 'Bole', woreda: '03', phone: '0110000001', status: 'Open', manager: { id: 101, name: 'Rahel Manager', phone: '0900000106' } } },
      { id: 2, name: 'Demo Burger House', stars: 3, web: 'demoburger.example', branch: { subcity: 'Kirkos', woreda: '08', phone: '0110000002', status: 'Open', manager: { id: 102, name: 'Yared Example', phone: '0900000202' } } },
      { id: 3, name: 'Placeholder Juice Bar', stars: 5, web: 'juicebar.example', branch: { subcity: 'Arada', woreda: '01', phone: '0110000003', status: 'Closed', manager: { id: 103, name: 'Lulit Sample', phone: '0900000203' } } }
    ],
    foods: [
      { id: 1, name: 'Firfir', price: 140, qty: 30, cat: 1, rest: 1 }, { id: 2, name: 'Chechebsa', price: 160, qty: 25, cat: 1, rest: 1 },
      { id: 3, name: 'Scrambled eggs & bread', price: 120, qty: 40, cat: 1, rest: 1 }, { id: 4, name: 'Shiro', price: 180, qty: 50, cat: 2, rest: 1 },
      { id: 5, name: 'Beyaynetu', price: 220, qty: 35, cat: 2, rest: 1 }, { id: 6, name: 'Tibs', price: 340, qty: 20, cat: 2, rest: 1 },
      { id: 7, name: 'Classic burger', price: 290, qty: 30, cat: 3, rest: 2 }, { id: 8, name: 'Cheese burger', price: 320, qty: 25, cat: 3, rest: 2 },
      { id: 9, name: 'Margherita pizza', price: 380, qty: 15, cat: 3, rest: 2 }, { id: 10, name: 'Macchiato', price: 60, qty: 100, cat: 4, rest: 1 },
      { id: 11, name: 'Tea with spices', price: 40, qty: 100, cat: 4, rest: 1 }, { id: 12, name: 'Avocado juice', price: 110, qty: 40, cat: 5, rest: 3 },
      { id: 13, name: 'Mango juice', price: 100, qty: 40, cat: 5, rest: 3 }, { id: 14, name: 'Mixed layer juice', price: 130, qty: 30, cat: 5, rest: 3 }
    ],
    orders: [
      { id: 1, userId: 3, date: new Date(Date.now() - 864e5).toISOString(), status: 'Delivered', items: [{ food: 7, name: 'Classic burger', price: 290, qty: 2 }, { food: 12, name: 'Avocado juice', price: 110, qty: 2 }], payment: { method: 'Cash on delivery', amount: 800 }, driver: 4 },
      { id: 2, userId: 3, date: new Date(Date.now() - 18 * 60000).toISOString(), status: 'Pending', items: [{ food: 5, name: 'Beyaynetu', price: 220, qty: 1 }, { food: 10, name: 'Macchiato', price: 60, qty: 2 }], payment: { method: 'Mobile money', amount: 340 }, driver: null }
    ]
  });
  const db = store('food-delivery', seed);
  const D = () => db.data;
  const nextId = k => D().next[k]++;
  const user = id => D().users.find(u => u.id === id);
  const catName = id => (D().cats.find(c => c.id === id) || { name: '(none)' }).name;
  const full = u => u ? `${u.first} ${u.last}` : '(deleted)';
  const total = items => items.reduce((a, i) => a + i.price * i.qty, 0);

  let me = null, tab = 'menu';
  const cart = []; // rows: { food, name, price, qty } — like the Menu2 DataGridView
  const posUi = { cat: null, q: '' };

  function render() {
    if (!me) return renderLogin();
    const admin = me.role === 'Admin';
    const tabs = admin
      ? [['orders', 'Orders'], ['customers', 'Customers'], ['restaurants', 'Restaurant'], ['foods', 'Food & Beverage'], ['delivery', 'Delivery Person'], ['settings', 'Settings']]
      : [['menu', 'Menu'], ['myorders', 'My orders'], ['settings', 'Settings']];
    if (!tabs.some(([id]) => id === tab) && !(tab === 'receipt' && !admin)) tab = tabs[0][0];
    const body = chrome({ root, appName: 'FBDS', mark: 'FB', user: me.email, role: me.role === 'RM' ? 'Restaurant manager' : me.role,
      tabs: tabs.map(([id, label]) => ({ id, label })), current: tab, onTab: t => { tab = t; render(); document.getElementById('app-body').focus(); },
      onSignOut: () => { me = null; cart.length = 0; renderLogin(); } });
    ({ menu: menuView, myorders: myOrdersView, settings: settingsView, orders: ordersView, customers: customersView, restaurants: restaurantsView, foods: foodsView, delivery: deliveryView, receipt: receiptView })[tab](body);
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
      h('button', { class: 'linkbtn', type: 'button', onclick: resetPassword, style: 'justify-self:start' }, 'Did you forget your password?'));
    form.addEventListener('submit', e => {
      e.preventDefault(); const v = values(form);
      const u = D().users.find(x => x.email.toLowerCase() === v.email.trim().toLowerCase() && x.password === v.password);
      if (!u) { err.textContent = 'Invalid UserName Or Password!'; err.hidden = false; return; }
      if (u.role === 'Delivery') { err.textContent = 'Delivery staff accounts are managed by the admin and have no screens in this demo.'; err.hidden = false; return; }
      signIn(u);
    });
    root.append(h('div', { class: 'app-bar' }, h('div', { class: 'app-name' }, h('i', { 'aria-hidden': 'true' }, 'FB'), 'FBDS · Food & Beverage Delivery')),
      h('div', { class: 'app-body' }, h('div', { class: 'signin' },
        h('div', { class: 'panel2' }, h('h2', null, 'Log in'), h('p', { class: 'sub-h' }, 'Email is the user name, as in the original.'), form),
        h('div', null, h('h2', null, 'Demo accounts'), h('p', { class: 'sub-h' }, 'Customers order from the menu. The admin manages orders, customers, restaurants, food items and delivery staff.'),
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
      adminMode ? h('div', { class: 'grid2' }, field('Role', select('role', D().roles, u.role || 'Customer')), field('Status', input('status', { value: u.status || 'Active' }))) : null);
  }
  function validatePerson(v, id, isNew) {
    if (!v.first.trim() || !v.last.trim()) return 'First and last name are required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) return 'Enter a valid email.';
    if (D().users.some(u => u.id !== id && u.email.toLowerCase() === v.email.trim().toLowerCase())) return 'That email is already registered.';
    if (!/^\d{10}$/.test(v.phone.trim())) return 'Phone number must be 10 digits.';
    if (!v.kebele.trim() || !v.woreda.trim() || !(+v.house > 0)) return 'Kebele, woreda and a numeric house number are required.';
    if (!v.q.trim() || !v.a.trim()) return 'A security question and answer are required (used to reset the password).';
    if (isNew && v.password.length < 6) return 'Password must be at least 6 characters.';
    if (isNew && v.password !== v.confirm) return 'Passwords do not match.';
    return null;
  }
  async function signUp() {
    const r = await modal({ title: 'Sign up', body: personFields(), actions: [{ label: 'Cancel', value: null }, { label: 'Sign up', value: 'ok', cls: 'acc', submit: true }], validate: f => validatePerson(values(f), null, true) });
    if (!r) return; const v = values(r.form);
    D().users.push({ id: nextId('user'), first: v.first.trim(), last: v.last.trim(), email: v.email.trim(), password: v.password, phone: v.phone.trim(), kebele: v.kebele.trim(), woreda: v.woreda.trim(), house: +v.house, q: v.q.trim(), a: v.a.trim(), role: 'Customer', status: 'Active' });
    db.save(); toast('Account created. Log in with your email.', 'ok');
  }
  async function resetPassword() {
    const qLabel = h('p', { class: 'muted', id: 'rq' }, 'Enter your email to see your security question.');
    const email = input('email', { type: 'email' });
    email.addEventListener('change', () => { const u = D().users.find(x => x.email.toLowerCase() === email.value.trim().toLowerCase()); qLabel.textContent = u ? 'Security question: ' + u.q : 'No account with that email.'; });
    const body = h('div', { class: 'form' }, field('Email', email), qLabel, field('Security answer', input('answer')),
      h('div', { class: 'grid2' }, field('New password', input('npw', { type: 'password', autocomplete: 'new-password' })), field('Confirm', input('cpw', { type: 'password', autocomplete: 'new-password' }))));
    const r = await modal({ title: 'Change password', body, actions: [{ label: 'Cancel', value: null }, { label: 'Save', value: 'ok', cls: 'acc', submit: true }],
      validate: f => { const v = values(f); const u = D().users.find(x => x.email.toLowerCase() === v.email.trim().toLowerCase());
        if (!u) return 'Please enter your email.';
        if (u.a.toLowerCase() !== v.answer.trim().toLowerCase()) return 'That answer does not match the security question for this email.';
        if (v.npw.length < 6) return 'New password must be at least 6 characters.';
        if (v.npw !== v.cpw) return 'The new passwords do not match.';
        return null; } });
    if (!r) return; const v = values(r.form);
    D().users.find(x => x.email.toLowerCase() === v.email.trim().toLowerCase()).password = v.npw; db.save();
    toast('Change Have Been Made Successfully!', 'ok');
  }

  // ---------- Customer: POS menu and cart (Menu2 + ucFood) ----------
  const hue = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 5);
  function menuView(body) {
    const grid = h('div', { class: 'foods', 'aria-label': 'Menu items' });
    const cartBox = h('div', { class: 'cart' });
    const search = h('input', { type: 'search', class: 'inp', id: 'pos-q', placeholder: 'Search Here', value: posUi.q });
    const catBtns = h('div', { class: 'catcol', role: 'group', 'aria-label': 'Categories' });
    const paintCats = () => { clear(catBtns); [{ id: null, name: 'All' }, ...D().cats].forEach(c => catBtns.append(h('button', { type: 'button', class: 'catbtn', 'aria-pressed': String(posUi.cat === c.id), onclick: () => { posUi.cat = c.id; paintCats(); paintFoods(); } }, c.name))); };
    const paintFoods = () => {
      clear(grid);
      const t = posUi.q.trim().toLowerCase();
      const list = D().foods.filter(f => (posUi.cat == null || f.cat === posUi.cat) && (!t || f.name.toLowerCase().includes(t)));
      if (!list.length) grid.append(h('div', { class: 'empty' }, 'No items match.'));
      list.forEach(f => {
        const inCart = cart.find(c => c.food === f.id)?.qty || 0;
        const out = f.qty - inCart <= 0;
        grid.append(h('button', { type: 'button', class: 'food', disabled: out, 'aria-label': `Add ${f.name}, ${ETB(f.price)}${out ? ', out of stock' : ''}`, onclick: () => addToCart(f) },
          h('span', { class: 'f-art', style: `background:linear-gradient(140deg,hsl(${hue(f.name)} 55% 40%),hsl(${(hue(f.name) + 40) % 360} 60% 22%))`, 'aria-hidden': 'true' }, f.name.slice(0, 1)),
          h('b', null, f.name), h('small', null, catName(f.cat)), h('span', { class: 'price' }, ETB(f.price)), out ? h('small', { class: 'chip bad' }, 'out of stock') : null));
      });
    };
    const paintCart = () => {
      clear(cartBox);
      cartBox.append(h('h3', null, 'Order'),
        cart.length ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('caption', { class: 'sr-only' }, 'Cart'),
          h('thead', null, h('tr', null, ['#', 'Name', 'Qty', 'Price', 'Amount', ''].map(x => h('th', { scope: 'col', class: ['Qty', 'Price', 'Amount'].includes(x) ? 'num' : null }, x)))),
          h('tbody', null, cart.map((c, i) => h('tr', null, h('td', null, String(i + 1)), h('td', null, c.name),
            h('td', { class: 'num' }, h('span', { class: 'qty' }, h('button', { type: 'button', class: 'btn xs', 'aria-label': `One less ${c.name}`, onclick: () => { c.qty--; if (!c.qty) cart.splice(i, 1); paintCart(); paintFoods(); } }, '−'), ' ' + c.qty + ' ',
              h('button', { type: 'button', class: 'btn xs', 'aria-label': `One more ${c.name}`, onclick: () => addToCart(D().foods.find(f => f.id === c.food)) }, '+'))),
            h('td', { class: 'num' }, br(c.price)), h('td', { class: 'num' }, br(c.price * c.qty)),
            h('td', { class: 'acts' }, h('button', { type: 'button', class: 'btn xs danger', 'aria-label': `Remove ${c.name}`, onclick: () => { cart.splice(i, 1); paintCart(); paintFoods(); } }, '×')))))))
          : h('div', { class: 'empty' }, 'Click a menu item to add it.'),
        h('div', { class: 'tot' }, h('span', null, 'Total'), h('b', null, br(total(cart)))),
        h('div', { class: 'btn-row' }, h('button', { type: 'button', class: 'btn acc', disabled: !cart.length, onclick: checkout }, 'Checkout'), cart.length ? h('button', { type: 'button', class: 'btn', onclick: () => { cart.length = 0; paintCart(); paintFoods(); } }, 'Clear') : null, tag()));
    };
    function addToCart(f) {
      const row = cart.find(c => c.food === f.id);
      if ((row ? row.qty : 0) >= f.qty) return toast(`Only ${f.qty} ${f.name} left in stock.`, 'bad');
      if (row) row.qty++; else cart.push({ food: f.id, name: f.name, price: f.price, qty: 1 });
      paintCart(); paintFoods();
      if (matchMedia('(max-width: 1000px)').matches) toast(`${f.name} added. Total ${br(total(cart))}`, 'ok'); // the order panel is below the menu on small screens
    }
    search.addEventListener('input', () => { posUi.q = search.value; paintFoods(); });
    body.append(h('div', { class: 'pos' },
      h('div', { class: 'pos-top' }, h('label', { for: 'pos-q', class: 'sr-only' }, 'Search menu'), search),
      catBtns, grid, cartBox));
    paintCats(); paintFoods(); paintCart();
  }
  async function checkout() {
    if (!cart.length) return;
    const body = h('div', { class: 'form' },
      h('p', { class: 'muted' }, 'Payment and delivery steps are completed in this demo from the original’s Order and Payment entities.'),
      h('dl', { class: 'kv' }, h('dt', null, 'Items'), h('dd', null, cart.map(c => `${c.qty} × ${c.name}`).join(', ')), h('dt', null, 'Deliver to'), h('dd', null, `Kebele ${me.kebele}, Woreda ${me.woreda}, House ${me.house}`), h('dt', null, 'Phone'), h('dd', null, me.phone), h('dt', null, 'Total'), h('dd', null, ETB(total(cart)))),
      field('Payment method', select('method', ['Cash on delivery', 'Mobile money', 'Card on delivery'], 'Cash on delivery')));
    const r = await modal({ title: 'Checkout', body, actions: [{ label: 'Back to menu', value: null }, { label: `Pay ${ETB(total(cart))}`, value: 'ok', cls: 'acc', submit: true }],
      validate: () => cart.some(c => c.qty > (D().foods.find(f => f.id === c.food)?.qty || 0)) ? 'Some items no longer have enough stock. Adjust the order.' : null });
    if (!r) return; const v = values(r.form);
    cart.forEach(c => { const f = D().foods.find(x => x.id === c.food); if (f) f.qty -= c.qty; }); // FoodQty is the stock column
    const order = { id: nextId('order'), userId: me.id, date: new Date().toISOString(), status: 'Pending', items: cart.map(c => ({ ...c })), payment: { method: v.method, amount: total(cart) }, driver: null };
    D().orders.push(order); db.save(); cart.length = 0;
    lastOrder = order.id; tab = 'receipt'; render();
  }
  let lastOrder = null;
  function receiptView(body) {
    const o = D().orders.find(x => x.id === lastOrder);
    if (!o) { tab = 'menu'; return render(); }
    body.append(receipt(o), h('div', { class: 'btn-row', style: 'margin-top:16px' }, h('button', { class: 'btn sm acc', type: 'button', onclick: () => { tab = 'myorders'; render(); } }, 'Track my orders'), h('button', { class: 'btn sm', type: 'button', onclick: () => { tab = 'menu'; render(); } }, 'New order')));
  }
  function receipt(o) {
    const u = user(o.userId), d = user(o.driver);
    return h('div', { class: 'receipt' }, h('h3', null, 'Receipt'), h('p', { class: 'c' }, `FBDS · Order #${o.id} · ${dt(o.date)}`), h('hr'),
      o.items.map(i => h('div', { class: 'ln' }, h('span', null, `${i.qty} × ${i.name} @ ${br(i.price)}`), h('span', null, br(i.price * i.qty)))),
      h('hr'), h('div', { class: 'ln tot' }, h('span', null, 'Total'), h('span', null, ETB(o.payment.amount))),
      h('div', { class: 'ln' }, h('span', null, 'Payment'), h('span', null, o.payment.method)),
      h('div', { class: 'ln' }, h('span', null, 'Customer'), h('span', null, full(u))),
      h('div', { class: 'ln' }, h('span', null, 'Status'), h('span', null, o.status)),
      h('div', { class: 'ln' }, h('span', null, 'Delivery'), h('span', null, d ? `${full(d)} · ${d.phone}` : 'Awaiting assignment')));
  }
  const ordChip = s => h('span', { class: 'chip ' + ({ Pending: 'warn', 'Out for delivery': 'info', Delivered: 'ok', Cancelled: 'bad' }[s] || '') }, s);
  function myOrdersView(body) {
    const mine = D().orders.filter(o => o.userId === me.id).slice().reverse();
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'My orders'), h('p', { class: 'sub-h' }, 'Your orders and who is delivering them.')), tag()),
      table([
        { label: 'Order', get: o => '#' + o.id }, { label: 'Date', get: o => dt(o.date) }, { label: 'Items', get: o => o.items.map(i => `${i.qty} × ${i.name}`).join(', ') },
        { label: 'Total', cls: 'num', get: o => ETB(o.payment.amount) }, { label: 'Status', get: o => ordChip(o.status) },
        { label: 'Delivery person', get: o => o.driver ? full(user(o.driver)) : '—' },
        { label: '', cls: 'acts', get: o => h('button', { class: 'btn xs', type: 'button', onclick: () => modal({ title: `Receipt #${o.id}`, body: receipt(o) }) }, 'Receipt') }
      ], mine, { empty: 'No orders yet. Order from the Menu.', caption: 'My orders' }));
  }
  function settingsView(body) {
    const form = h('form', { class: 'form', novalidate: true },
      field('Email', input('email', { type: 'email', value: me.email })),
      h('div', { class: 'grid2' }, field('New password', input('pw', { type: 'password', autocomplete: 'new-password' }), 'Leave blank to keep your password.'), field('Confirm', input('cpw', { type: 'password', autocomplete: 'new-password' }))),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn acc', type: 'submit' }, 'Save')));
    form.addEventListener('submit', e => {
      e.preventDefault(); const v = values(form);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) return toast('Enter a valid email.', 'bad');
      if (D().users.some(u => u.id !== me.id && u.email.toLowerCase() === v.email.trim().toLowerCase())) return toast('That email is already registered.', 'bad');
      if (v.pw && (v.pw.length < 6 || v.pw !== v.cpw)) return toast('Passwords must match and be at least 6 characters.', 'bad');
      me.email = v.email.trim(); if (v.pw) me.password = v.pw; db.save(); toast('Change Have Been Made Successfully!', 'ok'); render();
    });
    body.append(h('div', { class: 'panels' }, h('div', { class: 'panel2' }, h('h2', null, 'Settings'), h('p', { class: 'sub-h' }, 'Change your login email and password.'), form),
      h('div', { class: 'panel2' }, h('h2', null, full(me)), h('dl', { class: 'kv', style: 'margin-top:10px' }, [['Phone', me.phone], ['Kebele', me.kebele], ['Woreda', me.woreda], ['House no.', me.house], ['Role', me.role]].map(([k, v]) => [h('dt', null, k), h('dd', null, String(v))])))));
  }

  // ---------- Admin ----------
  function ordersView(body) {
    const drivers = D().users.filter(u => u.role === 'Delivery');
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Orders'), h('p', { class: 'sub-h' }, 'Assign a delivery person, then mark the order delivered.')), tag()),
      h('dl', { class: 'stats' }, [['Pending', D().orders.filter(o => o.status === 'Pending').length], ['Out for delivery', D().orders.filter(o => o.status === 'Out for delivery').length], ['Delivered', D().orders.filter(o => o.status === 'Delivered').length], ['Sales', ETB(D().orders.filter(o => o.status !== 'Cancelled').reduce((a, o) => a + o.payment.amount, 0))]]
        .map(([k, v]) => h('div', { class: 'stat' }, h('dt', null, k), h('dd', null, String(v))))),
      table([
        { label: 'Order', get: o => '#' + o.id }, { label: 'Customer', get: o => full(user(o.userId)) }, { label: 'Date', get: o => dt(o.date) },
        { label: 'Items', get: o => o.items.map(i => `${i.qty} × ${i.name}`).join(', ') }, { label: 'Payment', get: o => `${ETB(o.payment.amount)} · ${o.payment.method}` },
        { label: 'Status', get: o => ordChip(o.status) },
        { label: 'Delivery person', get: o => {
          if (o.status === 'Delivered' || o.status === 'Cancelled') return o.driver ? full(user(o.driver)) : '—';
          const s = select('d', [['', 'Assign…'], ...drivers.map(d => [d.id, `${full(d)} (${d.status})`])], o.driver || '', { class: 'inp role-sel', 'aria-label': `Delivery person for order ${o.id}` });
          s.addEventListener('change', () => {
            const prev = user(o.driver); if (prev) prev.status = 'Available';
            o.driver = s.value ? +s.value : null; o.status = o.driver ? 'Out for delivery' : 'Pending';
            const d = user(o.driver); if (d) d.status = 'On delivery';
            db.save(); toast(o.driver ? `Order #${o.id} assigned to ${full(d)}.` : 'Assignment removed.', 'ok'); render();
          });
          return s; } },
        { label: 'Actions', cls: 'acts', get: o => [
          o.status === 'Out for delivery' ? h('button', { class: 'btn xs acc', type: 'button', onclick: () => { o.status = 'Delivered'; const d = user(o.driver); if (d) d.status = 'Available'; db.save(); render(); } }, 'Delivered') : null,
          o.status === 'Pending' ? h('button', { class: 'btn xs danger', type: 'button', onclick: async () => { if (await confirmBox('Cancel order?', `Cancel order #${o.id}? Items go back into stock.`, 'Cancel order', true)) { o.status = 'Cancelled'; o.items.forEach(i => { const f = D().foods.find(x => x.id === i.food); if (f) f.qty += i.qty; }); db.save(); render(); } } }, 'Cancel') : null,
          h('button', { class: 'btn xs', type: 'button', onclick: () => modal({ title: `Receipt #${o.id}`, body: receipt(o) }) }, 'Receipt')] }
      ], D().orders.slice().reverse(), { caption: 'Orders', empty: 'No orders yet.' }));
  }
  function customersView(body) {
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Customers'), h('p', { class: 'sub-h' }, 'All user accounts, with role and status. Passwords and security answers are hidden in this demo.')),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn sm', type: 'button', onclick: manageRoles }, 'Roles'), h('button', { class: 'btn sm acc', type: 'button', onclick: () => editPerson(null) }, '+ Add user'))),
      table([
        { label: 'ID', cls: 'num', get: u => String(u.id) }, { label: 'Name', get: u => full(u) }, { label: 'Phone', get: u => u.phone },
        { label: 'Address', get: u => `Kebele ${u.kebele}, Woreda ${u.woreda}, House ${u.house}` }, { label: 'Email', get: u => u.email },
        { label: 'Role', get: u => h('span', { class: 'chip' + (u.role === 'Admin' ? ' info' : '') }, u.role) }, { label: 'Status', get: u => u.status },
        { label: 'Actions', cls: 'acts', get: u => [h('button', { class: 'btn xs', type: 'button', onclick: () => editPerson(u) }, 'Edit'),
          h('button', { class: 'btn xs danger', type: 'button', disabled: u.id === me.id, onclick: async () => { if (await confirmBox('Delete user?', `Delete ${full(u)}?`, 'Delete', true)) { D().users = D().users.filter(x => x.id !== u.id); db.save(); render(); } } }, 'Delete')] }
      ], D().users, { caption: 'Users' }));
  }
  async function editPerson(u) {
    const r = await modal({ title: u ? 'Edit user' : 'Add user', body: personFields(u || {}, true), actions: [{ label: 'Cancel', value: null }, { label: u ? 'Save changes' : 'Add user', value: 'ok', cls: 'acc', submit: true }],
      validate: f => validatePerson(values(f), u ? u.id : null, !u) });
    if (!r) return; const v = values(r.form);
    const rec = { first: v.first.trim(), last: v.last.trim(), email: v.email.trim(), phone: v.phone.trim(), kebele: v.kebele.trim(), woreda: v.woreda.trim(), house: +v.house, q: v.q.trim(), a: v.a.trim(), role: v.role, status: v.status.trim() || 'Active' };
    if (u) Object.assign(u, rec); else D().users.push({ id: nextId('user'), password: v.password, ...rec });
    db.save(); toast(u ? 'Change Have Been Made Successfully!' : 'User added.', 'ok');
    if (u && u.id === me.id && u.role !== 'Admin') { me = null; renderLogin('Your role changed. Log in again.'); return; }
    render();
  }
  async function manageRoles() {
    const list = h('ul', { class: 'roles' }, D().roles.map(r => h('li', null, h('span', null, r), h('small', { class: 'muted' }, `${D().users.filter(u => u.role === r).length} users`))));
    const r = await modal({ title: 'Roles', body: h('div', { class: 'form' }, list, field('New role name', input('name'))), actions: [{ label: 'Close', value: null }, { label: 'Save role', value: 'ok', cls: 'acc', submit: true }],
      validate: f => { const n = values(f).name.trim(); return !n ? 'Enter a role name.' : D().roles.some(x => x.toLowerCase() === n.toLowerCase()) ? 'That role exists.' : null; } });
    if (!r) return; D().roles.push(values(r.form).name.trim()); db.save(); toast('Role saved.', 'ok');
  }
  function restaurantsView(body) {
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Restaurant'), h('p', { class: 'sub-h' }, 'Restaurants with their branch and branch manager.')), h('button', { class: 'btn sm acc', type: 'button', onclick: () => editRest(null) }, '+ Add restaurant')),
      table([
        { label: 'ID', cls: 'num', get: r => String(r.id) }, { label: 'Restaurant', get: r => r.name }, { label: 'Stars', get: r => '★'.repeat(r.stars) + '☆'.repeat(5 - r.stars) },
        { label: 'Web page', get: r => r.web }, { label: 'Manager', get: r => `${r.branch.manager.name} · ${r.branch.manager.phone}` },
        { label: 'Branch', get: r => `${r.branch.subcity}, Woreda ${r.branch.woreda} · ${r.branch.phone}` },
        { label: 'Status', get: r => h('span', { class: 'chip ' + (r.branch.status === 'Open' ? 'ok' : '') }, r.branch.status) },
        { label: 'Items', cls: 'num', get: r => String(D().foods.filter(f => f.rest === r.id).length) },
        { label: 'Actions', cls: 'acts', get: r => [h('button', { class: 'btn xs', type: 'button', onclick: () => editRest(r) }, 'Edit'), h('button', { class: 'btn xs danger', type: 'button', onclick: async () => { if (await confirmBox('Delete restaurant?', `Delete ${r.name} with its branch and manager?`, 'Delete', true)) { D().rests = D().rests.filter(x => x.id !== r.id); db.save(); render(); } } }, 'Delete')] }
      ], D().rests, { caption: 'Restaurants' }));
  }
  async function editRest(r) {
    const b = r ? r.branch : { manager: {} };
    const body = h('div', { class: 'form' },
      h('div', { class: 'grid3' }, field('Restaurant name', input('name', { value: r ? r.name : '' })), field('Stars (1–5)', input('stars', { type: 'number', min: 1, max: 5, value: r ? r.stars : 3 })), field('Web page', input('web', { value: r ? r.web : '' }))),
      h('h3', { style: 'margin:4px 0 0;font-size:15px' }, 'Branch'),
      h('div', { class: 'grid3' }, field('Manager name', input('mname', { value: b.manager.name || '' })), field('Manager ID', input('mid', { type: 'number', value: b.manager.id || '' })), field('Manager phone', input('mphone', { value: b.manager.phone || '' }))),
      h('div', { class: 'grid3' }, field('Sub-city', input('subcity', { value: b.subcity || '' })), field('Woreda', input('woreda', { value: b.woreda || '' })), field('Branch phone', input('phone', { value: b.phone || '' }))),
      field('Branch status', select('status', ['Open', 'Closed'], b.status || 'Open')));
    const res = await modal({ title: r ? 'Edit restaurant' : 'Add restaurant', body, actions: [{ label: 'Cancel', value: null }, { label: 'Save', value: 'ok', cls: 'acc', submit: true }],
      validate: f => { const v = values(f);
        if (!v.name.trim()) return 'Restaurant name is required.';
        if (!(+v.stars >= 1 && +v.stars <= 5)) return 'Stars must be a whole number from 1 to 5.';
        if (!v.mname.trim() || !(+v.mid > 0)) return 'Manager name and a numeric manager ID are required.';
        if (!v.subcity.trim() || !v.woreda.trim() || !v.phone.trim()) return 'Branch sub-city, woreda and phone are required.';
        return null; } });
    if (!res) return; const v = values(res.form);
    const rec = { name: v.name.trim(), stars: Math.round(+v.stars), web: v.web.trim(), branch: { subcity: v.subcity.trim(), woreda: v.woreda.trim(), phone: v.phone.trim(), status: v.status, manager: { id: +v.mid, name: v.mname.trim(), phone: v.mphone.trim() } } };
    if (r) Object.assign(r, rec); else D().rests.push({ id: nextId('rest'), ...rec });
    db.save(); toast('Restaurant saved.', 'ok'); render();
  }
  function foodsView(body) {
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Food & Beverage'), h('p', { class: 'sub-h' }, 'Menu items, price, stock and category.')),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn sm', type: 'button', onclick: manageCats }, 'Categories'), h('button', { class: 'btn sm acc', type: 'button', onclick: () => editFood(null) }, '+ Add item'))),
      table([
        { label: 'FoodId', cls: 'num', get: f => String(f.id) }, { label: 'FoodName', get: f => f.name },
        { label: 'FoodQty', cls: 'num', get: f => h('span', { class: f.qty <= 5 ? 'neg' : '' }, String(f.qty)) }, { label: 'FoodPrice', cls: 'num', get: f => br(f.price) },
        { label: 'CatagoryName', get: f => catName(f.cat) }, { label: 'Restaurant', get: f => (D().rests.find(r => r.id === f.rest) || { name: '—' }).name },
        { label: 'Actions', cls: 'acts', get: f => [h('button', { class: 'btn xs', type: 'button', onclick: () => editFood(f) }, 'Edit'), h('button', { class: 'btn xs danger', type: 'button', onclick: async () => { if (await confirmBox('Delete item?', `Delete ${f.name}?`, 'Delete', true)) { D().foods = D().foods.filter(x => x.id !== f.id); db.save(); render(); } } }, 'Delete')] }
      ], D().foods, { caption: 'Food and beverage items' }));
  }
  async function editFood(f) {
    const body = h('div', { class: 'form' }, field('Name', input('name', { value: f ? f.name : '' })),
      h('div', { class: 'grid2' }, field('Price (ETB)', input('price', { type: 'number', min: 0, step: '0.01', value: f ? f.price : '' })), field('Quantity in stock', input('qty', { type: 'number', min: 0, step: 1, value: f ? f.qty : '' }))),
      h('div', { class: 'grid2' }, field('Category', select('cat', D().cats.map(c => [c.id, c.name]), f ? f.cat : D().cats[0]?.id)), field('Restaurant', select('rest', D().rests.map(r => [r.id, r.name]), f ? f.rest : D().rests[0]?.id))));
    const r = await modal({ title: f ? 'Edit item' : 'Add item', body, actions: [{ label: 'Cancel', value: null }, { label: 'Save', value: 'ok', cls: 'acc', submit: true }],
      validate: x => { const v = values(x); if (!v.name.trim()) return 'Name is required.'; if (!(+v.price > 0)) return 'Price must be a positive number.'; if (!/^\d+$/.test(v.qty)) return 'Quantity must be a whole number.'; if (!v.cat) return 'Add a category first.'; return null; } });
    if (!r) return; const v = values(r.form);
    const rec = { name: v.name.trim(), price: Math.round(+v.price * 100) / 100, qty: +v.qty, cat: +v.cat, rest: +v.rest };
    if (f) Object.assign(f, rec); else D().foods.push({ id: nextId('food'), ...rec });
    db.save(); toast('Item saved.', 'ok'); render();
  }
  async function manageCats() {
    const list = h('ul', { class: 'roles' });
    const paint = () => { clear(list); D().cats.forEach(c => list.append(h('li', null, h('span', null, c.name), h('span', { class: 'btn-row' },
      h('button', { class: 'btn xs', type: 'button', onclick: async () => { const r = await modal({ title: 'Edit category', body: h('div', { class: 'form' }, field('Name', input('n', { value: c.name }))), actions: [{ label: 'Cancel', value: null }, { label: 'Save', value: 'ok', cls: 'acc', submit: true }], validate: f => values(f).n.trim() ? null : 'Enter a name.' }); if (r) { c.name = values(r.form).n.trim(); db.save(); render(); manageCats(); } } }, 'Edit'),
      h('button', { class: 'btn xs danger', type: 'button', onclick: () => { const n = D().foods.filter(f => f.cat === c.id).length; if (n) return toast(`${n} items use “${c.name}”. Move them first.`, 'bad'); D().cats = D().cats.filter(x => x.id !== c.id); db.save(); paint(); render(); } }, 'Delete'))))); };
    paint();
    const r = await modal({ title: 'Categories', body: h('div', { class: 'form' }, list, field('New category', input('name'))), actions: [{ label: 'Close', value: null }, { label: 'Add', value: 'ok', cls: 'acc', submit: true }],
      validate: f => { const n = values(f).name.trim(); return !n ? 'Enter a category name.' : D().cats.some(c => c.name.toLowerCase() === n.toLowerCase()) ? 'That category exists.' : null; } });
    if (!r) return; D().cats.push({ id: nextId('cat'), name: values(r.form).name.trim() }); db.save(); toast('Category added.', 'ok'); render();
  }
  function deliveryView(body) {
    const drivers = D().users.filter(u => u.role === 'Delivery');
    body.append(h('div', { class: 'bar-h' }, h('div', null, h('h2', null, 'Delivery Person'), h('p', { class: 'sub-h' }, 'Users with the Delivery role. Add one under Customers by choosing that role.')), tag()),
      table([
        { label: 'Name', get: d => full(d) }, { label: 'Phone', get: d => d.phone }, { label: 'Email', get: d => d.email },
        { label: 'Status', get: d => h('span', { class: 'chip ' + (d.status === 'Available' ? 'ok' : 'info') }, d.status) },
        { label: 'Active order', get: d => { const o = D().orders.find(x => x.driver === d.id && x.status === 'Out for delivery'); return o ? `#${o.id} for ${full(user(o.userId))}` : '—'; } },
        { label: 'Delivered', cls: 'num', get: d => String(D().orders.filter(x => x.driver === d.id && x.status === 'Delivered').length) }
      ], drivers, { caption: 'Delivery staff', empty: 'No delivery staff yet.' }));
  }

  onReset(() => { db.reset(); me = null; cart.length = 0; posUi.cat = null; posUi.q = ''; renderLogin(); });
  renderLogin();
})();
