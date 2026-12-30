/* ============================================================
   TEMPO — Countdown timer
   Wall-clock accuracy, pause / resume, presets, custom fields,
   persisted duration & chime preference, and a gentle Web Audio
   chime when the countdown reaches zero.
   ============================================================ */
(function () {
  'use strict';

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const pad2 = (n) => String(n).padStart(2, '0');

  const panel = $('#timerPanel');
  if (!panel) return;

  const STORE_DURATION = 'tempo-timer-duration';
  const STORE_SOUND = 'tempo-timer-sound';
  const MAX_SECONDS = 23 * 3600 + 59 * 60 + 59;
  const DEFAULT_SECONDS = 5 * 60;
  const BASE_TITLE = document.title;

  const display = $('#timerDisplay');
  const tHours = $('#tHours');
  const tMinutes = $('#tMinutes');
  const tSeconds = $('#tSeconds');
  const toggleBtn = $('#timerToggle');
  const toggleLabel = $('#timerToggleLabel');
  const resetBtn = $('#timerReset');
  const statusText = $('#timerStatusText');
  const track = $('#timerTrack');
  const fill = $('#timerFill');
  const elapsedOut = $('#timerElapsed');
  const remainingOut = $('#timerRemaining');
  const soundBtn = $('#timerSound');
  const inputs = { h: $('#timerHours'), m: $('#timerMinutes'), s: $('#timerSeconds') };
  const fieldList = [inputs.h, inputs.m, inputs.s];
  const presets = $$('[data-preset]', panel);

  function readStore(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (err) {
      return fallback;
    }
  }
  function writeStore(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (err) {
      /* storage may be blocked — the timer still works */
    }
  }

  function clampInt(value, min, max) {
    const n = parseInt(value, 10);
    if (!Number.isFinite(n)) return 0;
    return Math.min(max, Math.max(min, n));
  }

  function readInputs() {
    return (
      clampInt(inputs.h.value, 0, 23) * 3600 +
      clampInt(inputs.m.value, 0, 59) * 60 +
      clampInt(inputs.s.value, 0, 59)
    );
  }
  function writeInputs(total) {
    inputs.h.value = pad2(Math.floor(total / 3600));
    inputs.m.value = pad2(Math.floor((total % 3600) / 60));
    inputs.s.value = pad2(total % 60);
  }
  function normalizeInputs() {
    inputs.h.value = pad2(clampInt(inputs.h.value, 0, 23));
    inputs.m.value = pad2(clampInt(inputs.m.value, 0, 59));
    inputs.s.value = pad2(clampInt(inputs.s.value, 0, 59));
  }

  /* ---------------- State ---------------- */
  let initial = parseInt(readStore(STORE_DURATION, String(DEFAULT_SECONDS)), 10);
  if (!Number.isFinite(initial) || initial <= 0) initial = DEFAULT_SECONDS;
  initial = Math.min(MAX_SECONDS, initial);

  const state = {
    duration: initial, /* seconds */
    remainingMs: initial * 1000,
    running: false,
    finished: false,
    endAt: 0,
    sound: readStore(STORE_SOUND, 'on') !== 'off'
  };

  let rafId = 0;
  let deadlineId = 0;
  let audioCtx = null;
  let lastClockKey = '';
  let lastStatus = '';

  const durationMs = () => state.duration * 1000;

  function statusKey() {
    if (state.running) return 'running';
    if (state.finished) return 'finished';
    if (state.duration <= 0) return 'empty';
    if (state.remainingMs < durationMs() - 0.5) return 'paused';
    return 'ready';
  }

  const STATUS_TEXT = {
    ready: 'Ready',
    running: 'Running',
    paused: 'Paused',
    finished: "Time's up",
    empty: 'Set a time'
  };

  function spoken(total) {
    const s = Math.max(0, Math.round(total));
    if (s === 0) return '0 seconds';
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const parts = [];
    if (h) parts.push(h + (h === 1 ? ' hour' : ' hours'));
    if (m) parts.push(m + (m === 1 ? ' minute' : ' minutes'));
    if (sec) parts.push(sec + (sec === 1 ? ' second' : ' seconds'));
    return parts.join(' ');
  }

  /* Compact label for the track ends: M:SS or H:MM:SS (or MM:SS under an hour). */
  function compact(total) {
    const s = Math.max(0, Math.round(total));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) return h + ':' + pad2(m) + ':' + pad2(sec);
    return pad2(m) + ':' + pad2(sec);
  }

  function syncTitle() {
    const want = state.finished ? "Time's up — Tempo" : BASE_TITLE;
    if (document.title !== want) document.title = want;
  }

  function syncPresets() {
    presets.forEach((chip) => {
      chip.setAttribute('aria-pressed', String(Number(chip.dataset.preset) === state.duration));
    });
  }

  /* ---------------- Render ---------------- */
  function render() {
    const mode = statusKey();
    const total = durationMs();
    const remainMs = Math.max(0, Math.min(total, state.remainingMs));
    const shown = remainMs <= 0 ? 0 : Math.ceil(remainMs / 1000 - 1e-9);

    const hh = pad2(Math.floor(shown / 3600));
    const mm = pad2(Math.floor((shown % 3600) / 60));
    const ss = pad2(shown % 60);

    const key = hh + mm + ss;
    if (key !== lastClockKey) {
      lastClockKey = key;
      tHours.textContent = hh;
      tMinutes.textContent = mm;
      tSeconds.textContent = ss;
      display.setAttribute(
        'aria-label',
        state.finished ? 'Countdown finished' : spoken(shown) + ' remaining'
      );
    }
    display.classList.toggle('is-final', state.running && remainMs > 0 && remainMs <= 10000);

    const pct = total > 0 ? Math.min(1, Math.max(0, (total - remainMs) / total)) : 0;
    fill.style.width = (pct * 100).toFixed(2) + '%';
    track.classList.toggle('is-empty', pct <= 0);

    /* Let the clock face mirror the countdown (ring + panel pill). */
    document.dispatchEvent(
      new CustomEvent('tempo:countdown', {
        detail: { state: mode, remainingMs: remainMs, durationMs: total }
      })
    );

    const remainingSeconds = remainMs <= 0 ? 0 : Math.ceil(remainMs / 1000 - 1e-9);
    const elapsedSeconds = Math.min(state.duration, Math.floor((total - remainMs) / 1000 + 1e-9));
    elapsedOut.textContent = compact(elapsedSeconds);
    remainingOut.textContent = compact(remainingSeconds);

    const pctRounded = Math.round(pct * 100);
    track.setAttribute('aria-valuenow', String(pctRounded));
    track.setAttribute(
      'aria-valuetext',
      pctRounded + ' percent elapsed, ' + spoken(remainingSeconds) + ' remaining'
    );

    if (mode !== lastStatus) {
      lastStatus = mode;
      const running = mode === 'running';
      panel.dataset.state = mode;
      statusText.textContent = STATUS_TEXT[mode];

      toggleBtn.dataset.mode = running ? 'running' : mode === 'finished' ? 'finished' : 'idle';
      toggleLabel.textContent = running
        ? 'Pause'
        : mode === 'finished'
          ? 'Restart'
          : mode === 'paused'
            ? 'Resume'
            : 'Start';
      toggleBtn.setAttribute(
        'aria-label',
        running
          ? 'Pause countdown'
          : mode === 'finished'
            ? 'Restart countdown'
            : mode === 'paused'
              ? 'Resume countdown'
              : 'Start countdown'
      );
      toggleBtn.disabled = mode === 'empty';
      resetBtn.disabled = mode === 'ready' || mode === 'empty';
      fieldList.forEach((input) => {
        input.disabled = running;
      });
      presets.forEach((chip) => {
        chip.disabled = running;
      });
    }
  }

  /* ---------------- Audio ---------------- */
  function getCtx() {
    if (audioCtx) return audioCtx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      audioCtx = new AC();
    } catch (err) {
      return null;
    }
    return audioCtx;
  }

  function primeAudio() {
    if (!state.sound) return;
    const ctx = getCtx();
    if (ctx && ctx.state === 'suspended') {
      const attempt = ctx.resume();
      if (attempt && attempt.catch) attempt.catch(function () {});
    }
  }

  /* Two rising A-major arpeggios with a soft octave shimmer. */
  function playChime() {
    if (!state.sound) return;
    const ctx = getCtx();
    if (!ctx) return;
    primeAudio();

    const t0 = ctx.currentTime + 0.06;
    const notes = [
      [880.0, 0.0], [1108.73, 0.16], [1318.51, 0.32], [1760.0, 0.5],
      [880.0, 1.1], [1108.73, 1.26], [1318.51, 1.42], [1760.0, 1.6]
    ];

    notes.forEach((note) => {
      const freq = note[0];
      const start = t0 + note[1];
      const osc = ctx.createOscillator();
      const shimmer = ctx.createOscillator();
      const shimmerGain = ctx.createGain();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(freq * 2, start);
      shimmerGain.gain.setValueAtTime(0.14, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.2, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.95);

      shimmer.connect(shimmerGain);
      shimmerGain.connect(gain);
      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      shimmer.start(start);
      osc.stop(start + 1);
      shimmer.stop(start + 1);
    });
  }

  function renderSound() {
    soundBtn.setAttribute('aria-pressed', String(state.sound));
    soundBtn.title = state.sound ? 'Chime on — click to mute' : 'Chime off — click to unmute';
  }

  /* ---------------- Clockwork ---------------- */
  function stopLoops() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (deadlineId) {
      clearTimeout(deadlineId);
      deadlineId = 0;
    }
  }

  function finish() {
    if (!state.running) return;
    state.running = false;
    state.finished = true;
    state.remainingMs = 0;
    stopLoops();
    syncTitle();
    playChime();
    render();
  }

  /* A timeout keeps the finish on time even when rAF is paused in a hidden tab. */
  function onDeadline() {
    deadlineId = 0;
    if (!state.running) return;
    const left = state.endAt - Date.now();
    if (left > 24) {
      deadlineId = setTimeout(onDeadline, left);
      return;
    }
    finish();
  }

  function scheduleDeadline() {
    if (deadlineId) {
      clearTimeout(deadlineId);
      deadlineId = 0;
    }
    if (!state.running) return;
    const left = Math.max(0, state.endAt - Date.now());
    deadlineId = setTimeout(onDeadline, left + 20);
  }

  function start() {
    if (state.running || state.duration <= 0) return;
    primeAudio();

    if (state.finished || state.remainingMs <= 0 || state.remainingMs >= durationMs()) {
      state.remainingMs = durationMs();
    }
    state.finished = false;
    state.running = true;
    state.endAt = Date.now() + state.remainingMs;
    syncTitle();
    scheduleDeadline();
    render();

    const loop = function () {
      if (!state.running) return;
      const left = state.endAt - Date.now();
      if (left <= 0) {
        finish();
        return;
      }
      state.remainingMs = left;
      render();
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
  }

  function pause() {
    if (!state.running) return;
    const left = state.endAt - Date.now();
    if (left <= 0) {
      finish();
      return;
    }
    state.remainingMs = left;
    state.running = false;
    stopLoops();
    render();
  }

  /* Any duration edit resets the timer to the new full length. */
  function setDuration(totalSeconds, opts) {
    if (state.running) return;
    const total = Math.max(0, Math.min(MAX_SECONDS, Math.round(totalSeconds)));
    state.running = false;
    state.finished = false;
    state.duration = total;
    state.remainingMs = total * 1000;
    stopLoops();
    syncTitle();
    if (total > 0) writeStore(STORE_DURATION, String(total));
    if (opts && opts.syncInputs) writeInputs(total);
    syncPresets();
    render();
  }

  function resetAll() {
    stopLoops();
    state.running = false;
    state.finished = false;
    state.remainingMs = durationMs();
    syncTitle();
    render();
  }

  /* ---------------- Events ---------------- */
  toggleBtn.addEventListener('click', function () {
    if (state.running) pause();
    else start();
  });

  resetBtn.addEventListener('click', resetAll);

  presets.forEach((chip) => {
    chip.addEventListener('click', function () {
      if (state.running) return;
      setDuration(Number(chip.dataset.preset) || 0, { syncInputs: true });
    });
  });

  fieldList.forEach((input) => {
    input.addEventListener('input', function () {
      if (state.running) return;
      setDuration(readInputs(), { syncInputs: false });
    });
    input.addEventListener('blur', function () {
      if (state.running) return;
      normalizeInputs();
      setDuration(readInputs(), { syncInputs: false });
    });
    input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') input.blur();
    });
  });

  soundBtn.addEventListener('click', function () {
    state.sound = !state.sound;
    writeStore(STORE_SOUND, state.sound ? 'on' : 'off');
    if (state.sound) primeAudio();
    renderSound();
  });

  /* Returning to a hidden tab: sync immediately instead of waiting a frame. */
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || !state.running) return;
    const left = state.endAt - Date.now();
    if (left <= 0) finish();
  });

  /* ---------------- Go ---------------- */
  writeInputs(state.duration);
  syncPresets();
  renderSound();
  render();
})();
