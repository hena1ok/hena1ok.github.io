// Staff catalogue: restaurants (with branch and manager), menu items, categories.
import { h } from '../../kit/dom.js';
import { toast, formDialog, confirmDialog } from '../../kit/ui.js';
import { pageHeader, card, details, statCards, emptyState, linkButton, button, badge } from '../../kit/shell.js';
import { dataTable } from '../../kit/table.js';
import { num, relative } from '../../kit/format.js';
import { validateRestaurant, canDeleteRestaurant, validateFood, canDeleteFood, validateCategory, canDeleteCategory, dashboardStats, isActive, orderRef } from '../rules.js';
import { etb, frag, byId, fullName, foodArt, restLogo, stars, statusBadge, keepFocus } from './util.js';
import { isRM, scopedFoods } from './staff-dashboard.js';

const err = r => ({ errors: { [r.field]: r.error } });
const pad = n => String(n).padStart(2, '0');

// ---------------------------------------------------------------- restaurants

function restaurantDialog(ctx, r = null) {
  formDialog({
    title: r ? `Edit ${r.name}` : 'New restaurant', size: 'lg', submitLabel: r ? 'Save restaurant' : 'Add restaurant',
    fields: [
      { heading: 'Restaurant' },
      { name: 'name', label: 'Name', required: true, value: r?.name, width: 'half' },
      { name: 'cuisine', label: 'Cuisine', required: true, value: r?.cuisine, width: 'half' },
      { name: 'tagline', label: 'Short description', value: r?.tagline, maxlength: 80 },
      { name: 'rating', label: 'Star rating', type: 'select', required: true, value: r?.rating ?? 4, options: [1, 2, 3, 4, 5].map(n => [n, `${n} star${n > 1 ? 's' : ''}`]), width: 'third' },
      { name: 'website', label: 'Web page', value: r?.website, placeholder: 'name.example', width: 'third', hint: 'Fictional address ending in .example.' },
      { name: 'prepMinutes', label: 'Prep time (min)', type: 'number', required: true, min: 5, max: 120, value: r?.prepMinutes ?? 20, width: 'third' },
      { name: 'deliveryFee', label: 'Delivery fee (ETB)', type: 'money', required: true, value: r?.deliveryFee ?? 50, width: 'third' },
      { name: 'minOrder', label: 'Minimum order (ETB)', type: 'money', required: true, value: r?.minOrder ?? 200, width: 'third' },
      { name: 'opens', label: 'Opens (hour)', type: 'number', required: true, min: 0, max: 23, value: r?.opens ?? 8, width: 'third' },
      { name: 'closes', label: 'Closes (hour)', type: 'number', required: true, min: 1, max: 24, value: r?.closes ?? 22, width: 'third' },
      { name: 'open', label: 'Accepting orders', type: 'checkbox', value: r ? r.open : true, width: 'third' },
      { heading: 'Branch' },
      { name: 'branchName', label: 'Branch name', required: true, value: r?.branch.name, width: 'half' },
      { name: 'subcity', label: 'Sub-city', required: true, value: r?.branch.subcity, width: 'half' },
      { name: 'woreda', label: 'Woreda', value: r?.branch.woreda, width: 'half' },
      { name: 'branchPhone', label: 'Branch phone', type: 'tel', value: r?.branch.phone, placeholder: '0900000123', width: 'half' },
      { heading: 'Branch manager' },
      { name: 'managerName', label: 'Manager name', required: true, value: r?.manager.name, width: 'half' },
      { name: 'managerPhone', label: 'Manager phone', type: 'tel', value: r?.manager.phone, placeholder: '0900000123', width: 'half',
        validate: v => v && !/^0900000\d{3}$/.test(v) ? 'Use the sample phone format 0900000xxx.' : null }
    ],
    onSubmit: v => {
      const res = validateRestaurant(ctx.state.restaurants, v, r ? r.id : null); if (!res.ok) return err(res);
      const data = { name: v.name, cuisine: v.cuisine, tagline: v.tagline, rating: Number(v.rating), website: v.website, prepMinutes: Number(v.prepMinutes), deliveryFee: Number(v.deliveryFee), minOrder: Number(v.minOrder), opens: Number(v.opens), closes: Number(v.closes), open: v.open };
      const branch = { name: v.branchName, subcity: v.subcity, woreda: v.woreda, phone: v.branchPhone, status: v.open ? 'OPEN' : 'CLOSED' };
      const id = ctx.store.update(s => {
        if (r) { const x = s.restaurants.find(y => y.id === r.id); Object.assign(x, data); x.branch = branch; x.manager = { ...x.manager, name: v.managerName, phone: v.managerPhone }; return x.id; }
        const nid = ctx.store.nextId('restaurant');
        s.restaurants.push({ id: nid, ...data, hue: (nid * 67) % 360, branch, manager: { name: v.managerName, phone: v.managerPhone, userId: null } });
        return nid;
      });
      toast(r ? `${v.name} saved.` : `${v.name} added. Add its menu items next.`);
      if (!r) ctx.go(`/manage/restaurants/${id}`);
    }
  });
}

