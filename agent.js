// Live demo: a maze agent driven by a single-layer perceptron that learns online.
// Browser port of the decision and learning logic from the Python project
// (6 inputs, 4 sigmoid outputs, learning rate 0.1, 3% exploration, same move scoring and reward).
(() => {
  const canvas = document.getElementById('agent');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const $ = id => document.getElementById(id);

  const MAZE = [
    '111111111111111',
    '100000010000001',
    '101101010101101',
    '100000000000001',
    '101101111101101',
    '100000010000001',
    '111101010101111',
    '111101000101111',
    '111101010101111',
    '100000010000001',
    '101101111101101',
    '100000000000001',
    '101101010101101',
    '100000010000001',
    '111111111111111'
  ];
  const N = 15, DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]], DIR_NAMES = ['Right', 'Down', 'Left', 'Up'];
  const INPUT_NAMES = ['Nearest chaser', 'Score', 'Wall right', 'Wall down', 'Wall left', 'Wall up'];
  const LR = 0.1, EPSILON = 0.03, BASE_MS = 150;

  // ---- Perceptron (weights persist across runs, so it keeps learning)
  const randn = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  let W, B, out = [0, 0, 0, 0], inputs = [0, 0, 0, 0, 0, 0];
  const initWeights = () => { W = Array.from({ length: 6 }, () => Array.from({ length: 4 }, () => randn() * 0.1)); B = [0, 0, 0, 0]; };
  const forward = x => { inputs = x; out = B.map((b, j) => 1 / (1 + Math.exp(-(x.reduce((s, xi, i) => s + xi * W[i][j], 0) + b)))); return out; };
  const learn = target => {
    out.forEach((o, j) => {
      const g = (target[j] - o) * o * (1 - o);
      inputs.forEach((xi, i) => { W[i][j] += LR * xi * g; });
      B[j] += LR * g;
    });
  };

  // ---- Game state
  let grid, agent, chasers, score, moves, tick, over, run = 0, best = 0, cleared = 0, lastChoice = -1, explored = false;
  const wall = (x, y) => grid[y][x] === 1;
  const reset = () => {
    grid = MAZE.map(r => r.split('').map(Number));
    agent = { x: 1, y: 1, px: 1, py: 1, dir: 3 };
    chasers = [[1, 13], [13, 1], [13, 13], [11, 11]].map(([x, y]) => ({ x, y, px: x, py: y }));
    score = 0; moves = 0; tick = 0; over = ''; run++;
  };
  const validDirs = () => DIRS.map((d, i) => i).filter(i => !wall(agent.x + DIRS[i][0], agent.y + DIRS[i][1]));
  const features = () => {
    const nearest = Math.min(...chasers.map(c => Math.hypot(c.x - agent.x, c.y - agent.y)));
    return [nearest / Math.hypot(N, N), score / 1000].concat(DIRS.map(([dx, dy]) => wall(agent.x + dx, agent.y + dy) ? 1 : 0));
  };
  const chooseMove = () => {
    const o = forward(features()), valid = validDirs();
    let bestMove = agent.dir, bestScore = -Infinity;
    valid.forEach(m => {
      const [dx, dy] = DIRS[m], nx = agent.x + dx, ny = agent.y + dy;
      let s = o[m];
      if (grid[ny][nx] === 0) s += 1;                       // a light right there
      let tx = nx, ty = ny;
      for (let k = 0; k < 4; k++) {                          // look four cells ahead
        const ax = tx + dx, ay = ty + dy;
        if (ax >= 0 && ax < N && ay >= 0 && ay < N && !wall(ax, ay)) { tx = ax; ty = ay; if (grid[ty][tx] === 0) s += 0.25; }
      }
      chasers.forEach(c => { const d = Math.hypot(c.x - nx, c.y - ny); if (d < 3) s -= (3 - d) * 1.5; });
      if (m === (agent.dir + 2) % 4) s -= 0.3;               // discourage turning straight back
      if (s > bestScore) { bestScore = s; bestMove = m; }
    });
    explored = Math.random() < EPSILON;
    return explored ? valid[Math.floor(Math.random() * valid.length)] : bestMove;
  };
  const step = () => {
    if (over) return;
    agent.px = agent.x; agent.py = agent.y;
    chasers.forEach(c => { c.px = c.x; c.py = c.y; });
    const action = chooseMove();
    lastChoice = action;
    agent.dir = action;
    agent.x += DIRS[action][0]; agent.y += DIRS[action][1];
    let reward = 0;
    if (grid[agent.y][agent.x] === 0) { grid[agent.y][agent.x] = 2; score += 10; reward = 1; }
    reward += validDirs().length / 4;                        // room to manoeuvre
    const target = [0, 0, 0, 0]; target[action] = reward;
    learn(target);
    moves++; tick++;
    if (tick % 2 === 0) chasers.forEach(c => {              // chasers move at half the agent's speed
      const order = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
      for (const i of order) { const nx = c.x + DIRS[i][0], ny = c.y + DIRS[i][1]; if (!wall(nx, ny)) { c.x = nx; c.y = ny; break; } }
    });
    if (chasers.some(c => c.x === agent.x && c.y === agent.y)) over = 'caught';
    else if (!grid.some(r => r.includes(0))) { over = 'cleared'; cleared++; }
    if (over) best = Math.max(best, score);
  };

  // ---- Drawing
  let size = 0, cell = 0;
  const fit = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    size = canvas.clientWidth; cell = size / N;
    canvas.width = canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
  const draw = t => {
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#070b13'; rr(0, 0, size, size, 12); ctx.fill();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const c = grid[y][x];
      if (c === 1) { ctx.fillStyle = '#152033'; rr(x * cell + 1.5, y * cell + 1.5, cell - 3, cell - 3, cell * 0.22); ctx.fill(); }
      else if (c === 0) { ctx.fillStyle = 'rgba(229,231,235,.8)'; ctx.beginPath(); ctx.arc((x + 0.5) * cell, (y + 0.5) * cell, cell * 0.085, 0, 7); ctx.fill(); }
    }
    const L = (a, b) => a + (b - a) * t;
    chasers.forEach(c => {
      const cx = (L(c.px, c.x) + 0.5) * cell, cy = (L(c.py, c.y) + 0.5) * cell, r = cell * 0.3;
      ctx.fillStyle = '#F87171'; ctx.shadowColor = 'rgba(248,113,113,.7)'; ctx.shadowBlur = cell * 0.4;
      ctx.beginPath(); ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy); ctx.closePath(); ctx.fill();
    });
    const ax = (L(agent.px, agent.x) + 0.5) * cell, ay = (L(agent.py, agent.y) + 0.5) * cell;
    ctx.shadowColor = 'rgba(56,189,248,.9)'; ctx.shadowBlur = cell * 0.7;
    ctx.fillStyle = '#38BDF8'; ctx.beginPath(); ctx.arc(ax, ay, cell * 0.27, 0, 7); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#E0F2FE'; ctx.beginPath(); ctx.arc(ax, ay, cell * 0.1, 0, 7); ctx.fill();
    if (over) {
      ctx.fillStyle = 'rgba(7,11,19,.72)'; rr(0, 0, size, size, 12); ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = over === 'cleared' ? '#34D399' : '#F87171';
      ctx.font = '600 ' + Math.round(size * 0.058) + 'px Inter, system-ui, sans-serif';
      ctx.fillText(over === 'cleared' ? 'Maze cleared' : 'Caught', size / 2, size / 2 - 6);
      ctx.fillStyle = '#9CA3AF'; ctx.font = '500 ' + Math.round(size * 0.032) + 'px Inter, system-ui, sans-serif';
      ctx.fillText('Score ' + score + ' · starting the next run with the same weights', size / 2, size / 2 + 20);
    }
  };

  // ---- Side panel: what the perceptron sees, what it prefers, what it has learned
  const bars = (host, names) => { host.innerHTML = names.map(n => '<div class="bar"><span>' + n + '</span><i><b></b></i><em>0.00</em></div>').join(''); return [...host.querySelectorAll('.bar')]; };
  const inBars = bars($('agent-in'), INPUT_NAMES), outBars = bars($('agent-out'), DIR_NAMES);
  const wHost = $('agent-w');
  wHost.innerHTML = '<span></span>' + DIR_NAMES.map(d => '<span class="h">' + d + '</span>').join('') +
    INPUT_NAMES.map(n => '<span class="h l">' + n + '</span>' + '<b></b>'.repeat(4)).join('');
  const wCells = [...wHost.querySelectorAll('b')];
  const panel = () => {
    inBars.forEach((el, i) => { const v = inputs[i] || 0; el.querySelector('b').style.width = Math.min(100, v * 100) + '%'; el.querySelector('em').textContent = v.toFixed(2); });
    outBars.forEach((el, j) => { el.querySelector('b').style.width = out[j] * 100 + '%'; el.querySelector('em').textContent = out[j].toFixed(2); el.classList.toggle('on', j === lastChoice); });
    wCells.forEach((el, k) => {
      const v = W[Math.floor(k / 4)][k % 4], a = Math.min(1, Math.abs(v) / 1.5);
      el.style.background = v >= 0 ? 'rgba(56,189,248,' + (0.08 + a * 0.8) + ')' : 'rgba(248,113,113,' + (0.08 + a * 0.8) + ')';
      el.title = v.toFixed(3);
    });
    $('agent-score').textContent = score; $('agent-run').textContent = run; $('agent-best').textContent = best;
    $('agent-cleared').textContent = cleared; $('agent-moves').textContent = moves;
    $('agent-note').textContent = explored ? 'Last move: random exploration (3% chance)' : 'Last move: highest-scoring direction';
  };

  // ---- Loop and controls
  let speed = 1, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, acc = 0, last = 0, hold = 0, visible = true;
  const playBtn = $('agent-play');
  const label = () => { playBtn.textContent = playing ? 'Pause' : 'Play'; playBtn.setAttribute('aria-pressed', String(playing)); };
  playBtn.addEventListener('click', () => { playing = !playing; label(); });
  $('agent-restart').addEventListener('click', () => { reset(); acc = 0; panel(); });
  $('agent-forget').addEventListener('click', () => { initWeights(); best = 0; cleared = 0; run = 0; reset(); panel(); });
  document.querySelectorAll('[data-speed]').forEach(b => b.addEventListener('click', () => {
    speed = +b.dataset.speed;
    document.querySelectorAll('[data-speed]').forEach(o => o.setAttribute('aria-pressed', String(o === b)));
  }));
  new IntersectionObserver(e => { visible = e[0].isIntersecting; }).observe(canvas);
  addEventListener('resize', fit);

  const frame = now => {
    const dt = Math.min(200, now - last); last = now;
    if (playing && visible && !document.hidden) {
      if (over) { hold += dt; if (hold > 1400 / Math.min(speed, 4)) { hold = 0; reset(); acc = 0; panel(); } }
      else {
        acc += dt * speed;
        let n = 0;
        while (acc >= BASE_MS && n++ < 40 && !over) { acc -= BASE_MS; step(); }
        if (n) panel();
      }
    }
    draw(over ? 1 : Math.min(1, acc / BASE_MS));
    requestAnimationFrame(frame);
  };
  initWeights(); reset(); forward(features()); fit(); label(); panel();
  requestAnimationFrame(t => { last = t; frame(t); });
})();
