/* ============================================================
   TEMPO — Stopwatch
   Counts up from zero with hundredths of a second. Laps record
   split (lap) time and cumulative total; the fastest and slowest
   splits are tagged automatically once two or more laps exist.
   Timing is anchored to performance.now(), so throttled frames in
   background tabs never make the clock lose time.
   ============================================================ */
(function () {
  'use strict';

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const pad2 = (n) => String(n).padStart(2, '0');

  const panel = $('#stopwatchPanel');
  if (!panel) return;

  const display = $('#swDisplay');
  const outH = $('#swHours');
  const outM = $('#swMinutes');
  const outS = $('#swSeconds');
  const outCs = $('#swCentis');
  const toggleBtn = $('#swToggle');
  const toggleLabel = $('#swToggleLabel');
  const lapBtn = $('#swLap');
  const resetBtn = $('#swReset');
  const statusText = $('#swStatusText');
  const lapList = $('#swLapList');
  const lapsEmpty = $('#swLapsEmpty');
  const announce = $('#swAnnounce');

  const MAX_MS = 99 * 3600 * 1000 + 59 * 60 * 1000 + 59 * 1000 + 990;

  /* ---------------- State ---------------- */
  const state = {
    running: false,
    elapsedMs: 0, /* banked time (resets only on Reset) */
    laps: [] /* { splitCs, totalCs } in whole centiseconds, chronological */
  };

  let rafId = 0;
  let runOrigin = 0; /* performance.now() when the current run segment began */
  let lastText = '';
  let lastStatus = '';
  let lastSpokenKey = '';
  let lastRenderedLapCount = -1;

  function nowElapsed() {
    if (!state.running) return state.elapsedMs;
    return Math.max(0, Math.min(MAX_MS, state.elapsedMs + (performance.now() - runOrigin)));
  }

  function parts(ms) {
    const clamped = Math.max(0, ms);
    const totalCs = Math.floor(clamped / 10);
    const cs = totalCs % 100;
    const totalS = Math.floor(totalCs / 100);
    return {
      h: Math.floor(totalS / 3600),
      m: Math.floor((totalS % 3600) / 60),
      s: totalS % 60,
      cs
    };
  }

  function clockText(ms) {
    const p = parts(ms);
    return {
      h: pad2(p.h),
      m: pad2(p.m),
      s: pad2(p.s),
      cs: pad2(p.cs),
      short: pad2(p.h) + ':' + pad2(p.m) + ':' + pad2(p.s) + '.' + pad2(p.cs)
    };
  }

  /* Laps are kept in whole centiseconds so splits always add up to totals. */
  function lapText(cs) {
    const totalS = Math.floor(cs / 100);
    const cc = cs % 100;
    const h = Math.floor(totalS / 3600);
    const m = Math.floor((totalS % 3600) / 60);
    const s = totalS % 60;
    const base = pad2(m) + ':' + pad2(s) + '.' + pad2(cc);
    return h > 0 ? pad2(h) + ':' + base : base;
  }

  function spoken(ms) {
    const totalS = Math.floor(ms / 1000);
    const p = parts(ms);
    const chunks = [];
    if (p.h) chunks.push(p.h + (p.h === 1 ? ' hour' : ' hours'));
    if (p.m) chunks.push(p.m + (p.m === 1 ? ' minute' : ' minutes'));
    chunks.push(p.s + (p.s === 1 ? ' second' : ' seconds'));
    if (totalS === 0 && p.cs > 0) chunks.push(p.cs + ' hundredths');
    return chunks.join(' ');
  }

  function mode() {
    if (state.running) return 'running';
    if (state.elapsedMs > 0) return 'paused';
    return 'ready';
  }

  const MODE_TEXT = { ready: 'Ready', running: 'Running', paused: 'Paused' };

  /* ---------------- Laps ---------------- */
  function lapBounds() {
    let fast = -1;
    let slow = -1;
    if (state.laps.length >= 2) {
      let min = Infinity;
      let max = -Infinity;
      state.laps.forEach((lap, i) => {
        if (lap.splitCs < min) {
          min = lap.splitCs;
          fast = i;
        }
        if (lap.splitCs > max) {
          max = lap.splitCs;
          slow = i;
        }
      });
      if (min === max) slow = -1; /* identical splits: just tag the first */
    }
    return { fast, slow };
  }

  function renderLaps() {
    if (lastRenderedLapCount === state.laps.length && state.laps.length === 0) {
      /* still make sure empty/visibility state is right */
      lapList.hidden = true;
      lapsEmpty.hidden = false;
      return;
    }
    lastRenderedLapCount = state.laps.length;
    const count = state.laps.length;
    lapList.hidden = count === 0;
    lapsEmpty.hidden = count > 0;
    lapList.textContent = '';

    if (!count) return;

    const { fast, slow } = lapBounds();
    const frag = document.createDocumentFragment();
    /* Newest first. */
    for (let i = count - 1; i >= 0; i--) {
      const lap = state.laps[i];
      const li = document.createElement('li');
      li.className = 'sw-lap' + (i === count - 1 ? ' is-latest' : '');

      const n = document.createElement('span');
      n.className = 'sw-lap-n';
      n.textContent = pad2(i + 1);

      const split = document.createElement('span');
      split.className = 'sw-lap-split';
      split.textContent = lapText(lap.splitCs);

      const total = document.createElement('span');
      total.className = 'sw-lap-total';
      total.textContent = lapText(lap.totalCs);

      const tagCell = document.createElement('span');
      tagCell.className = 'sw-lap-tagcell';
      if (i === fast) {
        const tag = document.createElement('span');
        tag.className = 'sw-tag is-fastest';
        tag.textContent = 'Fastest';
        tagCell.appendChild(tag);
      } else if (i === slow) {
        const tag = document.createElement('span');
        tag.className = 'sw-tag is-slowest';
        tag.textContent = 'Slowest';
        tagCell.appendChild(tag);
      }

      li.append(n, split, total, tagCell);
      frag.appendChild(li);
    }
    lapList.appendChild(frag);
  }

  /* ---------------- Render ---------------- */
  function render() {
    const ms = nowElapsed();
    const t = clockText(ms);
    const key = t.h + t.m + t.s + t.cs;
    if (key !== lastText) {
      lastText = key;
      outH.textContent = t.h;
      outM.textContent = t.m;
      outS.textContent = t.s;
      outCs.textContent = t.cs;
    }

    /* Announce the running time to assistive tech at most once a second. */
    const spokenKey = state.running ? t.h + t.m + t.s : state.elapsedMs + ':' + key;
    if (spokenKey !== lastSpokenKey) {
      lastSpokenKey = spokenKey;
      display.setAttribute('aria-label', 'Stopwatch at ' + spoken(ms));
    }

    const m = mode();
    if (m !== lastStatus) {
      lastStatus = m;
      const running = m === 'running';
      panel.dataset.swState = m;
      statusText.textContent = MODE_TEXT[m];
      toggleBtn.dataset.mode = running ? 'running' : 'idle';
      toggleLabel.textContent = running ? 'Pause' : m === 'paused' ? 'Resume' : 'Start';
      toggleBtn.setAttribute(
        'aria-label',
        running ? 'Pause stopwatch' : m === 'paused' ? 'Resume stopwatch' : 'Start stopwatch'
      );
      lapBtn.disabled = !running;
      resetBtn.disabled = m === 'ready';
    }
  }

  /* ---------------- Controls ---------------- */
  function start() {
    if (state.running) return;
    state.running = true;
    runOrigin = performance.now();
    /* start from existing elapsed (resume) or zero */
    render();

    const loop = function () {
      if (!state.running) return;
      const ms = nowElapsed();
      render();
      if (ms >= MAX_MS) {
        finishRun();
        return;
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
  }

  function captureElapsed() {
    if (!state.running) return;
    state.elapsedMs = nowElapsed();
  }

  function pause() {
    if (!state.running) return;
    captureElapsed();
    state.running = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    render();
  }

  function finishRun() {
    captureElapsed();
    state.running = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    render();
  }

  function reset() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    state.running = false;
    state.elapsedMs = 0;
    state.laps = [];
    lastText = '';
    lastSpokenKey = '';
    lastRenderedLapCount = -1;
    renderLaps();
    render();
  }

  function recordLap() {
    if (!state.running) return;
    const totalCs = Math.floor(Math.min(nowElapsed(), MAX_MS + 9) / 10);
    if (totalCs <= 0) return;
    const prev = state.laps.length ? state.laps[state.laps.length - 1].totalCs : 0;
    const splitCs = totalCs - prev;
    if (splitCs <= 0) return;
    state.laps.push({ splitCs, totalCs });
    renderLaps();
    announce.textContent = 'Lap ' + state.laps.length + ': ' + lapText(splitCs) + ' split, ' + lapText(totalCs) + ' total.';
  }

  toggleBtn.addEventListener('click', function () {
    if (state.running) pause();
    else start();
  });
  lapBtn.addEventListener('click', recordLap);
  resetBtn.addEventListener('click', reset);

  /* ---------------- Go ---------------- */
  renderLaps();
  render();
})();
