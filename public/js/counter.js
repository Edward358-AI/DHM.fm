/**
 * Split a millisecond duration into odometer drum digit strings.
 * Days are padded to at least 3 digits and expand past 999.
 * @param {number} ms
 * @returns {{ days: string, hours: string, minutes: string }}
 */
export function drumDigits(ms) {
  const totalMin = Math.floor(Math.max(0, Number(ms) || 0) / 60_000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const minutes = totalMin % 60;
  return {
    days: String(days).padStart(3, '0'),
    hours: String(hours).padStart(2, '0'),
    minutes: String(minutes).padStart(2, '0'),
  };
}

function buildDrum(digit, unlit) {
  const drum = document.createElement('span');
  drum.className = unlit ? 'drum drum--unlit' : 'drum';
  drum.dataset.digit = digit;
  const strip = document.createElement('span');
  strip.className = 'drum-strip';
  for (let i = 0; i <= 9; i++) {
    const cell = document.createElement('span');
    cell.className = 'drum-digit';
    cell.textContent = String(i);
    strip.appendChild(cell);
  }
  strip.style.transform = `translateY(-${Number(digit) * 10}%)`;
  drum.appendChild(strip);
  return drum;
}

function syncGroupDrums(group, str, unlitFlags) {
  const existing = [...group.querySelectorAll('.drum')];
  if (existing.length !== str.length) {
    const unit = group.querySelector('.counter-unit');
    for (const d of existing) d.remove();
    for (let i = 0; i < str.length; i++) {
      const drum = buildDrum('0', unlitFlags[i]);
      group.insertBefore(drum, unit);
    }
  }
  return [...group.querySelectorAll('.drum')];
}

/**
 * Roll a counter element to a new millisecond total.
 * @param {HTMLElement} el
 * @param {number} ms
 * @param {{ durationMs?: number, instant?: boolean, staggerMs?: number, fromZero?: boolean, srText?: string }} [o]
 */
export function rollTo(el, ms, o = {}) {
  if (!el) return;
  const durationMs = o.durationMs ?? 720;
  const staggerMs = o.staggerMs ?? 50;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const instant = Boolean(o.instant);

  const d = drumDigits(ms);
  el.classList.toggle('counter--4d', d.days.length >= 4);
  el.dataset.ms = String(Math.max(0, Math.floor(ms)));

  const all = d.days + d.hours + d.minutes;
  const firstNonZero = all.search(/[1-9]/);
  const litStart = firstNonZero === -1 ? all.length - 1 : firstNonZero;
  const unlit = [...all].map((_, i) => i < litStart);

  const dayGroup = el.querySelector('[data-counter-group="days"]');
  const hourGroup = el.querySelector('[data-counter-group="hours"]');
  const minGroup = el.querySelector('[data-counter-group="minutes"]');
  if (!dayGroup || !hourGroup || !minGroup) return;

  const dayDrums = syncGroupDrums(dayGroup, d.days, unlit.slice(0, d.days.length));
  const hourDrums = syncGroupDrums(hourGroup, d.hours, unlit.slice(d.days.length, d.days.length + 2));
  const minDrums = syncGroupDrums(minGroup, d.minutes, unlit.slice(d.days.length + 2));
  const drums = [...dayDrums, ...hourDrums, ...minDrums];

  const applyDigits = (useTransition) => {
    const total = drums.length;
    for (let i = 0; i < total; i++) {
      const drum = drums[i];
      const target = all[i];
      const prev = drum.dataset.digit ?? '0';
      const strip = drum.querySelector('.drum-strip');
      drum.classList.toggle('drum--unlit', unlit[i]);
      if (!strip) continue;
      if (!useTransition || target === prev) {
        strip.style.transition = 'none';
      } else {
        const delay = (total - 1 - i) * staggerMs;
        strip.style.transition = `transform ${durationMs}ms var(--ease) ${delay}ms`;
      }
      drum.dataset.digit = target;
      strip.style.transform = `translateY(-${Number(target) * 10}%)`;
    }
  };

  if (reduced && !instant) {
    el.classList.add('counter--fading');
    setTimeout(() => {
      applyDigits(false);
      el.classList.remove('counter--fading');
    }, 120);
  } else if (o.fromZero && !instant && !reduced) {
    for (const drum of drums) {
      const strip = drum.querySelector('.drum-strip');
      drum.dataset.digit = '0';
      if (strip) {
        strip.style.transition = 'none';
        strip.style.transform = 'translateY(0%)';
      }
    }
    void el.offsetWidth;
    applyDigits(true);
  } else {
    applyDigits(!instant);
  }

  if (o.srText) {
    const sr = el.querySelector('.sr-only');
    if (sr) sr.textContent = o.srText;
  }
}
