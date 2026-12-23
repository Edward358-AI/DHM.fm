import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drumDigits } from '../public/js/counter.js';
import { counter, sourceMinutes } from '../src/web/components.ts';

const DAY = 86_400_000;

test('drumDigits pads days to 3 and grows past 999', () => {
  assert.deepEqual(drumDigits(0), { days: '000', hours: '00', minutes: '00' });
  assert.deepEqual(drumDigits(6 * DAY + 4 * 3_600_000 + 13 * 60_000 + 59_999), { days: '006', hours: '04', minutes: '13' });
  assert.equal(drumDigits(1000 * DAY).days, '1000');
});

test('drumDigits in hours and in minutes', () => {
  assert.deepEqual(drumDigits(6 * DAY + 13 * 60_000, 'hm'), { days: null, hours: '0144', minutes: '13' });
  assert.deepEqual(drumDigits(6 * DAY + 13 * 60_000, 'm'), { days: null, hours: null, minutes: '008653' });
});

test('leading zeros are unlit, and the last digit never is', () => {
  const unlit = (ms: number) => counter(ms, { id: 'c', size: 'full', unit: 'dhm', about: 'today' }).match(/drum--unlit/g)?.length ?? 0;
  assert.equal(unlit(0), 6);
  assert.equal(unlit(13 * 60_000), 5);
  assert.equal(unlit(6 * DAY), 2);
});

test('source minutes always add up to the counter', () => {
  const s = { import: 90_000, live: 90_000, estimated: 59_999 };
  const m = sourceMinutes(s);
  assert.equal(m.import + m.live + m.estimated, Math.floor((s.import + s.live + s.estimated) / 60_000));
});
