import { drumDigits } from '../../public/js/counter.js';
import { escapeHtml, spokenDhm, type Unit } from '../format.ts';
import type { ImportPreview, ImportResult } from '../import/importer.ts';
import { countOf, formatCount, formatFullDate } from './dates.ts';
import type { Prefs } from './prefs.ts';

export const UNIT_LABELS: Record<Unit, string> = { dhm: 'd h m', hm: 'h m', m: 'm' };

function drum(digit: string, unlit: boolean, sep: boolean): string {
  let cells = '';
  for (let i = 0; i <= 9; i++) cells += `<span class="drum-digit">${i}</span>`;
  return `<span class="drum${unlit ? ' drum--unlit' : ''}${sep ? ' drum--sep' : ''}" data-digit="${digit}"><span class="drum-strip" style="transform:translateY(-${Number(digit) * 10}%)">${cells}</span></span>`;
}

function unitSwitch(current: Unit): string {
  const buttons = (Object.keys(UNIT_LABELS) as Unit[])
    .map((u) => {
      const on = u === current;
      return `<button type="button" class="unit-switch-btn" role="radio" aria-checked="${on}" data-unit="${u}" tabindex="${on ? 0 : -1}">${UNIT_LABELS[u]}</button>`;
    })
    .join('');
  return `<div class="unit-switch" role="radiogroup" aria-label="Counter units" data-unit-switch>${buttons}</div>`;
}

export type CounterOptions = {
  id: string;
  size: 'full' | 'compact';
  unit: Unit;
  /** What the time is about, for screen readers: `in the last 30 days`. */
  about: string;
  caption?: string;
  meta?: string;
  /** Hide the unit buttons: on phones when a dropdown replaces them, or always. */
  units?: 'desktop' | 'none';
  /** Marks a counter that goes up while a song plays. */
  live?: boolean;
};

export function counter(ms: number, o: CounterOptions): string {
  const d = drumDigits(ms, o.unit);
  const all = (d.days ?? '') + (d.hours ?? '') + d.minutes;
  const firstLit = all.search(/[1-9]/);
  const litFrom = firstLit === -1 ? all.length - 1 : firstLit;

  let offset = 0;
  const group = (digits: string | null, name: string, unitChar: string): string => {
    const start = offset;
    if (digits !== null) offset += digits.length;
    const drums = [...(digits ?? '00')]
      .map((digit, i, list) => {
        const right = list.length - 1 - i;
        return drum(digit, digits !== null && start + i < litFrom, o.unit === 'm' && right > 0 && right % 3 === 0);
      })
      .join('');
    return `<span class="counter-group" data-counter-group="${name}"${digits === null ? ' hidden' : ''}>${drums}<span class="counter-unit">${unitChar}</span></span>`;
  };
  const drums = group(d.days, 'days', 'd') + group(d.hours, 'hours', 'h') + group(d.minutes, 'minutes', 'm');

  const caption = o.caption === undefined ? '<span></span>' : `<div class="counter-caption">${escapeHtml(o.caption)}</div>`;
  const units =
    o.units === 'none' ? '' : `<div${o.units === 'desktop' ? ' class="desktop-only"' : ''}>${unitSwitch(o.unit)}</div>`;
  return `<div id="${o.id}" class="counter counter--${o.size}${all.length >= 8 ? ' counter--4d' : ''}" data-counter data-total="${Math.floor(ms)}" data-unit="${o.unit}"${o.live ? ' data-live' : ''}>
    <span class="sr-only">${escapeHtml(`${spokenDhm(ms, o.unit)} ${o.about}`)}</span>
    <div class="counter-housing" aria-hidden="true">${drums}</div>
    <div class="counter-foot">${caption}${units}</div>
    ${o.meta === undefined ? '' : `<div class="counter-meta tnum">${escapeHtml(o.meta)}</div>`}
  </div>`;
}

/** The import step that asks before anything is written. */
export function importPreview(p: ImportPreview, prefs: Prefs): string {
  const replaces = p.replacesLive + p.replacesEstimated;
  const confirm =
    p.newPlays + replaces === 0
      ? ''
      : `<button type="button" class="btn ${replaces > 0 ? 'btn-danger' : 'btn-primary'}" data-confirm-import>Import ${escapeHtml(countOf(p.newPlays, 'play', prefs))}</button>`;
  return `<div class="card stack">
    <div class="tnum">${escapeHtml(`${countOf(p.found, 'play', prefs)} found, ${formatFullDate(p.rangeStart, prefs)} to ${formatFullDate(p.rangeEnd, prefs)}`)}</div>
    <div class="secondary-text tnum">${formatCount(p.newPlays, prefs)} new, ${formatCount(p.alreadyImported, prefs)} already imported</div>
    <div class="secondary-text tnum">Replaces ${formatCount(p.replacesLive, prefs)} live and ${escapeHtml(countOf(p.replacesEstimated, 'estimated play', prefs))} in that range</div>
    <div class="actions-row">${confirm}<button type="button" class="btn-quiet" data-cancel-import>Cancel</button></div>
  </div>`;
}

/** The counter shows the total from before the import; the browser rolls it to the new one. */
export function importDone(r: ImportResult, before: number, prefs: Prefs): string {
  return `<div class="card stack">
    <div class="drop-title tnum">Imported ${escapeHtml(countOf(r.playsAdded, 'play', prefs))}</div>
    ${counter(before, { id: 'import-counter', size: 'compact', unit: prefs.unit, about: 'all time', caption: 'All time', units: 'none' })}
    <div><a href="/accuracy" class="btn-quiet">See accuracy</a></div>
  </div>`;
}

