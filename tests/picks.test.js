import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SPECIES, WATERS } from '../js/data.js';
import { buildPicks, groupPicks } from '../js/picks.js';
import { loadAll } from '../js/sources.js';

const H = 3600e3, D = 24 * H;
const TODAY = Date.UTC(2026, 6, 15, 5); // Wednesday, midnight in Cedar Rapids
const NOW = TODAY + 12 * H;
const near = (a, b) => assert.ok(Math.abs(a - b) < .01, `${a} vs ${b}`);
const RIVER = 'River level unknown, check before you go.';

const range = (from, to, f) => Array.from({ length: to - from }, (_, i) => f(from + i));
// c is the air temperature. In July the app adds 2C to it for lakes.
function weather({ c = 25, hour = () => ({}) } = {}) {
  return {
    days: range(0, 8, i => ({ start: TODAY + i * D, sunrise: TODAY + i * D + 5.75 * H, sunset: TODAY + i * D + 20.5 * H })),
    air: range(-60, 8, i => ({ start: TODAY + i * D, c })),
    // hour(n) is given the hours since today began
    hours: range(0, 192, n => ({ time: TODAY + n * H, cloud: 0, gustMph: 5, feelsC: 20, code: 0, ...hour(n) })),
  };
}
const steady = (cfs, time = NOW) => range(-30, 1, n => ({ time: time + n * H, cfs }));
const rivers = (over = {}) => ({
  readings: { '05464420': [{ c: 24, time: NOW - H }] },
  flow: { '05464500': steady(5000), '05453520': steady(2000), '05421740': steady(1200), '05416900': steady(400) }, ...over,
});
const dnr = (code, entry) => ({ collected: '2026-07-15T12:00:00Z',
  waters: { [code]: { ice: null, ramp: 'Useable', waterTempF: null, date: null, fish: [], ...entry } } });
const fish = (code, rating, date, more) => ({ code, name: code, rating, comment: null, date, ...more });
const build = over => buildPicks({ weather: weather(), rivers: rivers(), dnr: null, now: NOW, ...over });
const at = (result, code, speciesId) =>
  result.picks.filter(p => p.water.code === code && (!speciesId || p.speciesId === speciesId));
const today = (result, code, speciesId, windowId = 'dusk') =>
  at(result, code, speciesId).find(p => p.window.id === windowId && p.window.dayStart === TODAY);
const refused = (result, code) => result.notRecommended.find(n => n.water.code === code)?.reason;

test('a pick has every part the page needs', () => {
  const p = today(build({ weather: weather({ c: 23 }) }), 'KEP52', 'crappie');
  near(p.c, 25);
  assert.deepEqual(Object.keys(p).sort(), ['boatOnly', 'c', 'confidence', 'dnrReport', 'dnrTip', 'id', 'label', 'lure', 'measured', 'mode', 'reasons',
    'score', 'shoreOnly', 'speciesId', 'warnings', 'water', 'whyNotGo', 'window'].sort());
  assert.equal(p.id, `KEP52|crappie|${TODAY + 18.5 * H}`);
  assert.equal(p.water, WATERS.find(w => w.code === 'KEP52'));
  assert.deepEqual([p.score, p.label, p.lure, p.dnrReport, p.dnrTip, p.mode, p.shoreOnly, p.boatOnly],
    [57, 'Maybe', 'Small jig, deeper, around brush', 'No recent DNR report for this fish.', null, 'open', false, false]);
});
test('covers 7 days for every water and species, without finished windows', () => {
  const { picks, notRecommended } = build();
  assert.deepEqual(notRecommended, []);
  const perSpecies = 6 * 5 + 4; // today's dawn is over at noon
  assert.equal(picks.length, perSpecies * WATERS.reduce((n, w) => n + Object.keys(w.fish).length, 0));
  assert.ok(picks.every(p => p.window.end > NOW));
});
test('without a DNR file, picks still appear, but none is Go or has high confidence', () => {
  const { picks, alsoReported } = build({ dnr: null });
  assert.ok(picks.some(p => p.score >= 65));
  assert.ok(picks.every(p => p.label !== 'Go'));
  assert.ok(picks.every(p => p.confidence !== 'high'));
  assert.deepEqual(alsoReported, []);
});
test('without weather there are no picks, and every water says so', () => {
  const { picks, notRecommended } = build({ weather: null });
  assert.deepEqual(picks, []);
  assert.equal(notRecommended.length, WATERS.length);
  assert.ok(notRecommended.every(n => n.reason === 'Forecast is missing'));
});

test('unchecked counts only the windows refused for a missing forecast', () => {
  const refusedAt = (blank, over = {}) => build({
    weather: weather({ hour: n => ({ ...over, ...(blank(n) ? { cloud: null } : {}) }) }) }).unchecked;
  assert.equal(build().unchecked, 0);
  assert.equal(build({ weather: null }).unchecked, 0);
  assert.equal(refusedAt(n => n === 34), WATERS.length); // 10 am tomorrow, inside one window
  assert.equal(refusedAt(n => n === 34, { code: 95 }), 0); // lightning is the reason, not the gap
});
test('blank evenings hide the only good times, and unchecked says so', () => {
  const evening = n => n % 24 >= 18;
  const good = over => build({ weather: weather({ c: 5, ...over }) });
  assert.equal(Math.max(...good().picks.map(p => p.score)), 55);
  const { picks, unchecked } = good({ hour: n => (evening(n) ? { cloud: null } : {}) });
  assert.ok(picks.length && picks.every(p => p.label === 'Stay home'));
  assert.ok(unchecked > 0);
});

