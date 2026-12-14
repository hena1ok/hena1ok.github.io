// Hash router: routes look like "#/accounts" or "#/accounts/42".
//
//   const router = createRouter({
//     routes: { '/': home, '/accounts': list, '/accounts/:id': detail },
//     fallback: '/',                     // where unknown routes go
//     guard: (path) => path or a redirect path or null   // optional, e.g. role checks
//     onRoute: (handler, params, path) => { ... }        // called on every change
//   });
//   router.start();  router.go('/accounts/42');  router.current  // { path, params }
//
// Only hashes that start with "#/" are treated as routes, so normal in-page anchors keep working.

export function createRouter({ routes, fallback = '/', guard, onRoute }) {
  const table = Object.entries(routes).map(([pattern, handler]) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/\/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return '/([^/]+)'; }) + '/?$');
    return { pattern, re, keys, handler };
  });
  const api = {
    current: { path: fallback, params: {} },
    go(path, { replace = false } = {}) {
      const target = '#' + path;
      if (location.hash === target) return resolve();
      if (replace) history.replaceState(null, '', target); else location.hash = target;
      if (replace) resolve();
    },
    refresh() { resolve(); },
    start() { addEventListener('hashchange', resolve); resolve(); },
    href: path => '#' + path
  };
  function match(path) {
    for (const r of table) {
      const m = r.re.exec(path);
      if (m) return { route: r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
    }
    return null;
  }
  function resolve() {
    const raw = location.hash.startsWith('#/') ? location.hash.slice(1) : fallback;
    let path = raw.split('?')[0] || fallback;
    if (guard) { const g = guard(path); if (g && g !== path) { history.replaceState(null, '', '#' + g); path = g; } }
    let m = match(path);
    if (!m) { path = fallback; history.replaceState(null, '', '#' + fallback); m = match(fallback); }
    api.current = { path, params: m ? m.params : {}, pattern: m ? m.route.pattern : null };
    if (m && onRoute) onRoute(m.route.handler, m.params, path);
  }
  return api;
}
