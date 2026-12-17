// Customer: restaurant list and the menu of one restaurant (category chips, search, item cards, cart panel).
import { h, clear } from '../../kit/dom.js';
import { pageHeader, emptyState, linkButton, badge } from '../../kit/shell.js';
import { FREE_DELIVERY_OVER } from '../rules.js';
import { etb, frag, byId, foodArt, restLogo, stars } from './util.js';
import { getCart, addItem, stepper, cartPanel, cartBar } from './cart.js';

const pad = n => String(n).padStart(2, '0');
const hours = r => `${pad(r.opens)}:00–${pad(r.closes)}:00`;

/** A restaurant card linking to its menu. */
export function restaurantCard(r, foods) {
  const n = foods.filter(f => f.restaurantId === r.id && f.available).length;
  return h('a', { class: `fd-rest ${r.open ? '' : 'closed'}`, href: `#/restaurants/${r.id}` },
    h('div', { class: 'fd-rest-banner', style: `--h:${r.hue}`, 'aria-hidden': 'true' }, restLogo(r, 'lg')),
    h('div', { class: 'fd-rest-body' },
      h('div', { class: 'fd-rest-title' }, h('b', null, r.name), r.open ? badge('Open', 'ok') : badge('Closed', '')),
      h('p', { class: 'k-muted fd-small' }, `${r.cuisine} · ${r.tagline}`),
      h('p', { class: 'fd-rest-meta' }, stars(r.rating), h('span', null, `${r.prepMinutes}–${r.prepMinutes + 15} min`), h('span', null, `Delivery ${etb(r.deliveryFee)}`), h('span', null, `${n} dishes`))));
}

let listQuery = '';
export function restaurantsView(ctx) {
  const { restaurants, foods } = ctx.state;
  const grid = h('div', { class: 'fd-rest-grid' });
  const status = h('p', { class: 'k-table-count', 'aria-live': 'polite' });
  const paint = () => {
    clear(grid);
    const q = listQuery.trim().toLowerCase();
    const list = restaurants.filter(r => !q || [r.name, r.cuisine, r.tagline, r.branch.subcity].some(x => x.toLowerCase().includes(q))
      || foods.some(f => f.restaurantId === r.id && f.name.toLowerCase().includes(q))).sort((a, b) => (b.open - a.open) || b.rating - a.rating);
    status.textContent = `${list.length} restaurant${list.length === 1 ? '' : 's'}`;
    if (!list.length) grid.append(emptyState({ title: 'No restaurants match', text: 'Try a dish name such as "tibs" or a cuisine such as "pizza".' }));
    list.forEach(r => grid.append(restaurantCard(r, foods)));
  };
  const search = h('input', { type: 'search', class: 'k-input fd-search', value: listQuery, placeholder: 'Search restaurants or dishes', 'aria-label': 'Search restaurants or dishes', oninput: e => { listQuery = e.target.value; paint(); } });
  paint();
  return frag(pageHeader({ title: 'Restaurants', subtitle: `Free delivery on orders from ${etb(FREE_DELIVERY_OVER)}.`, crumbs: [{ label: 'Home', href: '#/' }, { label: 'Restaurants' }] }),
    h('div', { class: 'fd-toolbar' }, search), status, grid, cartBar(ctx));
}

// Menu filters survive re-renders (adding to the cart re-renders the page)
const menuState = { rid: null, cat: 0, q: '' };