test('without river data, the Cedar uses an estimate and warns', () => {
  for (const none of [null, { readings: {}, flow: {} }]) {
    const cedar = at(build({ rivers: none }), 'RCR57');
    assert.ok(cedar.length);
    for (const p of cedar) {
      assert.equal(p.c, 25);
      assert.equal(p.measured, false);
      assert.ok(p.warnings.includes(RIVER));
    }
  }
});
test('the Cedar sensor is measured today and only starts the estimate for later days', () => {
  const result = build();
  for (const p of at(result, 'RCR57')) assert.equal(p.measured, p.window.dayStart === TODAY);
  assert.equal(today(result, 'RCR57', 'catfish').c, 24);
  const tomorrow = at(result, 'RCR57').find(p => p.window.dayStart === TODAY + D);
  assert.ok(tomorrow.c > 24 && tomorrow.c < 25);
  assert.deepEqual([...new Set(result.picks.filter(p => p.measured).map(p => p.water.code))], ['RCR57', 'RCR16']);
});
test('the newest Palo reading counts, Vinton is not shown, and a bad sensor is ignored', () => {
  const c = readings => today(build({ rivers: rivers({ readings }) }), 'RCR57', 'catfish').c;
  const vinton = [{ c: 23, time: NOW - H }];
  assert.equal(c({ '05464315': vinton, '05464420': [{ c: 22, time: NOW - 5 * H }, { c: 24, time: NOW - H }] }), 24);
  assert.equal(c({ '05464315': vinton, '05464420': [{ c: 24, time: NOW - 7 * H }] }), 25);
  assert.equal(c({ '05464420': [{ c: 33, time: NOW - H }] }), 25);
});
test('a sensor beats a DNR temperature, which is used when no sensor is', () => {
  const report = dnr('RCR57', { waterTempF: 71.6, date: '2026-07-15' });
  assert.equal(today(build({ dnr: report }), 'RCR57', 'catfish').c, 24);
  const p = today(build({ dnr: report, rivers: null }), 'RCR57', 'catfish');
  assert.ok(Math.abs(p.c - 22) < 1e-9);
  assert.equal(p.measured, false);
});
test('a DNR temperature up to 6 days old starts a lake estimate', () => {
  const c = date => today(build({ weather: weather({ c: 23 }), dnr: dnr('KEP52', { waterTempF: 71.6, date }) }), 'KEP52', 'crappie').c;
  assert.ok(Math.abs(c('2026-07-15') - 22) < 1e-9);
  const sixDays = 25 - 3 * (6 / 7) ** 6;
  near(c('2026-07-09'), sixDays);
  for (const date of ['2026-07-08', '2026-07-07', '2026-07-16', null]) near(c(date), 25);
});
test('a forecast day that starts at 11 pm near a clock change still counts as the next day', () => {
  const w = weather({ c: 23 });
  for (const d of [...w.days, ...w.air]) d.start -= H;
  const result = build({ weather: w, dnr: dnr('KEP52', { waterTempF: 71.6, date: '2026-07-15' }) });
  const first = code => at(result, code).find(p => p.window.id === 'dusk');
  assert.ok(Math.abs(first('KEP52').c - 22) < 1e-9);
  assert.equal(first('RCR57').measured, true);
});
test('daytime scores use the average cloud across the window', () => {
  const cloudy = weather({ c: 18, hour: n => ({ cloud: n % 2 ? 80 : 40 }) });
  assert.equal(today(build({ weather: cloudy }), 'PLC57', 'walleye', 'afternoon').score, 64);
});

test('a water with every window blocked is not recommended and has no picks', () => {
  const result = build({ weather: weather({ hour: () => ({ code: 95 }) }) });
  assert.deepEqual(result.picks, []);
  assert.equal(refused(result, 'KEP52'), 'Lightning risk');
});
test('the reason is the most frequent one', () => {
  const hour = n => n < 48 ? { code: 95 } : { cloud: null };
  assert.equal(refused(build({ weather: weather({ hour }) }), 'KEP52'), 'Forecast is missing');
});
test('a blocked dusk is skipped and the next best window leads', () => {
  const lead = hour => {
    const result = build({ weather: weather({ hour }) });
    assert.equal(refused(result, 'KEP52'), undefined);
    return groupPicks(at(result, 'KEP52', 'crappie'))[0].lead;
  };
  assert.equal(lead(() => ({})).window.id, 'dusk');
  assert.equal(lead(n => n % 24 === 19 ? { code: 95 } : {}).window.id, 'night');
});
test('a window with any unchecked hour is skipped; missing gusts and feels-like only warn from shore', () => {
  for (const missing of [{ code: null }, { code: undefined }, { cloud: null }]) {
    const result = build({ weather: weather({ hour: n => n === 21 ? missing : {} }) });
    assert.equal(today(result, 'KEP52', 'crappie', 'dusk'), undefined);
    assert.equal(today(result, 'KEP52', 'crappie', 'night'), undefined);
    assert.ok(today(result, 'KEP52', 'crappie', 'afternoon'));
  }
  const gap = weather();
  gap.hours = gap.hours.filter(h => h.time !== TODAY + 20 * H);
  assert.equal(today(build({ weather: gap }), 'KEP52', 'crappie', 'dusk'), undefined);
  const noWind = build({ weather: weather({ hour: () => ({ gustMph: null, feelsC: null }) }) });
  assert.deepEqual(today(noWind, 'KEP52', 'crappie').warnings, ['Wind forecast is missing']);
  assert.equal(refused(noWind, 'COR52'), 'Wind forecast is missing');
});
test('a gust stamped at the end of a window counts, since it covers the hour before', () => {
  const result = build({ weather: weather({ hour: n => (n === 24 ? { gustMph: 35 } : {}) }) });
  assert.equal(today(result, 'KEP52', 'crappie', 'night').window.end, TODAY + 24 * H);
  assert.deepEqual(today(result, 'KEP52', 'crappie', 'night').warnings, ['Gusts up to 35 mph']);
  assert.deepEqual(today(result, 'KEP52', 'crappie', 'dusk').warnings, []);
  assert.equal(today(result, 'COR52', 'catfish', 'night'), undefined);
  // Dusk ends at 9:30, so its last half hour is covered by the 10 pm entry
  const later = build({ weather: weather({ hour: n => (n === 22 ? { gustMph: 35 } : {}) }) });
  assert.deepEqual(today(later, 'KEP52', 'crappie', 'dusk').warnings, ['Gusts up to 35 mph']);
  assert.deepEqual(today(later, 'KEP52', 'crappie', 'afternoon').warnings, []);
});
test('a known danger outranks a missing forecast as the reason', () => {
  const blind = weather({ hour: () => ({ code: null }) });
  assert.equal(refused(build({ weather: blind }), 'KEP52'), 'Forecast is missing');
  blind.days.length = 3;
  const flood = { flow: { '05464500': steady(20000) } };
  assert.equal(refused(build({ weather: blind, rivers: flood }), 'RCR57'), 'River is very high');
  assert.match(refused(build({ weather: blind, dnr: dnr('KEP52', { ice: 'Not Recommended' }) }), 'KEP52'), /ice/);
});
test('no air temperatures at all gives no picks', () => {
  const result = build({ weather: weather({ c: null }) });
  assert.deepEqual(result.picks, []);
  assert.equal(refused(result, 'KEP52'), 'Forecast is missing');
});

