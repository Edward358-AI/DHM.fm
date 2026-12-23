// Every change on a page works the same way: ask the server for the page again and swap in the parts that differ.
// The server stays the only place that counts and formats.
import { rollTo } from './counter.js';

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Remembers a choice where the server can read it, so the next page is already right. */
export function setCookie(name, value) {
  document.cookie = `${name}=${value}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

const regions = () => (typeof document === 'undefined' ? [] : [...document.querySelectorAll('[data-swap]')]);
// What the server last sent for each part. The page itself drifts: rows expand, clocks tick.
const served = new Map(regions().map((el) => [el.dataset.swap, el.innerHTML]));
const rows = new Map();
const hooks = [];
let latest = 0;

/** Runs `fn` after parts of the page were replaced. */
export function onSwap(fn) {
  hooks.push(fn);
}

/** The state the page was last drawn with. Same shape as /api/live. */
export const drawnState = () => JSON.parse(document.body.dataset.liveState);

export const scrubbing = (el = document) => el.querySelector('.has-active') !== null;

export function setOffline(offline) {
  const banner = document.querySelector('[data-offline]');
  document.querySelector('[data-offline-time]').textContent = document.body.dataset.renderedTime;
  banner.hidden = !offline;
  document.body.classList.toggle('is-offline', offline);
}

/** Another tab can have picked something else. The controls must say what the numbers show. */
function syncControls(doc) {
  for (const fields of document.querySelectorAll('[data-custom-range]')) {
    // Unless someone is in the middle of picking dates.
    if (fields.contains(document.activeElement) || !fields.querySelector('[data-custom-err]').hidden) continue;
    fields.hidden = doc.querySelector(`[data-custom-range="${fields.dataset.customRange}"]`)?.hidden ?? true;
  }
  for (const el of document.querySelectorAll('[data-range-select], [data-unit-select]')) {
    const { rangeSelect, unitSelect } = el.dataset;
    const attr = rangeSelect ? `data-range-select="${rangeSelect}"` : `data-unit-select="${unitSelect}"`;
    el.value = doc.querySelector(`[${attr}]`)?.value ?? el.value;
  }
  for (const group of document.querySelectorAll('[data-unit-switch], [data-seg="range"]')) {
    const attr = group.dataset.seg ? '[data-seg="range"]' : '[data-unit-switch]';
    const now = doc.querySelector(`${attr} [aria-checked="true"]`);
    for (const btn of group.querySelectorAll('[role="radio"]')) {
      const on = btn.textContent === now?.textContent;
      btn.setAttribute('aria-checked', String(on));
      btn.tabIndex = on ? 0 : -1;
    }
  }
}

function syncCounters(doc, durationMs) {
  for (const el of document.querySelectorAll('[data-counter]')) {
    const next = doc.getElementById(el.id);
    if (!next) continue;
    el.dataset.total = next.dataset.total;
    el.toggleAttribute('data-live', next.hasAttribute('data-live'));
    for (const part of ['.sr-only', '.counter-caption', '.counter-meta']) {
      const from = next.querySelector(part);
      if (from) el.querySelector(part).textContent = from.textContent;
    }
    // While a bar is picked the counter shows that bar. It rolls to the new total when the pick is cleared.
    if (!scrubbing()) rollTo(el, Number(next.dataset.total), { unit: next.dataset.unit, durationMs });
  }
}

function swap(doc, o) {
  const changed = [];
  for (const el of regions()) {
    const name = el.dataset.swap;
    const next = doc.querySelector(`[data-swap="${name}"]`);
    if (!next || served.get(name) === next.innerHTML) continue;
    // Don't pull a part out from under someone using it. It catches up on a later refresh.
    if (o.quiet && (el.querySelector(':focus-visible') || scrubbing(el))) continue;
    served.set(name, next.innerHTML);
    el.replaceChildren(...next.childNodes);
    el.hidden = next.hidden;
    changed.push(name);
  }
  syncCounters(doc, o.rollMs);
  syncControls(doc);
  document.title = doc.title;
  Object.assign(document.body.dataset, doc.body.dataset);
  for (const fn of hooks) fn(changed, o);
}

/** The title of the song that just ended moves from the card to the top of Recent plays. */
async function swapWithMorph(doc, o) {
  const title = document.querySelector('.np-title');
  if (!title || !document.startViewTransition || reducedMotion()) return swap(doc, o);
  title.style.viewTransitionName = 'song';
  let row = null;
  const transition = document.startViewTransition(() => {
    title.style.viewTransitionName = '';
    swap(doc, o);
    row = document.querySelector('.play-title');
    if (row) row.style.viewTransitionName = 'song';
  });
  transition.ready.catch(() => {}); // The browser skips the animation in a hidden tab. The swap still happens.
  transition.finished.finally(() => {
    if (row) row.style.viewTransitionName = '';
  });
  await transition.updateCallbackDone;
}

/**
 * Draws the page again from the server. Rejects when the server can't be reached.
 * @param {{ quiet?: boolean, rollMs?: number, fade?: string[], growBars?: boolean, songEnded?: boolean }} [o]
 *   quiet: nobody asked for this one, so leave parts that are in use alone
 *   fade: parts that fade out and in because the person changed what they show
 */
export async function refresh(o = {}) {
  const ticket = ++latest;
  const url = new URL(location.href);
  for (const [param, n] of rows) url.searchParams.set(param, n);
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${res.status} from ${url.pathname}`);
  const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
  // A newer request was made meanwhile, or the server is asking for a login: this answer is no use.
  if (ticket !== latest) return;
  if (!doc.body.dataset.liveState) return location.reload();
  setOffline(false);

  const fading = reducedMotion() ? [] : regions().filter((el) => o.fade?.includes(el.dataset.swap));
  if (fading.length) {
    for (const el of fading) el.classList.add('is-swapping');
    await new Promise((r) => setTimeout(r, 160));
    if (ticket !== latest) return;
  }
  if (o.songEnded) await swapWithMorph(doc, o);
  else swap(doc, o);
  for (const el of regions()) el.classList.remove('is-swapping');
}

/** For something the person did: if the server is gone, say so instead of failing quietly. */
export async function refreshOrOffline(o) {
  try {
    await refresh(o);
  } catch (err) {
    console.error(err);
    setOffline(true);
  }
}

/** Shows more rows of a list, and keeps them through later refreshes. */
export function showRows(param, n) {
  rows.set(param, n);
  return refreshOrOffline();
}
