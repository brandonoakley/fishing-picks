import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadAll } from '../js/sources.js';

const NOW = Date.UTC(2026, 11, 25, 0, 55);
const fixture = name => JSON.parse(readFileSync(new URL(`fixtures/${name}.json`, import.meta.url)));
const DNR = { collected: '2026-12-25T00:53:32.282Z', waters: { MAC52: { ice: 'None', fish: [] } } };
const reading = (site, value, time = '2026-12-25T00:15:00+00:00') =>
  ({ properties: { monitoring_location_id: `USGS-${site}`, value, time } });

const URLS = {
  weather: 'api.open-meteo.com', latest: 'latest-continuous', cedar: 'USGS-05464500', iowa: 'USGS-05453520', wapsi: 'USGS-05421740', maquoketa: 'USGS-05416900', dnr: 'data/dnr.json',
};
function stub(over = {}) {
  const calls = [];
  const bodies = { weather: fixture('weather'), latest: fixture('latest'), cedar: fixture('flow'), iowa: { features: [] }, wapsi: { features: [] }, maquoketa: { features: [] }, dnr: DNR, ...over };
  const fetchFn = async (url, options) => {
    calls.push({ url, options });
    const body = bodies[Object.keys(URLS).find(k => url.includes(URLS[k]))];
    return typeof body === 'function' ? body() : Response.json(body);
  };
  return { fetchFn, calls };
}
const load = over => loadAll(stub(over).fetchFn, NOW);

test('turns the live samples into days, air, hours, readings and flow', async () => {
  const { weather, rivers, dnr, errors } = await load();
  assert.deepEqual(errors, {});
  assert.equal(weather.days.length, 8);
  assert.deepEqual(weather.days[0], { start: 1798092000e3, sunrise: 1798119162e3, sunset: 1798152010e3 });
  assert.equal(weather.air.length, 11);
  assert.deepEqual(weather.air[0], { start: 1797832800e3, c: 2.4 });
  assert.deepEqual(weather.hours[1], { time: 1798160400e3, cloud: 5, gustMph: 19.9, feelsC: -13.8, code: 0 });
  const time = Date.UTC(2026, 11, 25, 0, 15);
  assert.deepEqual(rivers.readings, { '05464420': [{ c: 1, time }], '05464315': [{ c: 9, time }], '05412500': [] });
  assert.equal(rivers.flow['05464500'].length, 6);
  assert.deepEqual(rivers.flow['05464500'].at(-1), { time: Date.UTC(2026, 11, 25), cfs: 6050 });
  assert.deepEqual(rivers.flow['05453520'], []);
  assert.deepEqual(dnr, DNR);
});
test('sorts by time and drops blank, non-numeric and negative values', async () => {
  const flow = fixture('flow');
  flow.features.reverse();
  const bad = [null, '', ' ', 'Ice', '-999999'].map(v => reading('05464500', v));
  const { rivers } = await load({
    cedar: { features: [...bad, ...flow.features] },
    latest: { features: [reading('05464420', '2.0'), reading('05464420', '1.0', '2026-12-24T20:00:00+00:00'),
      ...bad.map(f => reading('05464420', f.properties.value))] },
  });
  assert.deepEqual(rivers.flow['05464500'].map(r => r.cfs), [5190, 5290, 5320, 5850, 6010, 6050]);
  assert.deepEqual(rivers.readings['05464420'].map(r => r.c), [1, 2]);
});
test('a water sensor just below freezing reads 0, and below -5 is missing', async () => {
  const c = async value => (await load({ latest: { features: [reading('05464420', value)] } }))
    .rivers.readings['05464420'].map(r => r.c);
  for (const value of ['-0.1', '-5', '0', '-0.0']) assert.ok(Object.is((await c(value))[0], 0), value);
  for (const value of ['-5.1', '-999999']) assert.deepEqual(await c(value), [], value);
  assert.deepEqual(await c('0.1'), [.1]);
});
test('missing forecast values stay missing instead of becoming zero', async () => {
  const w = fixture('weather');
  w.daily.temperature_2m_mean[0] = null;
  w.hourly.cloud_cover[0] = null;
  w.hourly.weather_code.length = 1;
  const { weather } = await load({ weather: w });
  assert.equal(weather.air[0].c, null);
  assert.equal(weather.hours[0].cloud, null);
  assert.equal(weather.hours[1].code, undefined);
});
test('today or any later day missing from the forecast is an error', async () => {
  const drop = (from, count) => {
    const w = fixture('weather');
    for (const list of Object.values(w.daily)) list.splice(from, count);
    return w;
  };
  const noTime = fixture('weather');
  noTime.daily.time[5] = null;
  // Just before midnight the forecast can hold a ninth day, so counting to 8 isn't enough
  const spareDay = drop(6, 1);
  for (const list of Object.values(spareDay.daily)) list.push(list.at(-1) + 86400);
  for (const [name, w] of Object.entries({ empty: drop(0, 11), today: drop(3, 1), middle: drop(6, 1), last: drop(10, 1),
    'only the past': drop(3, 8), 'blank time': noTime,
    'middle, with a spare day': spareDay })) {
    const { weather, errors } = await load({ weather: w });
    assert.equal(weather, null, name);
    assert.ok(errors.weather, name);
  }
  const { errors } = await load({ weather: drop(0, 3) });
  assert.deepEqual(errors, {});
});
test('a forecast without sun times is an error, not windows at the wrong time', async () => {
  const w = fixture('weather');
  w.daily.sunset[4] = null;
  const { weather, errors } = await load({ weather: w });
  assert.equal(weather, null);
  assert.ok(errors.weather);
});

