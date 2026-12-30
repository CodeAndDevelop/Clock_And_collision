/* ============================================================
   TEMPO — Timepiece
   Analog face (smooth sweep), digital readout, day progress
   and independent world clocks. Timezone-aware via Intl.
   ============================================================ */
(function () {
  'use strict';

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const pad = (n) => String(n).padStart(2, '0');
  const STORE_TZ = 'tempo-timezone';
  const STORE_FMT = 'tempo-format';

  function readStore(key, fallback) {
    try {
      return localStorage.getItem(key) || fallback;
    } catch (err) {
      return fallback;
    }
  }
  function writeStore(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (err) {
      /* storage may be blocked — the page still works */
    }
  }

  /* ---------------- Elements ---------------- */
  const select = $('#timezoneSelect');
  const zoneChip = $('#zoneChip');
  const panelZone = $('#panelZone');
  const digZoneName = $('#digZoneName');
  const zoneHint = $('#zoneHint');

  const hourHand = $('#hourHand');
  const minuteHand = $('#minuteHand');
  const secondHand = $('#secondHand');
  const secondArc = $('#secondArc');
  const dialDate = $('#dialDate');
  const clockDesc = $('#clockDesc');

  const digHours = $('#digHours');
  const digMinutes = $('#digMinutes');
  const digSeconds = $('#digSeconds');
  const meridiem = $('#meridiem');
  const digWeekday = $('#digWeekday');
  const digDate = $('#digDate');
  const digitalTime = $('#digitalTime');
  const dayFill = $('#dayFill');
  const dayPercent = $('#dayPercent');
  const dayTrack = $('#dayTrack');
  const formatButtons = $$('[data-format]');

  const localZone = (function () {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch (err) {
      return 'UTC';
    }
  })();

  /* ---------------- Timezone helpers ---------------- */
  const timeFormatters = new Map();
  function partsFor(zone, date) {
    let fmt = timeFormatters.get(zone);
    if (!fmt) {
      fmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: zone,
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23'
      });
      timeFormatters.set(zone, fmt);
    }
    const out = {};
    fmt.formatToParts(date).forEach((part) => {
      out[part.type] = part.value;
    });
    const hour = parseInt(out.hour, 10) % 24;
    const minute = parseInt(out.minute, 10);
    const second = parseInt(out.second, 10);
    return {
      zone,
      year: parseInt(out.year, 10),
      month: parseInt(out.month, 10),
      day: parseInt(out.day, 10),
      weekday: out.weekday,
      monthName: out.month,
      hour,
      minute,
      second
    };
  }

  function offsetLabel(zone, date) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        timeZoneName: 'shortOffset'
      }).formatToParts(date);
      const name = (parts.find((p) => p.type === 'timeZoneName') || {}).value || 'GMT';
      const match = name.match(/(?:GMT|UTC)([+-])(\d{1,2})(?::?(\d{2}))?/);
      if (!match) return 'UTC+00:00';
      return 'UTC' + match[1] + pad(match[2]) + ':' + (match[3] || '00');
    } catch (err) {
      return 'UTC+00:00';
    }
  }

  function dayNumber(p) {
    return Math.round(Date.UTC(p.year, p.month - 1, p.day) / 86400000);
  }

  /* Some ICU builds still return older CLDR spellings — prefer current names. */
  const CITY_ALIASES = {
    Katmandu: 'Kathmandu',
    Calcutta: 'Kolkata',
    Saigon: 'Ho Chi Minh City',
    Kiev: 'Kyiv'
  };

  function prettyZone(zone) {
    return String(zone).replace(/_/g, ' ').replace(/Katmandu/g, 'Kathmandu');
  }

  function cityFromZone(zone) {
    const raw = String(zone).split('/').pop() || 'Local';
    const tail = raw.replace(/_/g, ' ');
    return CITY_ALIASES[tail] || tail;
  }

  /* ---------------- State ---------------- */
  const state = {
    zone: readStore(STORE_TZ, 'local'),
    format: readStore(STORE_FMT, '12') === '24' ? '24' : '12'
  };

  const zoneNames = new Map();
  if (select) {
    Array.from(select.options).forEach((opt) => zoneNames.set(opt.value, opt.textContent));
    if (!zoneNames.has(state.zone)) state.zone = 'local';
    select.value = state.zone;
  }

  function activeZone() {
    return state.zone === 'local' ? localZone : state.zone;
  }

  function zoneTitle(zone) {
    if (zone === 'local') return `Local · ${cityFromZone(localZone)}`;
    return cityFromZone(zone);
  }

  function zoneLongName(zone) {
    if (zone === 'local') return `Local time · ${cityFromZone(localZone)}`;
    const text = zoneNames.get(zone) || cityFromZone(zone);
    return text.replace(' — ', ' · ');
  }

  /* ---------------- Build analog ticks ---------------- */
  (function buildTicks() {
    const group = $('#ticks');
    if (!group) return;
    const NS = 'http://www.w3.org/2000/svg';
    const cx = 200;
    const cy = 200;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 60; i++) {
      const angle = (i * 6 * Math.PI) / 180;
      const isQuarter = i % 15 === 0;
      const isMajor = i % 5 === 0;
      const outer = 175;
      const inner = isQuarter ? 152 : isMajor ? 158 : 167;
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', (cx + Math.sin(angle) * inner).toFixed(2));
      line.setAttribute('y1', (cy - Math.cos(angle) * inner).toFixed(2));
      line.setAttribute('x2', (cx + Math.sin(angle) * outer).toFixed(2));
      line.setAttribute('y2', (cy - Math.cos(angle) * outer).toFixed(2));
      line.setAttribute('class', 'tick ' + (isQuarter ? 'tick-quarter' : isMajor ? 'tick-major' : 'tick-minor'));
      frag.appendChild(line);
    }
    group.appendChild(frag);
  })();

  const ARC_LENGTH = 2 * Math.PI * 190;
  if (secondArc) {
    secondArc.setAttribute('stroke-dasharray', ARC_LENGTH.toFixed(2));
    secondArc.setAttribute('stroke-dashoffset', '0');
  }

  /* ---------------- World clock bindings ---------------- */
  const worldCards = $$('.world-card').map((card) => ({
    zone: card.dataset.zone,
    time: $('[data-time]', card),
    day: $('[data-day]', card),
    offset: $('[data-offset]', card),
    miniHour: $('[data-mini-hour]', card),
    miniMinute: $('[data-mini-minute]', card)
  }));

  /* ---------------- Format toggle ---------------- */
  function syncFormatButtons() {
    formatButtons.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.format === state.format));
    });
  }
  syncFormatButtons();

  formatButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.format = btn.dataset.format === '24' ? '24' : '12';
      syncFormatButtons();
      writeStore(STORE_FMT, state.format);
      lastTickKey = '';
      updateSlow(new Date());
    });
  });

  if (select) {
    select.addEventListener('change', () => {
      state.zone = select.value;
      writeStore(STORE_TZ, state.zone);
      lastTickKey = '';
      updateSlow(new Date());
    });
  }

  /* ---------------- Update: once per second ---------------- */
  let lastTickKey = '';

  function updateSlow(date) {
    const zone = activeZone();
    const p = partsFor(zone, date);
    const key = [zone, p.year, p.month, p.day, p.hour, p.minute, p.second, state.format].join('|');
    if (key === lastTickKey) return;
    lastTickKey = key;

    const is12 = state.format === '12';
    const displayHour = is12 ? p.hour % 12 || 12 : p.hour;
    const ampm = p.hour < 12 ? 'AM' : 'PM';
    const hh = pad(displayHour);
    const mm = pad(p.minute);
    const ss = pad(p.second);

    /* Digital readout */
    if (digHours) digHours.textContent = hh;
    if (digMinutes) digMinutes.textContent = mm;
    if (digSeconds) digSeconds.textContent = ss;
    if (meridiem) {
      meridiem.textContent = ampm;
      meridiem.classList.toggle('is-hidden', !is12);
    }
    if (digWeekday) digWeekday.textContent = p.weekday;
    if (digDate) digDate.textContent = `${p.day} ${p.monthName} ${p.year}`;
    if (digitalTime) digitalTime.setAttribute('aria-label', `${is12 ? displayHour : hh}:${mm}:${ss}${is12 ? ' ' + ampm : ''}`);

    /* Labels + offsets */
    const offset = offsetLabel(zone, date);
    if (zoneChip) zoneChip.textContent = offset;
    if (panelZone) panelZone.textContent = zoneTitle(state.zone);
    if (digZoneName) digZoneName.textContent = zoneLongName(state.zone);
    if (zoneHint) {
      zoneHint.textContent =
        state.zone === 'local'
          ? `Using your device's timezone (${prettyZone(localZone)}).`
          : `Showing ${cityFromZone(zone)} time, currently ${offset}.`;
    }
    if (dialDate) dialDate.textContent = pad(p.day);
    if (clockDesc) {
      clockDesc.textContent = `Analog clock showing ${hh}:${mm} ${ampm} in ${cityFromZone(zone)}.`;
    }

    /* Day progress */
    const elapsed = p.hour * 3600 + p.minute * 60 + p.second;
    const pct = Math.min(100, (elapsed / 86400) * 100);
    if (dayFill) dayFill.style.width = pct.toFixed(3) + '%';
    if (dayPercent) dayPercent.textContent = Math.round(pct) + '%';
    if (dayTrack) {
      dayTrack.setAttribute('aria-valuenow', String(Math.round(pct)));
      dayTrack.setAttribute('aria-valuetext', `${Math.round(pct)} percent of the day elapsed`);
    }

    /* World clocks */
    const viewerDay = dayNumber(partsFor(localZone, date));
    worldCards.forEach((card) => {
      const wp = partsFor(card.zone, date);
      const wHour = wp.hour % 12 || 12;
      const wAmPm = wp.hour < 12 ? 'AM' : 'PM';
      if (card.time) {
        card.time.innerHTML =
          `${pad(wHour)}:${pad(wp.minute)}<span class="w-sec">:${pad(wp.second)}</span><span class="w-ampm">${wAmPm}</span>`;
      }
      if (card.offset) card.offset.textContent = offsetLabel(card.zone, date);
      if (card.day) {
        const diff = dayNumber(wp) - viewerDay;
        card.day.textContent = diff === 0 ? 'Same day as you' : diff === 1 ? 'A day ahead' : diff === -1 ? 'A day behind' : wp.weekday;
        card.day.title = `${wp.weekday}, ${wp.day} ${wp.monthName} ${wp.year}`;
      }
      if (card.miniHour) {
        const hAngle = ((wp.hour % 12) + wp.minute / 60 + wp.second / 3600) * 30;
        const mAngle = (wp.minute + wp.second / 60) * 6;
        card.miniHour.setAttribute('transform', `rotate(${hAngle.toFixed(3)} 24 24)`);
        card.miniMinute.setAttribute('transform', `rotate(${mAngle.toFixed(3)} 24 24)`);
      }
    });
  }

  /* ---------------- Frame loop: smooth analog hands ---------------- */
  function tick() {
    const now = new Date();
    const zone = activeZone();
    const p = partsFor(zone, now);
    const ms = now.getMilliseconds();

    const sec = p.second + ms / 1000;
    const minute = p.minute + sec / 60;
    const hour = (p.hour % 12) + minute / 60;

    if (hourHand) hourHand.setAttribute('transform', `rotate(${(hour * 30).toFixed(3)} 200 200)`);
    if (minuteHand) minuteHand.setAttribute('transform', `rotate(${(minute * 6).toFixed(3)} 200 200)`);
    if (secondHand) secondHand.setAttribute('transform', `rotate(${(sec * 6).toFixed(3)} 200 200)`);
    if (secondArc) {
      secondArc.setAttribute('stroke-dashoffset', (ARC_LENGTH * (1 - sec / 60)).toFixed(2));
    }

    updateSlow(now);
    window.requestAnimationFrame(tick);
  }

  /* ---------------- Countdown mirror on the clock ----------------
     timer.js emits `tempo:countdown` on every change. While a timer is
     running (or paused / finished) the analog face grows a coral ring
     that drains with the remaining time, and the panel swaps its
     "Sweep seconds" note for a live countdown pill that links to #timer. */
  const clockPanel = $('.clock-panel');
  const countdownArc = $('#countdownArc');
  const panelCountdownLink = $('#panelCountdown');
  const panelCountdownLabel = $('#panelCountdownLabel');
  const panelCountdownTime = $('#panelCountdownTime');
  const COUNTDOWN_ARC_LEN = 2 * Math.PI * 196.5;
  let lastCdLabel = null;
  let lastCdTime = null;

  if (countdownArc) {
    countdownArc.setAttribute('stroke-dasharray', COUNTDOWN_ARC_LEN.toFixed(2));
    countdownArc.setAttribute('stroke-dashoffset', '0');
  }

  function compactCountdown(totalSeconds) {
    const s = Math.max(0, Math.round(totalSeconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
  }

  document.addEventListener('tempo:countdown', (event) => {
    if (!clockPanel) return;
    const detail = event.detail || {};
    const mode = ['running', 'paused', 'finished'].includes(detail.state) ? detail.state : 'idle';
    if (clockPanel.dataset.countdown !== mode) clockPanel.dataset.countdown = mode;

    const total = Math.max(1, detail.durationMs || 1);
    const remain = Math.max(0, Math.min(total, detail.remainingMs || 0));
    if (countdownArc) {
      /* Full ring at start; drains clockwise to nothing at zero. */
      const offset = COUNTDOWN_ARC_LEN * (1 - remain / total);
      countdownArc.setAttribute('stroke-dashoffset', offset.toFixed(2));
    }

    const label = mode === 'running' ? 'Countdown' : mode === 'paused' ? 'Paused' : mode === 'finished' ? "Time's up" : '';
    const time = mode === 'running' || mode === 'paused' ? compactCountdown(Math.ceil(remain / 1000 - 1e-9)) : '';
    if (panelCountdownLabel && label !== lastCdLabel) {
      lastCdLabel = label;
      panelCountdownLabel.textContent = label;
    }
    if (panelCountdownTime && time !== lastCdTime) {
      lastCdTime = time;
      panelCountdownTime.textContent = time;
    }
    if (panelCountdownLink) {
      const spoken =
        mode === 'running'
          ? 'Countdown ' + time + ' remaining — go to the timer'
          : mode === 'paused'
            ? 'Countdown paused at ' + time + ' — go to the timer'
            : mode === 'finished'
              ? "Time's up — go to the timer"
              : 'Go to the countdown timer';
      if (panelCountdownLink.getAttribute('aria-label') !== spoken) {
        panelCountdownLink.setAttribute('aria-label', spoken);
      }
    }
  });

  /* Go */
  updateSlow(new Date());
  window.requestAnimationFrame(tick);
})();
