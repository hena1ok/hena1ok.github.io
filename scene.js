// Home page 3D scene: a night forest on a tall cliff that looks down on a city.
// Scrolling walks the camera along the path, out onto a rocky point, over the edge,
// back to look at the cliff face, then down over the city.
(() => {
  const root = document.documentElement;
  const canvas = document.getElementById('scene');
  if (!canvas || !window.THREE) { root.classList.add('no3d'); return; }
  const T = THREE;

  let renderer;
  try { renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { root.classList.add('no3d'); return; }

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = innerWidth < 720;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.5 : 2));

  const FOG = 0x0a1322, CITY_Y = -120, CITY_Z = -150;
  const scene = new T.Scene();
  scene.fog = new T.FogExp2(FOG, 0.0023);
  const camera = new T.PerspectiveCamera(55, 1, 0.1, 5000);

  // Seeded random, so the world is the same on every visit
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rr = (a, b) => a + rnd() * (b - a);
  const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const pathX = z => Math.sin(z * 0.05) * 2.5;
  // Where the plateau ends for a given x: a narrow rocky point in the middle,
  // and two headlands that reach forward on either side to frame the view.
  const edgeZ = x => -30 * Math.exp(-(x / 9) * (x / 9)) - 95 * sstep(85, 175, Math.abs(x)) + Math.sin(x * 0.3) * 1.5 + Math.sin(x * 0.11) * 3;
  const lean = f => Math.pow(f, 1.4) * 20;   // the face spreads outward towards its foot

  // Soft round sprite used for every light
  const glow = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new T.CanvasTexture(c);
  })();
  const lights = (pos, col, size) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    const p = new T.Points(g, new T.PointsMaterial({ size, map: glow, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    p.frustumCulled = false;
    scene.add(p);
    return p;
  };
  const puff = (color, opacity, additive) => new T.Sprite(new T.SpriteMaterial({ map: glow, color, transparent: true, opacity, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending }));

  // ---- Sky, stars and moon (they travel with the camera)
  const heaven = new T.Group();
  heaven.add(new T.Mesh(new T.SphereGeometry(3600, 32, 16), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'varying vec3 vP;',
      'void main(){',
      '  float h = normalize(vP).y;',
      '  vec3 top = vec3(0.012, 0.02, 0.045), mid = vec3(0.04, 0.075, 0.14), hor = vec3(0.13, 0.22, 0.36);',
      '  vec3 c = mix(hor, mid, smoothstep(0.0, 0.22, h));',
      '  c = mix(c, top, smoothstep(0.18, 0.75, h));',
      '  c = mix(vec3(0.039, 0.075, 0.133), c, smoothstep(-0.12, 0.02, h));',
      '  gl_FragColor = vec4(c, 1.0);',
      '}'].join('\n')
  })));
  {
    const sp = [];
    for (let i = 0; i < (small ? 500 : 1100); i++) {
      const u = rnd() * Math.PI * 2, v = Math.acos(rr(0.06, 1)), r = 3200;
      sp.push(r * Math.sin(v) * Math.cos(u), r * Math.cos(v), r * Math.sin(v) * Math.sin(u));
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(sp, 3));
    heaven.add(new T.Points(g, new T.PointsMaterial({ color: 0xcfe0ff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 })));
    const moon = new T.Mesh(new T.CircleGeometry(72, 40), new T.MeshBasicMaterial({ color: 0xe9f0fc, fog: false }));
    moon.position.set(-900, 1050, -2700); moon.lookAt(0, 0, 0);
    const halo = puff(0x9cc4ff, 0.5, true);
    halo.material.fog = false; halo.position.copy(moon.position); halo.scale.set(740, 740, 1);
    heaven.add(moon, halo);
  }
  scene.add(heaven);

  // ---- Light: cool moonlight from above, warm city glow from below
  scene.add(new T.HemisphereLight(0x8fb4ff, 0x080c12, 0.6));
  const moonLight = new T.DirectionalLight(0xbfd4ff, 1.0);
  moonLight.position.set(-0.35, 0.6, -0.7);
  scene.add(moonLight);
  const cityGlow = new T.PointLight(0xffa860, 1.5, 900);
  cityGlow.position.set(0, CITY_Y + 45, -230);
  scene.add(cityGlow);

  const flat = (color, o) => new T.MeshStandardMaterial(Object.assign({ color, roughness: 1, flatShading: true, side: T.DoubleSide }, o));
  const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), P = new T.Vector3(), S = new T.Vector3(), C = new T.Color();

  // ---- The plateau and its cliff face, both cut along edgeZ(x)
  {
    const XS = []; for (let x = -480; x <= 480; x += 5) XS.push(x);
    const ROWS = 14, tp = [], ti = [], fp = [], fc = [], fi = [];
    XS.forEach((x, ci) => {
      const e = edgeZ(x);
      tp.push(x, 0, e, x, 0, 340);
      if (ci < XS.length - 1) { const a = ci * 2; ti.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      for (let r = 0; r <= ROWS; r++) {
        const f = r / ROWS, rim = r === 0;
        fp.push(x + (rim ? 0 : rr(-1.6, 1.6)), CITY_Y * f + (rim || r === ROWS ? 0 : rr(-2.5, 2.5)), e - lean(f) + (rim ? 0 : rr(-3.4, 2.2)));
        // alternating rock strata, slightly warmer and lighter lower down where the city lights it
        C.setHSL(0.6 - f * 0.05, 0.16, (Math.floor(r / 2) % 2 ? 0.115 : 0.078) + rr(-0.012, 0.012));
        fc.push(C.r, C.g, C.b);
        if (ci < XS.length - 1 && r < ROWS) { const a = ci * (ROWS + 1) + r, b = a + 1, c = a + ROWS + 1, d = c + 1; fi.push(a, c, b, b, c, d); }
      }
    });
    const top = new T.BufferGeometry();
    top.setAttribute('position', new T.Float32BufferAttribute(tp, 3)); top.setIndex(ti); top.computeVertexNormals();
    const wall = new T.BufferGeometry();
    wall.setAttribute('position', new T.Float32BufferAttribute(fp, 3));
    wall.setAttribute('color', new T.Float32BufferAttribute(fc, 3));
    wall.setIndex(fi); wall.computeVertexNormals();
    const floor = new T.Mesh(new T.PlaneGeometry(4200, 3000), flat(0x060910));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, CITY_Y, -1200);
    scene.add(new T.Mesh(top, flat(0x0b1a16)), new T.Mesh(wall, flat(0xffffff, { vertexColors: true })), floor);
  }

  // ---- Boulders along the rim, crags on the face, scree at the foot
  {
    const n = small ? 150 : 280;
    const rocks = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), flat(0x1a2130), n);
    for (let i = 0; i < n; i++) {
      let x = rr(-420, 420);
      const kind = i % 4;
      if (kind === 0) {            // rim
        if (Math.abs(x) < 13) x += Math.sign(x || 1) * 16;
        P.set(x, rr(-4, 0.4), edgeZ(x) + rr(-2, 1.5)); S.setScalar(rr(1.8, 6));
      } else if (kind === 3) {     // scree
        P.set(x, CITY_Y + rr(0, 5), edgeZ(x) - lean(1) - rr(2, 30)); S.set(rr(4, 13), rr(3, 9), rr(4, 13));
      } else {                     // crags
        const f = rr(0.08, 0.95);
        P.set(x, CITY_Y * f, edgeZ(x) - lean(f) - rr(0, 3)); S.set(rr(5, 15), rr(6, 20), rr(3, 8));
      }
      Q.setFromEuler(E.set(rnd() * 6, rnd() * 6, rnd() * 6));
      rocks.setMatrixAt(i, M.compose(P, Q, S));
    }
    scene.add(rocks);
  }

  // ---- Waterfall off the main wall, with mist where it lands
  const fall = (() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 256;
    const g = c.getContext('2d');
    for (let i = 0; i < 90; i++) {
      g.fillStyle = 'rgba(255,255,255,' + rr(0.08, 0.5).toFixed(2) + ')';
      g.fillRect(rr(0, 62), rr(0, 256), rr(1, 3), rr(20, 90));
    }
    const tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(1, 3);
    const x = -52, e = edgeZ(x), w = 5;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute([x - w, 0.4, e - 0.6, x + w, 0.4, e - 0.6, x - w * 1.5, CITY_Y, e - lean(1) - 6, x + w * 1.5, CITY_Y, e - lean(1) - 6], 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
    geo.setIndex([0, 2, 1, 1, 2, 3]);
    scene.add(new T.Mesh(geo, new T.MeshBasicMaterial({ map: tex, color: 0xbfe0ff, transparent: true, opacity: 0.8, depthWrite: false, side: T.DoubleSide })));
    const spray = puff(0xbcd8f5, 0.28, false);
    spray.position.set(x, CITY_Y + 12, e - lean(1) - 10); spray.scale.set(90, 46, 1);
    scene.add(spray);
    return tex;
  })();

  // ---- Mist drifting below the rim, which is what makes the drop read as deep
  const mist = [];
  for (let i = 0; i < (small ? 7 : 13); i++) {
    const m = puff(0x8fa9cc, rr(0.05, 0.11), false);
    m.position.set(rr(-380, 380), rr(CITY_Y * 0.8, CITY_Y * 0.38), rr(-60, -190));
    m.scale.set(rr(260, 460), rr(60, 120), 1);
    m.userData.v = rr(1.5, 4) * (rnd() < 0.5 ? -1 : 1);
    mist.push(m); scene.add(m);
  }

  // ---- Forest: instanced low-poly pines on the plateau and both headlands
  {
    const n = small ? 340 : 760;
    const trunk = new T.CylinderGeometry(0.22, 0.34, 2.4, 5); trunk.translate(0, 1.2, 0);
    const tiers = [[2.2, 4.2, 4.1], [1.7, 3.6, 6.2], [1.1, 3.0, 8.1]].map(([r, h, y]) => { const g = new T.ConeGeometry(r, h, 7); g.translate(0, y, 0); return g; });
    const leaf = flat(0xffffff, { side: T.FrontSide });
    const meshes = [new T.InstancedMesh(trunk, flat(0x241a13, { side: T.FrontSide }), n)].concat(tiers.map(g => new T.InstancedMesh(g, leaf, n)));
    const plant = (i, x, z, s) => {
      P.set(x, 0, z); Q.setFromEuler(E.set(0, rnd() * 6.3, 0)); S.set(s, s * rr(0.9, 1.35), s);
      M.compose(P, Q, S);
      C.setHSL(rr(0.40, 0.47), rr(0.35, 0.5), rr(0.07, 0.13));
      meshes.forEach((m, k) => { m.setMatrixAt(i, M); if (k) m.setColorAt(i, C); });
    };
    plant(0, 6.5, -6, 1.1);     // a lone pine out on the point
    let i = 1, guard = 0;
    while (i < n && guard++ < n * 30) {
      const x = rr(-330, 330), z = rr(-92, 220);
      if (z < edgeZ(x) + 5) continue;
      if (Math.abs(x - pathX(z)) < 4.6) continue;
      if (z < 20 && Math.abs(x) < 18) continue;
      plant(i++, x, z, rr(0.8, 1.9));
    }
    meshes.forEach(m => { m.count = i; scene.add(m); });
  }

  // ---- City: dark towers, window lights, street lamps and moving traffic
  const cars = [];
  {
    const box = new T.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
    const STEP = 15, COLS = 30, ROWS = 48, max = (COLS * 2 + 1) * ROWS;
    const city = new T.InstancedMesh(box, flat(0xffffff, { roughness: 0.85, side: T.FrontSide }), max);
    const wp = [], wc = [], warm = [0xffd9a0, 0xffc47a, 0xfff1d6, 0xffe2b8, 0x9fd8ff, 0x38bdf8];
    let n = 0;
    for (let gx = -COLS; gx <= COLS; gx++) for (let gz = 0; gz < ROWS; gz++) {
      if (rnd() < (small ? 0.45 : 0.2)) continue;
      const x = gx * STEP + rr(-2, 2), z = CITY_Z - gz * STEP + rr(-2, 2);
      const d = Math.hypot(x / 190, (z + 420) / 180);
      const h = 5 + rnd() * 13 + Math.max(0, 1 - d) * rr(14, 60);
      const w = rr(6, 10.5), dp = rr(6, 10.5);
      P.set(x, CITY_Y, z); Q.identity(); S.set(w, h, dp);
      city.setMatrixAt(n, M.compose(P, Q, S));
      city.setColorAt(n, C.setHSL(0.61, 0.3, rr(0.035, 0.08)));
      n++;
      const count = Math.floor(h * w * (small ? 0.07 : 0.15)) + 3;
      for (let k = 0; k < count; k++) {
        const f = rnd();
        let px, pz, py = CITY_Y + 1.2 + Math.floor(rr(0, (h - 1.5) / 1.6)) * 1.6;
        if (f < 0.55) { px = x + Math.round(rr(-w / 2 + 0.8, w / 2 - 0.8) / 1.2) * 1.2; pz = z + dp / 2 + 0.25; }
        else if (f < 0.82) { px = x + (rnd() < 0.5 ? -1 : 1) * (w / 2 + 0.25); pz = z + Math.round(rr(-dp / 2 + 0.8, dp / 2 - 0.8) / 1.2) * 1.2; }
        else { px = x + rr(-w / 3, w / 3); pz = z + rr(-dp / 3, dp / 3); py = CITY_Y + h + 0.3; }
        wp.push(px, py, pz);
        C.setHex(warm[Math.floor(rnd() * rnd() * warm.length)]).multiplyScalar(rr(0.7, 1));
        wc.push(C.r, C.g, C.b);
      }
    }
    city.count = n;
    scene.add(city);
    lights(wp, wc, 3.3);
    const haze = puff(0xffb070, 0.24, true);
    haze.position.set(0, CITY_Y + 40, -440); haze.scale.set(1400, 380, 1);
    scene.add(haze);

    // street lamps on the avenues between blocks
    const lp = [], lc = [];
    C.setHex(0xff9d4d);
    for (let gx = -COLS; gx <= COLS; gx += 2) for (let z = CITY_Z + 8; z > CITY_Z - ROWS * STEP; z -= 9) { lp.push((gx + 0.5) * STEP, CITY_Y + 1, z); lc.push(C.r, C.g, C.b); }
    for (let gz = 0; gz < ROWS; gz += 3) for (let x = -COLS * STEP; x < COLS * STEP; x += 9) { lp.push(x, CITY_Y + 1, CITY_Z - (gz + 0.5) * STEP); lc.push(C.r, C.g, C.b); }
    lights(lp, lc, 3.4);

    // traffic
    const cn = small ? 70 : 170, cp = new Float32Array(cn * 3), cc = [];
    for (let i = 0; i < cn; i++) {
      const alongZ = rnd() < 0.6, dir = rnd() < 0.5 ? -1 : 1;
      cars.push({ alongZ, dir, speed: rr(8, 20),
        lane: alongZ ? (Math.floor(rr(-COLS / 2, COLS / 2)) * 2 + 0.5) * STEP + dir * 1.2 : CITY_Z - (Math.floor(rr(0, ROWS / 3)) * 3 + 0.5) * STEP + dir * 1.2,
        t: rnd() });
      C.setHex(dir > 0 ? 0xff4a4a : 0xf4f7ff); cc.push(C.r, C.g, C.b);
    }
    cars.points = lights(cp, cc, 4);
    cars.span = { x: COLS * STEP * 2, z: ROWS * STEP };
    cars.place = time => {
      const a = cars.points.geometry.attributes.position;
      cars.forEach((c, i) => {
        const u = (((c.t + time * c.speed / 600 * c.dir) % 1) + 1) % 1;
        if (c.alongZ) a.setXYZ(i, c.lane, CITY_Y + 0.8, CITY_Z + 4 - u * cars.span.z);
        else a.setXYZ(i, -cars.span.x / 2 + u * cars.span.x, CITY_Y + 0.8, c.lane);
      });
      a.needsUpdate = true;
    };
    cars.place(0);
  }

  // ---- Fireflies along the forest path
  const flies = [];
  {
    const n = small ? 40 : 80, fp = new Float32Array(n * 3), fc = [];
    C.setHex(0xc9ff9c);
    for (let i = 0; i < n; i++) {
      const z = rr(6, 110);
      flies.push({ x: pathX(z) + rr(-9, 9), y: rr(0.8, 5), z, ph: rnd() * 6.3, sp: rr(0.3, 0.9) });
      fc.push(C.r, C.g, C.b);
    }
    flies.points = lights(fp, fc, 0.55);
    flies.place = time => {
      const a = flies.points.geometry.attributes.position;
      flies.forEach((f, i) => a.setXYZ(i, f.x + Math.sin(time * f.sp + f.ph) * 1.4, f.y + Math.sin(time * f.sp * 1.7 + f.ph) * 0.6, f.z + Math.cos(time * f.sp + f.ph) * 1.4));
      a.needsUpdate = true;
    };
    flies.place(0);
  }

  // ---- Camera routes. The home page walks the whole journey; other pages hold one view that drifts with scroll.
  const VIEWS = {
    journey: [
      { p: 0,    pos: [0, 3.2, 86],     look: [0, 3.8, 20] },      // deep in the forest
      { p: 0.25, pos: [0, 3.2, 46],     look: [0, 3.2, -20] },     // along the path
      { p: 0.46, pos: [0, 3.4, -9],     look: [0, -14, -230] },    // out onto the point, city ahead
      { p: 0.6,  pos: [0, 6, -33],      look: [0, -112, -78] },    // past the tip, looking down the drop
      { p: 0.78, pos: [125, 34, -235],  look: [-42, -52, 0] },     // off the edge, turned back to the cliff
      { p: 1,    pos: [24, -78, -300],  look: [0, -114, -520] }    // gliding down over the city
    ],
    forest: [ { p: 0, pos: [0, 3.2, 64],      look: [0, 3.8, 0] },      { p: 1, pos: [0, 3.3, 30],      look: [0, 3, -40] } ],
    streets: [{ p: 0, pos: [46, -66, -196],   look: [0, -118, -430] },  { p: 1, pos: [18, -94, -300],   look: [0, -118, -480] } ],
    skyline: [{ p: 0, pos: [-175, -52, -235], look: [40, -98, -440] },  { p: 1, pos: [-125, -80, -325], look: [60, -106, -470] } ],
    cliff:   [{ p: 0, pos: [125, 34, -235],   look: [-42, -52, 0] },    { p: 1, pos: [96, 6, -196],     look: [-44, -62, 0] } ]
  };
  const view = document.body.dataset.view || 'journey';
  const keys = VIEWS[view] || VIEWS.journey;
  const places = view === 'journey'
    ? [[0.14, 'In the forest'], [0.38, 'On the path'], [0.55, 'At the cliff edge'], [0.68, 'Looking down at the city'], [0.89, 'Off the edge'], [2, 'Over the city']]
    : [[2, { forest: 'In the forest', streets: 'Over the streets', skyline: 'Facing the skyline', cliff: 'Below the cliff' }[view] || 'In the world']];

  // ---- Small heads-up label with the Explore button
  let hud = document.querySelector('.hud');
  if (!hud) {
    hud = document.createElement('div'); hud.className = 'hud';
    hud.innerHTML = '<i></i><span id="place"></span>';
    document.body.appendChild(hud);
  }
  hud.removeAttribute('aria-hidden');
  const placeEl = hud.querySelector('#place');
  const exploreBtn = document.createElement('button');
  exploreBtn.type = 'button'; exploreBtn.className = 'hud-btn'; exploreBtn.textContent = 'Explore freely';
  hud.appendChild(exploreBtn);

  const ui = document.createElement('div');
  ui.className = 'explore-ui';
  ui.innerHTML =
    '<div class="x-top"><span class="x-title">Free look</span><button type="button" class="x-exit">Exit ✕</button></div>' +
    '<div class="x-jump"><span>Jump to</span><button type="button" data-j="forest">Forest</button><button type="button" data-j="edge">Cliff edge</button><button type="button" data-j="city">City</button></div>' +
    '<div class="x-move"><button type="button" data-m="1">▲ Fly forward</button><button type="button" data-m="-1">▼ Back</button></div>' +
    '<p class="x-hint">Drag to look around · W A S D or arrow keys to fly · Q / E to go down / up · Shift to go faster · Esc to exit</p>';
  document.body.appendChild(ui);

  const ease = t => t * t * (3 - 2 * t);
  const tPos = new T.Vector3(), tLook = new T.Vector3(), cPos = new T.Vector3(), cLook = new T.Vector3(), dir = new T.Vector3();
  const avoid = Array.from(document.querySelectorAll('.facts, .cue, .controls, .tally, .dpad'));
  let mx = 0, my = 0, started = false;

  const aim = () => {
    const max = root.scrollHeight - innerHeight;
    const p = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
    let i = 0; while (i < keys.length - 2 && p > keys[i + 1].p) i++;
    const a = keys[i], b = keys[i + 1], t = ease(Math.min(1, Math.max(0, (p - a.p) / (b.p - a.p))));
    tPos.set(a.pos[0] + (b.pos[0] - a.pos[0]) * t, a.pos[1] + (b.pos[1] - a.pos[1]) * t, a.pos[2] + (b.pos[2] - a.pos[2]) * t);
    tLook.set(a.look[0] + (b.look[0] - a.look[0]) * t, a.look[1] + (b.look[1] - a.look[1]) * t, a.look[2] + (b.look[2] - a.look[2]) * t);
    const inForest = Math.min(1, Math.max(0, (tPos.z - 8) / 22));
    tPos.x += pathX(tPos.z) * inForest;
    tLook.x += pathX(tPos.z - 25) * inForest + mx * 7;
    tLook.y -= my * 4;
    const label = places.find(q => p < q[0])[1];
    if (placeEl.textContent !== label) placeEl.textContent = label;
    hud.classList.toggle('lift', p > 0.965);   // keep clear of the footer at the very end
    // step aside while the pill would sit on top of the hero facts or the scroll hint
    const hr = hud.getBoundingClientRect();
    hud.classList.toggle('tuck', avoid.some(el => { const r = el.getBoundingClientRect(); return r.left < hr.right && r.right > hr.left && r.top < hr.bottom + 8 && r.bottom > hr.top - 8; }));
  };

  // ---- Free look: the visitor takes the camera
  let exploring = false, yaw = 0, pitch = 0, dragging = false, px = 0, py = 0, hold = 0;
  const held = new Set();
  const ground = (x, z) => (z > edgeZ(x) - 2 ? 0 : CITY_Y);
  const setDir = () => dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  const enter = () => {
    exploring = true;
    dir.copy(cLook).sub(cPos).normalize();
    yaw = Math.atan2(dir.x, -dir.z); pitch = Math.asin(Math.max(-1, Math.min(1, dir.y)));
    document.body.classList.add('exploring');
    placeEl.textContent = 'Free look';
  };
  const leave = () => {
    exploring = false; dragging = false; hold = 0; held.clear();
    document.body.classList.remove('exploring');
  };
  const jumps = { forest: [0, 3.2, 60, 0, 0], edge: [0, 4.2, -25, 0, -0.22], city: [0, -52, -230, 0, -0.32] };
  exploreBtn.addEventListener('click', enter);
  ui.querySelector('.x-exit').addEventListener('click', leave);
  ui.querySelectorAll('[data-j]').forEach(b => b.addEventListener('click', () => {
    const j = jumps[b.dataset.j]; cPos.set(j[0], j[1], j[2]); yaw = j[3]; pitch = j[4];
  }));
  ui.querySelectorAll('[data-m]').forEach(b => {
    const on = e => { e.preventDefault(); hold = +b.dataset.m; }, off = () => { hold = 0; };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off);
    b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
  });
  canvas.addEventListener('pointerdown', e => {
    if (!exploring) return;
    dragging = true; px = e.clientX; py = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
  });
  canvas.addEventListener('pointermove', e => {
    if (!exploring || !dragging) return;
    yaw -= (e.clientX - px) * 0.0042; pitch = Math.max(-1.45, Math.min(1.45, pitch + (e.clientY - py) * 0.0042));
    px = e.clientX; py = e.clientY;
  });
  const drop = () => { dragging = false; };
  canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('wheel', e => {
    if (!exploring) return;
    e.preventDefault(); setDir(); cPos.addScaledVector(dir, -e.deltaY * 0.12);
  }, { passive: false });
  const MOVE = ['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'shift'];
  addEventListener('keydown', e => {
    if (!exploring) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') { leave(); return; }
    if (MOVE.includes(k)) { held.add(k); if (k !== 'shift') e.preventDefault(); }
  });
  addEventListener('keyup', e => held.delete(e.key.toLowerCase()));
  addEventListener('blur', () => held.clear());
  const fly = dt => {
    setDir();
    const sp = 36 * (held.has('shift') ? 3 : 1) * dt;
    const f = (held.has('w') || held.has('arrowup') ? 1 : 0) - (held.has('s') || held.has('arrowdown') ? 1 : 0) + hold;
    const r = (held.has('d') || held.has('arrowright') ? 1 : 0) - (held.has('a') || held.has('arrowleft') ? 1 : 0);
    const u = (held.has('e') || held.has(' ') ? 1 : 0) - (held.has('q') ? 1 : 0);
    cPos.addScaledVector(dir, f * sp);
    cPos.x += Math.cos(yaw) * r * sp; cPos.z += Math.sin(yaw) * r * sp; cPos.y += u * sp;
    cPos.x = Math.max(-440, Math.min(440, cPos.x)); cPos.z = Math.max(-860, Math.min(300, cPos.z));
    cPos.y = Math.max(ground(cPos.x, cPos.z) + 2.4, Math.min(280, cPos.y));
    cLook.copy(cPos).addScaledVector(dir, 10);
  };

  const draw = () => {
    camera.position.copy(cPos); camera.lookAt(cLook);
    heaven.position.copy(cPos);
    renderer.render(scene, camera);
    if (!started) { started = true; canvas.classList.add('ready'); }
  };
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.fov = camera.aspect < 0.8 ? 70 : 55;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize(); aim(); cPos.copy(tPos); cLook.copy(tLook);
  addEventListener('pointermove', e => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, { passive: true });

  const clock = new T.Clock();
  let last = 0;
  const tick = () => {
    const time = clock.getElapsedTime(), dt = Math.min(0.1, time - last); last = time;
    if (exploring) fly(dt);
    else {
      aim();
      // reduced motion: follow the scroll position directly, with no easing or idle sway
      const k = calm ? 1 : 1 - Math.exp(-dt * 4.2);
      cPos.lerp(tPos, k); cLook.lerp(tLook, k);
      if (!calm) cPos.y += Math.sin(time * 0.8) * 0.004;
    }
    if (!calm) {
      cars.place(time); flies.place(time);
      fall.offset.y = (time * 0.55) % 1;
      mist.forEach(m => { m.position.x += m.userData.v * dt; if (m.position.x > 420) m.position.x = -420; if (m.position.x < -420) m.position.x = 420; });
    }
    draw();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();
