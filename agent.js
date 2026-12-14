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
  // One layout per level for people playing. The network trains on the first.
  const MAZES = [MAZE,
    ['111111111111111', '100000000000001', '101111101111101', '101000000000101', '101011101110101', '100010000010001', '101010111010101', '100000000000001', '101010111010101', '100010000010001', '101011101110101', '101000000000101', '101111101111101', '100000000000001', '111111111111111'],
    ['111111111111111', '100000000000001', '101101101101101', '100000000000001', '101011101110101', '100010000010001', '111010101010111', '100000101000001', '111010101010111', '100010000010001', '101011101110101', '100000000000001', '101101101101101', '100000000000001', '111111111111111'],
    ['111111111111111', '100000010000001', '101110010011101', '100000000000001', '101011101110101', '101000010000101', '100010000010001', '111011000110111', '100010000010001', '101000010000101', '101011101110101', '100000000000001', '101110010011101', '100000010000001', '111111111111111'],
    ['111111111111111', '100000000000001', '101010111010101', '101000000000101', '100011010110001', '101000010000101', '101110000011101', '100000111000001', '101110000011101', '101000010000101', '100011010110001', '101000000000101', '101010111010101', '100000000000001', '111111111111111']
  ];
  const N = 15, DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]], DIR_NAMES = ['Right', 'Down', 'Left', 'Up'], ARROWS = ['→', '↓', '←', '↑'];
  const INPUTS = 12, HIDDEN = 8;
  const GAMMA = 0.8, LR = 0.005, EPS_START = 0.3, EPS_END = 0.01, EPS_DECAY = 0.996;
  // Level 1 is what the network trains on. Later levels are for people: more chasers, keener, then faster.
  const LEVELS = [
    { maze: 0, n: 3, chase: 0.1, fast: false },
    { maze: 1, n: 3, chase: 0.35, fast: false },
    { maze: 2, n: 4, chase: 0.5, fast: false },
    { maze: 3, n: 4, chase: 0.6, fast: true },
    { maze: 4, n: 5, chase: 0.75, fast: true }
  ];
  const STARTS = [[1, 13], [13, 1], [13, 13], [7, 7], [7, 11]];   // chasers start here, or on the nearest open cell
  let rules = LEVELS[0];
  const MOVE_CAP = 900, REPLAY = 12, MEMORY = 3000, CAUGHT_SHARE = 0.25, SYNC = 400, BASE_MS = 150;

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
    delta[action] = Math.max(-0.5, Math.min(0.5, acts[L][action] - target));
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

  // Weights saved after 600 training runs of each depth, so the page opens with a network that already plays.
  const SAVED = {
    1: {"W":[[[0.508,0.026,0.002,0.035,0.215,0.066,0.083,0.07,-2.259,0.048,-0.035,-0.056],[0.021,0.49,0.033,0,0.07,0.222,0.057,0.072,-0.035,-2.259,0.028,-0.011],[0.006,0.014,0.394,0.035,0.081,0.065,0.215,0.063,-0.016,-0.036,-2.244,0.031],[0.023,-0.005,0.03,0.009,0.069,0.085,0.06,0.213,0.044,-0.029,-0.034,-2.266]]],"B":[[-0.033,-0.023,-0.033,-0.017]]},
    2: {"W":[[[-0.407,-0.034,-0.16,0.129,-0.243,-0.402,0.254,-0.154,-0.293,0.212,-0.274,5.518],[-0.24,-0.005,-0.164,0.039,-0.232,0.278,-0.464,0.162,-0.789,-0.404,-0.632,-0.257],[0.094,0.308,-0.067,0.429,0.331,0.039,0.033,0.243,-0.155,0.219,-6.096,0.337],[-0.043,0.054,0.03,-0.009,-0.144,0.86,-0.21,0.173,0.263,0.697,0.841,0.07],[0.384,-0.051,-0.089,-0.145,0.28,0.195,-0.53,0.149,0.354,-0.246,0.087,-1.529],[0.286,-0.763,0.412,0.029,0.306,0.053,0.079,0.491,0.107,-5.94,0.339,-0.324],[-0.502,0.397,0.048,0.181,0.112,0.271,0.368,0.263,-6.196,0.348,-0.16,0.008],[-0.286,0.02,0.093,-0.069,-0.528,0.077,0.242,-0.576,-0.054,0.148,-0.013,-0.117]],[[0.028,-0.575,0.163,0.146,0.317,0.095,1.294,-0.18],[-0.08,-0.396,0.196,0.368,-0.151,1.285,0.107,0.007],[-0.232,-0.535,1.306,0.298,-0.437,0.177,0.156,-0.063],[-1.535,-0.012,0.059,0.178,-0.996,0.086,0.019,-0.302]]],"B":[[-3.014,1.539,3.187,-1.285,1.387,3.126,3.314,0.442],[-1.001,-0.787,-0.652,-0.48]]},
    3: {"W":[[[0.189,0.457,-0.363,0.324,-0.407,-0.246,-0.082,0.146,0.638,1.095,-1.353,0.259],[0.272,0.289,0.761,0.515,0.01,0.325,0.385,0.57,0.343,0.133,0.399,-0.106],[0.046,0.165,0.569,-0.035,0.308,0.305,-0.429,-0.578,-0.386,-0.011,0.985,0.152],[0.367,0.938,0.764,-0.083,-0.1,-0.188,-0.105,-0.056,0.943,2.31,1.996,0.04],[-0.28,0.385,-0.254,-1.251,0.154,0.178,0.053,-0.001,-0.757,0.653,-0.739,-2.793],[-1.295,0.516,0.14,0.585,-0.176,0.263,0.03,0.159,-2.412,0.639,0.195,0.976],[0.458,-0.246,0.254,-0.207,-0.256,0.323,-0.055,0.064,1.27,-1.137,0.587,-0.594],[-0.606,-0.727,0.767,-0.093,-0.291,-0.588,0.152,0.306,-1.077,-0.753,1.303,-0.642]],[[1.685,-1.046,-0.86,-2.54,0.97,-0.265,-0.818,-1.316],[-0.027,0.167,0.442,0.978,-0.764,0.339,-0.052,-0.167],[-0.258,-0.498,0.853,-0.077,0.071,-0.002,-0.031,-0.358],[-0.485,-1.198,0.379,-1.418,1.077,2.728,-1.025,1.23],[0.465,-0.213,-0.124,0.258,-0.181,0.014,0.15,0.364],[-0.827,-0.85,0.144,-2.898,-0.732,-0.857,1.413,1.296],[-0.103,-0.368,-0.213,-1.161,0.551,0.269,0.201,0.098],[0.236,0.761,0.165,0.129,-3.262,1.038,-0.973,-0.947]],[[0.141,-0.069,-0.172,1.348,-0.701,0.125,-0.657,-0.046],[0.173,0.415,-0.229,0.08,-0.758,1.412,-0.354,-0.163],[1.398,0.509,-0.376,0.077,-0.705,0.14,-0.186,-0.123],[0.21,0.724,-0.399,0.038,-0.56,0.168,-0.008,-1.416]]],"B":[[-0.146,-1.749,-0.255,-2.605,1.993,0.462,0.225,0.778],[1.041,-0.379,0.293,0.367,0.649,1.04,0.018,-0.578],[-0.566,-0.521,-0.441,-0.571]]}
  };

  // ---- Game and learning state
  const copyNet = n => ({ sizes: n.sizes, W: n.W.map(l => l.map(r => r.slice())), B: n.B.map(b => b.slice()) });
  let depth = 2, net = makeNet(depth), steady = copyNet(net), sinceSync = 0, eps = EPS_START, memory = [], mishaps = [], updates = 0;
  let grid, agent, chasers, score, moves, tick, over, obs, acts;
  let idle = 0;                                                // moves since the last light
  let frozen = false;                                         // true: play with the current weights, no learning, no random moves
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
    const taken = new Set();
    chasers = STARTS.slice(0, rules.n).map(([tx, ty]) => {
      let pick = null;
      for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
        if (wall(x, y) || taken.has(x + y * N) || x + y < 8) continue;
        const d = Math.abs(x - tx) + Math.abs(y - ty);
        if (!pick || d < pick.d) pick = { x, y, d };
      }
      taken.add(pick.x + pick.y * N);
      return { x: pick.x, y: pick.y, px: pick.x, py: pick.y };
    });
    tick = 0; idle = 0; over = ''; lastChoice = -1; explored = false;
    look();
  };
  const reset = () => {
    grid = MAZES[rules.maze].map(r => r.split('').map(Number));
    grid[1][1] = 2;
    score = 0; moves = 0; run++;
    respawn();
  };
  // The inputs are the same three readings for each direction, so a remembered move is just as true turned by 90, 180 or 270 degrees.
  const turn = (x, k) => x.map((v, i) => x[i - i % 4 + ((i % 4) - k + 4) % 4]);
  const learnFrom = (t, k) => {
    let target = t.r;
    if (!t.done) { const q = forward(steady, t.x2);       // a copy that only catches up now and then keeps the targets from chasing themselves
      target += GAMMA * Math.max(...t.ok.map(i => q[q.length - 1][i])); }
    train(net, k ? turn(t.x, k) : t.x, (t.a + k) % 4, target);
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
    let r = -0.002;
    if (action >= 0) {
      agent.dir = action; agent.x += DIRS[action][0]; agent.y += DIRS[action][1];
      if (grid[agent.y][agent.x] === 0) { grid[agent.y][agent.x] = 2; score += 10; r += 0.1; idle = 0; }
    }
    lastChoice = action; moves++; tick++; idle++;
    let dead = caught();
    if (!dead && (rules.fast ? tick % 3 !== 0 : tick % 2 === 0)) { moveChasers(); dead = caught(); }   // chasers move at half the agent's speed, two thirds on fast levels
    if (dead) { over = 'caught'; r = -2; }
    else if (!grid.some(row => row.includes(0))) { over = 'cleared'; cleared++; r += 0.3; }
    else if (capped && moves >= MOVE_CAP) over = 'timeout';
    if (capped && score > best) best = score;
    if (!over) look();
    if (!frozen && action >= 0 && over !== 'timeout') {
      const t = { x, a: action, r, done: over === 'caught' || over === 'cleared', x2: obs, ok: over ? [] : valid() };
      memory.push(t); if (memory.length > MEMORY) memory.shift();
      if (over === 'caught') { mishaps.push(t); if (mishaps.length > 300) mishaps.shift(); }
      for (let k = 0; k < 4; k++) learnFrom(t, k);
      for (let k = 0; k < REPLAY; k++) {                       // replay old moves; being caught is rare, so those are replayed more often
        const from = mishaps.length && Math.random() < CAUGHT_SHARE ? mishaps : memory;
        learnFrom(from[Math.floor(Math.random() * from.length)], Math.floor(Math.random() * 4));
      }
      updates += 4 + REPLAY;
      if (++sinceSync >= SYNC) { steady = copyNet(net); sinceSync = 0; }
    }
    if (over) history.push({ score, how: over, manual: !capped });
  };
  const autoStep = () => {
    const ok = valid();
    explored = Math.random() < Math.max(frozen ? 0 : eps, idle > 30 ? 0.25 : 0);   // restless: a long dry spell means more random moves
    step(explored ? ok[Math.floor(Math.random() * ok.length)] : netPick, true);
    if (!frozen && eps > EPS_END) eps = Math.max(EPS_END, eps * EPS_DECAY);
  };
  const forget = (d, scratch) => {                             // scratch: random weights; otherwise the saved ones
    depth = d; net = makeNet(d); eps = EPS_START;
    if (!scratch) { net = copyNet({ sizes: net.sizes, W: SAVED[d].W, B: SAVED[d].B }); eps = EPS_END; }
    steady = copyNet(net); sinceSync = 0; memory = []; mishaps = []; updates = 0; run = 0; best = 0; cleared = 0; history = []; reset(); };

  const practice = n => { for (let i = 0; i < n; i++) { reset(); while (!over) autoStep(); } };

  if (typeof document === 'undefined') {                      // headless use: lets the learning be checked outside a browser
    module.exports = { forget, reset, autoStep, practice, setRules: i => { rules = LEVELS[i]; }, state: () => ({ over, score, history, cleared, eps, net, obs, lastChoice }), freeze: f => { frozen = f; }, load: n => { net = n; steady = copyNet(n); }, TOTAL };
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
  forget(depth);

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
    if (you) press('[data-level]', 'level', level);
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
        ? recent.map(h => '<i class="' + (h.how === 'cleared' ? 'win' : '') + (h.manual ? ' you' : '') + '" style="height:' + Math.min(100, Math.max(4, 100 * h.score / (TOTAL * 10))) + '%" title="' + (h.manual ? 'You' : 'Network') + ': ' + h.score + '"></i>').join('')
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
  const ruleFor = l => Object.assign({}, LEVELS[Math.min(l, LEVELS.length) - 1], { maze: (l - 1) % MAZES.length });
  const startAt = l => { level = l; lives = 3; banked = 0; rules = ruleFor(l); reset(); settle(); };
  document.querySelectorAll('[data-level]').forEach(b => b.addEventListener('click', () => { if (mode === 'manual') startAt(+b.dataset.level); }));
  const carryOn = () => {                                      // manual play: what happens after a banner
    if (over === 'cleared') { banked += score; level++; rules = ruleFor(level); reset(); settle(); }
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
    $('agent-speeds').hidden = m === 'manual'; $('agent-levels').hidden = m !== 'manual';
    document.querySelectorAll('[data-speed]').forEach(b => { b.disabled = m === 'manual'; });
    if (m === 'manual' && !playing) { playing = true; label(); }
    fresh(); fit();
  };
  const steer = d => { if (mode !== 'manual') return; if (over) { carryOn(); return; } if (waiting) sfx.start(); wanted = d; waiting = false; if (!playing) { playing = true; label(); } };
  playBtn.addEventListener('click', () => { playing = !playing; label(); });
  $('agent-restart').addEventListener('click', fresh);
  $('agent-forget').addEventListener('click', () => { forget(depth, true); fresh(); run = 1; panel(); });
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