function toggleOpen(ctx, r) {
  keepFocus(() => ctx.store.update(s => { const x = s.restaurants.find(y => y.id === r.id); x.open = !x.open; x.branch.status = x.open ? 'OPEN' : 'CLOSED'; }));
  toast(r.open ? `${r.name} is now closed to new orders.` : `${r.name} is accepting orders again.`, 'info');
}

async function deleteRestaurant(ctx, r) {
  const check = canDeleteRestaurant(r, ctx.state.orders);
  if (!check.ok) return toast(check.error, 'error');
  const n = ctx.state.foods.filter(f => f.restaurantId === r.id).length;
  if (!(await confirmDialog({ title: `Delete ${r.name}?`, message: `The restaurant and its ${num(n)} menu items are removed. Past orders keep their details.`, confirmLabel: 'Delete restaurant', danger: true }))) return;
  ctx.store.update(s => { s.restaurants = s.restaurants.filter(x => x.id !== r.id); s.foods = s.foods.filter(f => f.restaurantId !== r.id); Object.values(s.carts).forEach(c => { if (c.restaurantId === r.id) { c.restaurantId = null; c.lines = []; } }); });
  toast(`${r.name} deleted.`, 'info');
  ctx.go('/manage/restaurants');
}

const openToggle = (ctx, r) => h('button', { type: 'button', class: `fd-toggle ${r.open ? 'on' : ''}`, 'aria-pressed': String(r.open), 'data-fk': `open-${r.id}`, onclick: () => toggleOpen(ctx, r) },
  h('span', { class: 'fd-toggle-track', 'aria-hidden': 'true' }), h('span', null, r.open ? 'Open' : 'Closed'), h('span', { class: 'sr-only' }, ` — accepting orders for ${r.name}`));

