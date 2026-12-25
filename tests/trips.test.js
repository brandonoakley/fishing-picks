import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTrips } from '../js/trips.js';

const H = 3600e3, D = 24 * H;
const KEY = 'fishing-picks-v1', DAMAGED = 'fishing-picks-v1-damaged';
const SATURDAY = Date.UTC(2026, 6, 18, 23); // 6 pm in Cedar Rapids
const SUNDAY = SATURDAY + D;

function memory(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => { data.set(k, String(v)); },
  };
}
const fail = () => { throw new Error('storage'); };

const pick = (over = {}) => {
  const { code = 'KEP52', speciesId = 'crappie', start = SATURDAY, score = 81, label = 'Go' } = over;
  return {
    id: `${code}|${speciesId}|${start}`, water: { code }, speciesId,
    window: { id: 'dusk', start, end: start + 3 * H }, score, label, lure: 'not saved',
  };
};
const trip = (over = {}) => ({ id: 'a', date: '2026-07-01', waterCode: 'KEP52', speciesId: 'bass', caught: true, pick: null, ...over });
const backup = (trips, over = {}) => JSON.stringify({ version: 1, trips, ...over });
const added = { date: '2026-07-01', waterCode: 'KEP52', speciesId: 'bass', caught: true };

test('a pick saved before its window keeps the score it showed', () => {
  const t = createTrips(memory());
  t.remember([pick()], SATURDAY - H);
  t.remember([pick({ score: 50, label: 'Maybe' })], SATURDAY);
  assert.equal(t.log(pick().id, true), true);
  assert.deepEqual(t.trips(), [{
    id: pick().id, date: '2026-07-18', waterCode: 'KEP52', speciesId: 'crappie', caught: true,
    pick: { start: SATURDAY, windowId: 'dusk', score: 81, label: 'Go' },
  }]);
});

test('a pick follows the latest score until its window starts, and stays if no longer shown', () => {
  const t = createTrips(memory());
  t.remember([pick()], SATURDAY - 2 * H);
  t.remember([pick({ score: 60, label: 'Maybe' })], SATURDAY - H);
  t.remember([], SATURDAY);
  assert.deepEqual(t.toReview(SATURDAY), [{
    id: pick().id, waterCode: 'KEP52', speciesId: 'crappie', windowId: 'dusk',
    start: SATURDAY, end: SATURDAY + 3 * H, score: 60, label: 'Maybe',
  }]);
});

test('Stay home picks are not saved', () => {
  const t = createTrips(memory());
  t.remember([pick({ score: 30, label: 'Stay home' })], SATURDAY - H);
  assert.deepEqual(t.toReview(SUNDAY), []);
});

test('review covers started picks from the past 3 days, newest first', () => {
  const t = createTrips(memory());
  const later = pick({ start: SATURDAY + D });
  t.remember([pick(), later], SATURDAY - H);
  assert.deepEqual(t.toReview(SATURDAY - 1), []);
  assert.deepEqual(t.toReview(SATURDAY + 2 * D).map(p => p.id), [later.id, pick().id]);
  assert.deepEqual(t.toReview(SATURDAY + 4 * D).map(p => p.id), [later.id]);
});

test('unlogged picks are dropped after 14 days, logged ones are not', () => {
  const storage = memory(), t = createTrips(storage);
  const logged = pick({ speciesId: 'bass' });
  t.remember([pick(), logged], SATURDAY - H);
  t.log(logged.id, true);
  t.remember([], SATURDAY + 15 * D);
  assert.deepEqual(JSON.parse(storage.data.get(KEY)).saved.map(p => p.id), [logged.id]);
});

test('logging again changes the one trip, and undo asks again', () => {
  const t = createTrips(memory());
  t.remember([pick()], SATURDAY - H);
  for (const caught of [true, false, false]) t.log(pick().id, caught);
  assert.equal(t.trips().length, 1);
  assert.equal(t.trips()[0].caught, false);
  assert.deepEqual(t.toReview(SUNDAY), []);
  assert.equal(t.undo(pick().id), true);
  assert.deepEqual(t.trips(), []);
  assert.equal(t.toReview(SUNDAY).length, 1);
});

test('log ignores an unknown pick and a result that is not true or false', () => {
  const t = createTrips(memory());
  t.remember([pick()], SATURDAY - H);
  assert.equal(t.log('nope', true), false);
  assert.equal(t.log(pick().id, 'yes'), false);
  assert.deepEqual(t.trips(), []);
});

