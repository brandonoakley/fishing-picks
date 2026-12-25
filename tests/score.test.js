import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPECIES, WATERS, lureFor } from '../js/data.js';
import { interpolate, windowsFor, riverFactor, reportWeight, scorePick, labelFor, whyNotGo, confidence } from '../js/score.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} vs ${b}`);
const base = { speciesId: 'catfish', c: 25, light: 'night', cloudPct: 0, abundance: .85, river: 1, report: null };
const H = 3600e3;

test('interpolates and stays flat past the ends', () => {
  near(interpolate([[0, .4], [12, .7]], 6), .55);
  near(interpolate([[0, .4], [12, .7]], -5), .4);
  near(interpolate([[0, .4], [12, .7]], 40), .7);
});
test('summer catfish: high at night, not at midday', () => {
  assert.equal(scorePick(base).score, 82);
  assert.equal(scorePick({ ...base, light: 'day' }).score, 41);
});
test('every species is Stay home at 1C with moderate abundance and no report', () => {
  for (const speciesId of Object.keys(SPECIES)) for (const light of ['dawn', 'day', 'dusk', 'night'])
    assert.equal(labelFor(scorePick({ ...base, speciesId, light, c: 1 }).score), 'Stay home');
});
test('report weight fades to zero at 21 days', () => {
  near(reportWeight(0), .5); near(reportWeight(10), .262); assert.equal(reportWeight(21), 0); assert.equal(reportWeight(40), 0);
});
test('a fresh Slow report lowers a score and an unknown rating changes nothing', () => {
  assert.equal(scorePick({ ...base, report: { rating: 'Slow', ageDays: 0 } }).score, 53);
  assert.equal(scorePick({ ...base, report: { rating: 'Status Unsure', ageDays: 0 } }).score, 82);
});
test('full cloud raises daytime walleye light by .15 and leaves crappie alone', () => {
  const s = (speciesId, cloudPct) => scorePick({ ...base, speciesId, c: 22, light: 'day', abundance: 1, cloudPct }).score;
  assert.equal(s('walleye', 0), 55); assert.equal(s('walleye', 100), 70); assert.equal(s('crappie', 0), s('crappie', 100));
});
test('a Good or Excellent report never lowers a score, and can raise one', () => {
  const s = (rating, over) => scorePick({ ...base, ...over, report: { rating, ageDays: 0 } }).score;
  assert.deepEqual([s('Good'), s('Excellent'), s(87.5)], [82, 88, 85]);
  assert.equal(s('Good', { c: 27, abundance: 1 }), 100);
  assert.equal(s(79, { c: 27, abundance: 1 }), 90);
});
test('score stays within 0-100', () => {
  assert.equal(scorePick({ ...base, c: 27, abundance: 1, river: 1.1 }).score, 100);
  assert.equal(scorePick({ ...base, speciesId: 'bass', c: 45 }).score, 0);
});
test('river factor', () => {
  assert.equal(riverFactor('catfish', 10, 5), 1.1); assert.equal(riverFactor('catfish', -10, 5), .9);
  assert.equal(riverFactor('walleye', 10, 5), 1);   assert.equal(riverFactor('catfish', 30, 5), .7);
  assert.equal(riverFactor('catfish', 30, 49), 1);  assert.equal(riverFactor('catfish', null, 5), 1);
});
test('windows follow sunrise and sunset, and those with under an hour left are dropped', () => {
  const days = [{ start: 0, sunrise: 6 * H, sunset: 20 * H }, { start: 24 * H, sunrise: 30 * H, sunset: 44 * H }];
  const w = windowsFor(days, 0).filter(x => x.dayStart === 0).map(x => [x.id, x.start / H, x.end / H]);
  assert.deepEqual(w, [['dawn', 5, 8], ['morning', 8, 13], ['afternoon', 13, 18], ['dusk', 18, 21], ['night', 21, 24]]);
  assert.equal(windowsFor(days, 8 * H)[0].id, 'morning');
  assert.equal(windowsFor(days, 7 * H)[0].id, 'dawn');
  assert.equal(windowsFor(days, 7 * H + 1)[0].id, 'morning');
});
test('label edges and confidence', () => {
  const report = (rating, ageDays) => ({ rating, ageDays });
  assert.deepEqual([65, 64, 45, 44].map(s => labelFor(s, report(80, 14))), ['Go', 'Maybe', 'Maybe', 'Stay home']);
  for (const r of [null, report(80, 15), report(79, 0), report(25, 0)]) {
    assert.deepEqual([100, 65, 45, 44].map(s => labelFor(s, r)), ['Maybe', 'Maybe', 'Maybe', 'Stay home']);
  }
  assert.equal(confidence({ measured: true, hasReport: true, daysAhead: 1 }), 'high');
  assert.equal(confidence({ measured: false, hasReport: false, daysAhead: 5 }), 'low');
});
test('a score of 65 or more that is not Go says why, and ice fishing is never Go', () => {
  const good = { rating: 80, ageDays: 14 };
  const NONE = "Conditions look good, but there's no recent Good report from the DNR.";
  const WEAK = "Conditions look good, but the DNR reports aren't good or recent enough for a Go.";
  const ICE = "Ice fishing is never marked Go, because the app can't tell if ice is safe.";
  for (const [report, mode, label, why] of [
    [good, 'open', 'Go', null], [good, 'ice', 'Maybe', ICE],
    [null, 'open', 'Maybe', NONE], [null, 'ice', 'Maybe', NONE],
    [{ rating: 80, ageDays: 15 }, 'open', 'Maybe', WEAK], [{ rating: 55, ageDays: 0 }, 'open', 'Maybe', WEAK],
    [{ rating: 55, ageDays: 0 }, 'ice', 'Maybe', WEAK],
  ]) {
    assert.deepEqual([labelFor(65, report, mode), whyNotGo(65, report, mode)], [label, why]);
    assert.deepEqual([labelFor(64, report, mode), whyNotGo(64, report, mode)], ['Maybe', null]);
  }
});
test('an undated report is ignored, and a future-dated one counts as new', () => {
  assert.equal(reportWeight(null), 0); assert.equal(reportWeight(undefined), 0); assert.equal(reportWeight(-1), .5);
  assert.equal(scorePick({ ...base, report: { rating: 'Slow', ageDays: null } }).score, 82);
});
test('factors are ordered by effect and say whether each helped', () => {
  const f = scorePick({ ...base, c: 10, river: .7, report: { rating: 'Slow', ageDays: 0 } }).factors;
  assert.deepEqual(f.map(x => [x.id, x.good]),
    [['temperature', false], ['river', false], ['light', true], ['abundance', true]]);
  assert.deepEqual(scorePick(base).factors.map(x => x.id), ['light', 'temperature', 'abundance']);
});
test('lure boundaries at 10C and 20C, and bass topwater only at dawn and dusk', () => {
  for (const id of Object.keys(SPECIES)) {
    assert.notEqual(lureFor(id, 9.9, 'day'), lureFor(id, 10, 'day'), id);
    assert.notEqual(lureFor(id, 20, 'day'), lureFor(id, 20.1, 'day'), id);
  }
  assert.match(lureFor('bass', 25, 'dawn'), /topwater/i);
  assert.match(lureFor('bass', 25, 'dusk'), /topwater/i);
  assert.match(lureFor('bass', 25, 'night'), /worm/i);
});
test('waters table is consistent', () => {
  assert.equal(WATERS.length, 15);
  assert.equal(new Set(WATERS.map(w => w.code)).size, 15);
  assert.deepEqual(WATERS.filter(w => w.reported).map(w => w.code), ['MAC52', 'PLC57', 'COR52', 'RCR57', 'RIR52', 'RWR53', 'RMR28']);
  assert.deepEqual(WATERS.filter(w => w.rule).map(w => [w.code, w.rule]),
    [['RMR28', 'All bass are catch and release for about 4.5 miles below the dam.']]);
  assert.deepEqual(WATERS.filter(w => w.tau === 14).map(w => w.code), ['MAC52', 'PLC57', 'PPF57']);
  for (const w of WATERS) for (const id of Object.keys(w.fish)) assert.ok(SPECIES[id], `${w.code} ${id}`);
});
test('river changes of exactly 5, -5 and 25, and exactly 48 hours ahead', () => {
  assert.equal(riverFactor('catfish', 5, 5), 1.1); assert.equal(riverFactor('catfish', -5, 5), 1);
  assert.equal(riverFactor('catfish', 25, 5), 1.1); assert.equal(riverFactor('walleye', 25, 5), 1);
  assert.equal(riverFactor('catfish', 30, 48), .7);
});
test('medium confidence, and a window drops a step only after 3 days', () => {
  assert.equal(confidence({ measured: false, hasReport: true, daysAhead: 1 }), 'medium');
  assert.equal(confidence({ measured: true, hasReport: true, daysAhead: 3 }), 'high');
  assert.equal(confidence({ measured: true, hasReport: true, daysAhead: 4 }), 'medium');
});
test('a rating can be a number, for averaged reports', () => {
  const s = rating => scorePick({ ...base, report: { rating, ageDays: 0 } });
  assert.deepEqual(s(25), s('Slow'));
  assert.equal(s(40).score, 61);
  assert.equal(s(NaN).score, 82);
});