export function restaurantsAdminView(ctx) {
  const { restaurants, foods, orders } = ctx.state;
  const table = dataTable({
    id: 'fd-restaurants', caption: 'Restaurants', rows: restaurants, sort: { key: 'name', dir: 'asc' },
    search: { placeholder: 'Search restaurants', fields: ['name', 'cuisine', r => r.branch.subcity, r => r.manager.name] },
    filters: [{ key: 'open', label: 'Availability', options: [['1', 'Accepting orders'], ['0', 'Closed']], test: (r, v) => r.open === (v === '1') }],
    columns: [
      { key: 'name', label: 'Restaurant', sort: true, primary: true, render: r => h('span', { class: 'fd-cell-logo' }, restLogo(r, 'sm'), h('a', { href: `#/manage/restaurants/${r.id}` }, r.name)) },
      { key: 'cuisine', label: 'Cuisine', sort: true, hideSm: true },
      { key: 'branch', label: 'Branch', sort: r => r.branch.subcity, render: r => `${r.branch.name}` },
      { key: 'manager', label: 'Manager', sort: r => r.manager.name, render: r => r.manager.name },
      { key: 'rating', label: 'Rating', sort: true, render: r => stars(r.rating), hideSm: true },
      { key: 'items', label: 'Items', sort: r => foods.filter(f => f.restaurantId === r.id).length, align: 'right', render: r => num(foods.filter(f => f.restaurantId === r.id).length) },
      { key: 'active', label: 'Active orders', align: 'right', sort: r => orders.filter(o => o.restaurantId === r.id && isActive(o)).length, render: r => num(orders.filter(o => o.restaurantId === r.id && isActive(o)).length) },
      { key: 'open', label: 'Orders', render: r => openToggle(ctx, r) }
    ],
    actions: r => [button('Edit', () => restaurantDialog(ctx, r), 'ghost', { size: 'xs', aria: `Edit ${r.name}` }), button('Delete', () => deleteRestaurant(ctx, r), 'danger', { size: 'xs', aria: `Delete ${r.name}` })],
    toolbar: button('New restaurant', () => restaurantDialog(ctx), 'primary', { size: 'sm' }),
    empty: { title: 'No restaurants', text: 'Add the first restaurant and its branch.', action: button('New restaurant', () => restaurantDialog(ctx), 'primary') }
  });
  return frag(pageHeader({ title: 'Restaurants', subtitle: 'Each restaurant has one branch and a branch manager.', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Restaurants' }] }), card({ body: table }));
}

export function restaurantDetailView(ctx) {
  const r = byId(ctx.state.restaurants, ctx.params.id);
  const rm = isRM(ctx);
  const crumbs = rm ? [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'My restaurant' }] : [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Restaurants', href: '#/manage/restaurants' }, { label: r ? r.name : 'Not found' }];
  if (!r || (rm && r.id !== ctx.user.restaurantId)) return frag(pageHeader({ title: 'Restaurant not found', crumbs }), emptyState({ title: 'Restaurant not found', text: rm ? 'You can only see your own restaurant.' : 'It may have been deleted.', action: linkButton(rm ? 'Dashboard' : 'All restaurants', rm ? '#/dashboard' : '#/manage/restaurants', 'primary') }));
  const orders = ctx.state.orders.filter(o => o.restaurantId === r.id);
  const st = dashboardStats(orders);
  const foods = ctx.state.foods.filter(f => f.restaurantId === r.id);
  const recent = orders.slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 6);
  return frag(
    pageHeader({ title: r.name, subtitle: `${r.cuisine} · ${r.tagline}`, crumbs,
      actions: [openToggle(ctx, r), rm ? null : button('Edit', () => restaurantDialog(ctx, r), 'ghost'), linkButton('Menu items', '#/manage/menu', 'primary')].filter(Boolean) }),
    statCards([
      { label: 'Orders, last 30 days', value: num(Object.values(st.byStatus).reduce((a, b) => a + b, 0)), tone: 'info' },
      { label: 'Revenue, last 30 days', value: etb(st.revenue), tone: 'ok' },
      { label: 'Average order value', value: etb(st.aov) },
      { label: 'Menu items', value: num(foods.length), hint: `${num(foods.filter(f => !f.available || f.stock === 0).length)} unavailable or sold out` }
    ]),
    h('div', { class: 'k-grid two' },
      card({ title: 'Restaurant', body: details([['Rating', stars(r.rating)], ['Web page', r.website], ['Hours', `${pad(r.opens)}:00–${pad(r.closes)}:00`], ['Prep time', `${r.prepMinutes} min`], ['Delivery fee', etb(r.deliveryFee)], ['Minimum order', etb(r.minOrder)], ['Accepting orders', r.open ? badge('Yes', 'ok') : badge('No', '')]]) }),
      card({ title: 'Branch and manager', body: details([['Branch', r.branch.name], ['Sub-city', r.branch.subcity], ['Woreda', r.branch.woreda], ['Branch phone', r.branch.phone], ['Manager', r.manager.name], ['Manager phone', r.manager.phone],
        ['Manager account', r.manager.userId ? fullName(byId(ctx.state.users, r.manager.userId)) : 'No sign-in account']]) })),
    card({ title: 'Recent orders', actions: [linkButton('All orders', '#/manage/orders', 'ghost', 'sm')], body: recent.length ? h('ul', { class: 'fd-recent' }, recent.map(o => h('li', null,
      h('div', null, h('a', { href: `#/manage/orders/${o.id}` }, orderRef(o.id)), h('small', null, `${fullName(byId(ctx.state.users, o.customerId))} · ${relative(o.createdAt)}`)),
      h('div', { class: 'fd-recent-side' }, h('span', { class: 'k-amount' }, etb(o.total)), statusBadge(o))))) : emptyState({ title: 'No orders yet' }) }));
}

// ---------------------------------------------------------------- menu items

function foodDialog(ctx, f = null) {
  const rm = isRM(ctx);
  const { restaurants, categories } = ctx.state;
  formDialog({
    title: f ? `Edit ${f.name}` : 'New menu item', submitLabel: f ? 'Save item' : 'Add item',
    fields: [
      { name: 'name', label: 'Name', required: true, value: f?.name },
      rm ? null : { name: 'restaurantId', label: 'Restaurant', type: 'select', required: true, placeholderOption: 'Choose a restaurant', value: f?.restaurantId ?? '', options: restaurants.map(r => [r.id, r.name]), width: 'half' },
      { name: 'categoryId', label: 'Category', type: 'select', required: true, placeholderOption: 'Choose a category', value: f?.categoryId ?? '', options: categories.map(c => [c.id, c.name]), width: rm ? null : 'half' },
      { name: 'price', label: 'Price (ETB)', type: 'money', required: true, min: 0.01, value: f?.price, width: 'half' },
      { name: 'stock', label: 'In stock', type: 'number', required: true, min: 0, step: 1, value: f?.stock ?? 20, width: 'half', hint: 'Orders take stock; cancellations return it.' },
      { name: 'description', label: 'Description', type: 'textarea', rows: 2, maxlength: 120, value: f?.description },
      { name: 'available', label: 'Available to order', type: 'checkbox', value: f ? f.available : true }
    ].filter(Boolean),
    onSubmit: v => {
      if (rm) v.restaurantId = ctx.user.restaurantId;
      const r = validateFood(ctx.state.foods, categories, restaurants, v, f ? f.id : null); if (!r.ok) return err(r);
      const data = { name: v.name, restaurantId: Number(v.restaurantId), categoryId: Number(v.categoryId), price: Number(v.price), stock: Number(v.stock), description: v.description, available: v.available };
      ctx.store.update(s => {
        if (f) Object.assign(s.foods.find(x => x.id === f.id), data);
        else s.foods.push({ id: ctx.store.nextId('food'), featured: false, ...data });
      });
      toast(f ? `${v.name} saved.` : `${v.name} added to the menu.`);
    }
  });
}

function toggleAvailable(ctx, f) {
  keepFocus(() => ctx.store.update(s => { const x = s.foods.find(y => y.id === f.id); x.available = !x.available; }));
  toast(f.available ? `${f.name} hidden from the menu.` : `${f.name} is available again.`, 'info');
}

async function deleteFood(ctx, f) {
  const check = canDeleteFood(f, ctx.state.orders);
  if (!check.ok) return toast(check.error, 'error');
  if (!(await confirmDialog({ title: `Delete ${f.name}?`, message: 'It is removed from the menu and from any carts. Past orders keep the item name and price.', confirmLabel: 'Delete item', danger: true }))) return;
  ctx.store.update(s => { s.foods = s.foods.filter(x => x.id !== f.id); Object.values(s.carts).forEach(c => { c.lines = c.lines.filter(l => l.foodId !== f.id); if (!c.lines.length) c.restaurantId = null; }); });
  toast(`${f.name} deleted.`, 'info');
}

export function menuAdminView(ctx) {
  const rm = isRM(ctx);
  const foods = scopedFoods(ctx);
  const { restaurants, categories } = ctx.state;
  const rest = f => byId(restaurants, f.restaurantId);
  const table = dataTable({
    id: 'fd-menu-items', caption: 'Menu items', rows: foods, pageSize: 12, sort: { key: 'name', dir: 'asc' },
    search: { placeholder: 'Search items', fields: ['name', 'description'] },
    filters: [
      rm ? null : { key: 'rest', label: 'Restaurants', options: restaurants.map(r => [r.id, r.name]), test: (f, v) => f.restaurantId === Number(v) },
      { key: 'cat', label: 'Categories', options: categories.map(c => [c.id, c.name]), test: (f, v) => f.categoryId === Number(v) },
      { key: 'state', label: 'Stock states', options: [['ON', 'Available'], ['OFF', 'Hidden'], ['OUT', 'Sold out'], ['LOW', 'Low stock (5 or fewer)']],
        test: (f, v) => v === 'ON' ? f.available && f.stock > 0 : v === 'OFF' ? !f.available : v === 'OUT' ? f.stock === 0 : f.stock <= 5 }
    ].filter(Boolean),
    columns: [
      { key: 'name', label: 'Item', sort: true, primary: true, render: f => h('span', { class: 'fd-cell-logo' }, foodArt(f, rest(f), 'xs'), h('span', null, f.name)) },
      rm ? null : { key: 'rest', label: 'Restaurant', sort: f => rest(f)?.name, hideSm: true, render: f => rest(f)?.name },
      { key: 'cat', label: 'Category', sort: f => byId(categories, f.categoryId)?.name, render: f => byId(categories, f.categoryId)?.name },
      { key: 'price', label: 'Price', sort: true, align: 'right', render: f => h('span', { class: 'k-amount' }, etb(f.price)) },
      { key: 'stock', label: 'Stock', sort: true, align: 'right', render: f => f.stock === 0 ? badge('Sold out', 'bad') : f.stock <= 5 ? badge(`${f.stock} left`, 'warn') : num(f.stock) },
      { key: 'available', label: 'On menu', sort: f => f.available ? 1 : 0, render: f => h('button', { type: 'button', class: `fd-toggle ${f.available ? 'on' : ''}`, 'aria-pressed': String(f.available), 'data-fk': `av-${f.id}`, onclick: () => toggleAvailable(ctx, f) },
        h('span', { class: 'fd-toggle-track', 'aria-hidden': 'true' }), h('span', null, f.available ? 'Shown' : 'Hidden'), h('span', { class: 'sr-only' }, ` — ${f.name} available to order`)) }
    ].filter(Boolean),
    actions: f => [button('Edit', () => foodDialog(ctx, f), 'ghost', { size: 'xs', aria: `Edit ${f.name}` }), button('Delete', () => deleteFood(ctx, f), 'danger', { size: 'xs', aria: `Delete ${f.name}` })],
    toolbar: button('New item', () => foodDialog(ctx), 'primary', { size: 'sm' }),
    empty: { title: 'No menu items', text: 'Add dishes so customers can order.', action: button('New item', () => foodDialog(ctx), 'primary') }
  });
  const low = foods.filter(f => f.stock <= 5).length;
  return frag(pageHeader({ title: 'Menu items', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Menu items' }],
    subtitle: `${num(foods.length)} items${rm ? ' · ' + byId(restaurants, ctx.user.restaurantId)?.name : ''} · ${num(low)} low or sold out` }), card({ body: table }));
}

// ---------------------------------------------------------------- categories

function categoryDialog(ctx, c = null) {
  formDialog({
    title: c ? `Rename ${c.name}` : 'New category', size: 'sm', submitLabel: c ? 'Save' : 'Add category',
    fields: [{ name: 'name', label: 'Category name', required: true, value: c?.name, maxlength: 30 }],
    onSubmit: v => {
      const r = validateCategory(ctx.state.categories, v.name, c ? c.id : null); if (!r.ok) return err(r);
      ctx.store.update(s => { if (c) s.categories.find(x => x.id === c.id).name = v.name; else s.categories.push({ id: ctx.store.nextId('category'), name: v.name }); });
      toast(c ? `Renamed to ${v.name}.` : `${v.name} added.`);
    }
  });
}

async function deleteCategory(ctx, c) {
  const check = canDeleteCategory(c, ctx.state.foods);
  if (!check.ok) return toast(check.error, 'error');
  if (!(await confirmDialog({ title: `Delete ${c.name}?`, message: 'No menu items use this category.', confirmLabel: 'Delete category', danger: true }))) return;
  ctx.store.update(s => { s.categories = s.categories.filter(x => x.id !== c.id); });
  toast(`${c.name} deleted.`, 'info');
}

export function categoriesView(ctx) {
  const { categories, foods, restaurants } = ctx.state;
  const count = c => foods.filter(f => f.categoryId === c.id).length;
  const table = dataTable({
    id: 'fd-categories', caption: 'Categories', rows: categories, sort: { key: 'name', dir: 'asc' },
    search: { placeholder: 'Search categories', fields: ['name'] },
    columns: [
      { key: 'name', label: 'Category', sort: true, primary: true },
      { key: 'items', label: 'Menu items', sort: count, align: 'right', render: c => num(count(c)) },
      { key: 'rests', label: 'Used by', hideSm: true, render: c => [...new Set(foods.filter(f => f.categoryId === c.id).map(f => byId(restaurants, f.restaurantId)?.name))].join(', ') || '—' }
    ],
    actions: c => [button('Rename', () => categoryDialog(ctx, c), 'ghost', { size: 'xs', aria: `Rename ${c.name}` }), button('Delete', () => deleteCategory(ctx, c), 'danger', { size: 'xs', aria: `Delete ${c.name}` })],
    toolbar: button('New category', () => categoryDialog(ctx), 'primary', { size: 'sm' }),
    empty: { title: 'No categories', text: 'Categories group the menu into chips customers can filter by.', action: button('New category', () => categoryDialog(ctx), 'primary') }
  });
  return frag(pageHeader({ title: 'Categories', subtitle: 'Shared by every restaurant. A category in use cannot be deleted.', crumbs: [{ label: 'Dashboard', href: '#/dashboard' }, { label: 'Categories' }] }), card({ body: table }));
}
