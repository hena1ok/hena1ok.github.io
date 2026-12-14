// Live demo: a maze agent whose moves come from a small neural network (1, 2 or 3 weight layers)
// trained online with Q-learning and backpropagation. Grew out of the Python perceptron project;
// the maze layout is the same, the network and the learning rule are extended here.
(() => {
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
  const N = 15, DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]], DIR_NAMES = ['Right', 'Down', 'Left', 'Up'], ARROWS = ['→', '↓', '←', '↑'];
  const INPUTS = 12, HIDDEN = 8;
  const GAMMA = 0.8, LR = 0.005, EPS_START = 0.3, EPS_END = 0.01, EPS_DECAY = 0.996;
  // Level 1 is what the network trains on. Later levels are for people: more chasers, keener, then faster.
  const LEVELS = [
    { n: 3, chase: 0.1, fast: false },
    { n: 3, chase: 0.35, fast: false },
    { n: 4, chase: 0.5, fast: false },
    { n: 4, chase: 0.6, fast: true },
    { n: 5, chase: 0.75, fast: true }
  ];
  const STARTS = [[1, 13], [13, 1], [13, 13], [7, 7], [7, 11]];
  let rules = LEVELS[0];
  const MOVE_CAP = 900, REPLAY = 12, MEMORY = 3000, BASE_MS = 150;

  // ---- Network: tanh hidden layers, linear outputs (one expected-reward value per direction)
  const makeNet = depth => {
    const sizes = [INPUTS].concat(Array(depth - 1).fill(HIDDEN), [4]), W = [], B = [];
    for (let l = 0; l < sizes.length - 1; l++) {
      const lim = Math.sqrt(6 / (sizes[l] + sizes[l + 1]));
      W.push(Array.from({ length: sizes[l + 1] }, () => Array.from({ length: sizes[l] }, () => (Math.random() * 2 - 1) * lim)));
      B.push(new Array(sizes[l + 1]).fill(0));
    }
    return { sizes, W, B };
  };
  const forward = (net, x) => {
    const acts = [x];
    let a = x;
    for (let l = 0; l < net.W.length; l++) {
      const last = l === net.W.length - 1, Wl = net.W[l], z = new Array(Wl.length);
      for (let j = 0; j < Wl.length; j++) {
        let s = net.B[l][j];
        const row = Wl[j];
        for (let i = 0; i < a.length; i++) s += row[i] * a[i];
        z[j] = last ? s : Math.tanh(s);
      }
      acts.push(z); a = z;
    }
    return acts;
  };
  const train = (net, x, action, target) => {                 // one backpropagation step
    const acts = forward(net, x), L = net.W.length;
    let delta = [0, 0, 0, 0];
    delta[action] = Math.max(-5, Math.min(5, acts[L][action] - target));
    for (let l = L - 1; l >= 0; l--) {
      const prev = acts[l], back = l > 0 ? new Array(prev.length).fill(0) : null, Wl = net.W[l];
      for (let j = 0; j < Wl.length; j++) {
        const d = delta[j];
        if (!d) continue;
        const row = Wl[j];
        for (let i = 0; i < prev.length; i++) { if (back) back[i] += row[i] * d; row[i] -= LR * d * prev[i]; }
        net.B[l][j] -= LR * d;
      }
      if (back) for (let i = 0; i < back.length; i++) back[i] *= 1 - prev[i] * prev[i];
      delta = back;
    }
  };

  // ---- Game and learning state
  let depth = 2, net = makeNet(depth), eps = EPS_START, memory = [], updates = 0;
  let grid, agent, chasers, score, moves, tick, over, obs, acts;
  let run = 0, best = 0, cleared = 0, history = [], lastChoice = -1, netPick = -1, explored = false;
  const TOTAL = MAZE.join('').split('0').length - 2;          // lights in a full maze (start cell is empty)
  const wall = (x, y) => grid[y][x] === 1;
  const valid = () => [0, 1, 2, 3].filter(i => !wall(agent.x + DIRS[i][0], agent.y + DIRS[i][1]));
  const bfs = (sx, sy) => {
    const dist = new Int16Array(N * N).fill(-1), q = [sx + sy * N];
    dist[q[0]] = 0;
    for (let h = 0; h < q.length; h++) {
      const c = q[h], cx = c % N, cy = (c - cx) / N;
      for (let i = 0; i < 4; i++) {
        const nx = cx + DIRS[i][0], ny = cy + DIRS[i][1], k = nx + ny * N;
        if (!wall(nx, ny) && dist[k] < 0) { dist[k] = dist[c] + 1; q.push(k); }
      }
    }
    return dist;
  };
  // 12 inputs: for each direction, is it a wall, how close is the nearest light that way, how close is a chaser that way
  const features = () => {
    const f = new Array(INPUTS).fill(0);
    DIRS.forEach(([dx, dy], i) => {
      const nx = agent.x + dx, ny = agent.y + dy;
      if (wall(nx, ny)) { f[i] = 1; return; }
      const dist = bfs(nx, ny);
      let light = -1;
      for (let k = 0; k < N * N; k++) if (dist[k] >= 0 && grid[(k - k % N) / N][k % N] === 0 && (light < 0 || dist[k] < light)) light = dist[k];
      if (light >= 0) f[4 + i] = 1 / (1 + light);
      let near = 99;
      chasers.forEach(c => { const d = dist[c.x + c.y * N]; if (d >= 0 && d < near) near = d; });
      f[8 + i] = Math.max(0, 1 - near / 5);
    });
    const top = Math.max(f[4], f[5], f[6], f[7]);
    if (top > 0) for (let i = 4; i < 8; i++) f[i] = f[i] === top ? 0.5 + 0.5 * f[i] : 0.5 * f[i];   // the shortest way to a light stands out
    return f;
  };
  const best4 = (q, ok) => ok.reduce((b, i) => (b < 0 || q[i] > q[b] ? i : b), -1);
  const look = () => { obs = features(); acts = forward(net, obs); netPick = best4(acts[acts.length - 1], valid()); };
  const respawn = () => {                                      // back to the start positions, lights stay as they are
    agent = { x: 1, y: 1, px: 1, py: 1, dir: 0 };
    chasers = STARTS.slice(0, rules.n).map(([x, y]) => ({ x, y, px: x, py: y }));
    tick = 0; over = ''; lastChoice = -1; explored = false;
    look();
  };
  const reset = () => {
    grid = MAZE.map(r => r.split('').map(Number));
    grid[1][1] = 2;
    score = 0; moves = 0; run++;
    respawn();
  };
  const learnFrom = t => {
    let target = t.r;
    if (!t.done) { const q = forward(net, t.x2); target += GAMMA * Math.max(...t.ok.map(i => q[q.length - 1][i])); }
    train(net, t.x, t.a, target);
  };
  const caught = () => chasers.some(c => (c.x === agent.x && c.y === agent.y) || (c.x === agent.px && c.y === agent.py && c.px === agent.x && c.py === agent.y));
  const moveChasers = () => {
    const toAgent = bfs(agent.x, agent.y);
    chasers.forEach(c => {
      const open = [0, 1, 2, 3].filter(i => !wall(c.x + DIRS[i][0], c.y + DIRS[i][1]));
      let pick = open[Math.floor(Math.random() * open.length)];
      if (Math.random() < rules.chase) pick = open.reduce((b, i) => toAgent[c.x + DIRS[i][0] + (c.y + DIRS[i][1]) * N] < toAgent[c.x + DIRS[b][0] + (c.y + DIRS[b][1]) * N] ? i : b, open[0]);
      c.x += DIRS[pick][0]; c.y += DIRS[pick][1];
    });
  };
  // Advance one tick. action -1 means "stand still" (manual play against a wall). capped: end long automatic runs.
  const step = (action, capped) => {
    if (over) return;
    const x = obs;
    agent.px = agent.x; agent.py = agent.y;
    chasers.forEach(c => { c.px = c.x; c.py = c.y; });
    let r = -0.02;
    if (action >= 0) {
      agent.dir = action; agent.x += DIRS[action][0]; agent.y += DIRS[action][1];
      if (grid[agent.y][agent.x] === 0) { grid[agent.y][agent.x] = 2; score += 10; r += 1; }
    }
    lastChoice = action; moves++; tick++;
    let dead = caught();
    if (!dead && (rules.fast ? tick % 3 !== 0 : tick % 2 === 0)) { moveChasers(); dead = caught(); }   // chasers move at half the agent's speed, two thirds on fast levels
    if (dead) { over = 'caught'; r = -20; }
    else if (!grid.some(row => row.includes(0))) { over = 'cleared'; cleared++; r += 3; }
    else if (capped && moves >= MOVE_CAP) over = 'timeout';
    if (capped && score > best) best = score;
    if (!over) look();
    if (action >= 0 && over !== 'timeout') {
      const t = { x, a: action, r, done: over === 'caught' || over === 'cleared', x2: obs, ok: over ? [] : valid() };
      memory.push(t); if (memory.length > MEMORY) memory.shift();
      learnFrom(t);
      for (let k = 0; k < REPLAY; k++) learnFrom(memory[Math.floor(Math.random() * memory.length)]);
      updates += 1 + REPLAY;
    }
    if (over) history.push({ score, how: over, manual: !capped });
  };
  const autoStep = () => {
    const ok = valid();
    explored = Math.random() < eps;
    step(explored ? ok[Math.floor(Math.random() * ok.length)] : netPick, true);
    if (eps > EPS_END) eps = Math.max(EPS_END, eps * EPS_DECAY);
  };
  const forget = d => { depth = d; net = makeNet(d); eps = EPS_START; memory = []; updates = 0; run = 0; best = 0; cleared = 0; history = []; reset(); };

  if (typeof document === 'undefined') {                      // headless use: lets the learning be checked outside a browser
    module.exports = { forget, reset, autoStep, state: () => ({ over, score, history, cleared, eps }), TOTAL };
    return;
  }

  // =====================================================================================
  const canvas = document.getElementById('agent');
  if (!canvas) return;
  const ctx = canvas.getContext('2d'), $ = id => document.getElementById(id);
  const netC = $('agent-net'), nctx = netC.getContext('2d');
  const board = canvas.closest('.board');
  const touch = matchMedia('(pointer: coarse)').matches;
  let mode = 'auto', waiting = false, wanted = -1;
  let level = 1, lives = 3, banked = 0, high = 0;             // manual play: level, lives, points from earlier levels
  try { high = +localStorage.getItem('maze-high') || 0; } catch (e) {}
  const total = () => banked + score;
  reset();

  // ---- Sound: short synthesised tones, nothing to download
  let audio = null, soundOn = true, blip = 0, speed = 1;
  try { soundOn = localStorage.getItem('maze-sound') !== 'off'; } catch (e) {}
  const wake = () => {
    if (!soundOn) return;
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (e) { audio = null; }
  };
  const tone = (from, to, dur, type, vol, delay) => {
    if (!soundOn || !audio || audio.state !== 'running' || (mode === 'auto' && speed > 5)) return;
    const t = audio.currentTime + (delay || 0), o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + dur + 0.02);
  };
  const sfx = {
    light: () => { blip ^= 1; tone(blip ? 620 : 780, blip ? 700 : 880, 0.07, 'triangle', 0.08); },
    start: () => { tone(392, 392, 0.1, 'square', 0.05); tone(523, 523, 0.14, 'square', 0.05, 0.11); },
    caught: () => { tone(440, 70, 0.55, 'sawtooth', 0.09); },
    gameOver: () => { tone(440, 70, 0.55, 'sawtooth', 0.09); [330, 262, 196].forEach((f, i) => tone(f, f, 0.22, 'square', 0.05, 0.6 + i * 0.22)); },
    cleared: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.16, 'square', 0.05, i * 0.11)); }
  };
  addEventListener('pointerdown', wake); addEventListener('keydown', wake);

  // ---- Maze drawing
  let size = 0, cell = 0;
  const dpr = () => Math.min(devicePixelRatio || 1, 2);
  const fit = () => {
    size = canvas.clientWidth; cell = size / N;
    canvas.width = canvas.height = Math.round(size * dpr());
    ctx.setTransform(dpr(), 0, 0, dpr(), 0, 0);
    netC.width = Math.round(netC.clientWidth * dpr()); netC.height = Math.round(netC.clientHeight * dpr());
    nctx.setTransform(dpr(), 0, 0, dpr(), 0, 0);
    drawNet();
  };
  const rr = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
  const banner = (title, sub, colour, dim) => {
    ctx.fillStyle = 'rgba(7,11,19,' + dim + ')'; ctx.fillRect(0, 0, size, size);
    ctx.textAlign = 'center';
    ctx.fillStyle = colour; ctx.font = '600 ' + Math.round(size * 0.06) + 'px Inter, system-ui, sans-serif';
    ctx.fillText(title, size / 2, size / 2 - 6);
    ctx.fillStyle = '#9CA3AF'; ctx.font = '500 ' + Math.max(12, Math.round(size * 0.03)) + 'px Inter, system-ui, sans-serif';
    ctx.fillText(sub, size / 2, size / 2 + Math.max(20, size * 0.045));
  };
  const draw = t => {
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#070b13'; ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const c = grid[y][x];
      if (c === 1) { ctx.fillStyle = '#131d2e'; rr(ctx, x * cell + 1, y * cell + 1, cell - 2, cell - 2, cell * 0.2); ctx.fill(); }
      else if (c === 0) { ctx.fillStyle = 'rgba(253,230,138,.9)'; ctx.beginPath(); ctx.arc((x + 0.5) * cell, (y + 0.5) * cell, cell * 0.09, 0, 7); ctx.fill(); }
    }
    const mix = (a, b) => a + (b - a) * t;
    chasers.forEach(c => {
      const cx = (mix(c.px, c.x) + 0.5) * cell, cy = (mix(c.py, c.y) + 0.5) * cell, r = cell * 0.3;
      ctx.fillStyle = '#F87171'; ctx.shadowColor = 'rgba(248,113,113,.7)'; ctx.shadowBlur = cell * 0.4;
      ctx.beginPath(); ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy); ctx.closePath(); ctx.fill();
    });
    const ax = (mix(agent.px, agent.x) + 0.5) * cell, ay = (mix(agent.py, agent.y) + 0.5) * cell;
    ctx.shadowColor = 'rgba(56,189,248,.9)'; ctx.shadowBlur = cell * 0.7;
    ctx.fillStyle = '#38BDF8'; ctx.beginPath(); ctx.arc(ax, ay, cell * 0.28, 0, 7); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#E0F2FE'; ctx.beginPath(); ctx.arc(ax, ay, cell * 0.1, 0, 7); ctx.fill();
    if (over) {
      const go = touch ? 'tap' : 'press Enter';
      let title = over === 'cleared' ? 'Maze cleared' : over === 'caught' ? 'Caught' : 'Time up', sub = 'Score ' + score + ' · the next run keeps what it learned';
      if (mode === 'manual') {
        if (over === 'cleared') { title = 'Level ' + level + ' cleared'; sub = 'Score ' + total() + ' · ' + go + ' for level ' + (level + 1); }
        else if (lives > 0) sub = lives + (lives === 1 ? ' life' : ' lives') + ' left · ' + go + ' to carry on';
        else { title = 'Game over'; sub = 'Score ' + total() + ' · reached level ' + level + ' · ' + go + ' to play again'; }
      }
      banner(title, sub, over === 'cleared' ? '#34D399' : over === 'caught' ? '#F87171' : '#FBBF24', 0.74);
    } else if (mode === 'manual' && waiting) banner('Level ' + level, touch ? 'Swipe on the maze or use the arrows below' : 'Press an arrow key or W A S D to start', '#E5E7EB', 0.6);
  };

  // ---- Network diagram: nodes light up with their activation, links show weight sign and size
  const LABELS = ['Wall', 'Light', 'Chaser'];
  const drawNet = () => {
    const w = netC.clientWidth, h = netC.clientHeight, sizes = net.sizes, L = sizes.length;
    if (!w) return;
    nctx.clearRect(0, 0, w, h);
    const x0 = 78, x1 = w - 64, colX = l => x0 + (x1 - x0) * l / (L - 1);
    const unit = (h - 16) / (INPUTS + 1.2);
    const nodeY = (l, i) => {
      if (l === 0) return 8 + (i + Math.floor(i / 4) * 0.6 + 0.5) * unit;
      const n = sizes[l], gap = l === L - 1 ? h * 0.17 : h * 0.108;
      return h / 2 + (i - (n - 1) / 2) * gap;
    };
    nctx.lineWidth = 1;
    for (let l = 0; l < L - 1; l++) {
      let max = 1e-6;
      net.W[l].forEach(row => row.forEach(v => { if (Math.abs(v) > max) max = Math.abs(v); }));
      net.W[l].forEach((row, j) => row.forEach((v, i) => {
        const a = Math.pow(Math.abs(v) / max, 1.6) * 0.75;
        if (a < 0.03) return;
        nctx.strokeStyle = (v >= 0 ? 'rgba(56,189,248,' : 'rgba(248,113,113,') + a + ')';
        nctx.beginPath(); nctx.moveTo(colX(l), nodeY(l, i)); nctx.lineTo(colX(l + 1), nodeY(l + 1, j)); nctx.stroke();
      }));
    }
    const q = acts[L - 1], ok = valid();
    const lo = Math.min(...ok.map(i => q[i])), hi = Math.max(...ok.map(i => q[i]));
    nctx.textBaseline = 'middle';
    for (let l = 0; l < L; l++) for (let i = 0; i < sizes[l]; i++) {
      const x = colX(l), y = nodeY(l, i), v = acts[l][i];
      let fill, ring = '#334155', r = l === 0 ? 4.5 : 6.5;
      if (l === 0) fill = 'rgba(229,231,235,' + (0.1 + 0.9 * Math.min(1, v)) + ')';
      else if (l < L - 1) fill = (v >= 0 ? 'rgba(56,189,248,' : 'rgba(248,113,113,') + (0.12 + 0.88 * Math.abs(v)) + ')';
      else {
        const on = ok.includes(i);
        fill = on ? 'rgba(56,189,248,' + (0.15 + 0.85 * (hi > lo ? (v - lo) / (hi - lo) : 1)) + ')' : 'rgba(31,41,55,.9)';
        if (i === lastChoice) { ring = '#E5E7EB'; r = 8; }
      }
      nctx.fillStyle = '#0B1220'; nctx.beginPath(); nctx.arc(x, y, r, 0, 7); nctx.fill();
      nctx.fillStyle = fill; nctx.beginPath(); nctx.arc(x, y, r, 0, 7); nctx.fill();
      nctx.strokeStyle = ring; nctx.lineWidth = i === lastChoice && l === L - 1 ? 2 : 1; nctx.stroke(); nctx.lineWidth = 1;
      if (l === 0) {
        nctx.textAlign = 'right'; nctx.font = '500 11px Inter, system-ui, sans-serif'; nctx.fillStyle = '#9CA3AF';
        nctx.fillText(LABELS[Math.floor(i / 4)] + ' ' + ARROWS[i % 4], x - 12, y);
      } else if (l === L - 1) {
        nctx.textAlign = 'left'; nctx.font = '500 12px Inter, system-ui, sans-serif'; nctx.fillStyle = i === lastChoice ? '#E5E7EB' : '#9CA3AF';
        nctx.fillText(ARROWS[i] + ' ' + DIR_NAMES[i], x + 14, y);
      }
    }
  };

  // ---- Side panel
  const outHost = $('agent-out');
  outHost.innerHTML = DIR_NAMES.map((n, i) => '<div class="bar"><span>' + ARROWS[i] + ' ' + n + '</span><i><b></b></i><em></em></div>').join('');
  const outBars = [...outHost.querySelectorAll('.bar')];
  const curve = $('agent-curve');
  let drawnRuns = -1;
  const panel = () => {
    const q = acts[acts.length - 1], ok = valid();
    const lo = Math.min(...ok.map(i => q[i])), hi = Math.max(...ok.map(i => q[i]));
    outBars.forEach((el, j) => {
      const on = ok.includes(j);
      el.querySelector('b').style.width = on ? 8 + 92 * (hi > lo ? (q[j] - lo) / (hi - lo) : 1) + '%' : '0%';
      el.querySelector('em').textContent = on ? q[j].toFixed(2) : 'wall';
      el.classList.toggle('on', j === lastChoice);
      el.classList.toggle('off', !on);
    });
    const you = mode === 'manual';
    $('agent-score').textContent = you ? total() : score;
    $('agent-best').textContent = you ? Math.max(high, total()) : best; $('agent-best-l').textContent = you ? 'High score' : 'Best';
    $('agent-run').textContent = you ? level : run; $('agent-run-l').textContent = you ? 'Level' : 'Run';
    $('agent-cleared').textContent = you ? '♥'.repeat(lives) || '0' : cleared; $('agent-cleared-l').textContent = you ? 'Lives' : 'Cleared';
    $('agent-eps').textContent = Math.round(eps * 100) + '%';
    $('agent-updates').textContent = updates.toLocaleString('en');
    $('agent-left').textContent = grid.reduce((s, row) => s + row.filter(c => c === 0).length, 0);
    let note;
    if (lastChoice < 0) note = mode === 'manual' ? 'The network watches your game and learns from every move you make.' : 'Waiting for the first move.';
    else if (mode === 'manual') note = 'You went ' + DIR_NAMES[lastChoice].toLowerCase() + '. From here the network would go ' + (netPick < 0 ? 'nowhere' : DIR_NAMES[netPick].toLowerCase()) + '.';
    else note = explored ? 'Last move: a random one, to explore.' : 'Last move: the direction with the highest value.';
    $('agent-note').textContent = note;
    $('agent-status').textContent = mode === 'manual' ? 'Level ' + level + ' · ' + (touch ? 'swipe or use the arrows' : 'arrow keys or W A S D') : 'Run ' + run + ' · ' + net.sizes.join(' → ');
    if (drawnRuns !== history.length) {
      drawnRuns = history.length;
      const recent = history.slice(-40);
      curve.innerHTML = recent.length
        ? recent.map(h => '<i class="' + (h.how === 'cleared' ? 'win' : '') + (h.manual ? ' you' : '') + '" style="height:' + Math.max(4, 100 * h.score / (TOTAL * 10)) + '%" title="' + (h.manual ? 'You' : 'Network') + ': ' + h.score + '"></i>').join('')
        : '<span>Scores appear here as runs finish.</span>';
    }
    drawNet();
  };

  // ---- Controls
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, acc = 0, last = 0, hold = 0, visible = true;
  const playBtn = $('agent-play'), pad = $('agent-pad');
  const press = (sel, key, val) => document.querySelectorAll(sel).forEach(o => o.setAttribute('aria-pressed', String(o.dataset[key] === String(val))));
  const label = () => { playBtn.textContent = playing ? 'Pause' : 'Play'; playBtn.setAttribute('aria-pressed', String(playing)); };
  const settle = () => { acc = 0; hold = 0; wanted = -1; waiting = mode === 'manual'; panel(); };
  const saveHigh = () => { if (total() > high) { high = total(); try { localStorage.setItem('maze-high', high); } catch (e) {} } };
  const fresh = () => {                                        // new automatic run, or a whole new manual game
    level = 1; lives = 3; banked = 0; rules = LEVELS[0];
    reset(); settle();
  };
  const carryOn = () => {                                      // manual play: what happens after a banner
    if (over === 'cleared') { banked += score; level++; rules = LEVELS[Math.min(level, LEVELS.length) - 1]; reset(); settle(); }
    else if (lives > 0) { respawn(); settle(); }
    else fresh();
    sfx.start();
  };
  const ended = () => {                                        // called once when a run ends
    if (mode === 'manual') {
      if (over === 'caught') lives--;
      saveHigh();
      (over === 'cleared' ? sfx.cleared : lives > 0 ? sfx.caught : sfx.gameOver)();
    } else (over === 'cleared' ? sfx.cleared : sfx.caught)();
  };
  const soundBtn = $('agent-sound');
  const soundLabel = () => { soundBtn.textContent = soundOn ? 'Sound on' : 'Sound off'; soundBtn.setAttribute('aria-pressed', String(soundOn)); };
  soundBtn.addEventListener('click', () => { soundOn = !soundOn; try { localStorage.setItem('maze-sound', soundOn ? 'on' : 'off'); } catch (e) {} soundLabel(); wake(); if (soundOn) sfx.start(); });
  soundLabel();
  const setMode = m => {
    mode = m; press('[data-mode]', 'mode', m);
    board.classList.toggle('manual', m === 'manual');
    pad.hidden = m !== 'manual';
    document.querySelectorAll('[data-speed]').forEach(b => { b.disabled = m === 'manual'; });
    if (m === 'manual' && !playing) { playing = true; label(); }
    fresh(); fit();
  };
  const steer = d => { if (mode !== 'manual') return; if (over) { carryOn(); return; } if (waiting) sfx.start(); wanted = d; waiting = false; if (!playing) { playing = true; label(); } };
  playBtn.addEventListener('click', () => { playing = !playing; label(); });
  $('agent-restart').addEventListener('click', fresh);
  $('agent-forget').addEventListener('click', () => { forget(depth); fresh(); run = 1; panel(); });
  document.querySelectorAll('[data-speed]').forEach(b => b.addEventListener('click', () => { speed = +b.dataset.speed; press('[data-speed]', 'speed', speed); }));
  document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  document.querySelectorAll('[data-layers]').forEach(b => b.addEventListener('click', () => {
    forget(+b.dataset.layers); press('[data-layers]', 'layers', depth); fresh(); run = 1; panel();
  }));
  pad.querySelectorAll('[data-dir]').forEach(b => b.addEventListener('click', () => steer(+b.dataset.dir)));
  const KEYS = { ArrowRight: 0, d: 0, D: 0, ArrowDown: 1, s: 1, S: 1, ArrowLeft: 2, a: 2, A: 2, ArrowUp: 3, w: 3, W: 3 };
  addEventListener('keydown', e => {
    if (mode !== 'manual' || !visible || document.body.classList.contains('exploring') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key in KEYS) { e.preventDefault(); steer(KEYS[e.key]); }
    else if (e.key === 'Enter' && over) { e.preventDefault(); carryOn(); }
  });
  let sx = 0, sy = 0;
  canvas.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; });
  canvas.addEventListener('pointerup', e => {
    if (mode !== 'manual') return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) { if (over) carryOn(); return; }
    steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3));
  });
  new IntersectionObserver(e => { visible = e[0].isIntersecting; }).observe(canvas);
  addEventListener('resize', fit);

  const frame = now => {
    const dt = Math.min(200, now - last); last = now;
    if (playing && visible && !document.hidden) {
      if (over) {
        if (mode === 'auto') { hold += dt; if (hold > (speed >= 25 ? 120 : 1400 / Math.min(speed, 4))) fresh(); }
      } else if (mode === 'auto') {
        acc += dt * speed;
        let n = 0;
        const was = score;
        while (acc >= BASE_MS && n++ < 40 && !over) { acc -= BASE_MS; autoStep(); }
        if (score > was) sfx.light();
        if (over) ended();
        if (n) panel();
      } else if (!waiting) {
        acc += dt;
        if (acc >= BASE_MS) {
          acc -= BASE_MS;
          const ok = valid();
          const was = score;
          step(ok.includes(wanted) ? wanted : ok.includes(agent.dir) && wanted >= 0 ? agent.dir : -1, false);
          if (score > was) sfx.light();
          if (over) ended();
          panel();
        }
      }
    }
    draw(over || waiting ? 1 : Math.min(1, acc / BASE_MS));
    requestAnimationFrame(frame);
  };
  fit(); label(); panel();
  requestAnimationFrame(t => { last = t; frame(t); });
})();
