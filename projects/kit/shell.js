// Application shell and page-level building blocks shared by every demo.
import { h, clear } from './dom.js';
import { initials } from './format.js';
import { openModal, confirmDialog, toast, skeleton } from './ui.js';

/**
 * renderShell({ root, product, user, nav, current, onSignOut, onNavigate })
 *   product: { name, mark, tagline }        mark: 1–3 letters shown in the logo tile
 *   user:    { name, role, detail }
 *   nav:     [{ path, label, icon, badge }]  (icon: a short glyph, decorative)
 *   current: the active path (prefix match)
 * Returns the <main> content element; render the page into it.
 */
export function renderShell({ root, product, user, nav = [], current, onSignOut }) {
  clear(root);
  const isActive = p => p === '/' ? current === '/' : (current === p || current.startsWith(p + '/'));
  const navEl = h('nav', { class: 'k-nav', 'aria-label': `${product.name} navigation` },
    h('ul', null, nav.map(n => h('li', null, h('a', { href: '#' + n.path, class: 'k-nav-link', 'aria-current': isActive(n.path) ? 'page' : null },
      n.icon ? h('span', { class: 'k-nav-ico', 'aria-hidden': 'true' }, n.icon) : null,
      h('span', { class: 'k-nav-label' }, n.label),
      n.badge ? h('span', { class: 'k-nav-badge' }, n.badge) : null)))));
  const main = h('main', { class: 'k-main', id: 'k-main', tabindex: '-1' });
  root.append(
    h('div', { class: 'k-shell' },
      h('header', { class: 'k-top' },
        logo(product),
        h('div', { class: 'k-top-right' },
          h('button', { type: 'button', class: 'k-btn ghost sm', 'data-about': '' }, 'About this build'),
          user ? h('div', { class: 'k-user' },
            h('span', { class: 'k-avatar', 'aria-hidden': 'true' }, initials(user.name)),
            h('span', { class: 'k-user-text' }, h('b', null, user.name), h('small', null, user.role)),
            onSignOut ? h('button', { type: 'button', class: 'k-btn ghost sm', onclick: onSignOut }, 'Sign out') : null) : null)),
      h('div', { class: 'k-body' }, nav.length ? h('aside', { class: 'k-side' }, navEl) : null, main)));
  wireAbout();
  return main;
}

export function logo(product) {
  return h('div', { class: 'k-logo' }, h('span', { class: 'k-logo-mark', 'aria-hidden': 'true' }, product.mark),
    h('span', { class: 'k-logo-text' }, h('b', null, product.name), product.tagline ? h('small', null, product.tagline) : null));
}

/** pageHeader({ title, subtitle, actions: [Node], crumbs: [{ label, href }] }) */
export function pageHeader({ title, subtitle, actions = [], crumbs }) {
  return h('div', { class: 'k-page-head' },
    crumbs ? h('nav', { class: 'k-crumbs', 'aria-label': 'Breadcrumb' }, h('ol', null, crumbs.map((c, i) => h('li', null,
      c.href && i < crumbs.length - 1 ? h('a', { href: c.href }, c.label) : h('span', { 'aria-current': i === crumbs.length - 1 ? 'page' : null }, c.label))))) : null,
    h('div', { class: 'k-page-row' }, h('div', null, h('h1', { class: 'k-h1' }, title), subtitle ? h('p', { class: 'k-sub' }, subtitle) : null),
      actions.length ? h('div', { class: 'k-page-actions' }, actions) : null));
}

/** statCards([{ label, value, hint, tone: 'ok'|'warn'|'bad'|'info' }]) */
export function statCards(items) {
  return h('dl', { class: 'k-stats' }, items.map(s => h('div', { class: `k-stat ${s.tone || ''}` },
    h('dt', null, s.label), h('dd', null, s.value), s.hint ? h('p', { class: 'k-stat-hint' }, s.hint) : null)));
}

/** badge('Active', 'ok' | 'warn' | 'bad' | 'info' | '') */
export const badge = (text, tone = '') => h('span', { class: `k-badge ${tone}` }, text);

/** card({ title, subtitle, actions, body, className }) — a titled panel. */
export function card({ title, subtitle, actions, body, className = '' }) {
  return h('section', { class: `k-card ${className}` },
    title || actions ? h('div', { class: 'k-card-head' }, h('div', null, title ? h('h2', null, title) : null, subtitle ? h('p', { class: 'k-sub' }, subtitle) : null),
      actions ? h('div', { class: 'k-card-actions' }, actions) : null) : null,
    h('div', { class: 'k-card-body' }, body));
}

/** details([['Label', value], ...]) — a description list. */
export const details = pairs => h('dl', { class: 'k-details' }, pairs.filter(Boolean).map(([k, v]) => [h('dt', null, k), h('dd', null, v == null || v === '' ? '—' : v)]));

/** emptyState({ title, text, action }) */
export const emptyState = ({ title, text, action }) => h('div', { class: 'k-empty' }, h('div', { class: 'k-empty-mark', 'aria-hidden': 'true' }, '∅'), h('h3', null, title), text ? h('p', null, text) : null, action || null);

