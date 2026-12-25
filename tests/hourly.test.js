import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHours, lightMix, outlook, weatherFactors } from '../js/hourly.js';
import { hourText, outlookText } from '../js/format.js';
import { scorePick } from '../js/score.js';

const H = 3600e3, D = 24 * H;
const TODAY = Date.UTC(2026, 6, 15, 5); // Wednesday, midnight in Cedar Rapids
const NOW = TODAY + 12.5 * H;
const range = (from, to, f) => Array.from({ length: to - from }, (_, i) => f(from + i));
const weather = ({ c = 25, hour = () => ({}) } = {}) => ({
  days: range(0, 8, i => ({ start: TODAY + i * D, sunrise: TODAY + i * D + 5.75 * H, sunset: TODAY + i * D + 20.5 * H })),
  air: range(-60, 8, i => ({ start: TODAY + i * D, c })),
  hours: range(0, 192, n => ({ time: TODAY + n * H, cloud: 0, gustMph: 5, feelsC: 20, code: 0, ...hour(n) })),
});
const steady = cfs => range(-30, 1, n => ({ time: NOW + n * H, cfs }));
const rivers = { readings: {}, flow: { '05464500': steady(5000), '05453520': steady(2000), '05421740': steady(1200), '05416900': steady(400) } };
const build = (over, filters) => buildHours({ weather: weather(over), rivers, dnr: null, now: NOW }, filters);

test('48 hours in a row, from the one we are in', () => {
  const hours = build();
  assert.equal(hours.length, 48);
  assert.deepEqual(hours.map(h => h.start), range(0, 48, i => TODAY + (12 + i) * H));
  assert.ok(hours.every(h => h.score > 0 && h.score <= 100 && h.pick && !h.weather.length));
  assert.deepEqual(buildHours({ weather: null, rivers, dnr: null, now: NOW }), []);
});
test('light shares always add up to 1, and move gradually', () => {
  const { days } = weather();
  for (let t = TODAY; t < TODAY + 2 * D; t += H / 4) {
    const total = Object.values(lightMix(days, t)).reduce((a, b) => a + b);
    assert.ok(Math.abs(total - 1) < 1e-9);
  }
  assert.deepEqual(lightMix(days, TODAY), { night: 1 });
  assert.deepEqual(lightMix(days, TODAY + 13 * H), { day: 1 });
  assert.deepEqual(lightMix(days, TODAY + 18.5 * H), { day: .5, dusk: .5 });
});
test('a mix of light scores between its parts', () => {
  const at = light => scorePick({ speciesId: 'walleye', c: 22, light, cloudPct: 0, abundance: 1, river: 1 }).score;
  assert.deepEqual([at('day'), at({ day: 1 }), at({ day: .5, dusk: .5 }), at('dusk')], [55, 55, 78, 100]);
});
test('wind, cold and rain take points off, using the entry that closes the hour', () => {
  const calm = build();
  const windy = build({ hour: n => n === 16 ? { gustMph: 35, code: 63 } : {} });
  assert.equal(windy[3].score, Math.round(calm[3].score * .6 * .8));
  assert.deepEqual(windy[3].weather, ['Gusts up to 35 mph', 'Rain or snow']);
  assert.equal(windy[4].score, calm[4].score);
  assert.deepEqual(weatherFactors({ gustMph: null, feelsC: null, code: 0 }), []);
  assert.ok(weatherFactors({ gustMph: 5, feelsC: -15, code: 0 })[0].value < 1);
});
test('a freezing dawn can score below a mild noon', () => {
  const hours = build({ c: 18, hour: n => ({ feelsC: n % 24 >= 10 && n % 24 <= 16 ? 12 : -20 }) });
  const at = n => hours.find(h => h.start === TODAY + n * H).score;
  assert.ok(at(24 + 12) > at(24 + 5));
});
test('storms score 0 and say why; a missing forecast is a gap, not a 0', () => {
  const [, , storm] = build({ hour: n => n === 15 ? { code: 95 } : {} });
  assert.deepEqual([storm.score, storm.label, storm.reason], [0, 'Stay home', 'Lightning risk']);
  const [, , gap] = build({ hour: n => n === 15 ? { cloud: null } : {} });
  assert.deepEqual([gap.score, gap.label, gap.reason], [null, null, 'Forecast is missing']);
});
test('filters pick the fish and access', () => {
  assert.ok(build({}, { species: 'bluegill' }).every(h => h.pick.speciesId === 'bluegill'));
  assert.ok(build({}, { access: 'boat' }).every(h => h.pick.water.boat));
  assert.ok(build({}, { access: 'shore' }).every(h => h.pick.water.shore));
});
test('65 or more is Go only with a good DNR report', () => {
  const fish = ['WAE', 'CCF', 'LMB', 'BLC', 'BLG'].map(code => ({ code, name: code, rating: 'Excellent', comment: null, date: '2026-07-14' }));
  const entry = { ice: null, ramp: 'Useable', waterTempF: null, comment: null, date: '2026-07-14', fish };
  const hours = buildHours({ weather: weather(), rivers, now: NOW, dnr: { waters: { PLC57: entry, MAC52: entry } } });
  assert.ok(hours.some(h => h.label === 'Go'));
  assert.ok(build().every(h => h.label !== 'Go'));
  assert.ok(build().some(h => h.label === 'Good'));
});
test('the top line compares now with later', () => {
  const hours = scores => scores.map((score, i) => ({ start: TODAY + (19 + i) * H, score }));
  const say = scores => outlookText(outlook(hours(scores)), TODAY + 19 * H);
  const flat = (n, score) => range(0, n, () => score);
  assert.equal(say([38, ...flat(9, 40), 65, ...flat(6, 50), 80, 70]), 'Better at Thu 5 AM (65). Best at Thu noon (80).');
  assert.equal(say([80, 82, 60]), 'Nothing in the next 48 hours is clearly better than now.');
  assert.equal(say([20, 21, 35]), 'Nothing reaches 45 in the next 48 hours. The least bad hour is 9 PM (35).');
  assert.equal(say([null, 60]), 'Best at 8 PM (60).');
  assert.equal(outlook(hours([null, null])), null);
});
test('hour names', () => {
  assert.equal(hourText(TODAY + 13 * H, NOW), '1 PM');
  assert.equal(hourText(TODAY + 24 * H, NOW), 'Thu midnight');
});
