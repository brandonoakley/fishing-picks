import { test } from 'node:test';
import assert from 'node:assert/strict';
import { windowText, tempText, agoText, dateText, centralDate, dnrText, headline, mergeLoad } from '../js/format.js';

const MIN = 60e3, H = 60 * MIN, D = 24 * H;
const at = iso => Date.parse(iso);
const between = (start, end) => ({ start: at(start), end: at(end) });
const FRIDAY = at('2026-07-17T17:00Z');

test('window times are Central whatever the time zone of the phone', () => {
  const before = process.env.TZ;
  try {
    for (const [zone, offset] of [['UTC', 0], ['Asia/Tokyo', -540]]) {
      process.env.TZ = zone;
      assert.equal(new Date(FRIDAY).getTimezoneOffset(), offset);
      assert.equal(windowText(between('2026-07-18T23:10Z', '2026-07-19T02:10Z'), FRIDAY), 'Sat, 6:10-9:10 pm');
      assert.equal(centralDate(at('2026-07-19T02:10Z')), '2026-07-18');
      assert.equal(dateText('2026-07-18'), 'Jul 18, 2026');
    }
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
});

test('windows that end at midnight or cross noon', () => {
  assert.equal(windowText(between('2026-07-19T02:10Z', '2026-07-19T05:00Z'), FRIDAY), 'Sat, 9:10 pm-midnight');
  assert.equal(windowText(between('2026-07-18T14:00Z', '2026-07-18T18:00Z'), FRIDAY), 'Sat, 9:00 am-1:00 pm');
});

test('a window on the same Central day says Today', () => {
  const night = between('2026-07-18T02:10Z', '2026-07-18T05:00Z');
  assert.equal(windowText(night, FRIDAY), 'Today, 9:10 pm-midnight');
  assert.equal(windowText(night, at('2026-07-18T05:30Z')), 'Fri, 9:10 pm-midnight');
});

test('temperatures', () => {
  assert.equal(tempText(20, false), 'about 68F (estimated)');
  assert.equal(tempText(20, true), '68F (measured)');
});

test('ages', () => {
  const ago = ms => agoText(FRIDAY - ms, FRIDAY);
  assert.equal(ago(-5 * MIN), 'just now');
  assert.equal(ago(59e3), 'just now');
  assert.equal(ago(10 * MIN), '10 min ago');
  assert.equal(ago(60 * MIN), '1 hour ago');
  assert.equal(ago(23.9 * H), '23 hours ago');
  assert.equal(ago(D), '1 day ago');
  assert.equal(ago(3 * D), '3 days ago');
});

test('DNR collection date', () => {
  const text = ms => dnrText(new Date(FRIDAY - ms).toISOString(), FRIDAY);
  assert.equal(text(2 * H), 'DNR reports: collected today.');
  assert.equal(text(20 * H), 'DNR reports: collected 20 hours ago.');
  assert.equal(text(2 * D), 'DNR reports: collected 2 days ago.');
  assert.equal(text(2 * D + MIN), 'DNR reports: last collected Jul 15, 2026.');
  assert.equal(dnrText(undefined, FRIDAY), 'DNR reports: collection date unknown.');
});

test('headline state', () => {
  const go = { label: 'Go' }, maybe = { label: 'Maybe' }, poor = { label: 'Stay home' };
  const state = (picks, shown, over) =>
    headline({ weather: {}, loading: false, picks, groups: shown.map(best => ({ best })), ...over });
  assert.equal(state([], [], { weather: null, loading: true }), 'loading');
  assert.equal(state([], [], { weather: null }), 'noWeather');
  assert.equal(state([], []), 'noPicks');
  assert.equal(state([go], []), 'noMatch');
  assert.equal(state([go, poor], [poor]), 'filteredLow');
  assert.equal(state([poor], [poor]), 'nothing');
  assert.equal(state([maybe, poor], [maybe, poor]), 'good');
  assert.equal(state([go], [go], { loading: true }), 'good');
});

test('a failed refresh keeps the last good data and its age', () => {
  const none = { weather: null, weatherAt: null, rivers: { readings: {}, flow: {} }, dnr: null, errors: {} };
  const first = mergeLoad(none, {
    weather: 'old weather', dnr: 'old dnr', rivers: { readings: { a: [1] }, flow: { b: [1], c: [1] } }, errors: {},
  }, 1000);
  const errors = { weather: new Error('w'), rivers: new Error('r'), dnr: new Error('d') };
  assert.deepEqual(mergeLoad(first, { weather: null, dnr: null, rivers: { readings: {}, flow: { b: [2] } }, errors }, 2000), {
    weather: 'old weather', weatherAt: 1000, dnr: 'old dnr',
    rivers: { readings: { a: [1] }, flow: { b: [2], c: [1] } }, errors,
  });
  assert.equal(mergeLoad(first, { ...first, weather: 'new weather' }, 2000).weatherAt, 2000);
});
