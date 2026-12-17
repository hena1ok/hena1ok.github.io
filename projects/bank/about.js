// Product identity and the "About this build" panel (the one place that explains provenance).
export const product = { name: 'OBMS Online Banking', mark: 'OB', tagline: 'Customer, teller and admin workspaces' };

export const about = {
  product: product.name,
  origin: 'OBMS (Online Bank Management System) started as a HiLCoE university project: a server-rendered banking application with customer, teller, administrator and support roles.',
  repo: null, // the repository is private now; the live multi-bank app is linked from the portfolio pages
  stack: 'Spring Boot 3, Spring Security 6 (BCrypt, CSRF), Thymeleaf with Bootstrap, JPA on MySQL.',
  summary: 'This build keeps the original domain (accounts, deposits, withdrawals, transfers, loans, ATMs, branches, users and roles) and the original transaction validation messages, and rebuilds the front end as three complete workspaces.',
  simulated: [
    'All data lives in your browser (localStorage) and is generated from fictional sample data; "Reset sample data" restores it.',
    'Sign-in compares against sample passwords stored in the browser. There is no server session, hashing or CSRF protection in this build.',
    'Loan repayments are not collected: schedules are calculated, and two sample loans are simply marked completed.',
    'Salary credits and ATM withdrawals in the history are generated sample entries; there is no ATM or payroll interface.',
    'Printing and CSV downloads are produced in the browser; there is no PDF service.'
  ],
  added: [
    'Statements: pick an account and month to see opening and closing balances, credit and debit totals and every line with a running balance; download as CSV or print. The original README mentions PDF statements, but no statement code exists.',
    'Account detail pages with full transaction history, running balance, type and direction filters, date range and search by description or reference. The original account history template references fields that do not exist.',
    'Transfers to another customer by account number, with a beneficiary lookup that shows a masked owner name and a confirmation step. The original only lists your own accounts in both dropdowns.',
    'Account status (active, frozen, closed) with freeze and unfreeze, and closing only when the balance is zero. The original has no status field and closing deletes the account and its transactions.',
    'A daily limit on online transfers to other customers (ETB 50,000), a single-transaction maximum and two-decimal amounts. The original enforces no limits.',
    'Loan products with fixed rates, amount ranges and terms, a live repayment estimate and an amortisation schedule. Approval now disburses the loan into an account chosen by the administrator; the original only flips the status.',
    'Teller workspace: customer lookup by name, username or account number, customer view, counter deposits, withdrawals and transfers with a confirmation step and printable receipt, and today\'s teller journal with totals. The original teller form posts to a URL with no handler and the dashboard counts are blank.',
    'Administrator dashboard with figures computed from the data, a loan approval queue, ATM and branch management and an audit log of every administrator and teller action.',
    'Account numbers carry a check digit, so mistyped numbers are caught before lookup, and are guaranteed unique (the original picks a random number with no uniqueness check).',
    'Opening an account records the initial deposit as the first transaction, so balances always reconcile with the history.',
    'One-click sample accounts for each role, including a deactivated customer to show the refused sign-in.'
  ],
  changed: [
    'Deactivated users can no longer sign in and see a clear message. In the original, the enabled flag exists but is never checked at login.',
    'Role checks apply to every page and action. In the original only URL prefixes are guarded, so any signed-in user could open account, loan, user and branch pages and edit any account balance.',
    'Customers see only their own accounts and loans; the original loan list shows every customer\'s loans to everyone.',
    'Frozen and closed accounts refuse money movement, and customers can only transfer from accounts they own (the original never checks ownership of submitted account ids).',
    'Description is optional for transactions, as the original form label says; the original server still required it.',
    'Changing a user\'s role away from Customer is refused while they hold open accounts, and administrators cannot deactivate themselves or change their own role.',
    'Branches with open accounts, ATMs or staff cannot be deleted. ATM and branch edits update the record in place; in the original both edit forms save a new record.',
    'Manage Profile saves, and password change checks the current password. The original profile form posts to a URL with no handler.',
    'Loan interest rates come from the loan product instead of being typed in by the applicant, and staff cannot submit applications on a customer\'s behalf (the original staff path always failed).',
    'Support tickets, the knowledge base and user self-signup were left out of this build; accounts are opened by an administrator.'
  ],
  backend: [
    'A REST API in front of the existing Spring Boot services, with server-side role checks on every endpoint and ownership checks on every account id.',
    'Database transactions with row locking for money movement, idempotency keys on posting, and balances derived from (or reconciled against) a double-entry ledger.',
    'Hashed passwords, session or token authentication, CSRF protection, lockout after failed attempts and an audit trail stored server-side.',
    'Scheduled jobs for loan repayments and interest, plus generated PDF statements.',
    'Configuration for limits (daily transfer limit, single-transaction maximum, loan products) instead of constants.'
  ]
};
