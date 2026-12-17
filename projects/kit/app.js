// App bootstrap: ties the store, session, router and shell together so each demo only declares its pieces.
//
//   createApp({
//     root: document.getElementById('app'),
//     product: { name, mark, tagline },
//     store,                                   // from createStore
//     sessionKey: 'bank',
//     findUser: (state, id) => user | null,    // resolves the signed-in user from the session id
//     userLabel: user => ({ name, role }),     // shown in the header
//     roles: { CUSTOMER: { home: '/', nav: [{ path, label, icon }] }, ... },   // role key = user.role
//     routes: { '/accounts': { roles: ['CUSTOMER'], view: ctx => Node | void }, ... },
//     signIn: ctx => void,                     // renders the sign-in screen into ctx.root (use signInScreen)
//     publicRoutes: { '/signup': { view } },   // optional routes shown without signing in (rendered like signIn)
//     about: { ... },                          // passed to setAbout
//   }).start();
//
// ctx passed to views: { root, main, state, store, user, params, path, go(path), signIn(user), signOut(), rerender() }
// A view either returns a Node (appended to main) or renders into ctx.main itself.
// Store updates re-render the current page without the loading skeleton; route changes show it briefly.
import { createSession } from './store.js';
import { createRouter } from './router.js';
import { renderShell, setAbout, wireReset, withLoading, rewire } from './shell.js';
import { resetTables } from './table.js';
import { h } from './dom.js';

export function createApp(cfg) {
  const { root, product, store, sessionKey, findUser, userLabel, roles, routes, signIn, publicRoutes = {}, about } = cfg;
  const session = createSession(sessionKey);
  let lastPath = null;

  const currentUser = () => { const s = session.get(); return s ? findUser(store.state, s.id) : null; };

  const routeTable = { '/signin': '__signin' };
  Object.keys(publicRoutes).forEach(p => { routeTable[p] = { public: publicRoutes[p] }; });
  Object.keys(routes).forEach(p => { routeTable[p] = routes[p]; });

  const router = createRouter({
    routes: routeTable,
    fallback: '/signin',
    guard(path) {
      const u = currentUser();
      const isPublic = path === '/signin' || Object.keys(publicRoutes).some(p => matches(p, path));
      if (!u) return isPublic ? path : '/signin';
      const home = roles[u.role]?.home || '/';
      if (path === '/signin' || isPublic) return home;
      const def = Object.entries(routes).find(([p]) => matches(p, path));
      if (def && def[1].roles && !def[1].roles.includes(u.role)) return home;
      return path;
    },
    onRoute: (handler, params, path) => render(handler, params, path)
  });

  function ctxFor(params, path, main) {
    return {
      root, main, params, path, store, user: currentUser(),
      get state() { return store.state; },
      go: p => router.go(p),
      signIn: u => { session.set({ id: u.id }); resetTables(); lastPath = null; router.go(roles[u.role]?.home || '/'); },
      signOut: () => { session.clear(); resetTables(); lastPath = null; router.go('/signin'); },
      rerender: () => router.refresh()
    };
  }

  function render(handler, params, path) {
    const u = currentUser();
    if (handler === '__signin' || (handler && handler.public)) {
      const ctx = ctxFor(params, path, root);
      if (handler === '__signin') signIn(ctx); else { const out = handler.public.view(ctx); if (out instanceof Node) root.replaceChildren(out); }
      rewire(); lastPath = path;
      return;
    }
    const role = roles[u.role] || { nav: [] };
    const scrollY = window.scrollY;
    const main = renderShell({ root, product, user: userLabel(u), nav: role.nav, current: path, onSignOut: () => ctxFor(params, path, null).signOut() });
    const ctx = ctxFor(params, path, main);
    const draw = el => { try { const out = handler.view(ctx); if (out instanceof Node) el.append(out); } catch (e) { console.error(e); el.append(h('div', { class: 'k-empty' }, h('h3', null, 'Something went wrong'), h('p', null, 'This page could not be shown. Try resetting the sample data.'))); } };
    const changed = path !== lastPath;
    lastPath = path;
    if (changed) { withLoading(main, draw); const top = root.getBoundingClientRect().top + window.scrollY - 70; if (scrollY > top) window.scrollTo({ top }); }
    else { main.replaceChildren(); draw(main); window.scrollTo({ top: scrollY }); }
  }

  store.subscribe(() => router.refresh());

  return {
    router, session,
    start() {
      if (about) setAbout(about);
      wireReset(() => { session.clear(); resetTables(); store.reset(); lastPath = null; router.go('/signin', { replace: true }); });
      router.start();
    }
  };
}

function matches(pattern, path) {
  const re = new RegExp('^' + pattern.replace(/\/:([a-zA-Z]+)/g, '/([^/]+)') + '/?$');
  return re.test(path);
}