test('a flood blocks the next 48 hours and warns after that', () => {
  const result = build({ rivers: rivers({ flow: { '05464500': steady(20000) } }) });
  const cedar = at(result, 'RCR57');
  assert.ok(cedar.length);
  assert.equal(refused(result, 'RCR57'), undefined);
  for (const p of cedar) {
    assert.ok(p.window.start > NOW + 48 * H);
    assert.ok(p.warnings.includes('Very high now, check again before you go.'));
  }
});
test('a flow reading 6 hours old is unknown, and one just under is current', () => {
  const warnings = age => today(build({ rivers: rivers({ flow: { '05464500': steady(5000, NOW - age) } }) }), 'RCR57', 'catfish').warnings;
  assert.ok(warnings(6 * H).includes(RIVER));
  assert.deepEqual(warnings(6 * H - 1), []);
});
test('rising water changes and explains river scores only', () => {
  const rising = [{ time: NOW - D, cfs: 4000 }, { time: NOW, cfs: 6000 }];
  const result = build({ rivers: rivers({ flow: { '05464500': rising } }) });
  const p = today(result, 'RCR57', 'catfish');
  assert.ok(p.score < today(build(), 'RCR57', 'catfish').score);
  assert.ok(p.warnings.includes('Rising fast.'));
  assert.ok(p.reasons.some(r => !r.good && r.text === 'River is rising fast'));
  assert.equal(today(result, 'KEP52', 'catfish').score, today(build(), 'KEP52', 'catfish').score);
});

test('cold lakes without a current ice report get no picks, and rivers warn first', () => {
  const hour = () => ({ gustMph: 35 });
  const result = build({ weather: weather({ c: 1, hour }), rivers: null });
  assert.deepEqual([...new Set(result.picks.map(p => p.water.code))], ['RCR57', 'RCR16', 'RIR52', 'RWR53', 'RMR28']);
  assert.match(refused(result, 'MAC52'), /^Ice is possible/);
  assert.deepEqual(today(result, 'RCR57', 'walleye').warnings, ['Ice is possible. Stay off it.', RIVER, 'Gusts up to 35 mph']);
});
test('a lake that thawed under a week ago gets no picks', () => {
  const w = weather({ c: 1 });
  for (const a of w.air) if (a.start > TODAY - 3 * D) a.c = 40;
  const result = build({ weather: w });
  assert.deepEqual(at(result, 'KEP52'), []);
  assert.match(refused(result, 'KEP52'), /stayed warm/);
});
test('a lake with no DNR report and an estimate of 2.25C is refused, though it never fell to 2C', () => {
  const result = build({ weather: weather({ c: 2.25 }) });
  assert.deepEqual(at(result, 'PPF57'), []);
  assert.match(refused(result, 'PPF57'), /^Ice is possible/);
});
const POSSIBLE = 'Ice is possible. Stay off it.';
const airFrom = f => {
  const w = weather();
  w.air = w.air.map(a => ({ ...a, c: f((a.start - TODAY) / D) })); // f is given days from today
  return w;
};
const fahrenheit = c => c * 9 / 5 + 32;

test('a sensor just below freezing is used, not passed over for a warmer one', async () => {
  const feature = (site, value) => ({ properties: { monitoring_location_id: `USGS-${site}`, value, time: new Date(NOW - H).toISOString() } });
  const loaded = await loadAll(async url => {
    if (!url.includes('latest-continuous')) throw new Error('offline');
    return Response.json({ features: [feature('05464315', '4.4'), feature('05464420', '-0.1')] });
  }, NOW);
  const p = today(build({ weather: weather({ c: 0 }), rivers: loaded.rivers }), 'RCR57', 'walleye');
  assert.deepEqual([p.c, p.measured, p.warnings[0]], [0, true, POSSIBLE]);
});
test('a warm sensor cannot remove an ice note when the estimate is colder', () => {
  const readings = { '05464420': [{ c: 4.4, time: NOW - H }] };
  const p = today(build({ weather: weather({ c: 0 }), rivers: rivers({ readings }) }), 'RCR57', 'walleye');
  assert.deepEqual([p.c, p.measured, p.warnings[0]], [4.4, true, POSSIBLE]);
});
test('a DNR temperature far from the estimate is ignored', () => {
  const macbride = (c, waterTempF, date) => build({ weather: weather({ c }), dnr: dnr('MAC52', { waterTempF, date }) });
  const cold = macbride(0, 60, '2026-07-09');
  assert.deepEqual(at(cold, 'MAC52'), []);
  assert.match(refused(cold, 'MAC52'), /^Ice is possible/);
  const c = waterTempF => today(macbride(23, waterTempF, '2026-07-15'), 'MAC52', 'crappie').c;
  assert.ok(c(fahrenheit(21.1)) < 22);
  assert.equal(Math.round(c(fahrenheit(20.9))), 25);
  assert.equal(Math.round(c(fahrenheit(29.1))), 25);
});
test('a DNR temperature within 4C is shown, but cannot remove an ice rule', () => {
  const entry = { waterTempF: fahrenheit(6.5), date: '2026-07-09' };
  const lake = build({ weather: weather({ c: 3 }), dnr: dnr('MAC52', entry) });
  assert.deepEqual(at(lake, 'MAC52'), []);
  assert.match(refused(lake, 'MAC52'), /^Ice is possible/);
  const iowa = today(build({ weather: weather({ c: 3 }), dnr: dnr('RIR52', { ...entry, date: '2026-07-15' }) }), 'RIR52', 'walleye');
  assert.ok(Math.abs(iowa.c - 6.5) < 1e-9);
  assert.equal(iowa.warnings[0], POSSIBLE);
});
test('a DNR temperature cannot stand in for the week above 4C', () => {
  const w = airFrom(day => day < -2 ? 3 : 40);
  const lake = build({ weather: w, dnr: dnr('MAC52', { waterTempF: fahrenheit(6.5), date: '2026-07-09' }) });
  assert.match(refused(lake, 'MAC52'), /stayed warm/);
});
const NO_REPORT = /no current DNR ice report/i;
const FORMING = 'Ice may be forming. Stay off it.';
const reading35F = { waterTempF: 35, date: '2026-07-14' };

