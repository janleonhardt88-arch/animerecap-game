'use strict';
/* Fusehold module: fx — anime-fantasy visual effects, start backdrop, and map ambience. */
(function (F) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const TAU = Math.PI * 2;
  const mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let isReduced = !!(mqReduce && mqReduce.matches);
  if (mqReduce && mqReduce.addEventListener) {
    mqReduce.addEventListener('change', e => { isReduced = !!e.matches; });
  }

  /* ---------- Tap tracking for localized bursts ---------- */
  let lastTap = null;
  document.addEventListener('pointerdown', e => {
    lastTap = { x: e.clientX, y: e.clientY, t: performance.now() };
  }, { passive: true });

  function appRect() {
    const app = document.getElementById('app');
    if (app) return app.getBoundingClientRect();
    return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  }

  function tapPoint(fallbackYFrac) {
    const now = performance.now();
    if (lastTap && now - lastTap.t < 1200) return { x: lastTap.x, y: lastTap.y };
    const r = appRect();
    return { x: r.left + r.width * 0.5, y: r.top + r.height * (fallbackYFrac || 0.5) };
  }

  function goldPoint() {
    const el = document.getElementById('hGold');
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return { x: r.left + r.width * 0.5, y: r.bottom + 14 };
    }
    const a = appRect();
    return { x: a.left + a.width * 0.15, y: a.top + 48 };
  }

  function resizeCanvas(cv) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    return { w, h, dpr };
  }

  /* ---------- Single Fixed FX Overlay Canvas ---------- */
  const fxCv = document.createElement('canvas');
  fxCv.id = 'fxOverlayCv';
  fxCv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(fxCv);
  const fxc = fxCv.getContext('2d');

  const particles = [];
  const rings = [];
  const flashes = [];
  const vignettes = [];
  const floaters = [];
  const banners = [];
  const shake = { mag: 0, life: 0, maxLife: 0 };
  const MAX_PARTICLES = 140;

  let fxRaf = 0;
  let fxLast = 0;

  function addParticle(p) {
    if (particles.length >= MAX_PARTICLES) particles.shift();
    particles.push(p);
  }

  function kickFx() {
    if (fxRaf) return;
    fxLast = performance.now();
    fxRaf = requestAnimationFrame(stepFx);
  }

  function burst(x, y, count, opts) {
    opts = opts || {};
    const n = isReduced ? Math.max(4, Math.round(count * 0.35)) : count;
    const colors = opts.colors || ['#fff5cc', '#f6c957', '#f4a83b', '#cbb8ff'];
    const speedMin = opts.speedMin || 55;
    const speedMax = opts.speedMax || 210;
    const gravity = opts.gravity !== undefined ? opts.gravity : 180;
    const shape = opts.shape || 'diamond';
    for (let i = 0; i < n; i++) {
      const ang = (opts.angle !== undefined ? opts.angle + (Math.random() - 0.5) * (opts.spread || TAU) : Math.random() * TAU);
      const sp = speedMin + Math.random() * (speedMax - speedMin);
      const life = (opts.lifeMin || 0.45) + Math.random() * ((opts.lifeMax || 0.95) - (opts.lifeMin || 0.45));
      addParticle({
        x: x + (Math.random() - 0.5) * (opts.jitter || 14),
        y: y + (Math.random() - 0.5) * (opts.jitter || 14),
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp + (opts.vyBias || -40),
        size: (opts.sizeMin || 2.5) + Math.random() * ((opts.sizeMax || 6) - (opts.sizeMin || 2.5)),
        color: colors[i % colors.length],
        life, maxLife: life,
        gravity,
        drag: opts.drag || 0.94,
        shape: i % 3 === 0 ? 'spark' : shape
      });
    }
    kickFx();
  }

  function addRing(x, y, maxR, color, life) {
    rings.push({ x, y, r: 10, maxR, color, width: 3, life: life || 0.48, maxLife: life || 0.48 });
    kickFx();
  }

  function addFlash(color, alpha, life) {
    flashes.push({ color, alpha: isReduced ? alpha * 0.45 : alpha, life: life || 0.28, maxLife: life || 0.28 });
    kickFx();
  }

  function addVignette(color, alpha, life) {
    vignettes.push({ color, alpha, life: life || 1.1, maxLife: life || 1.1 });
    kickFx();
  }

  function addFloater(x, y, text, color) {
    floaters.push({
      x, y,
      vy: isReduced ? -22 : -46,
      text,
      color: color || '#ffe69a',
      life: 1.25, maxLife: 1.25
    });
    kickFx();
  }

  function addBanner(eyebrow, title, sub) {
    banners.push({ eyebrow, title, sub: sub || '', life: 2.3, maxLife: 2.3 });
    kickFx();
  }

  function addShake(mag, life) {
    if (isReduced) return;
    shake.mag = Math.max(shake.mag, mag);
    shake.life = Math.max(shake.life, life);
    shake.maxLife = Math.max(shake.maxLife, life);
    kickFx();
  }

  function stepFx(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - fxLast) / 1000));
    fxLast = now;

    const { w, h, dpr } = resizeCanvas(fxCv);
    fxc.setTransform(dpr, 0, 0, dpr, 0, 0);
    fxc.clearRect(0, 0, w, h);

    // 1. Screen shake on #app
    const app = document.getElementById('app');
    if (shake.life > 0) {
      shake.life -= dt;
      if (shake.life <= 0) {
        shake.life = 0; shake.mag = 0;
        if (app) app.style.transform = '';
      } else if (app) {
        const k = shake.life / Math.max(0.01, shake.maxLife);
        const m = shake.mag * k;
        const ox = (Math.random() * 2 - 1) * m;
        const oy = (Math.random() * 2 - 1) * m * 0.7;
        app.style.transform = 'translate3d(' + ox.toFixed(1) + 'px,' + oy.toFixed(1) + 'px,0)';
      }
    }

    // 2. Vignettes (siege win/loss pulses)
    for (let i = vignettes.length - 1; i >= 0; i--) {
      const v = vignettes[i];
      v.life -= dt;
      if (v.life <= 0) { vignettes.splice(i, 1); continue; }
      const p = 1 - v.life / v.maxLife;
      const env = p < 0.16 ? p / 0.16 : Math.pow(1 - (p - 0.16) / 0.84, 1.35);
      const a = v.alpha * Math.max(0, Math.min(1, env));
      const g = fxc.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.24, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, v.color.replace('ALPHA', a.toFixed(3)));
      fxc.fillStyle = g;
      fxc.fillRect(0, 0, w, h);
    }

    // 3. Flashes (fusion burst flash)
    for (let i = flashes.length - 1; i >= 0; i--) {
      const fl = flashes[i];
      fl.life -= dt;
      if (fl.life <= 0) { flashes.splice(i, 1); continue; }
      const k = fl.life / fl.maxLife;
      const a = fl.alpha * k * k;
      fxc.fillStyle = fl.color.replace('ALPHA', a.toFixed(3));
      fxc.fillRect(0, 0, w, h);
    }

    // 4. Expanding rings
    for (let i = rings.length - 1; i >= 0; i--) {
      const rg = rings[i];
      rg.life -= dt;
      if (rg.life <= 0) { rings.splice(i, 1); continue; }
      const p = 1 - rg.life / rg.maxLife;
      const ease = 1 - Math.pow(1 - p, 3);
      const r = 10 + (rg.maxR - 10) * ease;
      fxc.save();
      fxc.globalAlpha = (1 - p) * 0.85;
      fxc.strokeStyle = rg.color;
      fxc.lineWidth = Math.max(1, rg.width * (1 - p * 0.65));
      fxc.beginPath();
      fxc.arc(rg.x, rg.y, r, 0, TAU);
      fxc.stroke();
      fxc.restore();
    }

    // 5. Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { particles.splice(i, 1); continue; }
      const damp = Math.pow(pt.drag, dt * 60);
      pt.vx *= damp;
      pt.vy = pt.vy * damp + pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      const k = pt.life / pt.maxLife;
      const s = pt.size * (0.4 + 0.6 * k);
      fxc.save();
      fxc.globalAlpha = Math.min(1, k * 1.35);
      fxc.fillStyle = pt.color;
      fxc.translate(pt.x, pt.y);
      if (pt.shape === 'diamond') {
        fxc.beginPath();
        fxc.moveTo(0, -s);
        fxc.lineTo(s * 0.72, 0);
        fxc.lineTo(0, s);
        fxc.lineTo(-s * 0.72, 0);
        fxc.closePath();
        fxc.fill();
      } else if (pt.shape === 'spark') {
        const ang = Math.atan2(pt.vy, pt.vx);
        fxc.rotate(ang);
        fxc.beginPath();
        fxc.ellipse(0, 0, s * 1.7, s * 0.45, 0, 0, TAU);
        fxc.fill();
      } else {
        fxc.beginPath();
        fxc.arc(0, 0, s * 0.7, 0, TAU);
        fxc.fill();
      }
      fxc.restore();
    }

    // 6. Floating +gold / reward text
    for (let i = floaters.length - 1; i >= 0; i--) {
      const fl = floaters[i];
      fl.life -= dt;
      if (fl.life <= 0) { floaters.splice(i, 1); continue; }
      const p = 1 - fl.life / fl.maxLife;
      fl.y += fl.vy * dt;
      fl.vy *= Math.pow(0.95, dt * 60);
      const pop = p < 0.14 ? 0.7 + (p / 0.14) * 0.42 : p < 0.28 ? 1.12 - ((p - 0.14) / 0.14) * 0.12 : 1;
      const alpha = p > 0.65 ? Math.max(0, 1 - (p - 0.65) / 0.35) : 1;
      fxc.save();
      fxc.globalAlpha = alpha;
      fxc.translate(fl.x, fl.y);
      fxc.scale(pop, pop);
      fxc.font = '700 18px "Chakra Petch", "Trebuchet MS", sans-serif';
      fxc.textAlign = 'center';
      fxc.textBaseline = 'middle';
      fxc.lineWidth = 4;
      fxc.strokeStyle = 'rgba(11, 15, 31, 0.9)';
      fxc.strokeText(fl.text, 0, 0);
      fxc.fillStyle = fl.color;
      fxc.fillText(fl.text, 0, 0);
      fxc.restore();
    }

    // 7. Banner sweep (hold growth)
    for (let i = banners.length - 1; i >= 0; i--) {
      const b = banners[i];
      b.life -= dt;
      if (b.life <= 0) { banners.splice(i, 1); continue; }
      const p = 1 - b.life / b.maxLife;
      let enter = 1, slide = 0, alpha = 1;
      if (p < 0.16) {
        const k = p / 0.16;
        enter = 1 - Math.pow(1 - k, 3);
        slide = isReduced ? 0 : (1 - enter) * -60;
        alpha = enter;
      } else if (p > 0.78) {
        const k = (p - 0.78) / 0.22;
        alpha = 1 - k;
        slide = isReduced ? 0 : k * 45;
      }
      const ar = appRect();
      const cx = ar.left + ar.width * 0.5;
      const bw = Math.min(ar.width - 20, 420);
      const bh = 74;
      const cy = ar.top + Math.min(180, ar.height * 0.24);

      fxc.save();
      fxc.globalAlpha = Math.max(0, Math.min(1, alpha));
      fxc.translate(cx + slide, cy);

      // Ribbon backdrop
      const bg = fxc.createLinearGradient(-bw * 0.5, 0, bw * 0.5, 0);
      bg.addColorStop(0, 'rgba(15, 22, 46, 0)');
      bg.addColorStop(0.14, 'rgba(18, 25, 52, 0.94)');
      bg.addColorStop(0.5, 'rgba(34, 42, 82, 0.97)');
      bg.addColorStop(0.86, 'rgba(18, 25, 52, 0.94)');
      bg.addColorStop(1, 'rgba(15, 22, 46, 0)');
      fxc.fillStyle = bg;
      fxc.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);

      // Gilded top & bottom filigree lines
      const lg = fxc.createLinearGradient(-bw * 0.5, 0, bw * 0.5, 0);
      lg.addColorStop(0, 'rgba(246, 201, 87, 0)');
      lg.addColorStop(0.22, 'rgba(246, 201, 87, 0.85)');
      lg.addColorStop(0.5, 'rgba(255, 240, 190, 1)');
      lg.addColorStop(0.78, 'rgba(246, 201, 87, 0.85)');
      lg.addColorStop(1, 'rgba(246, 201, 87, 0)');
      fxc.fillStyle = lg;
      fxc.fillRect(-bw * 0.5, -bh * 0.5, bw, 2);
      fxc.fillRect(-bw * 0.5, bh * 0.5 - 2, bw, 2);

      // Subtle traveling light glint across banner
      if (!isReduced && p > 0.12 && p < 0.7) {
        const sp = ((p - 0.12) / 0.58) * bw - bw * 0.5;
        const sg = fxc.createLinearGradient(sp - 40, 0, sp + 40, 0);
        sg.addColorStop(0, 'rgba(255, 244, 200, 0)');
        sg.addColorStop(0.5, 'rgba(255, 244, 200, 0.22)');
        sg.addColorStop(1, 'rgba(255, 244, 200, 0)');
        fxc.fillStyle = sg;
        fxc.fillRect(-bw * 0.5, -bh * 0.5 + 2, bw, bh - 4);
      }

      // Text
      fxc.textAlign = 'center';
      fxc.textBaseline = 'middle';
      fxc.font = '700 10.5px "Chakra Petch", "Trebuchet MS", sans-serif';
      fxc.fillStyle = '#cbb8ff';
      fxc.fillText(b.eyebrow, 0, -18);

      fxc.font = '700 24px "Chakra Petch", "Trebuchet MS", sans-serif';
      fxc.fillStyle = '#ffe69a';
      fxc.fillText(b.title, 0, 3);

      if (b.sub) {
        fxc.font = '600 11px Sora, system-ui, sans-serif';
        fxc.fillStyle = '#c9d4ee';
        fxc.fillText(b.sub, 0, 22);
      }
      fxc.restore();
    }

    const active = particles.length || rings.length || flashes.length || vignettes.length || floaters.length || banners.length || shake.life > 0;
    if (active) {
      fxRaf = requestAnimationFrame(stepFx);
    } else {
      fxc.clearRect(0, 0, w, h);
      fxRaf = 0;
    }
  }

  /* ---------- Game Event Hooks ---------- */
  F.on('fuse', d => {
    if (d && d.auto) return;   // automatic fusion stays silent
    const pt = tapPoint(0.45);
    burst(pt.x, pt.y, 34, {
      colors: ['#fff6cc', '#f6c957', '#ffcb47', '#cbb8ff'],
      speedMin: 70, speedMax: 245, gravity: 140, sizeMin: 3, sizeMax: 7, lifeMin: 0.45, lifeMax: 0.95
    });
    addRing(pt.x, pt.y, isReduced ? 70 : 120, '#ffe69a', 0.46);
    addFlash('rgba(255, 226, 138, ALPHA)', 0.22, 0.3);
    if (d && d.made > 0) {
      addFloater(pt.x, pt.y - 14, '+' + F.fmt(d.made) + ' Fused', '#ffe69a');
    }
  });

  F.on('sold', d => {
    if (!d || !(d.gold > 0)) return;
    const pt = tapPoint(0.55);
    addFloater(pt.x, pt.y - 12, '+' + F.fmt(d.gold) + 'g', '#ffe69a');
    burst(pt.x, pt.y, 12, {
      colors: ['#fff4c4', '#f6c957', '#e0a02c'],
      speedMin: 40, speedMax: 120, gravity: 190, sizeMin: 2.2, sizeMax: 4.5, lifeMin: 0.35, lifeMax: 0.7
    });
  });

  F.on('questClaim', q => {
    if (!q || !(q.gold > 0)) return;
    const pt = goldPoint();
    addFloater(pt.x + 28, pt.y + 24, '+' + F.fmt(q.gold) + 'g', '#ffe69a');
    burst(pt.x + 24, pt.y + 18, 16, {
      colors: ['#fff5cc', '#f6c957', '#67d887'],
      speedMin: 45, speedMax: 140, gravity: 150, sizeMin: 2.5, sizeMax: 5, lifeMin: 0.4, lifeMax: 0.8
    });
  });

  F.on('grow', d => {
    const rankName = d && F.RANKS && F.RANKS[d.rank] ? F.RANKS[d.rank].toUpperCase() : 'ASCENDED';
    const sub = d && d.ren ? '+' + d.ren + ' Renown  ·  +10% Troop Power' : 'Your hold grows stronger';
    addBanner('HOLD ASCENDED', rankName, sub);
    const r = appRect();
    const by = r.top + Math.min(180, r.height * 0.24);
    const spread = Math.min(r.width * 0.34, 150);
    const opts = {
      colors: ['#fff6cc', '#f6c957', '#b197fc', '#8ad2ff'],
      speedMin: 80, speedMax: 230, gravity: 130, sizeMin: 3, sizeMax: 6, lifeMin: 0.65, lifeMax: 1.3, jitter: 18
    };
    burst(r.left + r.width * 0.5 - spread, by, 20, opts);
    burst(r.left + r.width * 0.5 + spread, by, 20, opts);
    addVignette('rgba(246, 201, 87, ALPHA)', 0.24, 1.2);
  });

  F.on('siege', d => {
    if (!d) return;
    const r = appRect();
    if (!d.win) {
      addShake(9, 0.48);
      addVignette('rgba(220, 42, 52, ALPHA)', 0.56, 1.35);
      burst(r.left + r.width * 0.5, r.top + r.height * 0.35, 22, {
        colors: ['#ff8a8a', '#e84848', '#f5b04a'],
        speedMin: 40, speedMax: 160, gravity: -45, vyBias: -30, sizeMin: 2.5, sizeMax: 5.5, lifeMin: 0.6, lifeMax: 1.2, shape: 'dot', jitter: 90
      });
    } else {
      addVignette('rgba(246, 201, 87, ALPHA)', 0.3, 1.15);
      burst(r.left + r.width * 0.5, r.top + r.height * 0.32, 24, {
        colors: ['#fff5cc', '#f6c957', '#67d887'],
        speedMin: 55, speedMax: 185, gravity: 120, sizeMin: 2.5, sizeMax: 5.5, lifeMin: 0.5, lifeMax: 1.0, jitter: 50
      });
    }
  });

  F.on('defend', d => {
    if (!d) return;
    if (!d.win) {
      addShake(6, 0.34);
      addVignette('rgba(220, 42, 52, ALPHA)', 0.42, 0.95);
    } else {
      addVignette('rgba(246, 201, 87, ALPHA)', 0.22, 0.85);
    }
  });

  F.on('levelup', lvl => {
    const r = appRect();
    addFloater(r.left + r.width * 0.5, r.top + 86, 'LORD LVL ' + lvl + '!', '#cbb8ff');
    burst(r.left + r.width * 0.5, r.top + 86, 16, {
      colors: ['#fff5cc', '#f6c957', '#b197fc'],
      speedMin: 45, speedMax: 145, gravity: 90, sizeMin: 2.5, sizeMax: 5, lifeMin: 0.45, lifeMax: 0.85
    });
  });

  F.on('built', () => {
    const pt = tapPoint(0.5);
    burst(pt.x, pt.y, 10, {
      colors: ['#ffe69a', '#f6c957', '#8ad2ff'],
      speedMin: 35, speedMax: 110, gravity: 140, sizeMin: 2, sizeMax: 4, lifeMin: 0.3, lifeMax: 0.6
    });
  });

  /* ---------- Start Screen Animated Canvas ---------- */
  const startEl = document.getElementById('start');
  let startCv = null, sc = null, startRaf = 0;
  let pxOff = 0, pyOff = 0;

  // Deterministic starfield and motes for start screen
  const stars = [];
  for (let i = 0; i < 64; i++) {
    stars.push({
      x: ((i * 73.13 + 17) % 100) / 100,
      y: ((i * 41.79 + 7) % 68) / 100,
      r: 0.7 + (i % 4) * 0.45,
      ph: i * 1.37,
      col: i % 5 === 0 ? '#ffe69a' : i % 3 === 0 ? '#cbb8ff' : '#dce8ff'
    });
  }
  const motes = [];
  for (let i = 0; i < 28; i++) {
    motes.push({
      x: ((i * 37.9 + 11) % 100) / 100,
      y: ((i * 61.3 + 23) % 100) / 100,
      vy: 0.012 + (i % 5) * 0.0045,
      sway: 0.01 + (i % 4) * 0.006,
      ph: i * 0.91,
      r: 1.4 + (i % 3) * 0.9,
      gold: i % 3 !== 0
    });
  }

  function drawStart(now) {
    if (!startCv || !sc) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (startCv.width !== pw || startCv.height !== ph) { startCv.width = pw; startCv.height = ph; }
    sc.setTransform(dpr, 0, 0, dpr, 0, 0);

    const t = now * 0.001;

    // 1. Deep anime-fantasy night sky gradient
    const sky = sc.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#131738');
    sky.addColorStop(0.42, '#1c2452');
    sky.addColorStop(0.78, '#101531');
    sky.addColorStop(1, '#080b19');
    sc.fillStyle = sky;
    sc.fillRect(0, 0, w, h);

    // 2. Soft celestial aurora glow behind title & crystal
    const boxHalf = Math.min(w, 520) * 0.5;
    const cx = Math.min(w - 56, w * 0.5 + boxHalf - 62) + pxOff * 10;
    const cy = 62 + Math.sin(t * 1.15) * 4.5 + pyOff * 6;

    const aura = sc.createRadialGradient(cx, cy, 6, cx, cy, Math.max(200, w * 0.48));
    aura.addColorStop(0, 'rgba(246, 201, 87, 0.26)');
    aura.addColorStop(0.35, 'rgba(139, 114, 246, 0.16)');
    aura.addColorStop(1, 'rgba(11, 15, 31, 0)');
    sc.fillStyle = aura;
    sc.fillRect(0, 0, w, h);

    const titleAura = sc.createRadialGradient(w * 0.35, 74, 6, w * 0.35, 74, 230);
    titleAura.addColorStop(0, 'rgba(246, 201, 87, 0.16)');
    titleAura.addColorStop(0.5, 'rgba(124, 98, 235, 0.08)');
    titleAura.addColorStop(1, 'rgba(11, 15, 31, 0)');
    sc.fillStyle = titleAura;
    sc.fillRect(0, 0, w, h);

    // 3. Twinkling stars
    for (let i = 0; i < stars.length; i++) {
      const st = stars[i];
      const tw = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 1.8 + st.ph));
      sc.globalAlpha = tw * 0.78;
      sc.fillStyle = st.col;
      sc.beginPath();
      sc.arc(st.x * w, st.y * h, st.r, 0, TAU);
      sc.fill();
    }
    sc.globalAlpha = 1;

    // 4. Floating Fusion Crystal with arcane halo rings
    sc.save();
    sc.translate(cx, cy);

    // Outer arcane ring
    sc.save();
    sc.rotate(t * 0.18);
    sc.strokeStyle = 'rgba(246, 201, 87, 0.34)';
    sc.lineWidth = 1.2;
    sc.setLineDash([6, 5]);
    sc.beginPath();
    sc.arc(0, 0, 42, 0, TAU);
    sc.stroke();
    sc.setLineDash([]);
    // Cardinal rune diamonds
    sc.fillStyle = 'rgba(255, 232, 160, 0.78)';
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI * 0.5;
      const rx = Math.cos(a) * 42, ry = Math.sin(a) * 42;
      sc.beginPath();
      sc.moveTo(rx, ry - 3); sc.lineTo(rx + 3, ry); sc.lineTo(rx, ry + 3); sc.lineTo(rx - 3, ry);
      sc.closePath(); sc.fill();
    }
    sc.restore();

    // Inner counter-rotating magic ring
    sc.save();
    sc.rotate(-t * 0.28);
    sc.strokeStyle = 'rgba(177, 151, 252, 0.42)';
    sc.lineWidth = 1;
    sc.beginPath();
    sc.ellipse(0, 0, 34, 14, 0.35, 0, TAU);
    sc.stroke();
    sc.restore();

    // Faceted crystal body
    const cw = 17 + Math.sin(t * 1.4) * 1;
    const ch = 31;
    const cg = sc.createLinearGradient(-cw, -ch, cw, ch);
    cg.addColorStop(0, '#fff7d6');
    cg.addColorStop(0.35, '#f6c957');
    cg.addColorStop(0.72, '#9a7cf4');
    cg.addColorStop(1, '#4f46a8');

    sc.shadowColor = 'rgba(246, 201, 87, 0.55)';
    sc.shadowBlur = 20;
    sc.fillStyle = cg;
    sc.beginPath();
    sc.moveTo(0, -ch);
    sc.lineTo(cw, -4);
    sc.lineTo(0, ch);
    sc.lineTo(-cw, -4);
    sc.closePath();
    sc.fill();
    sc.shadowBlur = 0;

    // Crystal light & shadow facets
    sc.fillStyle = 'rgba(255, 252, 232, 0.42)';
    sc.beginPath();
    sc.moveTo(0, -ch);
    sc.lineTo(-cw, -4);
    sc.lineTo(-3, 2);
    sc.closePath();
    sc.fill();

    sc.fillStyle = 'rgba(18, 16, 48, 0.26)';
    sc.beginPath();
    sc.moveTo(cw, -4);
    sc.lineTo(0, ch);
    sc.lineTo(-3, 2);
    sc.closePath();
    sc.fill();

    sc.strokeStyle = 'rgba(255, 245, 205, 0.62)';
    sc.lineWidth = 1;
    sc.beginPath();
    sc.moveTo(0, -ch); sc.lineTo(-3, 2); sc.lineTo(0, ch);
    sc.moveTo(-cw, -4); sc.lineTo(-3, 2); sc.lineTo(cw, -4);
    sc.stroke();
    sc.restore();

    // 5. Layered parallax hills & distant citadel silhouette
    const drift = isReduced ? 0 : Math.sin(t * 0.16) * 14;
    function drawHill(baseY, amp, freq, phase, color, shift) {
      sc.fillStyle = color;
      sc.beginPath();
      sc.moveTo(0, h);
      for (let x = 0; x <= w + 24; x += 24) {
        const nx = (x + shift) / Math.max(360, w);
        const y = baseY + Math.sin(nx * freq + phase) * amp + Math.cos(nx * freq * 1.9 - phase) * (amp * 0.42);
        sc.lineTo(x, y);
      }
      sc.lineTo(w, h);
      sc.closePath();
      sc.fill();
    }

    drawHill(h * 0.80, 26, 4.2, 0.5, 'rgba(26, 34, 72, 0.72)', drift * 0.5 + pxOff * 10);
    // Distant silhouetted spires on mid-hill
    sc.save();
    sc.fillStyle = 'rgba(18, 24, 52, 0.86)';
    const kx = w * 0.16 - pxOff * 6, ky = h * 0.79;
    sc.beginPath();
    sc.moveTo(kx - 20, ky + 36);
    sc.lineTo(kx - 20, ky - 8);
    sc.lineTo(kx - 14, ky - 22);
    sc.lineTo(kx - 8, ky - 8);
    sc.lineTo(kx - 4, ky - 14);
    sc.lineTo(kx, ky - 34);
    sc.lineTo(kx + 4, ky - 14);
    sc.lineTo(kx + 10, ky - 8);
    sc.lineTo(kx + 16, ky - 18);
    sc.lineTo(kx + 22, ky - 6);
    sc.lineTo(kx + 22, ky + 36);
    sc.closePath();
    sc.fill();
    sc.restore();

    drawHill(h * 0.87, 22, 5.1, 2.2, 'rgba(15, 20, 44, 0.88)', -drift * 0.75 + pxOff * 18);
    drawHill(h * 0.93, 15, 6.2, 4.1, 'rgba(9, 12, 27, 0.96)', drift + pxOff * 26);

    // 6. Drifting golden & violet motes
    const moteCount = isReduced ? 12 : motes.length;
    for (let i = 0; i < moteCount; i++) {
      const m = motes[i];
      const my = ((m.y - t * m.vy) % 1 + 1) % 1;
      const mx = m.x + Math.sin(t * 0.9 + m.ph) * m.sway;
      const fade = Math.sin(my * Math.PI);
      const a = fade * (0.35 + 0.4 * (0.5 + 0.5 * Math.sin(t * 2.2 + m.ph)));
      sc.save();
      sc.globalAlpha = a;
      sc.fillStyle = m.gold ? '#ffe69a' : '#cbb8ff';
      sc.beginPath();
      sc.arc(mx * w, my * h, m.r, 0, TAU);
      sc.fill();
      sc.restore();
    }
  }

  function stepStart(now) {
    if (!startEl || startEl.hidden) { startRaf = 0; return; }
    drawStart(now);
    if (!isReduced) startRaf = requestAnimationFrame(stepStart);
    else startRaf = 0;
  }

  function syncStartLoop() {
    if (!startEl) return;
    if (!startEl.hidden) {
      if (!startRaf) {
        if (isReduced) drawStart(performance.now());
        else startRaf = requestAnimationFrame(stepStart);
      }
    } else if (startRaf) {
      cancelAnimationFrame(startRaf);
      startRaf = 0;
    }
  }

  if (startEl) {
    startCv = document.createElement('canvas');
    startCv.id = 'fxStartCv';
    startCv.setAttribute('aria-hidden', 'true');
    startEl.insertBefore(startCv, startEl.firstChild);
    sc = startCv.getContext('2d');

    startEl.addEventListener('pointermove', e => {
      if (isReduced) return;
      pxOff = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 1.4;
      pyOff = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 1.4;
    }, { passive: true });

    if (typeof MutationObserver !== 'undefined') {
      new MutationObserver(syncStartLoop).observe(startEl, { attributes: true, attributeFilter: ['hidden'] });
    }
    window.addEventListener('resize', () => {
      if (startEl && !startEl.hidden) drawStart(performance.now());
    }, { passive: true });
    F.on('pick', syncStartLoop);
    F.on('newgame', () => setTimeout(syncStartLoop, 0));
    F.on('load', () => setTimeout(syncStartLoop, 0));
    syncStartLoop();
  }

  /* ---------- Map Ambience: Clouds, Birds, Fireflies, Rain, Vignette ---------- */
  const clouds = [];
  for (let i = 0; i < 14; i++) {
    clouds.push({
      x: ((i * 193 + 47) % 1000) / 1000,
      y: ((i * 317 + 83) % 1000) / 1000,
      rx: 65 + (i % 5) * 26,
      ry: 32 + (i % 4) * 14,
      sp: 4.5 + (i % 4) * 1.8
    });
  }

  const flocks = [
    { x0: 0.18, y0: 0.25, vx: 11, vy: 4.5, count: 4, ph: 0.2 },
    { x0: 0.64, y0: 0.52, vx: -9.5, vy: 6, count: 3, ph: 2.1 },
    { x0: 0.42, y0: 0.78, vx: 8.5, vy: -5, count: 3, ph: 4.4 }
  ];

  const fireflies = [];
  for (let i = 0; i < 34; i++) {
    fireflies.push({
      tx: ((i * 17 + 9) % (F.N || 48)),
      ty: ((i * 29 + 13) % (F.N || 48)),
      ph: i * 1.13,
      sp: 0.7 + (i % 4) * 0.22
    });
  }

  const rainDrops = [];
  for (let i = 0; i < 58; i++) {
    rainDrops.push({
      x: ((i * 67.3 + 11) % 100) / 100,
      y: ((i * 43.1 + 29) % 100) / 100,
      len: 10 + (i % 4) * 4,
      sp: 340 + (i % 5) * 55
    });
  }

  function isRainDay(day) {
    if (!day || day <= 1) return false;
    return (((day * 2654435761) >>> 0) % 10) < 3;
  }

  function nightStrength(S) {
    if (!S || !F.DAY) return 0;
    const frac = ((S.t % F.DAY) + F.DAY) % F.DAY / F.DAY;
    const edge = Math.min(frac, 1 - frac);
    return edge < 0.24 ? (1 - edge / 0.24) : 0;
  }

  F.ui.mapLayer((c, t, info) => {
    const S = F.state();
    if (!S || !info) return;
    const { cam, TS, w, h } = info;
    const mapSize = (F.N || 48) * TS;
    const sec = t * 0.001;
    const night = nightStrength(S);
    const rainy = isRainDay(S.day);

    // Visible world bounds (with padding)
    const halfW = w * 0.5 / cam.z + 180;
    const halfH = h * 0.5 / cam.z + 140;
    const minX = cam.x - halfW, maxX = cam.x + halfW;
    const minY = cam.y - halfH, maxY = cam.y + halfH;

    // 1. Slow drifting soft cloud shadows
    const cloudAlpha = (rainy ? 0.12 : 0.07) * (1 - night * 0.65);
    if (cloudAlpha > 0.015) {
      for (let i = 0; i < clouds.length; i++) {
        const cl = clouds[i];
        const x = ((cl.x * mapSize + sec * cl.sp) % (mapSize + 240)) - 120;
        const y = ((cl.y * mapSize + sec * cl.sp * 0.32) % (mapSize + 200)) - 100;
        if (x + cl.rx * 1.2 < minX || x - cl.rx * 1.2 > maxX || y + cl.ry * 1.2 < minY || y - cl.ry * 1.2 > maxY) continue;
        c.fillStyle = 'rgba(10, 15, 36, ' + (cloudAlpha * 0.45).toFixed(3) + ')';
        c.beginPath();
        c.ellipse(x, y, cl.rx * 1.15, cl.ry * 1.15, -0.18, 0, TAU);
        c.fill();
        c.fillStyle = 'rgba(10, 15, 36, ' + (cloudAlpha * 0.65).toFixed(3) + ')';
        c.beginPath();
        c.ellipse(x + cl.rx * 0.14, y - cl.ry * 0.08, cl.rx * 0.72, cl.ry * 0.72, -0.12, 0, TAU);
        c.fill();
      }
    }

    // 2. Small gliding bird flocks (daytime, non-rainy)
    if (!isReduced && night < 0.35 && !rainy && cam.z > 0.65) {
      c.strokeStyle = 'rgba(15, 21, 44, ' + (0.55 * (1 - night * 2.2)).toFixed(2) + ')';
      c.lineWidth = Math.max(1.1, 1.4 / cam.z);
      c.lineCap = 'round';
      for (let f = 0; f < flocks.length; f++) {
        const fl = flocks[f];
        const fx = ((fl.x0 * mapSize + sec * fl.vx) % mapSize + mapSize) % mapSize;
        const fy = ((fl.y0 * mapSize + sec * fl.vy) % mapSize + mapSize) % mapSize;
        if (fx < minX || fx > maxX || fy < minY || fy > maxY) continue;
        const ang = Math.atan2(fl.vy, fl.vx);
        for (let b = 0; b < fl.count; b++) {
          const bx = fx - b * 9 * Math.cos(ang) + (b % 2 ? 5 : -5) * Math.sin(ang);
          const by = fy - b * 9 * Math.sin(ang) - (b % 2 ? 5 : -5) * Math.cos(ang);
          const flap = Math.sin(sec * 7.5 + fl.ph + b * 1.1) * 2.5;
          c.beginPath();
          c.moveTo(bx - 4, by - flap);
          c.quadraticCurveTo(bx - 1.5, by - 1.5, bx, by);
          c.quadraticCurveTo(bx + 1.5, by - 1.5, bx + 4, by - flap);
          c.stroke();
        }
      }
    }

    // 3. Fireflies at night (only over scouted land)
    if (night > 0.05) {
      const count = isReduced ? 14 : fireflies.length;
      for (let i = 0; i < count; i++) {
        const ff = fireflies[i];
        if (F.seen && !F.seen(ff.tx + 0.5, ff.ty + 0.5)) continue;
        const x = (ff.tx + 0.5) * TS + Math.sin(sec * ff.sp + ff.ph) * 14;
        const y = (ff.ty + 0.5) * TS + Math.cos(sec * ff.sp * 0.85 + ff.ph * 1.7) * 12;
        if (x < minX || x > maxX || y < minY || y > maxY) continue;
        const pulse = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(sec * 3.1 + ff.ph * 2.3));
        const a = night * pulse;
        c.fillStyle = 'rgba(255, 232, 130, ' + (a * 0.28).toFixed(3) + ')';
        c.beginPath();
        c.arc(x, y, 5.5, 0, TAU);
        c.fill();
        c.fillStyle = 'rgba(255, 248, 190, ' + Math.min(1, a * 0.95).toFixed(3) + ')';
        c.beginPath();
        c.arc(x, y, 1.7, 0, TAU);
        c.fill();
      }
    }
  });

  F.ui.screenLayer((c, t, w, h) => {
    const S = F.state();
    if (!S) return;
    // ui.js safe() forwards 3 args (c, t, w), so h may be undefined: derive from canvas CSS size.
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = (w > 0 && isFinite(w)) ? w : (c.canvas ? (c.canvas.clientWidth || c.canvas.width / dpr) : window.innerWidth);
    const ch = (h > 0 && isFinite(h)) ? h : (c.canvas ? (c.canvas.clientHeight || c.canvas.height / dpr) : window.innerHeight);
    if (!(cw > 0 && ch > 0)) return;
    const sec = t * 0.001;
    const rainy = isRainDay(S.day);
    const night = nightStrength(S);

    // 1. Light rain on deterministic days
    if (rainy) {
      c.fillStyle = 'rgba(24, 42, 78, 0.09)';
      c.fillRect(0, 0, cw, ch);
      const count = isReduced ? 18 : rainDrops.length;
      c.strokeStyle = 'rgba(178, 212, 255, 0.28)';
      c.lineWidth = 1;
      c.beginPath();
      for (let i = 0; i < count; i++) {
        const d = rainDrops[i];
        const moveY = isReduced ? 0 : sec * d.sp;
        const moveX = isReduced ? 0 : sec * d.sp * -0.18;
        const x = ((d.x * cw + moveX) % cw + cw) % cw;
        const y = ((d.y * ch + moveY) % ch + ch) % ch;
        c.moveTo(x, y);
        c.lineTo(x - d.len * 0.2, y + d.len);
      }
      c.stroke();
    }

    // 2. Subtle atmospheric map vignette
    const edgeA = 0.30 + night * 0.14 + (rainy ? 0.06 : 0);
    const vg = c.createRadialGradient(cw * 0.5, ch * 0.5, Math.min(cw, ch) * 0.34, cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.75);
    vg.addColorStop(0, 'rgba(8, 12, 28, 0)');
    vg.addColorStop(1, 'rgba(6, 10, 26, ' + edgeA.toFixed(3) + ')');
    c.fillStyle = vg;
    c.fillRect(0, 0, cw, ch);
  });
})(FH);