test('the tally counts only logged Go picks', () => {
  const t = createTrips(memory());
  const maybe = pick({ speciesId: 'bass', label: 'Maybe', score: 50 });
  const missed = pick({ speciesId: 'bluegill' });
  t.remember([pick(), maybe, missed, pick({ speciesId: 'catfish' })], SATURDAY - H);
  t.log(pick().id, true);
  t.log(maybe.id, true);
  t.log(missed.id, false);
  t.add(added);
  assert.deepEqual(t.tally(), { goCaught: 1, goTotal: 2, baseline: undefined });
});

test('the baseline tells never asked from skipped, and takes only 0 to 10', () => {
  const t = createTrips(memory());
  assert.equal(t.tally().baseline, undefined);
  t.setBaseline(null);
  assert.equal(t.tally().baseline, null);
  t.setBaseline(0);
  for (const bad of [11, -1, 2.5, '3', undefined]) t.setBaseline(bad);
  assert.equal(t.tally().baseline, 0);
});

test('added trips are checked, listed newest date first, and can be removed', () => {
  const t = createTrips(memory());
  assert.deepEqual(t.add(added), { ok: true });
  assert.deepEqual(t.add({ ...added, date: '2026-07-09', waterCode: 'MVQ57', speciesId: 'walleye' }), { ok: true });
  for (const bad of [{ waterCode: 'XXX' }, { speciesId: 'toString' }, { date: '2026-02-30' }, { date: '2026-13-01' },
    { date: '7/1/2026' }, { caught: 'true' }]) {
    const result = t.add({ ...added, ...bad });
    assert.equal(result.ok, false, JSON.stringify(bad));
    assert.ok(result.message);
  }
  const [newest, oldest] = t.trips();
  assert.equal(newest.date, '2026-07-09');
  assert.equal(newest.pick, null);
  assert.notEqual(newest.id, oldest.id);
  assert.equal(t.remove(newest.id), true);
  assert.deepEqual(t.trips(), [oldest]);
});

test('the trip date is the date in Cedar Rapids', () => {
  const t = createTrips(memory());
  const lateNight = pick({ start: Date.UTC(2026, 6, 19, 4) }); // 11 pm on the 18th
  t.remember([lateNight], SATURDAY);
  t.log(lateNight.id, true);
  assert.equal(t.trips()[0].date, '2026-07-18');
});

test('filters are kept', () => {
  const storage = memory();
  assert.deepEqual(createTrips(storage).filters(), {});
  createTrips(storage).setFilters({ species: 'bass', access: 'shore', when: 'any' });
  assert.deepEqual(createTrips(storage).filters(), { species: 'bass', access: 'shore', when: 'any' });
});

test('two open tabs do not overwrite each other', () => {
  const storage = memory(), one = createTrips(storage), two = createTrips(storage);
  one.add(added);
  two.add(added);
  assert.equal(one.trips().length, 2);
});

test('exported trips restore into empty storage once', () => {
  const from = createTrips(memory());
  from.remember([pick()], SATURDAY - H);
  from.log(pick().id, true);
  from.add(added);
  from.setBaseline(3);
  from.setFilters({ species: 'bass' });
  const text = from.exportText();
  assert.deepEqual(Object.keys(JSON.parse(text)), ['version', 'trips', 'baseline']);

  const to = createTrips(memory());
  assert.deepEqual(to.restore(text), { ok: true, message: 'Added 2 trips.', added: 2 });
  assert.deepEqual(to.trips(), from.trips());
  assert.equal(to.tally().baseline, 3);
  assert.deepEqual(to.restore(text), { ok: true, message: 'Added 0 trips.', added: 0 });
  assert.equal(to.trips().length, 2);
});

test('restore keeps the trip and baseline already here, and copies only known fields', () => {
  const t = createTrips(memory());
  t.restore(backup([trip()], { baseline: 4 }));
  const result = t.restore(backup([trip({ caught: false }), trip({ id: 'b', extra: 'x' }), trip({ id: 'b' })], { baseline: 9 }));
  assert.equal(result.message, 'Added 1 trip.');
  assert.deepEqual(t.trips().find(x => x.id === 'a'), trip());
  assert.deepEqual(t.trips().find(x => x.id === 'b'), trip({ id: 'b' }));
  assert.equal(t.tally().baseline, 4);
});