test('a DNR temperature far colder than the estimate still counts for ice, but is not shown', () => {
  const withReading = (c, code, entry) => build({ weather: weather({ c }), dnr: dnr(code, entry) });
  for (const [c, waterTempF] of [[6, 35], [8, 37], [11, 35]]) {
    const lake = withReading(c, 'MAC52', { ...reading35F, waterTempF });
    assert.equal(at(lake, 'MAC52').length, 0, `${c}C`);
    assert.match(refused(lake, 'MAC52'), NO_REPORT);
  }
  const reported = at(withReading(6, 'MAC52', { ...reading35F, ice: 'None' }), 'MAC52');
  assert.ok(reported.length);
  for (const p of reported) assert.deepEqual([Math.round(p.c), p.warnings[0]], [8, FORMING]);
  for (const [c, waterTempF] of [[6, 35], [8, 37]]) {
    const iowa = today(withReading(c, 'RIR52', { ...reading35F, waterTempF }), 'RIR52', 'walleye');
    assert.deepEqual([Math.round(iowa.c), iowa.warnings[0]], [c + 2, POSSIBLE]); // 2C of summer warm-up
  }
});
test('a sensor far colder than the estimate still counts for ice, but is not shown', () => {
  const cedar = (palo, age = H) => at(build({ weather: weather({ c: 4.3 }),
    rivers: rivers({ readings: { '05464420': [{ c: palo, time: NOW - age }], '05464315': [{ c: 5, time: NOW - H }] } }) }), 'RCR57');
  for (const p of cedar(0)) assert.equal(p.warnings[0], POSSIBLE);
  assert.deepEqual([cedar(0)[0].c, cedar(0)[0].measured], [4.3, false]);
  assert.deepEqual(cedar(0, 6 * H)[0].warnings, []);
  assert.deepEqual(cedar(NaN)[0].warnings, []);
});
test('every cold reading counts, not only the coldest', () => {
  // The DNR reading is colder, but has warmed past 4C by today; the sensor hasn't.
  const p = today(build({ weather: weather({ c: 9 }), dnr: dnr('RCR57', { waterTempF: fahrenheit(3.8), date: '2026-07-09' }),
    rivers: rivers({ readings: { '05464420': [{ c: 3.9, time: NOW - H }] } }) }), 'RCR57', 'walleye');
  assert.deepEqual([p.c, p.warnings[0]], [9, POSSIBLE]);
});
test('a cold reading with no estimate to compare with still counts for ice', () => {
  const result = build({ weather: airFrom(day => day < 0 ? null : 10), dnr: dnr('RIR52', reading35F) });
  const p = today(result, 'RIR52', 'walleye');
  assert.deepEqual([p.c, p.warnings[0]], [12, POSSIBLE]); // 10C air and 2C of summer warm-up
});
test('a cold reading is ignored once the estimate is above 12C or the reading is a week old', () => {
  const lake = (c, entry) => at(build({ weather: weather({ c }), dnr: dnr('MAC52', { ...reading35F, ...entry }) }), 'MAC52');
  const plain = c => at(build({ weather: weather({ c }) }), 'MAC52');
  assert.equal(lake(12).length, 0);
  assert.deepEqual(lake(12.1).map(p => [p.id, p.score, p.warnings]), plain(12.1).map(p => [p.id, p.score, p.warnings]));
  assert.deepEqual(lake(25).map(p => [p.id, p.score, p.warnings]), plain(25).map(p => [p.id, p.score, p.warnings]));
  assert.equal(lake(6, { date: '2026-07-09' }).length, 0);
  assert.equal(lake(6, { date: '2026-07-08' }).length, plain(6).length);
});
test('missing air temperatures for the past, today and the coming days give no lake picks', () => {
  const result = build({ weather: airFrom(day => day < -3 ? 6 : null) });
  assert.equal(result.picks.filter(p => p.water.kind === 'lake').length, 0);
  assert.equal(refused(result, 'KEP52'), 'Forecast is missing');
});
const WARMED = 'The DNR reported ice, but the water may have warmed since.';
// Water starts at 1C, passes 4C on the given day only, and is cold again the next.
const warmOn = day => d => d === day ? 40 : d === day + 1 ? -30 : 1;
for (const [name, air, iceDays] of [
  ['cold throughout', () => 1, [0, 1, 2, 3, 4, 5, 6]],
  ['one warm day between the report and today', warmOn(-2), []],
  ['one warm day between today and the window', warmOn(3), [0, 1, 2]],
  ["warm on the report's own date only", warmOn(-5), []],
  ['warm only on the day before the report', warmOn(-6), [0, 1, 2, 3, 4, 5, 6]],
  ['a missing day since the report', d => d === -2 ? null : 1, []],
]) {
  test(`"Fishable" from 5 days ago, ${name}`, () => {
    const result = code => build({ weather: airFrom(air), dnr: dnr(code, { ice: 'Fishable', date: '2026-07-10' }) });
    const lake = result('KEP52'), river = result('RIR52');
    assert.deepEqual([...new Set(at(lake, 'KEP52').map(p => (p.window.dayStart - TODAY) / D))], iceDays);
    for (const p of at(lake, 'KEP52')) {
      assert.deepEqual([p.mode, p.warnings], ['ice', ["The app can't tell if ice is safe. Check thickness yourself."]]);
    }
    if (!iceDays.length) assert.equal(refused(lake, 'KEP52'), WARMED);
    assert.deepEqual(at(river, 'RIR52'), []);
    assert.equal(refused(river, 'RIR52'), iceDays.length === 7 ? 'The DNR reports ice. No river picks.' : WARMED);
  });
}
for (const [name, c, waterTempF, allowed] of [
  ['a cold reading too far from a warm estimate to show', 6, 35, false],
  ['a cold reading that is shown over a warm estimate', 5, 35, false],
  ['a warm reading that is shown over a cold estimate', 3, 43, false],
  ['a cold reading on a cold estimate', 1, 33, true],
]) {
  test(`"Fishable" with ${name}: ice picks ${allowed ? 'stay' : 'go'}`, () => {
    const result = code => build({ weather: weather({ c }), dnr: dnr(code, { ice: 'Fishable', date: '2026-07-14', waterTempF }) });
    const lake = result('KEP52'), river = result('RIR52');
    assert.equal(at(lake, 'KEP52').some(p => p.mode === 'ice'), allowed);
    if (!allowed) assert.equal(refused(lake, 'KEP52'), WARMED);
    assert.deepEqual(at(river, 'RIR52'), []);
    assert.equal(refused(river, 'RIR52'), allowed ? 'The DNR reports ice. No river picks.' : WARMED);
  });
}
test('"Fishable" on thawed water gives open-water picks today, and none on a later day at 4C or colder', () => {
  for (const code of ['KEP52', 'RIR52']) {
    const result = build({ weather: airFrom(d => d <= 0 ? 8 : -40), dnr: dnr(code, { ice: 'Fishable', date: '2026-07-10' }) });
    assert.ok(at(result, code).length);
    for (const p of at(result, code)) assert.deepEqual([p.window.dayStart, p.mode, p.warnings], [TODAY, 'open', []]);
    const cold = build({ weather: airFrom(d => d <= 0 ? 8 : -40), dnr: dnr(code, { ice: 'Fishable', date: '2026-07-10' }), now: TODAY + 23.5 * H });
    assert.equal(refused(cold, code), WARMED);
  }
});
test('a day without an air temperature does not count toward the week above 4C', () => {
  for (const missing of [0, -2, -6]) {
    const result = build({ weather: airFrom(day => day === missing ? null : 6) });
    assert.deepEqual(at(result, 'KEP52'), [], missing);
    assert.match(refused(result, 'KEP52'), /stayed warm|Forecast is missing/);
  }
  assert.ok(at(build({ weather: airFrom(day => day === -7 ? null : 6) }), 'KEP52').length);
  const reported = dnr('KEP52', { waterTempF: fahrenheit(7), date: '2026-07-13' });
  assert.ok(at(build({ weather: airFrom(day => day === -2 ? null : 6), dnr: reported }), 'KEP52').length);
});
test('a coming day without an air temperature is skipped, but a sensor covers today', () => {
  const result = build({ weather: airFrom(day => day === 0 || day === 2 ? null : 25) });
  const days = code => [...new Set(at(result, code).map(p => (p.window.dayStart - TODAY) / D))];
  assert.deepEqual(days('RCR57'), [0, 1, 3, 4, 5, 6]);
  assert.deepEqual(days('RIR52'), [1, 3, 4, 5, 6]);
});
test('a flood or a DNR ice warning outranks a missing air temperature', () => {
  const w = airFrom(day => day < 0 ? 6 : null);
  w.days.length = 3;
  const flood = { readings: {}, flow: { '05464500': steady(20000) } };
  assert.equal(refused(build({ weather: w, rivers: flood }), 'RCR57'), 'River is very high');
  assert.match(refused(build({ weather: w, dnr: dnr('KEP52', { ice: 'Not Recommended' }) }), 'KEP52'), /ice/);
  assert.match(refused(build({ weather: w, dnr: dnr('RIR52', { ice: 'Fishable', date: '2026-07-15' }) }), 'RIR52'), /reported ice/);
});
test('a river with a level but no 24-hour change warns for 48 hours', () => {
  const cedar = at(build({ rivers: rivers({ flow: { '05464500': [{ time: NOW - H, cfs: 5000 }] } }) }), 'RCR57');
  for (const p of cedar) {
    assert.deepEqual(p.warnings, p.window.start <= NOW + 48 * H ? ['River trend unknown'] : []);
  }
  assert.ok(cedar.some(p => p.warnings.length) && cedar.some(p => !p.warnings.length));
});
test('the DNR ice status and its date reach the ice rule', () => {
  const lake = (ice, date) => build({ weather: weather({ c: 1 }), dnr: dnr('MAC52', { ice, date }) });
  const ice = today(lake('Fishable', '2026-07-02'), 'MAC52', 'crappie');
  assert.equal(ice.mode, 'ice');
  assert.equal(ice.warnings[0], "The app can't tell if ice is safe. Check thickness yourself.");
  assert.equal(today(lake('None', '2026-07-02'), 'MAC52', 'crappie').warnings[0], 'Ice may be forming. Stay off it.');
  for (const [status, date] of [['Fishable', '2026-07-01'], ['None', '2026-07-01'], ['None', null], ['None', '2026-07-16'],
    ['Not Recommended', '2026-07-15']]) assert.deepEqual(at(lake(status, date), 'MAC52'), [], `${status} ${date}`);
  const days = result => [...new Set(at(result, 'MAC52').map(p => (p.window.dayStart - TODAY) / D))];
  assert.deepEqual(days(lake('Fishable', '2026-07-02')), [0]); // 13 days old today, 14 tomorrow
  assert.deepEqual(days(lake('None', '2026-07-05')), [0, 1, 2, 3]);
});
test('a current "Fishable" on water above 4C gives no picks until the water has thawed, then open-water ones', () => {
  const lake = c => build({ weather: weather({ c }), dnr: dnr('MAC52', { ice: 'Fishable', date: '2026-07-13' }) });
  assert.ok(at(lake(6), 'MAC52').length);
  assert.ok(at(lake(6), 'MAC52').every(p => p.mode === 'open'));
  const warming = build({ weather: airFrom(day => day < -2 ? 1 : 20), dnr: dnr('MAC52', { ice: 'Fishable', date: '2026-07-13' }) });
  assert.deepEqual(at(warming, 'MAC52'), []);
  assert.equal(refused(warming, 'MAC52'), 'The DNR reported ice, but the water may have warmed since.');
});

