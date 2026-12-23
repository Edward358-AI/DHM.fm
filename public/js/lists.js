import { choose, wireChoice } from './controls.js';
import { onSwap, setCookie, showRows } from './page.js';

const $ = (selector) => document.querySelector(selector);

// Show 50 / Show 10. The server always sends ten open, so open lists are opened again after a refresh.
const expanded = new Set();
function applyExpanded() {
  for (const list of document.querySelectorAll('[data-ranked-list]')) {
    const open = expanded.has(list.dataset.rankedList);
    const button = list.querySelector('[data-expand]');
    if (!button) continue;
    list.querySelectorAll('[data-rank-row]').forEach((row, i) => (row.hidden = !open && i >= 10));
    button.textContent = open ? 'Show 10' : button.dataset.expand;
    button.setAttribute('aria-expanded', String(open));
  }
}
onSwap(applyExpanded);

const sheet = $('#source-sheet');
document.addEventListener('click', async (e) => {
  const expand = e.target.closest('[data-expand]');
  const more = e.target.closest('[data-more]');
  if (expand) {
    const kind = expand.closest('[data-ranked-list]').dataset.rankedList;
    if (!expanded.delete(kind)) expanded.add(kind);
    applyExpanded();
  } else if (more) {
    more.disabled = true;
    const { more: param, next } = more.dataset;
    await showRows(param, next);
    more.disabled = false;
    $(`[data-more="${param}"]`)?.focus({ preventScroll: true });
  } else if (e.target.closest('[data-open-source-sheet]')) {
    sheet.showModal();
  } else if (e.target === sheet) {
    // The dialog itself is only hit outside its content.
    sheet.close();
  }
});

// Tracks, Artists, Albums
const topGroup = $('[data-seg="top"]');
const topSelect = $('[data-top-select]');
function showTop(kind) {
  for (const panel of document.querySelectorAll('[data-top-panel]')) panel.hidden = panel.dataset.topPanel !== kind;
  topSelect.value = kind;
  choose(topGroup, topGroup.querySelector(`[data-value="${kind}"]`));
}
if (topGroup) {
  wireChoice(topGroup, (btn) => showTop(btn.dataset.value));
  topSelect.addEventListener('change', () => showTop(topSelect.value));
  showTop(topSelect.value);
}

// Phone: Overview, Top, Recent, and the floating bar for the song playing now.
const split = $('.split');
const tabs = $('[data-dash-tabs]');
const card = $('[data-np-card]');
const dock = $('[data-np-dock]');
if (tabs) {
  let cardInView = true;
  const placeDock = () => dock.classList.toggle('is-visible', split.dataset.dash !== 'overview' || !cardInView);
  const showTab = (btn) => {
    split.dataset.dash = btn.dataset.dashTab;
    setCookie('dhm_tab', btn.dataset.dashTab);
    placeDock();
  };
  wireChoice(tabs, (btn) => {
    showTab(btn);
    scrollTo(0, 0);
  });
  new IntersectionObserver(
    ([entry]) => {
      cardInView = entry.isIntersecting;
      placeDock();
    },
    { threshold: 0.1 },
  ).observe(card);
  dock.addEventListener('click', () => {
    const overview = tabs.querySelector('[data-dash-tab="overview"]');
    choose(tabs, overview);
    showTab(overview);
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  placeDock();
}
