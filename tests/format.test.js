import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  windowText, tempText, agoText, dateText, centralDate, dnrText, districtNotes, headline, isUpdating, notices, reviewRows, mergeLoad, splitGroups, tallyText,
} from '../js/format.js';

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
      assert.equal(windowText(between('2026-07-18T23:10Z', '2026-07-19T02:10Z'), FRIDAY), 'Sat, 6:15-9:15 pm');
      assert.equal(centralDate(at('2026-07-19T02:10Z')), '2026-07-18');
      assert.equal(dateText('2026-07-18'), 'Jul 18, 2026');
    }
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
});

test('windows that end at midnight or cross noon', () => {
  assert.equal(windowText(between('2026-07-19T02:10Z', '2026-07-19T05:00Z'), FRIDAY), 'Sat, 9:15 pm-midnight');
  assert.equal(windowText(between('2026-07-18T14:00Z', '2026-07-18T18:00Z'), FRIDAY), 'Sat, 9:00 am-1:00 pm');
});

test('a window on the same Central day says Today', () => {
  const night = between('2026-07-18T02:10Z', '2026-07-18T05:00Z');
  assert.equal(windowText(night, FRIDAY), 'Today, 9:15 pm-midnight');
  assert.equal(windowText(night, at('2026-07-18T05:30Z')), 'Fri, 9:15 pm-midnight');
});

test('temperatures', () => {
  assert.equal(tempText(20, false), 'about 68°F (estimated)');
  assert.equal(tempText(20, true), '68°F (measured)');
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
  const go = { label: 'Go' }, good = { label: 'Good' }, maybe = { label: 'Maybe' }, poor = { label: 'Stay home' };
  const state = (picks, shown, over) =>
    headline({ weather: {}, loading: false, picks, groups: shown.map(lead => ({ lead })), ...over });
  assert.equal(state([], [], { weather: null, loading: true }), 'loading');
  assert.equal(state([], [], { weather: null }), 'noWeather');
  assert.equal(state([], []), 'noPicks');
  assert.equal(state([go], []), 'noMatch');
  assert.equal(state([go, poor], [poor]), 'filteredLow');
  assert.equal(state([poor], [poor]), 'nothing');
  assert.equal(state([poor], [poor], { unchecked: 3 }), 'nothingChecked');
  assert.equal(state([go, poor], [poor], { unchecked: 3 }), 'filteredLow');
  assert.equal(state([good, maybe], [good, maybe]), 'goods');
  assert.equal(state([go, good], [good]), 'filteredGoods');
  assert.equal(state([maybe, poor], [maybe, poor]), 'maybes');
  assert.equal(state([maybe, poor], [poor]), 'filteredLow');
  assert.equal(state([go, maybe], [go, maybe]), 'good');
  assert.equal(state([go, maybe], [maybe]), 'filteredMaybes');
  assert.equal(state([go], [go], { loading: true }), 'good');
});

test('full cards are for picks worth the trip, up to five, or the one least bad', () => {
  const split = labels => {
    const { top, more } = splitGroups(labels.map(label => ({ lead: { label } })));
    return [top.length, more.length];
  };
  assert.deepEqual(split(['Go', 'Maybe', 'Maybe', 'Maybe', 'Maybe', 'Maybe', 'Stay home']), [5, 2]);
  assert.deepEqual(split(['Maybe', 'Maybe', 'Stay home']), [2, 1]);
  assert.deepEqual(split(['Stay home', 'Stay home', 'Stay home']), [1, 2]);
  assert.deepEqual(split([]), [0, 0]);
});

test('notices by the headline', () => {
  const errors = {
    weather: new Error('No weather.'), rivers: new Error('No rivers.'), dnr: new Error('DNR reports could not be read.'),
  };
  const shown = over => notices({
    weather: {}, weatherAt: FRIDAY, dnr: {}, errors: {}, loading: false, unchecked: 0, now: FRIDAY + 8 * H, ...over });
  assert.deepEqual(shown(), []);
  assert.deepEqual(shown({ unchecked: 2 }), ['Forecast is missing for some times.']);
  assert.deepEqual(shown({ loading: true }), ['Updating. These picks use weather from 8 hours ago.']);
  assert.deepEqual(shown({ loading: true, errors: { weather: errors.weather } }),
    ['Updating. These picks use weather from 8 hours ago.']);
  assert.deepEqual(shown({ errors: { weather: errors.weather } }), ['No weather. Using weather from 8 hours ago.']);
  assert.deepEqual(shown({ weather: null, errors: { weather: errors.weather } }), ['No weather.']);
  assert.deepEqual(shown({ errors: { rivers: errors.rivers, dnr: errors.dnr } }),
    ['No rivers.', 'DNR reports could not be read.']);
  assert.deepEqual(shown({ dnr: null, errors: { dnr: errors.dnr } }),
    ["DNR reports could not be read. Ramp closures and DNR ice reports aren't included."]);
  assert.deepEqual(shown({ weather: null, dnr: null, loading: true }), []); // the first load
});