test('bad restore text changes nothing', () => {
  const storage = memory(), t = createTrips(storage);
  t.add(added);
  const before = storage.data.get(KEY);
  const good = trip({ id: 'new' });
  const saved = { start: SATURDAY, windowId: 'dusk', score: 81, label: 'Go' };
  const bad = ['', 'hello', '{}', 'null', '[]', backup([good]).slice(0, -5), backup([good], { version: 2 }),
    backup({}), backup([good], { baseline: 11 }), backup([good], { pad: 'x'.repeat(1e6) }), undefined,
    ...[null, { id: '' }, { id: 5 }, { caught: 'true' }, { waterCode: 'XXX' }, { speciesId: 'shark' }, { date: '2026-02-30' },
      { pick: undefined }, { pick: {} }, { pick: { ...saved, label: 'Great' } }, { pick: { ...saved, windowId: 'noon' } },
      { pick: { ...saved, score: '81' } }, { pick: { ...saved, start: null } }]
      .map(over => backup([good, over && trip(over)]))];
  for (const text of bad) {
    const result = t.restore(text);
    assert.deepEqual([result.ok, result.added], [false, 0], String(text).slice(0, 200));
    assert.ok(result.message);
    assert.equal(storage.data.get(KEY), before);
  }
});

test('damaged saved data is copied aside, not lost', () => {
  for (const text of ['{"trips', '[]', '{"version":2,"saved":[],"trips":[]}']) {
    const storage = memory({ [KEY]: text }), t = createTrips(storage);
    assert.deepEqual(t.trips(), []);
    assert.equal(storage.data.get(DAMAGED), text);
    assert.equal(t.persistent, true);
  }
});

test('one bad trip keeps the good ones and a copy of the original', () => {
  const text = JSON.stringify({ version: 1, saved: [], trips: [trip(), trip({ id: 'b', caught: 1 })] });
  const storage = memory({ [KEY]: text }), t = createTrips(storage);
  assert.deepEqual(t.trips(), [trip()]);
  assert.equal(storage.data.get(DAMAGED), text);
});

test('an earlier damaged copy is not replaced', () => {
  const storage = memory({ [KEY]: 'second', [DAMAGED]: 'first' });
  createTrips(storage);
  assert.equal(storage.data.get(DAMAGED), 'first');
});

test('damaged data that cannot be copied aside is left in place', () => {
  const storage = memory({ [KEY]: 'damaged' });
  const set = storage.setItem;
  storage.setItem = (k, v) => k === DAMAGED ? fail() : set(k, v);
  const t = createTrips(storage);
  t.add(added);
  assert.equal(storage.data.get(KEY), 'damaged');
  assert.equal(t.persistent, false);
  assert.equal(t.trips().length, 1);
});

test('storage that throws keeps trips in memory', () => {
  for (const storage of [{ getItem: fail, setItem: fail }, { getItem: fail, setItem: () => {} },
    { getItem: () => null, setItem: fail }, null]) {
    const t = createTrips(storage);
    assert.equal(t.persistent, false);
    t.remember([pick()], SATURDAY - H);
    t.log(pick().id, true);
    t.add(added);
    t.setBaseline(2);
    t.setFilters({ species: 'bass' });
    assert.equal(t.trips().length, 2);
    assert.deepEqual(t.tally(), { goCaught: 1, goTotal: 1, baseline: 2 });
    assert.equal(JSON.parse(t.exportText()).trips.length, 2);
  }
});

test('a phone that fills up keeps new trips and saves them when there is room', () => {
  const storage = memory(), t = createTrips(storage);
  t.add(added);
  assert.equal(t.persistent, true);
  const set = storage.setItem;
  storage.setItem = fail;
  t.add(added);
  assert.equal(t.persistent, false);
  assert.equal(t.trips().length, 2);
  storage.setItem = set;
  createTrips(storage).add(added); // another tab saves meanwhile
  assert.equal(t.trips().length, 3);
  assert.equal(t.persistent, true);
  assert.equal(createTrips(storage).trips().length, 3);
});

test('storage that cannot be read is not overwritten', () => {
  const storage = memory();
  createTrips(storage).add(added);
  const get = storage.getItem;
  storage.getItem = fail;
  const t = createTrips(storage);
  t.add(added);
  storage.getItem = get;
  assert.equal(t.trips().length, 2);
});