export function menuView(ctx) {
  const r = byId(ctx.state.restaurants, ctx.params.id);
  if (!r) return emptyState({ title: 'Restaurant not found', text: 'It may have been removed.', action: linkButton('All restaurants', '#/restaurants', 'primary') });
  if (menuState.rid !== r.id) Object.assign(menuState, { rid: r.id, cat: 0, q: '' });
  const foods = ctx.state.foods.filter(f => f.restaurantId === r.id);
  const cats = ctx.state.categories.filter(c => foods.some(f => f.categoryId === c.id));
  const cart = getCart(ctx.state, ctx.user.id);
  const inCart = id => cart.restaurantId === r.id ? (cart.lines.find(l => l.foodId === id)?.qty || 0) : 0;

  const grid = h('div', { class: 'fd-food-grid' });
  const count = h('p', { class: 'k-table-count', 'aria-live': 'polite' });
  const chips = h('div', { class: 'fd-chips', role: 'group', 'aria-label': 'Filter by category' });

  const itemCard = f => {
    const qty = inCart(f.id);
    const soldOut = f.stock === 0, off = !f.available;
    const state = off ? badge('Unavailable', '') : soldOut ? badge('Sold out', 'bad') : f.stock <= 5 ? badge(`Only ${f.stock} left`, 'warn') : null;
    return h('article', { class: `fd-food ${off || soldOut ? 'is-off' : ''}`, 'aria-label': f.name },
      foodArt(f, r),
      h('div', { class: 'fd-food-body' },
        h('h3', null, f.name),
        h('p', { class: 'k-muted fd-small' }, f.description),
        h('div', { class: 'fd-food-foot' },
          h('b', { class: 'k-amount' }, etb(f.price)),
          state,
          !r.open ? null : qty ? stepper(ctx, f, qty, 'menu')
            : h('button', { type: 'button', class: 'k-btn primary sm', 'data-fk': `menu-inc-${f.id}`, disabled: off || soldOut, 'aria-label': `Add ${f.name} to cart`, onclick: () => addItem(ctx, f) }, 'Add'))));
  };

  const paint = () => {
    clear(chips); clear(grid);
    [{ id: 0, name: 'All' }, ...cats].forEach(c => chips.append(h('button', { type: 'button', class: 'fd-chip', 'aria-pressed': String(menuState.cat === c.id),
      onclick: () => { menuState.cat = c.id; paint(); } }, c.name, h('span', { class: 'fd-chip-n' }, String(c.id ? foods.filter(f => f.categoryId === c.id).length : foods.length)))));
    const q = menuState.q.trim().toLowerCase();
    const list = foods.filter(f => (!menuState.cat || f.categoryId === menuState.cat) && (!q || (f.name + ' ' + f.description).toLowerCase().includes(q)));
    count.textContent = `${list.length} dish${list.length === 1 ? '' : 'es'}`;
    if (!list.length) { grid.append(emptyState({ title: 'No dishes match', text: 'Try another category or clear the search.', action: h('button', { type: 'button', class: 'k-btn ghost sm', onclick: () => { menuState.cat = 0; menuState.q = ''; search.value = ''; paint(); } }, 'Show all dishes') })); return; }
    // Group by category when showing all
    if (!menuState.cat && !q) cats.forEach(c => { const items = list.filter(f => f.categoryId === c.id); if (items.length) grid.append(h('section', { class: 'fd-food-sec', 'aria-label': c.name }, h('h2', { class: 'fd-sec-title' }, c.name), h('div', { class: 'fd-food-list' }, items.map(itemCard)))); });
    else grid.append(h('div', { class: 'fd-food-list' }, list.map(itemCard)));
  };
  const search = h('input', { type: 'search', class: 'k-input fd-search', value: menuState.q, placeholder: `Search ${r.name}`, 'aria-label': 'Search the menu', oninput: e => { menuState.q = e.target.value; paint(); } });
  paint();

  return frag(
    pageHeader({ title: r.name, subtitle: `${r.cuisine} · ${r.tagline}`, crumbs: [{ label: 'Home', href: '#/' }, { label: 'Restaurants', href: '#/restaurants' }, { label: r.name }] }),
    h('ul', { class: 'fd-info' },
      h('li', null, stars(r.rating)),
      h('li', null, h('span', { class: 'k-muted' }, 'Delivery '), etb(r.deliveryFee), h('span', { class: 'k-muted' }, ` · free from ${etb(FREE_DELIVERY_OVER)}`)),
      h('li', null, h('span', { class: 'k-muted' }, 'Minimum '), etb(r.minOrder)),
      h('li', null, h('span', { class: 'k-muted' }, 'Hours '), hours(r)),
      h('li', null, h('span', { class: 'k-muted' }, 'Branch '), `${r.branch.name}, ${r.branch.subcity}`)),
    r.open ? null : h('div', { class: 'k-callout warn', role: 'note' }, `${r.name} is not taking orders right now. You can still look through the menu.`),
    h('div', { class: 'fd-menu-layout' },
      h('div', { class: 'fd-menu-main' }, h('div', { class: 'fd-toolbar' }, search), chips, count, grid),
      h('aside', { class: 'fd-menu-side', 'aria-label': 'Cart' }, cartPanel(ctx))),
    cartBar(ctx));
}
