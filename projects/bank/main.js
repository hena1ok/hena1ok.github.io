// OBMS Online Banking: customer, teller and administrator workspaces on the shared demo kit.
import { createStore } from '../kit/store.js';
import { createApp } from '../kit/app.js';
import { seed } from './data.js';
import { ROLE_LABELS, fullName } from './rules.js';
import { product, about } from './about.js';
import { signIn } from './views/signin.js';
import { customerDashboard, adminDashboard } from './views/dashboard.js';
import { customerAccounts, accountDetail } from './views/accounts.js';
import { transferView } from './views/transfer.js';
import { statementsView } from './views/statements.js';
import { loansView, loanApplyView, loanDetailView } from './views/loans.js';
import { profileView, locationsView } from './views/profile.js';
import { tellerDashboard, customersView, customerView, counterView, journalView } from './views/teller.js';
import { adminUsersView } from './views/admin-users.js';
import { adminAccountsView } from './views/admin-accounts.js';
import { adminLoansView, adminLoanDetailView } from './views/admin-loans.js';
import { adminAtmsView } from './views/admin-atms.js';
import { adminBranchesView } from './views/admin-branches.js';
import { adminAuditView } from './views/admin-audit.js';

const store = createStore({ key: 'bank', version: 3, seed });
const C = ['CUSTOMER'], T = ['TELLER'], A = ['ADMIN'];
const profile = { path: '/profile', label: 'Profile', icon: '◉' };

createApp({
  root: document.getElementById('app'), product, store, sessionKey: 'bank', about, signIn,
  findUser: (s, id) => s.users.find(u => u.id === id && u.active) || null,
  userLabel: u => ({ name: fullName(u), role: ROLE_LABELS[u.role] }),
  roles: {
    CUSTOMER: { home: '/', nav: [
      { path: '/', label: 'Dashboard', icon: '◧' }, { path: '/accounts', label: 'Accounts', icon: '▤' }, { path: '/transfer', label: 'Move money', icon: '⇄' },
      { path: '/statements', label: 'Statements', icon: '≣' }, { path: '/loans', label: 'Loans', icon: '◔' }, { path: '/locations', label: 'ATMs & branches', icon: '⌖' }, profile] },
    TELLER: { home: '/teller/dashboard', nav: [
      { path: '/teller/dashboard', label: 'Dashboard', icon: '◧' }, { path: '/teller/customers', label: 'Customers', icon: '⌕' },
      { path: '/teller/counter', label: 'Counter', icon: '⇄' }, { path: '/teller/journal', label: 'Journal', icon: '≣' }, profile] },
    ADMIN: { home: '/admin/dashboard', nav: [
      { path: '/admin/dashboard', label: 'Dashboard', icon: '◧' }, { path: '/admin/users', label: 'Users', icon: '◉' }, { path: '/admin/accounts', label: 'Accounts', icon: '▤' },
      { path: '/admin/loans', label: 'Loan approvals', icon: '◔' }, { path: '/admin/atms', label: 'ATMs', icon: '⌖' }, { path: '/admin/branches', label: 'Branches', icon: '⌂' },
      { path: '/admin/audit', label: 'Audit log', icon: '≡' }, { ...profile, icon: '☺' }] }
  },
  routes: {
    '/': { roles: C, view: customerDashboard },
    '/accounts': { roles: C, view: customerAccounts },
    '/accounts/:id': { roles: C, view: accountDetail('customer') },
    '/transfer': { roles: C, view: transferView },
    '/statements': { roles: C, view: statementsView },
    '/statements/:id/:month': { roles: C, view: statementsView },
    '/loans': { roles: C, view: loansView },
    '/loans/apply': { roles: C, view: loanApplyView },
    '/loans/:id': { roles: C, view: loanDetailView },
    '/locations': { roles: C, view: locationsView },
    '/profile': { roles: [...C, ...T, ...A], view: profileView },
    '/teller/dashboard': { roles: T, view: tellerDashboard },
    '/teller/customers': { roles: T, view: customersView },
    '/teller/customers/:id': { roles: T, view: customerView },
    '/teller/accounts/:id': { roles: T, view: accountDetail('teller') },
    '/teller/counter': { roles: T, view: counterView },
    '/teller/journal': { roles: T, view: journalView },
    '/admin/dashboard': { roles: A, view: adminDashboard },
    '/admin/users': { roles: A, view: adminUsersView },
    '/admin/accounts': { roles: A, view: adminAccountsView },
    '/admin/accounts/:id': { roles: A, view: accountDetail('admin') },
    '/admin/loans': { roles: A, view: adminLoansView },
    '/admin/loans/:id': { roles: A, view: adminLoanDetailView },
    '/admin/atms': { roles: A, view: adminAtmsView },
    '/admin/branches': { roles: A, view: adminBranchesView },
    '/admin/audit': { roles: A, view: adminAuditView }
  }
}).start();
