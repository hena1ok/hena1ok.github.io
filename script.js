// Henok Yizelkal portfolio — shared behaviour
(() => {
  const root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.classList.add('js');

  // ---- 3D night scene: only on larger screens, after the page is readable, and never on data saver
  const base = document.currentScript.src.replace(/script\.js.*$/, '');
  const load = src => new Promise((ok, no) => {
    const el = document.createElement('script');
    el.src = src; el.onload = ok; el.onerror = no;
    document.body.appendChild(el);
  });
  if (document.getElementById('scene')) {
    const saver = navigator.connection && navigator.connection.saveData;
    if (saver || innerWidth < 860) root.classList.add('no3d');
    else {
      const start = () => load('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js')
        .then(() => load(base + 'scene.js'))
        .catch(() => root.classList.add('no3d'));
      // after the first paint, without waiting for pictures further down the page
      requestAnimationFrame(() => setTimeout(start, 0));
    }
  }

  // ---- Skip link: move focus without touching the address (the product demos use it for their own pages)
  const skip = document.querySelector('.skip'), main = document.getElementById('main');
  if (skip && main) skip.addEventListener('click', e => {
    e.preventDefault();
    main.tabIndex = -1; main.focus();
  });

  // ---- Mobile menu
  const btn = document.querySelector('.menu');
  const menu = document.getElementById('menu');
  if (btn && menu) {
    const set = open => {
      menu.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', String(open));
    };
    btn.addEventListener('click', () => set(!menu.classList.contains('open')));
    menu.addEventListener('click', e => { if (e.target.closest('a')) set(false); });
    document.addEventListener('click', e => { if (!e.target.closest('.nav')) set(false); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && menu.classList.contains('open')) { set(false); btn.focus(); }
    });
  }

  // ---- Home page: mark the section being read in the menu
  const spots = menu ? [...menu.querySelectorAll('a[href^="#"]')].map(a => [a, document.querySelector(a.hash)]).filter(x => x[1]) : [];
  if (document.body.classList.contains('home') && spots.length) {
    const mark = () => {
      const y = innerHeight * 0.4;
      spots.forEach(([a, sec]) => {
        const r = sec.getBoundingClientRect();
        if (r.top <= y && r.bottom > y) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
    };
    addEventListener('scroll', mark, { passive: true });
    mark();
  }

  // ---- Copy email to clipboard
  document.querySelectorAll('[data-copy]').forEach(b => {
    const label = b.textContent;
    b.addEventListener('click', async () => {
      const text = b.dataset.copy;
      let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; }
      catch {
        const t = document.createElement('textarea');
        t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
        document.body.appendChild(t); t.select();
        try { ok = document.execCommand('copy'); } catch {}
        t.remove();
      }
      b.textContent = ok ? 'Copied ✓' : 'Press Ctrl+C to copy';
      setTimeout(() => { b.textContent = label; }, 1800);
    });
  });

  // ---- CV button: if the PDF has not been uploaded yet, offer it by email instead
  const cv = document.querySelector('[data-cv]');
  if (cv && location.protocol.startsWith('http')) {
    fetch(cv.getAttribute('href'), { method: 'HEAD' })
      .then(r => { if (!r.ok) throw 0; })
      .catch(() => {
        cv.textContent = 'CV available on request';
        cv.removeAttribute('download');
        cv.setAttribute('href', 'mailto:henyize@outlook.com?subject=CV%20request');
      });
  }

  // ---- Footer year
  const y = document.getElementById('year');
  if (y) y.textContent = new Date().getFullYear();

  // ---- Architecture diagrams: a signal walks through the system
  if (!calm) {
    document.querySelectorAll('.flow').forEach(flow => {
      const steps = [...flow.children].filter(c => c.matches('.node, .stack'));
      let i = -1, paused = false;
      const light = n => steps.forEach((s, j) => {
        (s.matches('.stack') ? [...s.children] : [s]).forEach(node => node.classList.toggle('active', j === n));
      });
      flow.addEventListener('pointerenter', () => { paused = true; });
      flow.addEventListener('pointerleave', () => { paused = false; });
      steps.forEach((s, j) => s.addEventListener('pointerenter', () => { i = j; light(j); }));
      setInterval(() => { if (!paused) { i = (i + 1) % steps.length; light(i); } }, 1100);
    });
  }
})();
