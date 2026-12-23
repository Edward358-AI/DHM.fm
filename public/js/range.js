import { wireChoice, placeThumb } from './controls.js';
import { rollTo } from './counter.js';
import { onSwap, reducedMotion, refreshOrOffline, setCookie } from './page.js';

const RANGE_COOKIES = { overview: 'dhm_range', top: 'dhm_top_range' };
const UNIT_COOKIES = { overview: 'dhm_unit', top: 'dhm_top_unit', recent: 'dhm_recent_unit' };
const TOP_LISTS = ['top-tracks', 'top-artists', 'top-albums'];

function pickRange(section, key) {
  const fields = document.querySelector(`[data-custom-range="${section}"]`);
  const from = fields.querySelector('[data-from]').value;
  const to = fields.querySelector('[data-to]').value;
  const custom = key === 'custom';
  const backwards = custom && from > to;
  fields.hidden = !custom;
  fields.querySelector('[data-custom-err]').hidden = !backwards;
  if (custom && (backwards || !from || !to)) return;

  setCookie(RANGE_COOKIES[section], custom ? `${from}_${to}` : key);
  if (section === 'overview') {
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set('range', key);
    if (custom) {
      url.searchParams.set('from', from);
      url.searchParams.set('to', to);
    }
    history.replaceState(null, '', url);
  }
  refreshOrOffline(section === 'top' ? { fade: TOP_LISTS } : { rollMs: 720, growBars: true });
}

function pickUnit(section, unit) {
  setCookie(UNIT_COOKIES[section], unit);
  refreshOrOffline({ rollMs: 480 });
}

const rangeGroup = document.querySelector('[data-seg="range"]');
if (rangeGroup) wireChoice(rangeGroup, (btn) => pickRange('overview', btn.dataset.value));

const unitGroup = document.querySelector('[data-unit-switch]');
if (unitGroup) wireChoice(unitGroup, (btn) => pickUnit('overview', btn.dataset.unit));

document.addEventListener('change', (e) => {
  const { rangeSelect, unitSelect, from, to } = e.target.dataset;
  if (rangeSelect) pickRange(rangeSelect, e.target.value);
  else if (unitSelect) pickUnit(unitSelect, e.target.value);
  else if (from ?? to) pickRange(from ?? to, 'custom');
});

onSwap((changed, o) => {
  if (rangeGroup) placeThumb(rangeGroup);
  if (!o.growBars || reducedMotion()) return;
  for (const bar of document.querySelectorAll('.bar-fill')) {
    bar.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], {
      duration: 320,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    });
  }
});

// Once per session the counter starts from zero.
const home = document.getElementById('home-counter');
if (home && !sessionStorage.getItem('dhm_rolled')) {
  sessionStorage.setItem('dhm_rolled', '1');
  if (!reducedMotion()) rollTo(home, Number(home.dataset.total), { fromZero: true });
}
