/**
 * Split a millisecond duration into odometer drum digit strings.
 * Supported units: 'dhm' (default), 'hm', 'm'.
 * @param {number} ms
 * @param {'dhm' | 'hm' | 'm'} [unit]
 * @returns {{ days: string | null, hours: string | null, minutes: string }}
 */
export function drumDigits(ms, unit = 'dhm') {
  const totalMin = Math.floor(Math.max(0, Number(ms) || 0) / 60_000);
  if (unit === 'm') {
    return {
      days: null,
      hours: null,
      minutes: String(totalMin).padStart(6, '0'),
    };
  }
  const totalHours = Math.floor(totalMin / 60);
  const minutes = totalMin % 60;
  if (unit === 'hm') {
    return {
      days: null,
      hours: String(totalHours).padStart(4, '0'),
      minutes: String(minutes).padStart(2, '0'),
    };
  }
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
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
    const unitEl = group.querySelector('.counter-unit');
    for (const d of existing) d.remove();
    for (let i = 0; i < str.length; i++) {
      const drum = buildDrum('0', unlitFlags[i]);
      group.insertBefore(drum, unitEl);
    }
  }
  return [...group.querySelectorAll('.drum')];
}

/**
 * Roll a counter element to a new millisecond total.
 * @param {HTMLElement} el
 * @param {number} ms
 * @param {{ durationMs?: number, instant?: boolean, staggerMs?: number, fromZero?: boolean, srText?: string, unit?: 'dhm' | 'hm' | 'm' }} [o]
 */
export function rollTo(el, ms, o = {}) {
  if (!el) return;
  const durationMs = o.durationMs ?? 720;
  const staggerMs = o.staggerMs ?? 50;
  const unit = o.unit || el.dataset.unit || 'dhm';
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const instant = Boolean(o.instant);

  const d = drumDigits(ms, unit);
  const all = (d.days ?? '') + (d.hours ?? '') + d.minutes;
  el.dataset.unit = unit;
  el.dataset.ms = String(Math.max(0, Math.floor(ms)));
  el.classList.toggle('counter--4d', all.length >= 8);

  const firstNonZero = all.search(/[1-9]/);
  const litStart = firstNonZero === -1 ? all.length - 1 : firstNonZero;
  const unlit = [...all].map((_, i) => i < litStart);

  const dayGroup = el.querySelector('[data-counter-group="days"]');
  const hourGroup = el.querySelector('[data-counter-group="hours"]');
  const minGroup = el.querySelector('[data-counter-group="minutes"]');
  if (!dayGroup || !hourGroup || !minGroup) return;

  dayGroup.hidden = d.days === null;
  hourGroup.hidden = d.hours === null;

  let offset = 0;
  const drums = [];
  if (d.days !== null) {
    drums.push(...syncGroupDrums(dayGroup, d.days, unlit.slice(offset, offset + d.days.length)));
    offset += d.days.length;
  }
  if (d.hours !== null) {
    drums.push(...syncGroupDrums(hourGroup, d.hours, unlit.slice(offset, offset + d.hours.length)));
    offset += d.hours.length;
  }
  const minDrums = syncGroupDrums(minGroup, d.minutes, unlit.slice(offset));
  minDrums.forEach((drum, i) => {
    const fromRight = d.minutes.length - 1 - i;
    drum.classList.toggle('drum--sep', unit === 'm' && fromRight > 0 && fromRight % 3 === 0);
  });
  drums.push(...minDrums);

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
