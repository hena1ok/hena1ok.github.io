// Henok Yizelkal portfolio — shared behaviour
(() => {
  const root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.classList.add('js');

  // ---- Mobile menu toggle
  const btn = document.querySelector('.menu');
  const menu = document.getElementById('menu');
  if (btn && menu) {
    btn.addEventListener('click', () => {
      const open = menu.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(open));
    });
    // links that scroll within the page don't reload it, so close the menu ourselves
    menu.addEventListener('click', e => {
      if (!e.target.closest('a')) return;
      menu.classList.remove('open');
      btn.setAttribute('aria-expanded', 'false');
    });
    menu.addEventListener('click', e => {
      if (e.target.closest('a')) { menu.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }
    });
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

  // ---- Scroll progress bar
  const bar = document.createElement('div');
  bar.className = 'progress';
  document.body.appendChild(bar);
  let ticking = false;
  const progress = () => {
    const max = root.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
    // anything jumped past (anchor link, fast scroll) is shown without waiting to be revealed
    document.querySelectorAll('.reveal:not(.in)').forEach(el => {
      if (el.getBoundingClientRect().bottom < 0) el.classList.remove('reveal');
    });
    ticking = false;
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(progress); } }, { passive: true });
  progress();

  // ---- Hero glow follows the cursor
  const hero = document.querySelector('.hero');
  if (hero && !calm) {
    hero.addEventListener('pointermove', e => {
      const r = hero.getBoundingClientRect();
      hero.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      hero.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  }

  // ---- Spotlight follows the cursor on cards
  document.querySelectorAll('.card, .col, .steps li, .decisions li, .split').forEach(el => {
    el.addEventListener('pointermove', e => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--x', (e.clientX - r.left) + 'px');
      el.style.setProperty('--y', (e.clientY - r.top) + 'px');
    });
  });

  // ---- Reveal content as it scrolls into view
  if (!calm && 'IntersectionObserver' in window) {
    const sel = '.head, .cards > *, .cols > *, .split, .prose, .diagram, .decisions > li, .steps > li, .row, .note, .pager, main section > .wrap > h2, main section > .wrap > .tags';
    const items = [...document.querySelectorAll(sel)].filter(el => !el.closest('.hero'));
    const seen = new IntersectionObserver(entries => {
      entries.forEach(en => {
        const el = en.target;
        if (!en.isIntersecting) {
          // already scrolled past (for example after an anchor jump): show it without animating
          if (en.boundingClientRect.bottom < 0) { seen.unobserve(el); el.classList.remove('reveal'); }
          return;
        }
        seen.unobserve(el);
        const i = [...el.parentElement.children].indexOf(el);
        el.style.transitionDelay = Math.min(i * 70, 280) + 'ms';
        el.classList.add('in');
        // hand the element back to its normal hover styles once it has arrived
        setTimeout(() => { el.classList.remove('reveal', 'in'); el.style.transitionDelay = ''; }, 1100);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    items.forEach(el => { el.classList.add('reveal'); seen.observe(el); });
  }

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

  // ---- Home page: interactive system preview
  const demo = document.getElementById('demo');
  if (demo) {
    const data = {
      fleet: { title: 'Real-time fleet management: how data moves', href: 'projects/fleet.html',
        steps: ['Teltonika GPS devices', 'Traccar gateway', 'Backend API', 'PostgreSQL', 'Live dashboard'] },
      ccaas: { title: 'Multi-tenant contact center: how a call flows', href: 'projects/ccaas.html',
        steps: ['SIP / WebRTC call', 'Kamailio · Asterisk · LiveKit', 'Multi-tenant control plane', 'Kafka event stream', 'ClickHouse + MinIO'] },
      qms: { title: 'Offline-first queueing: how a ticket syncs', href: 'projects/qms.html',
        steps: ['Branch screens', '.NET 8 branch service', 'Local SQLite', 'Conflict-safe sync', 'Central API'] }
    };
    const keys = Object.keys(data);
    const tabs = [...demo.querySelectorAll('[data-k]')];
    const title = demo.querySelector('.demo-title');
    const list = demo.querySelector('.demo-flow');
    const link = demo.querySelector('.demo-link');
    let current = 'fleet', step = -1, touched = false;

    const show = k => {
      current = k; step = -1;
      const d = data[k];
      tabs.forEach(t => t.setAttribute('aria-selected', String(t.dataset.k === k)));
      title.textContent = d.title;
      list.replaceChildren(...d.steps.map(s => { const li = document.createElement('li'); li.textContent = s; return li; }));
      list.classList.remove('swap'); void list.offsetWidth; list.classList.add('swap');
      link.setAttribute('href', d.href);
    };
    tabs.forEach(t => t.addEventListener('click', () => { touched = true; show(t.dataset.k); }));
    demo.addEventListener('pointerenter', () => { touched = true; });

    if (calm) {
      [...list.children].forEach(li => li.classList.add('on'));
    } else {
      setInterval(() => {
        const lis = [...list.children];
        step++;
        if (step >= lis.length + 2) {
          // finished a pass: move to the next system unless the visitor has taken over
          if (!touched) { show(keys[(keys.indexOf(current) + 1) % keys.length]); return; }
          step = 0; lis.forEach(li => li.classList.remove('on'));
        }
        lis.forEach((li, j) => li.classList.toggle('on', j <= step));
      }, 650);
    }
  }
})();
