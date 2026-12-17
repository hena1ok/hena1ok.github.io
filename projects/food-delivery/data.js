// Sample data for FBDS Food Ordering. Deterministic (same on every reset); timestamps are relative to now.
// Every person, restaurant and address is fictional.
import { seeded, DAY, HOUR, MIN } from '../kit/random.js';
import { emptyCart } from './rules.js';

const PW = 'sample1234';
const SUBCITIES = ['Bole', 'Kirkos', 'Arada', 'Yeka', 'Lideta', 'Nifas Silk', 'Kolfe'];
const LANDMARKS = ['near the blue gate', 'behind the pharmacy', 'second floor, green door', 'opposite the school', 'next to the bakery', 'apartment block C, flat 4', 'corner house with the mango tree'];
const QUESTIONS = [['Name of your first school?', 'sample school'], ['Favourite colour?', 'blue'], ['City you were born in?', 'adama'], ['Name of your first pet?', 'buchi']];

export function seed() {
  const rnd = seeded(20261211);
  const now = Date.now();

  const categories = [
    'Breakfast', 'Traditional', 'Burgers', 'Pizza', 'Sides', 'Salads', 'Hot drinks', 'Juices', 'Desserts'
  ].map((name, i) => ({ id: i + 1, name }));
  const cat = n => categories.find(c => c.name === n).id;

  // Restaurant = the original's Restaurant + Branch + Manager, flattened. rating comes from RestaurantStar.
  const restaurants = [
    { id: 1, name: 'Teff & Fire Sample Kitchen', cuisine: 'Ethiopian', tagline: 'Slow-cooked stews and fresh injera', rating: 5, hue: 18, deliveryFee: 60, minOrder: 200, prepMinutes: 25, opens: 7, closes: 22, open: true, website: 'teffandfire.example',
      branch: { name: 'Bole branch', subcity: 'Bole', woreda: '03', phone: '0900000201', status: 'OPEN' }, manager: { name: 'Rahel Manager', phone: '0900000301', userId: 3 } },
    { id: 2, name: 'Mockford Burger House', cuisine: 'Burgers & grill', tagline: 'Smash burgers and crispy fries', rating: 4, hue: 0, deliveryFee: 50, minOrder: 250, prepMinutes: 20, opens: 10, closes: 23, open: true, website: 'demoburger.example',
      branch: { name: 'Kirkos branch', subcity: 'Kirkos', woreda: '08', phone: '0900000202', status: 'OPEN' }, manager: { name: 'Yared Example', phone: '0900000302', userId: null } },
    { id: 3, name: 'Forno Example Pizzeria', cuisine: 'Pizza', tagline: 'Stone-baked pizza by the slice or whole', rating: 4, hue: 140, deliveryFee: 70, minOrder: 300, prepMinutes: 30, opens: 11, closes: 23, open: true, website: 'fornoexample.example',
      branch: { name: 'Arada branch', subcity: 'Arada', woreda: '01', phone: '0900000203', status: 'OPEN' }, manager: { name: 'Lulit Sample', phone: '0900000303', userId: null } },
    { id: 4, name: 'Placeholder Juice Bar', cuisine: 'Juices & salads', tagline: 'Layered juices, smoothies and bowls', rating: 5, hue: 95, deliveryFee: 40, minOrder: 150, prepMinutes: 10, opens: 7, closes: 21, open: true, website: 'juicebar.example',
      branch: { name: 'Yeka branch', subcity: 'Yeka', woreda: '11', phone: '0900000204', status: 'OPEN' }, manager: { name: 'Mikias Mockford', phone: '0900000304', userId: null } },
    { id: 5, name: 'Sunrise Mockford Bakery', cuisine: 'Bakery & café', tagline: 'Pastries, coffee and breakfast plates', rating: 3, hue: 38, deliveryFee: 45, minOrder: 150, prepMinutes: 15, opens: 6, closes: 20, open: false, website: 'sunrisebakery.example',
      branch: { name: 'Lideta branch', subcity: 'Lideta', woreda: '06', phone: '0900000205', status: 'CLOSED' }, manager: { name: 'Bethel Example', phone: '0900000305', userId: null } }
  ];

  // [restaurantId, name, category, price, stock, description]
  const menu = [
    [1, 'Shiro wot', 'Traditional', 180, 40, 'Spiced chickpea stew, served with injera'],
    [1, 'Beyaynetu', 'Traditional', 240, 30, 'Fasting platter of six vegetable dishes'],
    [1, 'Doro wot', 'Traditional', 420, 12, 'Chicken stew with egg, slow-cooked in berbere'],
    [1, 'Tibs', 'Traditional', 360, 18, 'Pan-fried beef with onion, rosemary and pepper'],
    [1, 'Kitfo', 'Traditional', 400, 3, 'Minced beef with mitmita and spiced butter'],
    [1, 'Firfir', 'Breakfast', 150, 25, 'Torn injera tossed in spiced sauce'],
    [1, 'Chechebsa', 'Breakfast', 170, 20, 'Flatbread flakes with berbere and honey'],
    [1, 'Spiced tea', 'Hot drinks', 35, 100, 'Black tea with cinnamon and clove'],
    [1, 'Buna (coffee ceremony cup)', 'Hot drinks', 45, 80, 'Freshly roasted, served black'],
    [2, 'Classic smash burger', 'Burgers', 290, 35, 'Two thin patties, cheese, pickles, house sauce'],
    [2, 'Double cheese burger', 'Burgers', 350, 22, 'Double patty, double cheddar'],
    [2, 'Spicy berbere burger', 'Burgers', 330, 15, 'Berbere-rubbed patty with awaze mayo'],
    [2, 'Crispy chicken burger', 'Burgers', 310, 0, 'Buttermilk chicken, slaw, chilli honey'],
    [2, 'Veggie lentil burger', 'Burgers', 270, 14, 'Red lentil patty, tomato, greens'],
    [2, 'Fries', 'Sides', 90, 60, 'Skin-on, sea salt'],
    [2, 'Loaded fries', 'Sides', 150, 30, 'Cheese sauce, jalapeño, crispy onion'],
    [2, 'Onion rings', 'Sides', 110, 25, 'Beer-battered, with dip'],
    [2, 'Chocolate shake', 'Desserts', 140, 20, 'Thick shake with cocoa'],
    [3, 'Margherita', 'Pizza', 380, 20, 'Tomato, mozzarella, basil'],
    [3, 'Pepperoni-style beef', 'Pizza', 450, 16, 'Spiced beef slices, mozzarella, oregano'],
    [3, 'Four cheese', 'Pizza', 470, 10, 'Mozzarella, cheddar, ayib, blue'],
    [3, 'Vegetable garden', 'Pizza', 400, 14, 'Peppers, mushroom, onion, olive'],
    [3, 'Tuna & onion', 'Pizza', 430, 4, 'Tuna, red onion, capers'],
    [3, 'Garlic bread', 'Sides', 120, 30, 'Baked with herb butter'],
    [3, 'Caesar salad', 'Salads', 220, 18, 'Romaine, croutons, parmesan, dressing'],
    [3, 'Tiramisu cup', 'Desserts', 180, 12, 'Coffee-soaked sponge, cream'],
    [4, 'Avocado juice', 'Juices', 110, 40, 'Thick avocado, a touch of lime'],
    [4, 'Mango juice', 'Juices', 100, 40, 'Fresh mango, no added sugar'],
    [4, 'Spris (layered juice)', 'Juices', 130, 30, 'Avocado, mango and papaya layers'],
    [4, 'Papaya & lime', 'Juices', 95, 25, 'Light and fresh'],
    [4, 'Strawberry smoothie', 'Juices', 140, 2, 'Strawberry, banana, yoghurt'],
    [4, 'Fruit salad bowl', 'Salads', 160, 20, 'Seasonal fruit with honey and seeds'],
    [4, 'Green garden salad', 'Salads', 170, 15, 'Greens, cucumber, tomato, lemon dressing'],
    [4, 'Chickpea bowl', 'Salads', 210, 12, 'Roasted chickpeas, rice, tahini'],
    [5, 'Croissant', 'Breakfast', 70, 30, 'Butter croissant, baked every morning'],
    [5, 'Egg & cheese sandwich', 'Breakfast', 160, 20, 'Toasted, with tomato'],
    [5, 'Macchiato', 'Hot drinks', 60, 100, 'Espresso with a cap of foam'],
    [5, 'Cinnamon roll', 'Desserts', 90, 18, 'Glazed, soft-baked'],
    [5, 'Banana bread slice', 'Desserts', 80, 15, 'Moist loaf with walnuts'],
    [5, 'Fresh orange juice', 'Juices', 90, 25, 'Squeezed to order']
  ];
  const foods = menu.map(([restaurantId, name, c, price, stock, description], i) => ({
    id: i + 1, restaurantId, name, categoryId: cat(c), price, stock, description,
    available: !(restaurantId === 3 && name === 'Tiramisu cup'), featured: [1, 3, 10, 19, 29].includes(i + 1)
  }));

  const addr = (label, i, isDefault = false) => ({ id: 1, label, subcity: SUBCITIES[i % SUBCITIES.length], woreda: String((i * 3) % 14 + 1).padStart(2, '0'), details: `House ${100 + i * 17}, ${LANDMARKS[i % LANDMARKS.length]}`, isDefault });

  const users = [
    { id: 1, role: 'CUSTOMER', first: 'Hana', last: 'Mockford', email: 'customer@fbds.example', phone: '0900000101', question: QUESTIONS[0][0], answer: QUESTIONS[0][1],
      addresses: [addr('Home', 0, true), { ...addr('Office', 1), id: 2 }], createdAt: now - 120 * DAY },
    { id: 2, role: 'ADMIN', first: 'Kidist', last: 'Admin', email: 'admin@fbds.example', phone: '0900000102', question: QUESTIONS[1][0], answer: QUESTIONS[1][1], addresses: [], createdAt: now - 400 * DAY },
    { id: 3, role: 'RESTAURANT_MANAGER', restaurantId: 1, first: 'Rahel', last: 'Manager', email: 'manager@fbds.example', phone: '0900000103', question: QUESTIONS[2][0], answer: QUESTIONS[2][1], addresses: [], createdAt: now - 300 * DAY }
  ];
  const names = [['Abebe', 'Sample'], ['Liya', 'Example'], ['Dawit', 'Sample'], ['Meron', 'Example'], ['Yonas', 'Mockford'], ['Selam', 'Sample'], ['Kaleb', 'Example'],
    ['Tsion', 'Mockford'], ['Biniam', 'Sample'], ['Ruth', 'Example'], ['Samuel', 'Mockford'], ['Mahlet', 'Sample'], ['Nahom', 'Example'], ['Eden', 'Mockford'], ['Henok', 'Sample']];
  names.forEach(([first, last], i) => {
    const q = QUESTIONS[i % QUESTIONS.length];
    users.push({ id: 4 + i, role: 'CUSTOMER', first, last, email: `${first.toLowerCase()}.${last.toLowerCase()}@example.com`, phone: '0900000' + String(110 + i),
      question: q[0], answer: q[1], addresses: [addr('Home', i + 2, true)], createdAt: now - (20 + i * 9) * DAY, status: i === 12 ? 'INACTIVE' : 'ACTIVE' });
  });
  users.forEach(u => { u.password = PW; if (!u.status) u.status = 'ACTIVE'; });

  const drivers = [
    { id: 1, name: 'Tesfaye Rider', phone: '0900000401', vehicle: 'MOTORBIKE', zone: 'Bole', onDuty: true, active: true, joinedAt: now - 200 * DAY },
    { id: 2, name: 'Abel Sample', phone: '0900000402', vehicle: 'MOTORBIKE', zone: 'Kirkos', onDuty: true, active: true, joinedAt: now - 150 * DAY },
    { id: 3, name: 'Fitsum Example', phone: '0900000403', vehicle: 'BICYCLE', zone: 'Arada', onDuty: true, active: true, joinedAt: now - 90 * DAY },
    { id: 4, name: 'Genet Mockford', phone: '0900000404', vehicle: 'CAR', zone: 'Yeka', onDuty: true, active: true, joinedAt: now - 60 * DAY },
    { id: 5, name: 'Robel Sample', phone: '0900000405', vehicle: 'MOTORBIKE', zone: 'Lideta', onDuty: false, active: true, joinedAt: now - 30 * DAY }
  ];

  // ---- orders: ~60 over the last 30 days, plus a handful in progress right now
  const customers = users.filter(u => u.role === 'CUSTOMER');
  const orders = [];
  let oid = 1000;
  const STEP = { CONFIRMED: [3, 7], PREPARING: [4, 10], OUT_FOR_DELIVERY: [14, 25], DELIVERED: [12, 30] };

  function makeOrder({ createdAt, customer, restaurantId, status, driverId = null, payment, fulfillment, scheduled = false, reason }) {
    const r = restaurants.find(x => x.id === restaurantId);
    const pool = foods.filter(f => f.restaurantId === restaurantId);
    const picks = rnd.shuffle(pool).slice(0, rnd.int(1, 3));
    const items = picks.map(f => ({ foodId: f.id, name: f.name, price: f.price, qty: rnd.int(1, 3), note: rnd.chance(0.15) ? rnd.pick(['No onions, please', 'Extra spicy', 'Less salt', 'Sauce on the side']) : '' }));
    const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
    fulfillment = fulfillment || (rnd.chance(0.15) ? 'PICKUP' : 'DELIVERY');
    const fee = fulfillment === 'PICKUP' || subtotal >= 1000 ? 0 : r.deliveryFee;
    payment = payment || (fulfillment === 'PICKUP' ? 'PICKUP' : rnd.chance(0.55) ? 'CASH' : 'MOBILE');
    const a = customer.addresses.find(x => x.isDefault) || customer.addresses[0];
    const history = [{ status: 'PLACED', at: createdAt, by: 'Customer' }];
    const path = fulfillment === 'PICKUP' ? ['CONFIRMED', 'PREPARING', 'DELIVERED'] : ['CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
    let t = createdAt;
    if (status === 'CANCELLED') {
      const stop = rnd.int(0, 1);
      for (let i = 0; i < stop; i++) { t += rnd.int(...STEP[path[i]]) * MIN; history.push({ status: path[i], at: t, by: 'Restaurant' }); }
      t += rnd.int(2, 8) * MIN;
      history.push({ status: 'CANCELLED', at: t, by: stop === 0 && rnd.chance(0.5) ? 'Customer' : 'Restaurant', note: reason });
    } else {
      for (const s of path) {
        if (STATUSES_ORDER.indexOf(s) > STATUSES_ORDER.indexOf(status)) break;
        t += rnd.int(...STEP[s]) * MIN;
        history.push({ status: s, at: Math.min(t, now - MIN), by: s === 'DELIVERED' && fulfillment === 'DELIVERY' ? 'Delivery' : 'Restaurant' });
      }
    }
    const paid = status === 'DELIVERED' || payment === 'MOBILE';
    const o = {
      id: oid++, customerId: customer.id, restaurantId, createdAt, items, subtotal, deliveryFee: fee, total: subtotal + fee, fulfillment,
      address: fulfillment === 'DELIVERY' ? { label: a.label, subcity: a.subcity, woreda: a.woreda, details: a.details } : null,
      schedule: scheduled ? { type: 'SCHEDULED', at: createdAt + 2 * HOUR } : { type: 'ASAP', at: null },
      payment: { method: payment, status: status === 'CANCELLED' ? (payment === 'MOBILE' ? 'REFUNDED' : 'VOID') : paid ? 'PAID' : 'PENDING', paidAt: paid ? (payment === 'MOBILE' ? createdAt : history[history.length - 1].at) : null },
      status, driverId: fulfillment === 'DELIVERY' && status !== 'CANCELLED' && status !== 'PLACED' ? driverId : null,
      cancelReason: status === 'CANCELLED' ? reason : '', note: rnd.chance(0.12) ? 'Please call when you arrive at the gate.' : '', history
    };
    orders.push(o);
    return o;
  }

  const REASONS = ['Customer asked to cancel', 'Item ran out after ordering', 'Restaurant closing early', 'Address could not be reached', 'Duplicate order'];
  // Past orders, oldest first, spread over 30 days
  const past = [];
  for (let i = 0; i < 54; i++) past.push(now - (1 + rnd() * 29) * DAY - rnd.int(0, 10) * HOUR);
  past.sort((a, b) => a - b);
  past.forEach((createdAt, i) => {
    const customer = i % 7 === 0 ? customers[0] : rnd.pick(customers.slice(1));
    const restaurantId = rnd.pick([1, 1, 2, 2, 3, 4, 4, 5]);
    const cancelled = rnd.chance(0.12);
    makeOrder({ createdAt, customer, restaurantId, status: cancelled ? 'CANCELLED' : 'DELIVERED', driverId: rnd.int(1, 5), reason: cancelled ? rnd.pick(REASONS) : undefined });
  });
  // Earlier today: two finished orders
  makeOrder({ createdAt: now - 5 * HOUR, customer: customers[4], restaurantId: 4, status: 'DELIVERED', driverId: 4, fulfillment: 'DELIVERY' });
  makeOrder({ createdAt: now - 3 * HOUR, customer: customers[6], restaurantId: 2, status: 'DELIVERED', fulfillment: 'PICKUP' });
  // In progress right now
  makeOrder({ createdAt: now - 70 * MIN, customer: customers[2], restaurantId: 2, status: 'OUT_FOR_DELIVERY', driverId: 2, fulfillment: 'DELIVERY' });
  makeOrder({ createdAt: now - 55 * MIN, customer: customers[5], restaurantId: 4, status: 'OUT_FOR_DELIVERY', driverId: 1, fulfillment: 'DELIVERY' });
  makeOrder({ createdAt: now - 28 * MIN, customer: customers[0], restaurantId: 1, status: 'PREPARING', driverId: 3, fulfillment: 'DELIVERY', payment: 'MOBILE' });
  makeOrder({ createdAt: now - 22 * MIN, customer: customers[8], restaurantId: 3, status: 'PREPARING', fulfillment: 'DELIVERY' });
  makeOrder({ createdAt: now - 16 * MIN, customer: customers[9], restaurantId: 1, status: 'CONFIRMED', fulfillment: 'DELIVERY' });
  makeOrder({ createdAt: now - 14 * MIN, customer: customers[3], restaurantId: 2, status: 'PLACED', fulfillment: 'DELIVERY' });
  makeOrder({ createdAt: now - 4 * MIN, customer: customers[11], restaurantId: 1, status: 'PLACED', fulfillment: 'PICKUP' });

  const carts = {};
  users.forEach(u => { carts[u.id] = emptyCart(); });
  // The sample customer starts with two items in the cart so the cart and checkout can be tried straight away
  carts[1] = { restaurantId: 2, lines: [{ foodId: 10, qty: 2, note: 'No pickles on one' }, { foodId: 15, qty: 1, note: '' }] };

  return {
    categories, restaurants, foods, users, drivers, orders, carts,
    __ids: { order: oid, user: users.length + 1, food: foods.length + 1, category: categories.length + 1, restaurant: restaurants.length + 1, driver: drivers.length + 1 }
  };
}

const STATUSES_ORDER = ['PLACED', 'CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