test('an ice pick with a high score and a good report is Good, never Go, and says why', () => {
  const report = { ice: 'Fishable', date: '2026-07-15', fish: [fish('WAE', 'Excellent', '2026-07-15')] };
  const p = today(build({ weather: weather({ c: 1 }), dnr: dnr('MAC52', report) }), 'MAC52', 'walleye');
  assert.deepEqual([p.mode, p.score >= 65, p.label], ['ice', true, 'Good']);
  assert.equal(p.whyNotGo, "Ice fishing is never marked Go, because the app can't tell if ice is safe.");
});
const crappie = (...reports) => today(build({ weather: weather({ c: 18 }), dnr: dnr('DEL28', { fish: reports }) }), 'DEL28', 'crappie');
test('the newer crappie report wins, and same-day ones are averaged', () => {
  assert.equal(crappie().score, 100);
  assert.equal(crappie(fish('BLC', 'Excellent', '2026-07-14'), fish('WHC', 'Slow', '2026-07-15')).score, 63);
  assert.equal(crappie(fish('WHC', 'Slow', '2026-07-15'), fish('BLC', 'Excellent', '2026-07-14')).score, 63);
  const same = crappie(fish('WHC', 'Fair', '2026-07-15'), fish('BLC', 'Slow', '2026-07-15'));
  assert.equal(same.score, 70);
  assert.equal(same.dnrReport, 'DNR report today: Slow for black, Fair for white');
});
test('a newer crappie report without a usable rating does not hide an older one', () => {
  assert.equal(crappie(fish('BLC', 'Status Unsure', '2026-07-15'), fish('WHC', 'Slow', '2026-07-15')).score, 63);
});
test('an undated, future, old or unknown rating has no effect', () => {
  for (const f of [fish('BLC', 'Slow', null), fish('BLC', 'Slow', '2026-07-16'), fish('BLC', 'Slow', '2026-06-23'),
    fish('BLC', 'Status Unsure', '2026-07-15'), fish('BLC', null, '2026-07-15')]) {
    const p = crappie(f);
    assert.equal(p.score, 100);
    assert.equal(p.confidence, 'low');
  }
  assert.equal(crappie(fish('BLC', 'Slow', '2026-06-24')).confidence, 'medium');
});
test('Go needs a Good or Excellent report for that fish and water, 14 days old or less today', () => {
  const label = (...reports) => crappie(...reports).label;
  assert.equal(label(fish('BLC', 'Good', '2026-07-01')), 'Go');
  assert.equal(label(fish('BLC', 'Excellent', '2026-07-15')), 'Go');
  for (const f of [fish('BLC', 'Good', '2026-06-30'), fish('BLC', 'Good', null), fish('BLC', 'Good', '2026-07-16'),
    fish('BLC', 'Fair', '2026-07-15'), fish('LMB', 'Good', '2026-07-15')]) assert.equal(label(f), 'Good', JSON.stringify(f));
  // the newest usable rating decides, and an average must be at least Good
  assert.equal(label(fish('BLC', 'Good', '2026-07-14'), fish('WHC', 'Fair', '2026-07-15')), 'Good');
  assert.equal(label(fish('BLC', 'Good', '2026-07-14'), fish('WHC', 'Status Unsure', '2026-07-15')), 'Go');
  assert.equal(label(fish('BLC', 'Good', '2026-07-15'), fish('WHC', 'Excellent', '2026-07-15')), 'Go');
  assert.equal(label(fish('BLC', 'Fair', '2026-07-15'), fish('WHC', 'Excellent', '2026-07-15')), 'Good');
  // the age counts from today, so later days can still be Go
  const result = build({ weather: weather({ c: 18 }), dnr: dnr('MAC52', { fish: [fish('BLC', 'Good', '2026-07-01')] }) });
  assert.ok(at(result, 'MAC52', 'crappie').some(p => p.window.dayStart === TODAY + 6 * D && p.label === 'Go'));
  assert.ok(result.picks.every(p => p.label !== 'Go' || (p.water.code === 'MAC52' && p.speciesId === 'crappie')));
});
test('report age is counted in Cedar Rapids calendar days', () => {
  const text = (date, now) => today(build({ now, dnr: dnr('MAC52', { fish: [fish('BLC', 'Slow', date)] }) }), 'MAC52', 'crappie').dnrReport;
  const lateEvening = TODAY + 20.4 * H; // already the 16th in UTC
  assert.equal(text('2026-07-15', lateEvening), 'DNR report today: Slow');
  assert.equal(text('2026-07-14', lateEvening), 'DNR report 1 day ago: Slow');
  assert.equal(text('2026-07-12', NOW), 'DNR report 3 days ago: Slow');
});
test('confidence is high only for a measured temperature with a report, and drops after 3 days', () => {
  const result = build({ dnr: dnr('RCR57', { fish: [fish('CCF', 'Good', '2026-07-15')] }) });
  assert.equal(today(result, 'RCR57', 'catfish').confidence, 'high');
  const on = days => at(result, 'RCR57', 'catfish').find(p => p.window.dayStart === TODAY + days * D).confidence;
  assert.deepEqual([on(3), on(4)], ['medium', 'low']);
});
test('the DNR tip is the newest comment under 21 days old', () => {
  const tip = (...reports) => crappie(...reports).dnrTip;
  const old = fish('BLC', 'Fair', '2026-06-25', { comment: 'Old tip' });
  assert.deepEqual(tip(old), { text: 'Old tip', date: '2026-06-25' });
  assert.deepEqual(tip(old, fish('WHC', 'Status Unsure', '2026-07-10', { comment: 'New tip' })), { text: 'New tip', date: '2026-07-10' });
  assert.deepEqual(tip(old, fish('WHC', 'Fair', '2026-07-10')), { text: 'Old tip', date: '2026-06-25' });
  assert.equal(tip(fish('BLC', 'Fair', '2026-06-24', { comment: 'Too old' })), null);
  assert.equal(tip(fish('BLC', 'Fair', null, { comment: 'No date' })), null);
});
test('fish the app does not score at that water are listed, never picked', () => {
  const wiper = fish('SBH', 'Fair', '2026-07-14', { name: 'Wiper (Hybrid Striped Bass)' });
  const reports = dnr('MAC52', { fish: [wiper, fish('BLC', 'Good', '2026-07-14'), fish('MUE', 'Good', null), fish('WHB', 'Status Unsure', '2026-07-14')] });
  reports.waters.RIR52 = { fish: [fish('BLC', 'Slow', '2026-07-14', { name: 'Black Crappie' })] };
  const { picks, alsoReported } = build({ dnr: reports });
  assert.deepEqual(alsoReported.map(({ water, ...r }) => [water.code, r]), [
    ['MAC52', { name: 'Wiper (Hybrid Striped Bass)', rating: 'Fair', date: '2026-07-14' }],
    ['RIR52', { name: 'Black Crappie', rating: 'Slow', date: '2026-07-14' }]]);
  assert.ok(picks.every(p => SPECIES[p.speciesId] && p.speciesId in p.water.fish));
});

