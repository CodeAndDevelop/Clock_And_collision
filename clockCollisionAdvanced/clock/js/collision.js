/* ============================================================
   TEMPO — Collision Lab
   A dependency-free 2D physics toy on <canvas>.

   • Two balls, masses proportional to area (m ∝ r²)
   • Perfectly elastic ball-to-ball collisions + lossless walls
   • Fixed sub-stepping so fast or small balls never tunnel
   • Optional gravity, velocity vectors, trails
   • Drag a ball back and release to slingshot it
   ============================================================ */
(function () {
  'use strict';

  const canvas = document.getElementById('collisionCanvas');
  const wrap = document.getElementById('canvasWrap');
  if (!canvas || !wrap) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const $ = (id) => document.getElementById(id);
  const TAU = Math.PI * 2;
  const PX_PER_M = 100;          // 100 px = 1 metre
  const REF_RADIUS = 32;         // radius that equals 1 kg
  const GRAVITY = 380;           // px/s² (3.8 m/s² — pleasant on screen)
  const RESTITUTION = 1;         // perfectly elastic
  const PULL_GAIN = 4.2;         // slingshot launch multiplier
  const MAX_LAUNCH = 1500;       // px/s
  const IMPACT_THRESHOLD = 14;   // px/s — ignore resting micro-contacts
  const FIXED_STEP = 0.0025;     // physics sub-step in seconds
  const TRAIL_MAX = 22;
  const DPR_MAX = 2;

  /* ---------------- DOM ---------------- */
  const playBtn = $('playBtn');
  const playLabel = $('playLabel');
  const resetBtn = $('resetBtn');
  const gravityBtn = $('gravityBtn');
  const trailBtn = $('trailBtn');
  const vectorBtn = $('vectorBtn');
  const statusChip = $('statusChip');
  const statusText = $('statusText');
  const impactBadge = $('impactBadge');
  const impactNumber = $('impactNumber');
  const hint = document.querySelector('.stage-hint');

  const velA = $('velA');
  const velB = $('velB');
  const energyVal = $('energyVal');
  const momentumVal = $('momentumVal');
  const collisionCount = $('collisionCount');
  const elapsedVal = $('elapsedVal');

  const speedRange = $('speedRange');
  const radiusAInput = $('radiusA');
  const radiusBInput = $('radiusB');
  const speedOut = $('speedOut');
  const radiusAOut = $('radiusAOut');
  const radiusBOut = $('radiusBOut');

  /* ---------------- Palette (stage is always dark) ---------------- */
  const COLORS = {
    A: { hi: '#f3ffb2', mid: '#c9ef3f', lo: '#6f8f10', rgb: '201, 239, 63' },
    B: { hi: '#ffd1bf', mid: '#ff7356', lo: '#b13a22', rgb: '255, 115, 86' },
    accent: '#d5ff57',
    accentRgb: '213, 255, 87',
    ink: '#f4f0e6',
    inkRgb: '244, 240, 230'
  };

  /* ---------------- State ---------------- */
  const state = {
    paused: false,
    gravity: false,
    trails: true,
    vectors: true,
    speed: 1,
    radiusA: 34,
    radiusB: 26
  };

  let W = 0;
  let H = 0;
  let DPR = 1;
  let ready = false;

  let balls = [];
  let impacts = 0;
  let simTime = 0;

  let pulses = [];
  let sparks = [];
  let dragging = null;
  let hoverBall = null;

  let lastTs = 0;
  let uiTimer = 1;
  let badgeTimer = 0;

  /* ---------------- Small helpers ---------------- */
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const pad2 = (n) => String(n).padStart(2, '0');
  const massFor = (r) => Math.pow(r / REF_RADIUS, 2);

  function rangeFill(input) {
    const min = parseFloat(input.min);
    const max = parseFloat(input.max);
    const val = parseFloat(input.value);
    const pct = ((val - min) / (max - min)) * 100;
    input.style.setProperty('--fill', pct.toFixed(1) + '%');
  }

  /* ---------------- Canvas sizing ---------------- */
  function resizeCanvas() {
    const rect = wrap.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    const nw = rect.width;
    const nh = rect.height;
    const dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);

    if (ready && Math.abs(nw - W) < 0.5 && Math.abs(nh - H) < 0.5 && dpr === DPR) return;

    const oldW = W;
    const oldH = H;

    W = nw;
    H = nh;
    DPR = dpr;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    if (!ready) {
      ready = true;
      resetSim();
      return;
    }

    /* Keep the simulation continuous across resizes: scale positions. */
    if (oldW > 0 && oldH > 0 && balls.length) {
      const sx = W / oldW;
      const sy = H / oldH;
      if (dragging) abortDrag();
      balls.forEach((b) => {
        b.x = clamp(b.x * sx, b.r, W - b.r);
        b.y = clamp(b.y * sy, b.r, H - b.r);
        b.trail.length = 0;
        b._trailTick = 0;
      });
    }
    pulses = [];
    sparks = [];
    hideImpactBadge();
    syncPlayUI();
    uiTimer = 1;
  }

  /* ---------------- Simulation setup ---------------- */
  function resetSim() {
    if (W < 10 || H < 10) return;

    if (dragging) abortDrag();
    clearTimeout(badgeTimer);
    hideImpactBadge();

    impacts = 0;
    simTime = 0;
    pulses = [];
    sparks = [];
    uiTimer = 1;

    /* Speeds ease down on narrow screens so the dance stays readable. */
    const vs = clamp(W / 760, 0.72, 1.25);

    /*
       Head-on along the centre line: after the elastic exchange the balls
       run back to the walls and return for another meeting, so the opening
       state keeps colliding on its own. Gravity or a drag adds new paths.
    */
    balls = [
      {
        id: 'A',
        x: W * 0.25,
        y: H * 0.5,
        vx: 195 * vs,
        vy: 0,
        r: state.radiusA,
        m: massFor(state.radiusA),
        trail: []
      },
      {
        id: 'B',
        x: W * 0.75,
        y: H * 0.5,
        vx: -178 * vs,
        vy: 0,
        r: state.radiusB,
        m: massFor(state.radiusB),
        trail: []
      }
    ];

    /* Guarantee both balls start fully inside the stage. */
    balls.forEach((b) => {
      b.x = clamp(b.x, b.r, W - b.r);
      b.y = clamp(b.y, b.r, H - b.r);
    });

    state.paused = false;
    syncPlayUI();
    updateTelemetry();
  }

  /* ---------------- Physics ---------------- */
  function clampToWalls(b) {
    if (b.x - b.r < 0) { b.x = b.r; if (b.vx < 0) b.vx = -b.vx * RESTITUTION; }
    else if (b.x + b.r > W) { b.x = W - b.r; if (b.vx > 0) b.vx = -b.vx * RESTITUTION; }
    if (b.y - b.r < 0) { b.y = b.r; if (b.vy < 0) b.vy = -b.vy * RESTITUTION; }
    else if (b.y + b.r > H) { b.y = H - b.r; if (b.vy > 0) b.vy = -b.vy * RESTITUTION; }
  }

  function stepPhysics(dt) {
    simTime += dt;

    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (state.gravity) b.vy += GRAVITY * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
    }

    for (let i = 0; i < balls.length; i++) clampToWalls(balls[i]);

    if (balls.length === 2) resolveBallCollision(balls[0], balls[1]);
  }

  function resolveBallCollision(a, b) {
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let dist = Math.hypot(dx, dy);
    const minDist = a.r + b.r;

    if (dist >= minDist) return;

    /* Degenerate exact-centre overlap: pick an arbitrary axis. */
    if (dist < 0.0001) {
      dx = 1;
      dy = 0;
      dist = 1;
    }

    const nx = dx / dist;
    const ny = dy / dist;

    const invA = 1 / a.m;
    const invB = 1 / b.m;
    const invSum = invA + invB;

    /* Positional correction, split by inverse mass. */
    const overlap = minDist - dist;
    a.x -= nx * overlap * (invA / invSum);
    a.y -= ny * overlap * (invA / invSum);
    b.x += nx * overlap * (invB / invSum);
    b.y += ny * overlap * (invB / invSum);
    clampToWalls(a);
    clampToWalls(b);

    /* Impulse along the collision normal. */
    const rvx = b.vx - a.vx;
    const rvy = b.vy - a.vy;
    const velAlongNormal = rvx * nx + rvy * ny;

    if (velAlongNormal >= 0) return; // already separating

    const impactSpeed = -velAlongNormal;
    const impulse = (-(1 + RESTITUTION) * velAlongNormal) / invSum;

    a.vx -= impulse * nx * invA;
    a.vy -= impulse * ny * invA;
    b.vx += impulse * nx * invB;
    b.vy += impulse * ny * invB;

    if (impactSpeed > IMPACT_THRESHOLD) {
      spawnImpact(a, b, nx, ny, impactSpeed);
    }
  }

  function spawnImpact(a, b, nx, ny, impactSpeed) {
    impacts += 1;

    const cx = a.x + nx * a.r;
    const cy = a.y + ny * a.r;

    pulses.push({
      x: cx,
      y: cy,
      age: 0,
      dur: 0.58,
      maxR: Math.max(64, (a.r + b.r) * 1.55)
    });

    const strength = clamp(impactSpeed / 380, 0.5, 1.7);
    const count = 14;
    const baseAngle = Math.atan2(ny, nx);

    for (let i = 0; i < count; i++) {
      const angle = baseAngle + (Math.random() - 0.5) * Math.PI * 1.55;
      const speed = (70 + Math.random() * 270) * strength;
      sparks.push({
        x: cx + (Math.random() - 0.5) * 8,
        y: cy + (Math.random() - 0.5) * 8,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        life: 0.34 + Math.random() * 0.4,
        size: 1.3 + Math.random() * 2.4,
        color: Math.random() < 0.5 ? COLORS.A.rgb : COLORS.B.rgb
      });
    }
    if (sparks.length > 180) sparks.splice(0, sparks.length - 180);

    showImpactBadge();
  }

  function updateEffects(dt) {
    for (let i = pulses.length - 1; i >= 0; i--) {
      pulses[i].age += dt;
      if (pulses[i].age >= pulses[i].dur) pulses.splice(i, 1);
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.age += dt;
      if (s.age >= s.life) {
        sparks.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 190 * dt;
      const drag = Math.max(0, 1 - 1.7 * dt);
      s.vx *= drag;
      s.vy *= drag;
    }
  }

  /* ---------------- Telemetry ---------------- */
  function formatElapsed(t) {
    const mins = Math.floor(t / 60);
    const secs = t - mins * 60;
    return pad2(mins) + ':' + secs.toFixed(1).padStart(4, '0');
  }

  function updateTelemetry() {
    if (balls.length < 2) return;
    const a = balls[0];
    const b = balls[1];

    const sa = Math.hypot(a.vx, a.vy) / PX_PER_M;
    const sb = Math.hypot(b.vx, b.vy) / PX_PER_M;
    const ke = 0.5 * a.m * sa * sa + 0.5 * b.m * sb * sb;
    const px = a.m * a.vx / PX_PER_M + b.m * b.vx / PX_PER_M;
    const py = a.m * a.vy / PX_PER_M + b.m * b.vy / PX_PER_M;
    const p = Math.hypot(px, py);

    if (velA) velA.textContent = sa.toFixed(2);
    if (velB) velB.textContent = sb.toFixed(2);
    if (energyVal) energyVal.textContent = ke.toFixed(2);
    if (momentumVal) momentumVal.textContent = p.toFixed(2);
    if (collisionCount) collisionCount.textContent = pad2(impacts);
    if (elapsedVal) elapsedVal.textContent = formatElapsed(simTime);
  }

  /* ---------------- Status + controls UI ---------------- */
  function syncStatus() {
    if (!statusChip || !statusText) return;
    const mode = dragging ? 'aiming' : state.paused ? 'paused' : 'running';
    statusChip.classList.toggle('is-running', mode === 'running');
    statusChip.classList.toggle('is-paused', mode !== 'running');
    statusText.textContent = mode === 'aiming' ? 'Aiming' : mode === 'paused' ? 'Paused' : 'Running';
  }

  function syncPlayUI() {
    if (!playBtn) return;
    playBtn.classList.toggle('is-paused', state.paused);
    playBtn.setAttribute('aria-label', state.paused ? 'Resume simulation' : 'Pause simulation');
    if (playLabel) playLabel.textContent = state.paused ? 'Play' : 'Pause';
    syncStatus();
  }

  function togglePlay() {
    if (dragging) return;
    state.paused = !state.paused;
    syncPlayUI();
    uiTimer = 1;
  }

  function hideImpactBadge() {
    if (impactBadge) impactBadge.classList.remove('is-visible');
  }

  function showImpactBadge() {
    if (!impactBadge) return;
    if (impactNumber) impactNumber.textContent = pad2(impacts);
    impactBadge.classList.add('is-visible');
    clearTimeout(badgeTimer);
    badgeTimer = window.setTimeout(hideImpactBadge, 1400);
    if (typeof impactBadge.animate === 'function') {
      impactBadge.animate(
        [{ transform: 'translateY(0) scale(1.14)' }, { transform: 'translateY(0) scale(1)' }],
        { duration: 280, easing: 'cubic-bezier(.22,1,.36,1)' }
      );
    }
  }

  if (playBtn) playBtn.addEventListener('click', togglePlay);
  if (resetBtn) resetBtn.addEventListener('click', () => { resetSim(); });

  if (gravityBtn) {
    gravityBtn.addEventListener('click', () => {
      state.gravity = !state.gravity;
      gravityBtn.setAttribute('aria-pressed', String(state.gravity));
      gravityBtn.title = state.gravity ? 'Gravity is on — click to turn off' : 'Gravity is off — click to turn on';
      uiTimer = 1;
    });
  }

  if (trailBtn) {
    trailBtn.addEventListener('click', () => {
      state.trails = !state.trails;
      trailBtn.setAttribute('aria-pressed', String(state.trails));
      if (!state.trails) balls.forEach((b) => { b.trail.length = 0; });
    });
  }

  if (vectorBtn) {
    vectorBtn.addEventListener('click', () => {
      state.vectors = !state.vectors;
      vectorBtn.setAttribute('aria-pressed', String(state.vectors));
    });
  }

  if (speedRange) {
    speedRange.addEventListener('input', () => {
      state.speed = parseFloat(speedRange.value);
      if (speedOut) speedOut.textContent = state.speed.toFixed(2) + '×';
      rangeFill(speedRange);
    });
  }

  function syncRadius(which) {
    const input = which === 'A' ? radiusAInput : radiusBInput;
    const out = which === 'A' ? radiusAOut : radiusBOut;
    if (!input) return;
    const r = parseInt(input.value, 10);
    if (which === 'A') state.radiusA = r; else state.radiusB = r;
    if (out) out.textContent = r + ' px';
    rangeFill(input);

    const b = balls.find((ball) => ball.id === which);
    if (b) {
      b.r = r;
      b.m = massFor(r);
      b.x = clamp(b.x, r, W - r);
      b.y = clamp(b.y, r, H - r);
      b.trail.length = 0;
    }
    uiTimer = 1;
    updateTelemetry();
  }

  if (radiusAInput) radiusAInput.addEventListener('input', () => syncRadius('A'));
  if (radiusBInput) radiusBInput.addEventListener('input', () => syncRadius('B'));

  [speedRange, radiusAInput, radiusBInput].forEach((el) => { if (el) rangeFill(el); });
  if (speedOut) speedOut.textContent = parseFloat(speedRange.value).toFixed(2) + '×';
  if (playBtn) playBtn.title = 'Play / pause (Space)';
  if (resetBtn) resetBtn.title = 'Reset simulation (R)';

  /* ---------------- Pointer interaction: slingshot ---------------- */
  function pointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (W / rect.width),
      y: (e.clientY - rect.top) * (H / rect.height)
    };
  }

  function findBall(px, py) {
    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      const d = Math.hypot(px - b.x, py - b.y);
      if (d <= b.r + 10 && d < bestDist) {
        best = b;
        bestDist = d;
      }
    }
    return best;
  }

  function moveDraggedBall(p) {
    const d = dragging;
    if (!d) return;
    const b = d.ball;
    const nx = clamp(p.x - d.offsetX, b.r, W - b.r);
    const ny = clamp(p.y - d.offsetY, b.r, H - b.r);
    b.x = nx;
    b.y = ny;
    if (Math.hypot(nx - d.anchorX, ny - d.anchorY) > 6) d.moved = true;
  }

  function endDrag(cancelled) {
    if (!dragging) return;
    const d = dragging;
    const b = d.ball;
    dragging = null; // clear first so lostpointercapture can't re-enter

    if (d.pointerId !== undefined) {
      try { canvas.releasePointerCapture(d.pointerId); } catch (err) { /* no capture */ }
    }

    const pullX = d.anchorX - b.x;
    const pullY = d.anchorY - b.y;
    const pull = Math.hypot(pullX, pullY);

    if (!cancelled && d.moved && pull > 4) {
      let vx = pullX * PULL_GAIN;
      let vy = pullY * PULL_GAIN;
      const sp = Math.hypot(vx, vy);
      if (sp > MAX_LAUNCH) {
        vx *= MAX_LAUNCH / sp;
        vy *= MAX_LAUNCH / sp;
      }
      b.vx = vx;
      b.vy = vy;
      b.trail.length = 0;
      state.paused = false;
    } else {
      b.vx = d.prevVx;
      b.vy = d.prevVy;
    }

    canvas.style.cursor = 'crosshair';
    if (hint) hint.style.opacity = '';
    syncPlayUI();
    uiTimer = 1;
    updateTelemetry();
  }

  function abortDrag() {
    if (!dragging) return;
    const d = dragging;
    dragging = null; // clear first so lostpointercapture can't re-enter
    if (d.pointerId !== undefined) {
      try { canvas.releasePointerCapture(d.pointerId); } catch (err) { /* no capture */ }
    }
    d.ball.vx = d.prevVx;
    d.ball.vy = d.prevVy;
    if (hint) hint.style.opacity = '';
    syncPlayUI();
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!ready || (e.pointerType === 'mouse' && e.button !== 0) || dragging) return;
    const p = pointerPos(e);
    const b = findBall(p.x, p.y);
    if (!b) return;

    e.preventDefault();
    dragging = {
      ball: b,
      pointerId: e.pointerId,
      offsetX: p.x - b.x,
      offsetY: p.y - b.y,
      anchorX: b.x,
      anchorY: b.y,
      prevVx: b.vx,
      prevVy: b.vy,
      moved: false
    };
    b.vx = 0;
    b.vy = 0;
    b.trail.length = 0;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* no capture */ }
    canvas.style.cursor = 'grabbing';
    if (hint) hint.style.opacity = '0';
    syncStatus();
    uiTimer = 1;
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!ready) return;
    if (dragging) {
      if (e.pointerId !== dragging.pointerId) return;
      e.preventDefault();
      moveDraggedBall(pointerPos(e));
      return;
    }
    if (e.pointerType === 'mouse') {
      const p = pointerPos(e);
      hoverBall = findBall(p.x, p.y);
      canvas.style.cursor = hoverBall ? 'grab' : 'crosshair';
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (dragging && e.pointerId === dragging.pointerId) {
      moveDraggedBall(pointerPos(e));
      endDrag(false);
    }
  });

  canvas.addEventListener('pointercancel', (e) => {
    if (dragging && e.pointerId === dragging.pointerId) endDrag(true);
  });

  canvas.addEventListener('lostpointercapture', (e) => {
    if (dragging && e.pointerId === dragging.pointerId) endDrag(true);
  });

  canvas.addEventListener('pointerleave', () => {
    if (!dragging) canvas.style.cursor = 'crosshair';
  });

  window.addEventListener('keydown', (e) => {
    const t = e.target;
    const tag = t && t.tagName ? t.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'select' || tag === 'textarea' || tag === 'button' || (t && t.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'r' || e.key === 'R') {
      resetSim();
    }
  });

  /* ---------------- Trails ---------------- */
  function recordTrails() {
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      const tr = b.trail;
      const last = tr[tr.length - 1];
      if (!last || Math.hypot(b.x - last.x, b.y - last.y) > 6) {
        tr.push({ x: b.x, y: b.y });
        if (tr.length > TRAIL_MAX) tr.shift();
      }
    }
  }

  /* ---------------- Drawing ---------------- */
  function drawArrow(x1, y1, x2, y2, color, width, head) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const angle = Math.atan2(dy, dx);

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const spread = 0.48;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - Math.cos(angle - spread) * head, y2 - Math.sin(angle - spread) * head);
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - Math.cos(angle + spread) * head, y2 - Math.sin(angle + spread) * head);
    ctx.stroke();
    ctx.restore();
  }

  function drawTrails() {
    if (!state.trails) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let k = 0; k < balls.length; k++) {
      const b = balls[k];
      const tr = b.trail;
      if (tr.length < 2) continue;

      /* One smooth comet path, fading out toward its oldest point. */
      const head = tr[0];
      const rgb = COLORS[b.id].rgb;
      const grad = ctx.createLinearGradient(head.x, head.y, b.x, b.y);
      grad.addColorStop(0, 'rgba(' + rgb + ',0)');
      grad.addColorStop(0.5, 'rgba(' + rgb + ',0.09)');
      grad.addColorStop(1, 'rgba(' + rgb + ',0.2)');

      ctx.beginPath();
      ctx.moveTo(head.x, head.y);
      for (let i = 1; i < tr.length; i++) ctx.lineTo(tr[i].x, tr[i].y);
      ctx.lineTo(b.x, b.y);

      /* Wide soft wake + narrow bright core. */
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(2, b.r * 0.78);
      ctx.stroke();

      ctx.lineWidth = Math.max(1.2, b.r * 0.34);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPulses() {
    for (let i = 0; i < pulses.length; i++) {
      const p = pulses[i];
      const t = clamp(p.age / p.dur, 0, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      const radius = p.maxR * eased;
      const alpha = Math.pow(1 - t, 2);

      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, TAU);
      ctx.strokeStyle = 'rgba(' + COLORS.accentRgb + ',' + (0.85 * alpha).toFixed(3) + ')';
      ctx.lineWidth = 0.6 + 2.6 * (1 - t);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.1, radius * 0.62), 0, TAU);
      ctx.strokeStyle = 'rgba(' + COLORS.inkRgb + ',' + (0.28 * alpha).toFixed(3) + ')';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawSparks() {
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < sparks.length; i++) {
      const s = sparks[i];
      const t = clamp(s.age / s.life, 0, 1);
      const alpha = Math.pow(1 - t, 1.4);
      ctx.strokeStyle = 'rgba(' + s.color + ',' + (0.9 * alpha).toFixed(3) + ')';
      ctx.lineWidth = s.size * (1 - t * 0.45);
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.022, s.y - s.vy * 0.022);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawAimBack() {
    if (!dragging) return;
    const d = dragging;
    const b = d.ball;
    ctx.save();

    /* Where the ball started. */
    ctx.beginPath();
    ctx.arc(d.anchorX, d.anchorY, b.r, 0, TAU);
    ctx.setLineDash([4, 6]);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(' + COLORS.inkRgb + ',0.28)';
    ctx.stroke();
    ctx.setLineDash([]);

    /* Tether between anchor and held ball. */
    ctx.beginPath();
    ctx.moveTo(d.anchorX, d.anchorY);
    ctx.lineTo(b.x, b.y);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(' + COLORS.inkRgb + ',0.22)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(d.anchorX, d.anchorY, 3, 0, TAU);
    ctx.fillStyle = 'rgba(' + COLORS.inkRgb + ',0.6)';
    ctx.fill();
    ctx.restore();
  }

  function drawAimFront() {
    if (!dragging) return;
    const d = dragging;
    const b = d.ball;
    const pullX = d.anchorX - b.x;
    const pullY = d.anchorY - b.y;
    const pull = Math.hypot(pullX, pullY);
    if (pull < 3) return;

    const ux = pullX / pull;
    const uy = pullY / pull;
    const len = clamp(pull * PULL_GAIN * 0.14, 26, 132);
    const startX = b.x + ux * (b.r + 6);
    const startY = b.y + uy * (b.r + 6);

    ctx.save();
    drawArrow(startX, startY, startX + ux * len, startY + uy * len, COLORS.accent, 2.6, 10);

    const tipX = startX + ux * len;
    const tipY = startY + uy * len;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 2.4, 0, TAU);
    ctx.fillStyle = COLORS.accent;
    ctx.fill();

    /* Launch-strength hint floats beside the middle of the arrow. */
    const pct = Math.round(clamp(pull / 170, 0, 1) * 100);
    ctx.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(' + COLORS.accentRgb + ',0.92)';
    const labelX = clamp(startX + ux * len * 0.55 + uy * 15, 46, W - 46);
    const labelY = clamp(startY + uy * len * 0.55 - ux * 15, 16, H - 16);
    ctx.fillText('LAUNCH ' + pct + '%', labelX, labelY);
    ctx.restore();
  }

  function drawVelocityVector(b) {
    if (!state.vectors || (dragging && dragging.ball === b)) return;
    const speed = Math.hypot(b.vx, b.vy);
    if (speed < 8) return;

    const ux = b.vx / speed;
    const uy = b.vy / speed;
    const len = clamp(speed * 0.17, 16, 100);
    const x1 = b.x + ux * (b.r + 5);
    const y1 = b.y + uy * (b.r + 5);
    const x2 = x1 + ux * len;
    const y2 = y1 + uy * len;

    drawArrow(x1, y1, x2, y2, 'rgba(' + COLORS.inkRgb + ',0.72)', 1.6, 7.5);
  }

  function drawBall(b) {
    const c = COLORS[b.id];
    const r = b.r;

    ctx.save();

    /* soft elliptical contact shadow on the stage floor (gradient, no filter) */
    ctx.save();
    ctx.translate(b.x + 4, b.y + r * 0.94);
    ctx.scale(1, 0.3);
    const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.96);
    shadow.addColorStop(0, 'rgba(0,0,0,0.38)');
    shadow.addColorStop(0.6, 'rgba(0,0,0,0.16)');
    shadow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.96, 0, TAU);
    ctx.fillStyle = shadow;
    ctx.fill();
    ctx.restore();

    /* glowing body */
    ctx.shadowColor = 'rgba(' + c.rgb + ',0.5)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 10;
    const grad = ctx.createRadialGradient(
      b.x - r * 0.34, b.y - r * 0.4, r * 0.05,
      b.x, b.y, r * 1.04
    );
    grad.addColorStop(0, c.hi);
    grad.addColorStop(0.4, c.mid);
    grad.addColorStop(1, c.lo);
    ctx.beginPath();
    ctx.arc(b.x, b.y, r, 0, TAU);
    ctx.fillStyle = grad;
    ctx.fill();

    /* crisp rim + inner bevel */
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(b.x, b.y, r * 0.79, 0, TAU);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(10,12,8,0.14)';
    ctx.stroke();

    /* specular highlight */
    ctx.beginPath();
    ctx.ellipse(b.x - r * 0.32, b.y - r * 0.4, r * 0.24, r * 0.15, -0.62, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.46)';
    ctx.fill();

    /* letter label */
    ctx.font = '700 ' + Math.max(13, r * 0.62).toFixed(1) + 'px "DM Sans", "Avenir Next", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(13,15,10,0.8)';
    ctx.fillText(b.id, b.x, b.y + r * 0.05);

    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, W, H);

    drawTrails();
    drawPulses();
    drawAimBack();

    for (let i = 0; i < balls.length; i++) drawBall(balls[i]);
    for (let i = 0; i < balls.length; i++) drawVelocityVector(balls[i]);

    drawAimFront();
    drawSparks();
  }

  /* ---------------- Frame loop ---------------- */
  function frame(ts) {
    if (!lastTs) lastTs = ts;
    let dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (dt > 0.05) dt = 0.05; // ignore long pauses (hidden tab, etc.)
    if (dt < 0) dt = 0;

    if (ready) {
      const running = !state.paused && !dragging;

      if (running) {
        const scaled = dt * state.speed;
        const steps = Math.max(1, Math.min(48, Math.ceil(scaled / FIXED_STEP)));
        const h = scaled / steps;
        for (let i = 0; i < steps; i++) stepPhysics(h);
        updateEffects(scaled);
        if (state.trails) recordTrails();
      }

      if (!state.trails) {
        for (let i = 0; i < balls.length; i++) balls[i].trail.length = 0;
      }

      render();

      uiTimer += dt;
      if (uiTimer >= 0.08) {
        uiTimer = 0;
        updateTelemetry();
      }
    }

    window.requestAnimationFrame(frame);
  }

  /* ---------------- Boot ---------------- */
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(wrap);
  }
  window.addEventListener('resize', resizeCanvas);

  if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
    document.fonts.ready.then(() => { /* fonts are picked up on the next frame automatically */ });
  }

  resizeCanvas();
  window.requestAnimationFrame(frame);
})();
