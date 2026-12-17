// "About this build" panel: the one place that explains where this browser version comes from.
export const about = {
  product: 'Shelf Library Manager',
  origin: 'This started as a HiLCoE university project: a library management desktop app built by a four-person team. Its centrepiece was a set of hand-written search and sort algorithms over the book catalogue.',
  repo: 'https://github.com/hena1ok/LibraryManagementSystem',
  stack: 'C# Windows Forms with Guna UI controls, Entity Framework 6 (code first) and SQL Server.',
  summary: 'The algorithms are kept as real implementations: catalogue search uses linear search (title, author, genre, any field) or binary search over an ISBN-ordered index, and sorting uses bubble sort (title), selection sort (author) or insertion sort (publication date). Each run reports its comparison count. Around them sits a full circulation workflow with three roles.',
  simulated: [
    'Fine payments: members “pay” by mobile money or bank transfer and staff record cash taken at the desk. No money moves and no payment details are collected.',
    'Self-service borrowing stands in for a self-checkout kiosk or a reservation collected at the desk.',
    'Sign-in checks passwords stored in your browser; there is no server, session security or password reset.'
  ],
  added: [
    'Circulation, which the original never had: borrowing and check-out with due dates, check-in, renewals with a limit, holds with a queue and automatic routing of returned copies, hold pickup windows and expiry.',
    'Fines for late returns (charged at check-in), online payment (simulated), payments recorded at the desk, waivers with a reason, and a fine limit that pauses borrowing.',
    'Copies per book with barcodes, availability per copy and “due back” dates on the book page.',
    'Three roles (administrator, librarian, member) with their own dashboards; member self sign-up; a circulation desk; member accounts with block and unblock; an overdue report with CSV export; library settings used by every rule.',
    'Recommendations from the same author or genre as a member’s history, and genre and availability filters in the catalogue.',
    'Validation everywhere: ISBN-10 and ISBN-13 check digits, unique ISBNs, required fields, publication dates, unique usernames and emails, password confirmation.',
    'Confirmation before destructive actions, success and error messages, empty states, pagination and a layout that works on phones.'
  ],
  changed: [
    'Binary search now runs on a list that is actually sorted (the original read the middle element before sorting the list) and returns every match for an ISBN prefix instead of one representative value.',
    'Title comparison uses the whole title, case-insensitively; the original binary search compared only the first 10 characters, so “Harry” never matched “Harry Potter”.',
    'A search with no match now shows “No books match” instead of leaving every book visible.',
    'Sorting no longer silently switches later searches from linear to binary search; the algorithm that ran is shown with its comparison count.',
    'Selection sort by author breaks ties by title, and the insertion sort can also run newest-first.',
    'Deleting a book deletes that one record (the original deleted every book sharing the typed ISBN) and is refused while copies are on loan.',
    'Roles are explicit instead of “anyone whose first name is Admin is an administrator”, sign-up is reachable from the sign-in screen, and saving without a cover image no longer fails (covers are now a chosen colour).',
    'Passwords are never shown in user lists (the original grid bound the whole user record, password included).'
  ],
  backend: [
    'A database with books, copies, members, loans, holds and fines, and transactions so a copy can never be checked out twice.',
    'Authentication with hashed passwords, sessions and password reset; role checks enforced on the server.',
    'Server-side search indexes, with the algorithms kept as a teaching feature.',
    'Scheduled jobs for overdue reminders and hold expiry, plus email or SMS notifications.',
    'A real payment provider for fines, receipts, and an audit log of desk actions.',
    'Barcode scanner support at the desk.'
  ]
};
