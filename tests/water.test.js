import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tempSeries, lakeSummerC, chooseSensor, currentFlow, flowChange, thawed, stayedCold } from '../js/water.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} vs ${b}`);
const H = 3600e3, D = 24 * H;

test('running average follows air slowly, with a 0.5 floor', () => {
  const m = tempSeries([{ start: 0, c: 10 }, { start: 1, c: 17 }, { start: 2, c: -90 }], 7, null);
  near(m.get(0), 10); near(m.get(1), 11); near(m.get(2), .5);
});
test('an anchor resets the series and later days continue from it', () => {
  const m = tempSeries([{ start: 0, c: 10 }, { start: 1, c: 10 }, { start: 2, c: 12 }], 7, { start: 1, c: 5 });
  near(m.get(1), 5); near(m.get(2), 6);
});
test('a missing air value carries the previous value and keeps its day', () => {
  for (const bad of [null, undefined, NaN]) {
    const m = tempSeries([{ start: 0, c: 20 }, { start: 1, c: bad }, { start: 2, c: 13 }], 7, null);
    assert.deepEqual([...m], [[0, 20], [1, 20], [2, 19]]);
  }
});
test('the series starts at the first day with an air value', () => {
  for (const bad of [null, undefined]) {
    const m = tempSeries([{ start: 0, c: bad }, { start: 1, c: 20 }], 7, null);
    assert.deepEqual([...m], [[1, 20]]);
    assert.equal(tempSeries([{ start: 0, c: bad }, { start: 1, c: bad }], 7, null).size, 0);
  }
});
test('an anchor applies on a day with no air value and can start the series', () => {
  const m = tempSeries([{ start: 0, c: null }, { start: 1, c: null }, { start: 2, c: 12 }], 7, { start: 1, c: 5 });
  assert.deepEqual([...m], [[1, 5], [2, 6]]);
});
test('sensor choice rejects bad readings', () => {
  const now = 10 * H, r = (site, c, h) => ({ site, c, time: now - h * H });
  assert.equal(chooseSensor([r('palo', 1.2, 1), r('vinton', 8.9, 1)], 1, now).site, 'palo');
  assert.equal(chooseSensor([r('vinton', 8.9, 1)], 1, now), null);
  assert.equal(chooseSensor([r('palo', null, 1)], 1, now), null);
  assert.equal(chooseSensor([r('palo', -999999, 1)], 1, now), null);
  assert.equal(chooseSensor([r('palo', 1.2, 7)], 1, now), null);
});
test('sensor limits are inclusive and the next preference is tried', () => {
  const now = 10 * H, r = (site, c, h) => ({ site, c, time: now - h * H });
  assert.deepEqual(chooseSensor([r('palo', 5, 6)], 1, now), { c: 5, site: 'palo' });
  assert.equal(chooseSensor([r('palo', NaN, 1), r('vinton', 2, 1)], 1, now).site, 'vinton');
});
test('flow change', () => {
  near(flowChange([{ time: 0, cfs: 1000 }, { time: 24 * H, cfs: 1300 }], 24 * H), 30);
  assert.equal(flowChange([{ time: 24 * H, cfs: 1300 }], 24 * H), null);
});
test('current flow is the newest valid reading under 6 hours old', () => {
  const s = [{ time: 0, cfs: 900 }, { time: H, cfs: 1000 }];
  assert.deepEqual(currentFlow(s, 7 * H - 1), s[1]);
  assert.equal(currentFlow(s, 7 * H), null);
  assert.equal(currentFlow([], 0), null);
  for (const cfs of [-999999, NaN, null]) assert.deepEqual(currentFlow([...s, { time: 2 * H, cfs }], 3 * H), s[1]);
});
test('flow change picks the reading closest to 24 hours back, within 3 hours', () => {
  const s = (...p) => p.map(([h, cfs]) => ({ time: h * H, cfs }));
  near(flowChange(s([0, 500], [1.5, 1000], [25, 1100]), 25 * H), 10);
  assert.equal(flowChange(s([0, 1000], [28, 1100]), 28 * H), null);
});
test('flow change is null when stale or starting from zero, and skips bad flows', () => {
  const s = (a, b) => [{ time: 0, cfs: a }, { time: 24 * H, cfs: b }];
  assert.equal(flowChange(s(1000, 1300), 30 * H), null);
  assert.equal(flowChange(s(0, 1300), 24 * H), null);
  for (const bad of [-999999, NaN, null]) {
    assert.equal(flowChange(s(bad, 1300), 24 * H), null);
    near(flowChange([...s(1000, 1300), { time: 25 * H, cfs: bad }], 25 * H), 30);
  }
});
test('thawed needs each of the last 7 days, including today, above 4C', () => {
  const today = 100 * D;
  // days(n) is n days ending today at 5C; over replaces days by how long ago they were
  const days = (n, over = {}) => new Map(Array.from({ length: n }, (_, i) => n - 1 - i)
    .map(ago => [today - ago * D, over[ago] ?? 5]));
  assert.equal(thawed(days(61), today), true);
  assert.equal(thawed(days(7), today), true);
  assert.equal(thawed(days(6), today), false);
  assert.equal(thawed(new Map(), today), false);
  assert.equal(thawed(days(61), undefined), false);
  assert.equal(thawed(days(61, { 0: 4 }), today), false);
  assert.equal(thawed(days(61, { 6: 4 }), today), false);
  assert.equal(thawed(days(61, { 6: 4.1, 7: 1 }), today), true);
  assert.equal(thawed(days(61, { 3: 2.25 }), today), false); // cooling, and never frozen
  assert.equal(thawed(days(7).set(today + D, 1), today), true);
  // tomorrow can't stand in for a missing day
  assert.equal(thawed(days(6).set(today + D, 5), today), false);
});
test('stayedCold needs a value of 4C or colder on every day of the span', () => {
  const day = 24 * 3600e3, series = values => new Map(values.flatMap((c, i) => c === null ? [] : [[i * day, c]]));
  const span = (values, from = 1, to = 4) => stayedCold(series(values), from * day, to * day);
  assert.equal(span([9, 1, 4, 0, 2, 9]), true);
  for (let i = 1; i <= 4; i++) for (const c of [4.1, null]) assert.equal(span([1, 1, 1, 1, 1].with(i, c)), false, `${i} ${c}`);
  assert.equal(span([1, 1], 1, 1), true);
  assert.equal(stayedCold(series([1, 1]), undefined, day), false);
  // days are 23 or 25 hours apart at a clock change
  assert.equal(stayedCold(new Map([[0, 1], [23 / 24 * day, 1], [47 / 24 * day, 1]]), 0, 47 / 24 * day), true);
});

test('lakes get 2C more in summer, rising through May and fading through September', () => {
  for (const [date, c] of [['2026-01-15', 0], ['2026-05-01', 0], ['2026-06-01', 2], ['2026-07-15', 2], ['2026-08-31', 2], ['2026-10-01', 0], ['2026-12-31', 0]])
    assert.equal(lakeSummerC(date), c, date);
  assert.ok(lakeSummerC('2026-05-16') > .9 && lakeSummerC('2026-05-16') < 1.1);
  assert.ok(lakeSummerC('2026-09-15') > .9 && lakeSummerC('2026-09-15') < 1.1);
});