test('the DNR rating is not one of the reasons', () => {
  const { reasons } = crappie(fish('BLC', 'Slow', '2026-07-15'));
  assert.equal(reasons.length, 3);
  assert.ok(reasons.every(r => !r.text.includes('DNR')));
});
test('reasons are the top three factors in plain words', () => {
  const texts = (c, code, speciesId, windowId) =>
    today(build({ weather: weather({ c: WATERS.find(w => w.code === code).kind === 'lake' ? c - 2 : c }), rivers: null }), code, speciesId, windowId).reasons;
  assert.deepEqual(texts(18, 'DEL28', 'crappie', 'dusk'), [
    { good: true, text: "Water in crappie's best range" },
    { good: true, text: 'Dusk is a feeding peak' },
    { good: true, text: 'Strong numbers here' }]);
  assert.deepEqual(texts(22, 'KEP52', 'bass', 'afternoon'), [
    { good: true, text: "Water in largemouth bass's best range" },
    { good: true, text: 'Decent numbers here' },
    { good: true, text: 'Daytime is a good time' }]);
  assert.deepEqual(texts(16, 'ROG06', 'bluegill', 'night').map(r => r.text),
    ['Night is a slower time', 'Low or unknown numbers here', 'Water is cold for bluegill']);
  assert.ok(texts(29, 'RCR57', 'walleye', 'night').some(r => !r.good && r.text === 'Water is warm for walleye'));
  assert.ok(texts(20, 'ROG06', 'crappie', 'dusk').some(r => r.good && r.text === "Water in crappie's best range"));
  assert.ok(texts(13, 'ROG06', 'crappie', 'dusk').some(r => r.good && r.text === 'Good water temperature for crappie'));
});
test('a group leads with its best window, and lists the two soonest others within 5 points', () => {
  const w = WATERS.find(x => x.code === 'MAC52');
  const pick = (speciesId, score, start, label = 'Maybe') => ({ water: w, speciesId, score, label, window: { start } });
  const a = pick('crappie', 80, 5), b = pick('crappie', 75, 4), c = pick('crappie', 74, 3), d = pick('walleye', 90, 9),
    e = pick('walleye', 89, 8), f = pick('walleye', 89, 7), g = pick('walleye', 88, 6);
  assert.deepEqual(groupPicks([c, a, b, g, e, d, f]), [{ lead: d, also: [g, f] }, { lead: a, also: [b] }]);
  assert.deepEqual(groupPicks([]), []);
  // Stay home is never "also good"
  const go = pick('bass', 66, 9, 'Go'), near = pick('bass', 64, 2), far = pick('bass', 60, 1);
  assert.deepEqual(groupPicks([far, near, go]), [{ lead: go, also: [near] }]);
  const fair = pick('bass', 46, 5), later = pick('bass', 45, 6), poor = [1, 2].map(n => pick('bass', 44, n, 'Stay home'));
  assert.deepEqual(groupPicks([...poor, later, fair]), [{ lead: fair, also: [later] }]);
  const groups = groupPicks(build().picks);
  assert.equal(new Set(groups.map(x => `${x.lead.water.code}|${x.lead.speciesId}`)).size, groups.length);
});
test('Go cards come first, then the score, then the sooner', () => {
  const pick = (code, score, start, label = 'Maybe') =>
    ({ water: WATERS.find(w => w.code === code), speciesId: 'bass', score, label, window: { start } });
  const go = pick('MAC52', 70, 9, 'Go'), soon = pick('KEP52', 88, 1), late = pick('PPF57', 88, 2);
  const best = pick('ROG06', 90, 4), sooner = pick('ROG06', 86, 3);
  assert.deepEqual(groupPicks([sooner, best, late, soon, go]).map(g => g.lead), [go, best, soon, late]);
});
test('filters by species and by when you can go, in Cedar Rapids time', () => {
  const { picks } = build();
  const shown = filter => groupPicks(picks.filter(p => p.water.code === 'KEP52'), filter);
  assert.deepEqual(shown({ species: 'bass' }).map(g => g.lead.speciesId), ['bass']);
  assert.equal(shown({ species: 'any', access: 'any', when: 'any' }).length, 4);
  // One window at a time, so grouping can't hide any
  const kept = when => at({ picks }, 'KEP52', 'bass').filter(p => groupPicks([p], { when }).length)
    .map(p => [(p.window.dayStart - TODAY) / D, p.window.id]);
  const all = ['dawn', 'morning', 'afternoon', 'dusk', 'night'];
  const weekend = [3, 4].flatMap(day => all.map(id => [day, id]));
  assert.equal(kept('any').length, 34);
  assert.deepEqual(kept('weekends'), weekend);
  assert.deepEqual(kept('evenings'), [0, 1, 2, 3, 4, 5, 6].flatMap(day =>
    (day === 3 || day === 4 ? all : ['dusk', 'night']).map(id => [day, id])));
});
test('boat and shore filters', () => {
  const codes = (result, access) => [...new Set(groupPicks(result.picks, { access }).map(g => g.lead.water.code))].sort();
  const closed = build({ dnr: dnr('PLC57', { ramp: 'Closed' }) });
  assert.equal(today(closed, 'PLC57', 'bass').shoreOnly, true);
  assert.deepEqual(codes(closed, 'boat'), ['CEN53', 'COR52', 'DEL28', 'HAN06', 'IOW48', 'KEP52', 'MAC52', 'PPF57', 'ROG06', 'SAL52']);
  assert.deepEqual(codes(closed, 'shore'), WATERS.map(w => w.code).filter(c => c !== 'COR52').sort());
  assert.equal(refused(build({ dnr: dnr('COR52', { ramp: 'Closed' }) }), 'COR52'), 'Boat ramp is closed');
  const frozen = build({ rivers: null, weather: weather({ c: 1 }), dnr: dnr('COR52', { ice: 'Fishable', date: '2026-07-15' }) });
  assert.ok(!codes(frozen, 'boat').includes('COR52'));
  assert.ok(codes(frozen, 'shore').includes('COR52'));
});
test('ice picks ignore the boat ramp, but not the weather', () => {
  const frozen = (code, over) => build({ weather: weather({ c: 1, ...over }), dnr: dnr(code, { ice: 'Fishable', date: '2026-07-15', ramp: 'Closed' }) });
  for (const code of ['COR52', 'MAC52']) {
    const p = today(frozen(code), code, 'walleye');
    assert.deepEqual([p.mode, p.shoreOnly, p.boatOnly], ['ice', false, false], code);
  }
  assert.ok(today(frozen('COR52', { hour: () => ({ feelsC: -20 }) }), 'COR52', 'walleye').warnings.includes('Wind chill below 0°F'));
  assert.equal(refused(frozen('COR52', { hour: () => ({ code: 95 }) }), 'COR52'), 'Lightning risk');
});
test('only water with a boat and no shore access is boat only', () => {
  const codes = build().picks.filter(p => p.boatOnly).map(p => p.water.code);
  assert.deepEqual([...new Set(codes)], ['COR52']);
});

