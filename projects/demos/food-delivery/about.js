// Provenance for the "About this build" panel.
export const about = {
  product: 'FBDS Food Ordering',
  origin: 'FBDS (Food & Beverage Delivery System) started as a HiLCoE university project: a Windows desktop application for a restaurant point of sale with customer and administrator screens.',
  repo: 'https://github.com/hena1ok/FBDS',
  stack: 'C# Windows Forms (.NET) with Entity Framework and Guna UI controls.',
  summary: 'In the original, only these parts work: the POS-style menu (category buttons, search, a read-only cart grid with a running total), sign-up, sign-in, password reset by security question, and administrator create/edit/delete screens for users, restaurants (with one branch and its manager), food items and categories. The original defines Order, Payment and Receipt entities, but no screen ever saves them. Checkout, orders, payments, receipts, order statuses and delivery assignment were never built. This build adds them.',
  simulated: [
    'Payments. Mobile money is simulated: the payment is marked approved after a confirmation step, and refunds on cancellation are only a status change. No card numbers or other payment details are collected.',
    'Delivery tracking. The status timeline moves only when staff update the order in this browser; there is no live rider location.',
    'All data (accounts, restaurants, menus, about 60 past orders) is fictional sample data generated in the browser.'
  ],
  added: [
    'Checkout: delivery or pickup, saved or new address, as soon as possible or a scheduled time within opening hours, and a payment method (Cash on delivery, Mobile money (simulated), Pay at pickup).',
    'Pricing rules: subtotal, a per-restaurant delivery fee that is waived from ETB 1,000 or for pickup, and a minimum order for delivery.',
    'Orders with references, a printable receipt, an order list and detail with a status timeline (Placed, Confirmed, Preparing, Out for delivery, Delivered, or Cancelled), customer cancellation while Placed, and reorder.',
    'Order status rules: only allowed moves, a reason required for staff cancellations, and a delivery person required before an order goes out.',
    'Delivery staff management with on/off duty, one active order per rider, and assignment from the order screen. The original Delivery Person button had no screen.',
    'Stock handling: ordering takes stock, cancelling returns it, sold-out and hidden items cannot be added, and the cart cannot exceed stock. The original never checked or changed FoodQty.',
    'Cart editing: quantity up and down, remove, per-item notes, one restaurant per cart. The original cart grid was read-only.',
    'Menu items linked to a restaurant (the original Food had no restaurant link), an "All" category chip, and an availability toggle.',
    'Dashboards for customers (active order, recent orders, featured restaurants) and staff (orders today, revenue, average order value, orders by status, top items, items needing attention).',
    'A restaurant manager role scoped to one restaurant. The original had an "RM" role value that opened the customer screen.',
    'Customer deactivation, saved addresses, password change and security question change in the profile.'
  ],
  changed: [
    'Wrong sign-in now shows "Invalid email or password". The original message existed but could never be reached, so a failed login showed nothing.',
    'Self sign-up gets the Customer role. The original saved no role, which routed new users to the administrator screens.',
    'Password reset checks the answer against the account for the email entered. The original accepted any user\'s answer and also accepted an empty new password.',
    'Validation on every form (required fields, email format, matching passwords, numeric prices and stock). The original had none and threw on bad input, for example a decimal price when editing food.',
    'Renaming a category works; in the original the edit did nothing. A category in use cannot be deleted; the original left foods pointing at a deleted category.',
    'Editing a restaurant updates its branch and manager in place instead of creating new records and orphaning the old ones.',
    'Passwords are no longer shown in administrator tables; the original grid listed every password and security answer.',
    'Desktop POS layout replaced with a responsive web interface that works from phone width up.'
  ],
  backend: [
    'Accounts with hashed passwords, sessions and role-based access checked on the server.',
    'A database for restaurants, menus, stock, orders and order history, with stock changes and status moves done in transactions.',
    'A real mobile money integration (payment requests, callbacks, refunds) and receipts issued by the server.',
    'Notifications to customers and restaurants on status changes, and rider location updates for tracking.'
  ]
};
