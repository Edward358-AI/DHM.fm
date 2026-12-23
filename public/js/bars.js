// Picking one bar (or one play on the track page's timeline) with a mouse, a thumb or the arrow keys.
import { rollTo } from './counter.js';
import { onSwap } from './page.js';

const wired = new WeakSet();
let clearPinned = null;

function indexAt(track, items, clientX) {
  const box = track.getBoundingClientRect();
  const x = (clientX - box.left) / Math.max(1, box.width);
  // Bars share the width evenly. Plays on the timeline sit where they happened, so find the nearest.
  if (!('rugTick' in items[0].dataset)) return Math.floor(x * items.length);
  let best = 0;
  items.forEach((item, i) => {
    const off = (el) => Math.abs(parseFloat(el.style.left) / 100 - x);
    if (off(item) < off(items[best])) best = i;
  });
  return best;
}

function wireChart(chart) {
  if (wired.has(chart)) return;
  wired.add(chart);
  const track = chart.querySelector('[data-track]');
  const readout = chart.querySelector('[data-readout]');
  const stepper = chart.querySelector('[data-stepper]');
  const items = [...track.children];
  const counter = chart.dataset.chart === 'bars' ? document.getElementById('home-counter') : null;
  let active = -1;
  let pinned = false;
  let press = null;

  function show(index, pin) {
    const next = Math.max(0, Math.min(items.length - 1, index));
    pinned = pin;
    if (pin) {
      if (clearPinned !== clear) clearPinned?.();
      clearPinned = clear;
    }
    if (next !== active) {
      items[active]?.classList.remove('is-active');
      active = next;
      const { label, ms } = items[active].dataset;
      items[active].classList.add('is-active');
      track.classList.add('has-active');
      track.setAttribute('aria-valuenow', String(active));
      track.setAttribute('aria-valuetext', label);
      readout.textContent = label;
      if (counter) rollTo(counter, Number(ms), { instant: true });
    }
    stepper.hidden = !pinned;
    stepper.querySelector('[data-step="-1"]').disabled = active === 0;
    stepper.querySelector('[data-step="1"]').disabled = active === items.length - 1;
  }

  function clear() {
    if (clearPinned === clear) clearPinned = null;
    if (active === -1) return;
    items[active].classList.remove('is-active');
    active = -1;
    pinned = false;
    track.classList.remove('has-active');
    readout.textContent = '\u00a0';
    stepper.hidden = true;
    if (counter) rollTo(counter, Number(counter.dataset.total), { durationMs: 480 });
  }

  track.addEventListener('pointerdown', (e) => {
    press = { x: e.clientX, y: e.clientY, dragging: false };
  });
  track.addEventListener('pointermove', (e) => {
    const index = indexAt(track, items, e.clientX);
    // The button can have been let go outside the chart.
    if (e.pointerType === 'mouse' && e.buttons === 0) press = null;
    if (press === null) {
      if (e.pointerType === 'mouse' && !pinned) show(index, false);
      return;
    }
    if (!press.dragging) {
      const dx = Math.abs(e.clientX - press.x);
      const dy = Math.abs(e.clientY - press.y);
      if (dx + dy < 6) return;
      // Up or down is the person scrolling the page.
      if (dy > dx && e.pointerType !== 'mouse') return void (press = null);
      press.dragging = true;
      track.setPointerCapture(e.pointerId);
    }
    show(index, true);
  });
  track.addEventListener('pointerup', (e) => {
    if (press === null) return;
    const { dragging } = press;
    press = null;
    if (dragging) return;
    const index = indexAt(track, items, e.clientX);
    if (pinned && index === active) clear();
    else show(index, true);
  });
  track.addEventListener('pointercancel', () => (press = null));
  track.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && press === null && !pinned) clear();
  });
  track.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (e.key === 'Escape') clear();
    if (!step) return;
    e.preventDefault();
    // The slider starts on its last bar, so the first key press shows that one.
    show(active === -1 ? items.length - 1 : active + step, true);
  });
  stepper.addEventListener('click', (e) => {
    const step = Number(e.target.closest('[data-step]')?.dataset.step ?? NaN);
    if (step === 0) clear();
    else if (step) show(active + step, true);
  });
}

const wireAll = () => document.querySelectorAll('[data-chart]').forEach(wireChart);
wireAll();
onSwap(wireAll);
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('[data-chart]')) clearPinned?.();
});