test('northern pike are scored only on the Wapsipinicon, use DNR code NOP, and are always low confidence', () => {
  const report = { fish: [fish('NOP', 'Good', '2026-07-15')] };
  const result = build({ weather: weather({ c: 18 }), dnr: dnr('RWR53', report) });
  const pike = result.picks.filter(p => p.speciesId === 'pike');
  assert.ok(pike.length);
  assert.ok(pike.every(p => p.water.code === 'RWR53' && p.confidence === 'low'));
  assert.equal(today(result, 'RWR53', 'pike').dnrReport, 'DNR report today: Good');
  assert.deepEqual(result.alsoReported, []);
  assert.deepEqual(build({ dnr: dnr('MAC52', report) }).alsoReported.map(r => r.water.code), ['MAC52']);
});

const readings = (palo, turkey) => rivers({ readings: Object.fromEntries(
  [['05464420', palo], ['05412500', turkey]].map(([site, c]) => [site, c === undefined ? [] : [{ c, time: NOW - H }]])) });
test('a river without a sensor moves to the average of Palo and the Turkey River, or halfway to one of them', () => {
  const c = (palo, turkey, code = 'RWR53') => today(build({ rivers: readings(palo, turkey) }), code, 'walleye').c;
  near(c(22, 23), 22.5);
  near(c(22), 23.5);
  near(c(undefined, 23), 24);
  near(c(22, 20), 23.5); // 5C off, so ignored
  near(c(22, 23, 'RCR57'), 22); // the Cedar uses its own sensor
  const cedar = today(build({ rivers: readings(undefined, 23) }), 'RCR57', 'walleye');
  assert.deepEqual([cedar.c, cedar.measured], [24, false]);
});
test('the Iowa River below the dam warms like a lake, plus half of how far off the Cedar is', () => {
  const c = rivers => today(build({ rivers }), 'RIR52', 'walleye').c;
  near(c(readings()), 27);
  near(c(readings(22)), 25.5);
  near(c(readings(22, 23)), 25.5); // the Turkey River didn't help here
});
test('a river moved toward Palo is still an estimate, and closes the gap later', () => {
  const at22 = over => build({ rivers: readings(22), ...over });
  const p = today(at22(), 'RWR53', 'walleye');
  assert.deepEqual([p.c, p.measured], [23.5, false]);
  const tomorrow = at(at22(), 'RWR53', 'walleye').find(x => x.window.dayStart === TODAY + D);
  near(tomorrow.c, 23.5 + 1.5 / 4);
  near(today(at22(), 'KEP52', 'crappie').c, 27); // not lakes
  const own = dnr('RWR53', { waterTempF: 75.2, date: '2026-07-15' });
  near(today(at22({ dnr: own }), 'RWR53', 'walleye').c, 24); // the river's own reading wins
  assert.equal(today(build({ rivers: rivers({ readings: { '05464420': [{ c: 20, time: NOW - H }] } }) }), 'RWR53', 'walleye').c, 25);
});
test('a cold Vinton reading still warns about ice', () => {
  const p = today(build({ weather: weather({ c: 6 }), rivers: rivers({ readings: { '05464315': [{ c: 2, time: NOW - H }] } }) }), 'RCR57', 'walleye');
  assert.deepEqual([p.c, p.measured, p.warnings[0]], [6, false, POSSIBLE]);
});
test('a river that warms fast is still treated as cold until the slower estimate passes 4C', () => {
  // After three days of 9C air, a 4-day average is over 5C and a 7-day one is under 4C.
  const p = today(build({ rivers: null, weather: airFrom(day => day < -2 ? 0 : 9) }), 'RIR52', 'walleye');
  assert.ok(p.c > 5);
  assert.equal(p.warnings[0], POSSIBLE);
});

test('a warm reading still ends ice picks when only the slower estimate is close enough to trust it', () => {
  // After 8C air and then a week at -6C, the 14-day average is about 2.3C. The 7-day one, with its summer warm-up, is about 0.8C.
  const pick = waterTempF => at(build({ weather: airFrom(day => day < -7 ? 8 : -6),
    dnr: dnr('MAC52', { ice: 'Fishable', date: '2026-07-14', waterTempF }) }), 'MAC52');
  assert.ok(pick(33).length);
  assert.deepEqual(pick(fahrenheit(5)), []);
});