test('picks are updating while a load runs on weather 15 minutes old or more', () => {
  const updating = (age, over) =>
    isUpdating({ weather: {}, weatherAt: FRIDAY - age, loading: true, now: FRIDAY, ...over });
  assert.equal(updating(15 * MIN), true);
  assert.equal(updating(15 * MIN - 1), false);
  assert.equal(updating(8 * H, { loading: false }), false);
  assert.equal(updating(8 * H, { weather: null }), false);
});

test('review rows: newest first, logged ones keep their place and leave after 3 days', () => {
  const row = (id, start, score) => ({ id, start, score });
  const a = row('a', FRIDAY - H, 70), b = row('b', FRIDAY - H, 80), old = row('old', FRIDAY - 3 * D, 90);
  const logged = new Map([['b', b], ['old', old], ['undone', row('undone', FRIDAY, 50)]]);
  const trips = [{ id: 'b', caught: true }, { id: 'old', caught: false }, { id: 'other', caught: true }];
  const rows = now => reviewRows({ waiting: [a], logged, trips, now });
  assert.deepEqual(rows(FRIDAY), [{ ...b, caught: true }, a, { ...old, caught: false }]);
  assert.deepEqual(rows(FRIDAY + 1), [{ ...b, caught: true }, a]);
  assert.deepEqual(reviewRows({ waiting: [], logged, trips: [], skipped: ['b', 'elsewhere'], now: FRIDAY }), [{ ...b, skipped: true }]);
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

test('the tally leaves out parts with no trips', () => {
  const text = over => tallyText({ goCaught: 0, goTotal: 0, goodCaught: 0, goodTotal: 0, maybeCaught: 0, maybeTotal: 0, baseline: undefined, ...over });
  const NOTE = ' This counts picks you logged, so one outing can count more than once.';
  const go = { goCaught: 2, goTotal: 3 }, maybe = { maybeCaught: 4, maybeTotal: 9 };
  assert.equal(text({ ...go, ...maybe, baseline: 3 }),
    `Go picks: caught fish on 2 of 3. Maybe picks: 4 of 9. Before the app: about 3 of 10.${NOTE}`);
  assert.equal(text({ ...go, baseline: null }), `Go picks: caught fish on 2 of 3.${NOTE}`);
  assert.equal(text({ ...go, goodCaught: 1, goodTotal: 2 }), `Go picks: caught fish on 2 of 3. Good picks: 1 of 2.${NOTE}`);
  assert.equal(text(maybe), `Maybe picks: caught fish on 4 of 9.${NOTE}`);
  assert.equal(text({}), 'No Go, Good or Maybe picks logged yet.');
  assert.equal(text({ logged: 1 }), '1 trip logged. None were from Go, Good or Maybe picks yet.');
  assert.equal(text({ logged: 2 }), '2 trips logged. None were from Go, Good or Maybe picks yet.');
  assert.equal(text({ baseline: 0 }), 'No Go, Good or Maybe picks logged yet. Before the app: about 0 of 10.');
});

test('district notes show for two weeks with their date, and one about ice gets a warning', () => {
  const now = Date.parse('2026-12-31T02:00Z'); // still December 30 in Iowa
  const notes = (date, comment = 'Walleye are biting.') => districtNotes({ districts: { Manchester: { comment, date } } }, now);
  assert.deepEqual(notes('2026-12-23'), [{ title: 'Manchester district (Maquoketa River and Lake Delhi), Dec 23, 2026:',
    comment: 'Walleye are biting.', warning: null }]);
  assert.equal(notes('2026-12-30').length, 1);
  assert.equal(notes('2026-12-17').length, 1);
  for (const date of ['2026-12-16', '2026-12-31', null, 'soon']) assert.deepEqual(notes(date), []);
  for (const comment of ['Safe ice on most ponds.', 'Lakes are frozen.', 'Ponds froze over.', 'Bays are freezing.']) {
    assert.match(notes('2026-12-23', comment)[0].warning, /can't tell if ice is safe/);
  }
  assert.equal(notes('2026-12-23', 'Nice service at the shop.')[0].warning, null);
  for (const dnr of [null, {}, { districts: {} }]) assert.deepEqual(districtNotes(dnr, now), []);
});