const FAILURES = {
  'a 404': () => new Response('{}', { status: 404 }),
  'invalid JSON': () => new Response('<html>'),
  'the wrong JSON': () => Response.json(null),
  'a rejected request': () => { throw new TypeError('Failed to fetch'); },
  'a rejection without an error': () => Promise.reject(),
};
const MESSAGES = {
  weather: "Couldn't get the forecast. Check your signal, then tap Retry.", rivers: "Couldn't get river levels.", dnr: "Couldn't get the DNR reports.",
};
for (const [name, fail] of Object.entries(FAILURES)) {
  test(`${name} sets only that source's error`, async () => {
    for (const source of ['weather', 'dnr']) {
      const got = await load({ [source]: fail });
      assert.deepEqual(Object.keys(got.errors), [source]);
      assert.equal(got.errors[source].message, MESSAGES[source]);
      assert.ok('cause' in got.errors[source]);
      assert.equal(got[source], null);
      assert.equal(got.rivers.flow['05464500'].length, 6);
    }
    const noFlow = await load({ cedar: fail });
    assert.deepEqual(Object.keys(noFlow.errors), ['rivers']);
    assert.equal(noFlow.errors.rivers.message, MESSAGES.rivers);
    assert.equal(noFlow.rivers.readings['05464420'][0].c, 1);
    assert.deepEqual(noFlow.rivers.flow, { '05453520': [], '05421740': [], '05416900': [] });
    const noTemps = await load({ latest: fail });
    assert.deepEqual(Object.keys(noTemps.errors), ['rivers']);
    assert.deepEqual(noTemps.rivers.readings, {});
    assert.equal(noTemps.rivers.flow['05464500'].length, 6);
  });
}
test('an error keeps what went wrong as its cause', async () => {
  const { errors } = await load({ weather: FAILURES['a 404'] });
  assert.equal(errors.weather.cause.message, 'HTTP 404');
});
test('asks for the right data, with a 20-second limit on every request', async t => {
  const timeout = t.mock.method(AbortSignal, 'timeout');
  const { fetchFn, calls } = stub();
  await loadAll(fetchFn, NOW);
  assert.equal(calls.length, 7);
  assert.deepEqual(timeout.mock.calls.map(c => c.arguments[0]), Array(7).fill(20000));
  for (const { options } of calls) assert.ok(options.signal instanceof AbortSignal);
  assert.equal(new Set(calls.map(c => c.url)).size, calls.length);
  const url = part => calls.find(c => c.url.includes(part)).url;
  assert.match(url('open-meteo'), /past_days=60&forecast_days=8&timezone=America\/Chicago&timeformat=unixtime&wind_speed_unit=mph$/);
  assert.match(url('latest-continuous'), /=USGS-05464420,USGS-05464315,USGS-05412500&parameter_code=00010&/);
  assert.match(url('USGS-05464500'), /&parameter_code=00060&time=2026-12-23T18:55:00.000Z\/\.\.&limit=300$/);
  assert.equal(calls.find(c => c.url === 'data/dnr.json').options.cache, 'no-cache');
});