/** button helpers */
export const button = (label, onclick, kind = 'ghost', extra = {}) => h('button', { type: 'button', class: `k-btn ${kind} ${extra.size || ''}`, onclick, disabled: extra.disabled, 'aria-label': extra.aria || null }, label);
export const linkButton = (label, href, kind = 'ghost', size = '') => h('a', { class: `k-btn ${kind} ${size}`, href }, label);

/**
 * signInScreen({ root, product, title, subtitle, form, accounts, footer })
 *   form: the element from createForm
 *   accounts: [{ name, role, detail, onClick }] — one-click sample accounts
 */
export function signInScreen({ root, product, title = 'Sign in', subtitle, form, accounts = [], footer }) {
  clear(root);
  root.append(h('div', { class: 'k-shell signin' },
    h('header', { class: 'k-top' }, logo(product), h('div', { class: 'k-top-right' }, h('button', { type: 'button', class: 'k-btn ghost sm', 'data-about': '' }, 'About this build'))),
    h('main', { class: 'k-signin', id: 'k-main', tabindex: '-1' },
      h('section', { class: 'k-card k-signin-form' }, h('h1', { class: 'k-h1' }, title), subtitle ? h('p', { class: 'k-sub' }, subtitle) : null, form, footer || null),
      accounts.length ? h('section', { class: 'k-signin-accounts', 'aria-labelledby': 'k-sample-h' },
        h('h2', { id: 'k-sample-h' }, 'Sample accounts'), h('p', { class: 'k-sub' }, 'Sign in with one click to explore each role.'),
        h('ul', null, accounts.map(a => h('li', null, h('button', { type: 'button', class: 'k-account', onclick: a.onClick },
          h('span', { class: 'k-avatar', 'aria-hidden': 'true' }, initials(a.name)),
          h('span', { class: 'k-account-text' }, h('b', null, a.name), h('small', null, a.role), a.detail ? h('small', { class: 'k-mono' }, a.detail) : null),
          h('span', { class: 'k-account-go', 'aria-hidden': 'true' }, '→')))))) : null)));
  wireAbout();
}

/** Briefly show a skeleton in `el`, then call render(el). Used on route changes so loading states are visible. */
export function withLoading(el, render, ms = 180) {
  clear(el);
  el.append(h('div', { class: 'k-loading', role: 'status' }, h('span', { class: 'sr-only' }, 'Loading'), skeleton(4)));
  setTimeout(() => { clear(el); render(el); }, ms);
}

// ---------- "About this build" panel and reset ----------
let aboutConfig = null;
/**
 * setAbout({ product, origin, repo, stack, summary, added: [...], changed: [...], simulated: [...] })
 * Any element with [data-about] (header button, page banner, footer link) opens the panel.
 */
export function setAbout(cfg) { aboutConfig = cfg; wireAbout(); }
function wireAbout() {
  document.querySelectorAll('[data-about]').forEach(b => {
    if (b.dataset.aboutWired) return;
    b.dataset.aboutWired = '1';
    b.addEventListener('click', e => { e.preventDefault(); openAbout(); });
  });
}
export function openAbout() {
  const c = aboutConfig; if (!c) return;
  const list = (title, items) => items && items.length ? h('section', { class: 'k-about-sec' }, h('h3', null, title), h('ul', { class: 'k-list' }, items.map(i => h('li', null, i)))) : null;
  openModal({
    title: `About this build — ${c.product}`, size: 'lg',
    body: h('div', { class: 'k-about' },
      h('p', null, c.origin),
      c.repo ? h('p', null, 'Original source: ', h('a', { href: c.repo, target: '_blank', rel: 'noopener' }, c.repo.replace('https://', '') + ' ↗')) : h('p', null, 'The original source is in a private repository.'),
      c.live ? h('p', null, 'Full-stack version, with a free 7-day trial: ', h('a', { href: c.live, target: '_blank', rel: 'noopener' }, c.live.replace('https://', '').replace(/\/$/, '') + ' ↗')) : null,
      c.stack ? h('p', null, h('b', null, 'Original stack: '), c.stack) : null,
      h('p', { class: 'k-about-note' }, 'This page is a redesigned and extended front-end build. It runs on fictional sample data in your browser; nothing you enter leaves it. It has not been deployed for real users.'),
      c.summary ? h('p', null, c.summary) : null,
      list('Simulated in this build', c.simulated),
      list('Added in this build', c.added),
      list('Changed from the original', c.changed),
      c.backend ? list('What a real back end would need', c.backend) : null),
    actions: [{ label: 'Close', kind: 'primary' }]
  });
}

/** wireReset(onReset) — any [data-reset] button asks for confirmation, then calls onReset(). */
export function wireReset(onReset) {
  document.querySelectorAll('[data-reset]').forEach(b => {
    if (b.dataset.resetWired) return;
    b.dataset.resetWired = '1';
    b.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Reset sample data?', message: 'Every record goes back to the original sample data and you are signed out. Nothing outside this browser is affected.', confirmLabel: 'Reset data', danger: true });
      if (ok) { onReset(); toast('Sample data restored.', 'info'); }
    });
  });
}

/** Re-wire [data-about] buttons after the shell re-renders. Call at the end of each render. */
export function rewire() { wireAbout(); }
