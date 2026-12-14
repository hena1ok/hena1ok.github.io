# Product demo kit

Plain ES modules shared by every demo in `projects/demos/`. No build step; pages load `main.js` with `<script type="module">`.

| File | What it gives you |
| --- | --- |
| `dom.js` | `h()` element builder (text is always inserted as text), `clear`, `replace`, `$`, `$$` |
| `format.js` | `money`, `num`, `pct`, `date`, `dateTime`, `time`, `isoDay`, `relative`, `ref`, `initials`, `plural`, `label`, `csv` (pure, Node-safe) |
| `random.js` | `seeded(n)` deterministic generator for sample data, `DAY`/`HOUR`/`MIN`, `daysAgo` |
| `store.js` | `createStore({ key, version, seed })` with localStorage, schema version check, `update`, `subscribe`, `reset`, `nextId`; `createSession` |
| `router.js` | `createRouter` hash router (`#/path/:id`) with guards |
| `ui.js` | `toast`, `openModal`, `confirmDialog`, `infoDialog`, `createForm` (inline validation), `formDialog`, `skeleton` |
| `table.js` | `dataTable` with search, filters, sorting, pagination, empty states, stacked mobile layout |
| `shell.js` | `renderShell`, `signInScreen`, `pageHeader`, `statCards`, `card`, `details`, `badge`, `emptyState`, `button`, `linkButton`, `withLoading`, `setAbout`/`openAbout`, `wireReset` |
| `app.js` | `createApp` bootstrap: session + role-based routes + shell + reset + "About this build" |
| `kit.css` | Styles for all of the above (dark theme, 375px to wide screens) |

Each demo is split into `data.js` (sample data), `rules.js` (pure business rules: state in, result out, no DOM), `views/*.js`, `about.js` and `main.js`.
Rules are tested in Node: `cd projects/demos && node --test tests/`.
