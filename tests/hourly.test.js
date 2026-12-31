import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHours, lightMix, outlook, pinnedFirst, weatherFactors } from '../js/hourly.js';
import { numbered } from '../js/chart.js';
import { fishAt, graphTitle, tiesText, hourText, outlookText, placeText } from '../js/format.js';
import { WATERS } from '../js/data.js';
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
const load = (over, filters) => buildHours({ weather: weather(over), rivers, dnr: null, now: NOW }, filters);
const build = (over, filters) => load(over, filters).all;

test('48 hours in a row, from the one we are in', () => {
  const hours = build();
  assert.equal(hours.length, 48);
  assert.deepEqual(hours.map(h => h.start), range(0, 48, i => TODAY + (12 + i) * H));
  assert.ok(hours.every(h => h.score > 0 && h.score <= 100 && h.pick && !h.weather.length));
  assert.deepEqual(buildHours({ weather: null, rivers, dnr: null, now: NOW }), { all: [], places: [] });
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
  const at = light => scorePick({ speciesId: 'walleye', c: 20, light, cloudPct: 0, abundance: 1, river: 1 }).score;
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
  const entry = { ice: null, ramp: 'Useable', waterTempF: null, date: '2026-07-14', fish };
  const hours = buildHours({ weather: weather(), rivers, now: NOW, dnr: { waters: { PLC57: entry, MAC52: entry } } }).all;
  assert.ok(hours.some(h => h.label === 'Go'));
  assert.ok(build().every(h => h.label !== 'Go'));
  assert.ok(build().some(h => h.label === 'Good'));
});
// Hours from 7 PM with the given scores.
const scored = scores => scores.map((score, i) => ({ start: TODAY + (19 + i) * H, score }));
test('the top line compares now with later', () => {
  const say = scores => outlookText(outlook(scored(scores)), TODAY + 19 * H);
  const flat = (n, score) => range(0, n, () => score);
  assert.equal(say([38, ...flat(9, 40), 65, ...flat(6, 50), 80, 70]), 'It gets better at Thu 5 AM (score 65). The best time is Thu noon (score 80).');
  assert.equal(say([80, 82, 60]), 'Now is about as good as it gets in the next 48 hours.');
  assert.equal(say([20, 21, 35]), 'Fishing looks poor for the next 48 hours. The best time is 9 PM (score 35).');
  assert.equal(say([null, 60]), 'The best time is 8 PM (score 60).');
  assert.equal(say([20, 21, 22]), 'Fishing looks poor for the next 48 hours. No hour is clearly better than now.');
  assert.equal(placeText(outlook(scored([20, 21, 35])), TODAY + 19 * H), 'Best: 9 PM, 35');
  assert.equal(placeText(outlook(scored([80, 82, 60])), TODAY + 19 * H), 'About as good now as it gets');
  assert.equal(outlook(scored([null, null])), null);
});
test('the top line names the fish and water of a better hour, with any new warning', () => {
  const pick = (speciesId, warnings, more) => ({ water: { name: 'Lake Macbride' }, speciesId, warnings, ...more });
  const say = picks => outlookText(outlook(scored([50, 80]).map((h, i) => ({ ...h, pick: picks[i] }))), TODAY + 19 * H);
  const ice = 'Ice may be forming. Stay off it.';
  assert.equal(say([pick('bass', []), pick('walleye', [])]), 'The best time is 8 PM, for walleye at Lake Macbride (score 80).');
  assert.equal(say([pick('bass', []), pick('crappie', [ice], { boatOnly: true })]),
    `The best time is 8 PM, for crappie at Lake Macbride, boat only (score 80). Warning: ${ice}`);
  assert.equal(say([pick('bass', [ice]), pick('walleye', [ice], { shoreOnly: true })]), 'The best time is 8 PM, for walleye at Lake Macbride, shore only (score 80).');
  assert.equal(fishAt(pick('walleye', [], { water: { name: 'Cedar River', kind: 'river' } })), 'walleye on the Cedar River');
  assert.equal(fishAt(pick('walleye', [], { mode: 'ice' })), 'walleye at Lake Macbride, ice fishing');
});
test('the graph numbers every third hour, the chosen one and the best one, without touching', () => {
  const shown = (scores, chosen) => numbered(scored(scores), chosen);
  assert.deepEqual(shown([50, 50, 50, 50, 90, 50, 50, 50], 0), { best: 4, shown: [0, 4, 6] });
  assert.deepEqual(shown([50, 50, 50, 50, 50, 50, 50, 90], 2), { best: 7, shown: [0, 2, 7] });
  assert.deepEqual(shown([50, 50, 50, 90], 2), { best: 3, shown: [0, 3] });
  assert.deepEqual(shown([0, null, null, 0], 0), { best: -1, shown: [0, 3] });
  const unsure = scored([50, 90, 60]).map((h, i) => ({ ...h, unsure: i === 1 }));
  assert.equal(numbered(unsure, 0).best, 2); // an hour with no wind forecast is never called the best
});
test('pinned waters go first and always show', () => {
  const places = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map(code => ({ water: { code } }));
  const order = pinned => {
    const { places: list, show } = pinnedFirst(places, pinned);
    return [list.map(p => p.water.code).join(''), show];
  };
  assert.deepEqual(order([]), ['ABCDEFG', 5]);
  assert.deepEqual(order(['F', 'C', 'gone']), ['CFABDEG', 5]);
  assert.deepEqual(order(['G', 'F', 'E', 'D', 'C', 'B']), ['BCDEFGA', 6]);
});
test('the graph title follows the fish and access menus', () => {
  const title = (species, access) => graphTitle({ species, access });
  assert.equal(title('any', 'any'), 'Best scores across all waters');
  assert.equal(title('crappie', 'any'), 'Best crappie scores across all waters');
  assert.equal(title('any', 'shore'), 'Best scores across waters you can fish from shore');
  assert.equal(title('bass', 'boat'), 'Best largemouth bass scores across waters you can fish by boat');
});
test('ties are the other picks that show the same score', () => {
  const hours = build({ c: 20, hour: () => ({ gustMph: 30 }) });
  assert.ok(hours.some(h => h.ties.length));
  for (const { pick, ties, score, fish } of hours) {
    assert.ok(!ties.includes(pick));
    for (const tie of ties) assert.equal(fish[tie.speciesId], score);
  }
  assert.deepEqual(build({ hour: () => ({ code: 95 }) })[0].ties, []);
});
test('tied picks are named, up to three, with warnings the first pick lacks', () => {
  const at = (name, warnings = []) => ({ water: { name }, speciesId: 'walleye', warnings });
  const ice = 'Ice may be forming. Stay off it.';
  assert.equal(tiesText([], at('A')), null);
  assert.equal(tiesText([at('B')], at('A')), 'Same score: walleye at B.');
  assert.equal(tiesText(['B', 'C', 'D', 'E', 'F'].map(n => at(n)), at('A')), 'Same score: walleye at B; walleye at C; walleye at D; 2 more.');
  assert.equal(tiesText([at('B', [ice])], at('A')), `Same score: walleye at B. Warning for some of these: ${ice}`);
  assert.equal(tiesText([at('B', [ice])], at('A', [ice])), 'Same score: walleye at B.');
});
test('hour names', () => {
  assert.equal(hourText(TODAY + 13 * H, NOW), '1 PM');
  assert.equal(hourText(TODAY + 24 * H, NOW), 'Thu midnight');
});
test('each water gets its own 48 hours, best first, and the overall graph is the best of them', () => {
  const { all, places } = load();
  assert.deepEqual(places.map(p => p.water.code).sort(), WATERS.map(w => w.code).sort());
  assert.ok(places.every(p => p.open && p.hours.length === 48 && p.hours.every(h => h.pick.water === p.water)));
  assert.ok(places.every((p, i) => !i || places[i - 1].best >= p.best));
  all.forEach((hour, i) => assert.equal(hour.score, Math.max(...places.map(p => p.hours[i].score))));
});
test('waters follow the fish and access filters', () => {
  const codes = filters => load({}, filters).places.map(p => p.water.code);
  assert.deepEqual(codes({ access: 'boat' }).sort(), WATERS.filter(w => w.boat).map(w => w.code).sort());
  assert.ok(!codes({ access: 'shore' }).includes('COR52'));
  assert.ok(!codes({ species: 'crappie' }).includes('RMR28'));
});
test('a water with nothing to fish goes last, with its own reason', () => {
  const high = { ...rivers, flow: { ...rivers.flow, '05416900': steady(900) } };
  const last = buildHours({ weather: weather(), rivers: high, dnr: null, now: NOW }).places.at(-1);
  assert.deepEqual([last.water.code, last.open, last.hours[0].score, last.hours[0].reason], ['RMR28', false, 0, 'River is very high']);
  const ramp = { waters: { COR52: { ice: null, ramp: 'Closed', waterTempF: null, date: null, fish: [] } } };
  const boat = buildHours({ weather: weather(), rivers, dnr: ramp, now: NOW }, { access: 'boat' }).places;
  assert.equal(boat.at(-1).water.code, 'COR52');
  assert.equal(boat.at(-1).hours[0].reason, 'Boat ramp is closed');
});
test('each fish has its own score, and the hour takes the best', () => {
  const { all, places } = load();
  for (const { score, fish } of all) {
    assert.deepEqual(Object.keys(fish), ['walleye', 'catfish', 'bass', 'crappie', 'bluegill', 'pike']);
    assert.equal(score, Math.max(...Object.values(fish)));
  }
  for (const { water, hours } of places) assert.deepEqual(Object.keys(hours[0].fish).sort(), Object.keys(water.fish).sort());
  assert.deepEqual(Object.keys(load({}, { species: 'bass' }).all[0].fish), ['bass']);
});
test('weather lowers every fish, a storm zeroes them and a missing forecast leaves gaps', () => {
  // From shore, because a gust that strong also blocks boat-only water.
  const calm = build({}, { access: 'shore' })[2].fish;
  const at15 = change => build({ hour: n => n === 15 ? change : {} }, { access: 'shore' })[2].fish;
  assert.deepEqual(at15({ gustMph: 35 }), Object.fromEntries(Object.entries(calm).map(([id, s]) => [id, Math.round(s * .6)])));
  assert.ok(Object.values(at15({ code: 95 })).every(s => s === 0));
  assert.ok(Object.values(at15({ cloud: null })).every(s => s === null));
});
const reported = (rating, ...codes) => ({ waters: Object.fromEntries(codes.map(code => [code, {
  ice: null, ramp: 'Useable', waterTempF: null, date: '2026-07-14',
  fish: ['WAE', 'CCF', 'LMB', 'BLC', 'BLG'].map(id => ({ code: id, name: id, rating, comment: null, date: '2026-07-14' })),
}])) });
test('a Go wins a tie, and is named when a higher score is only Good', () => {
  const { all, places } = buildHours({ weather: weather(), rivers, dnr: reported('Good', 'PLC57'), now: NOW });
  const own = places.find(p => p.water.code === 'PLC57').hours;
  let ties = 0;
  all.forEach((hour, i) => {
    if (own[i].label !== 'Go') return;
    if (own[i].score === hour.score) {
      ties++;
      assert.equal(hour.label, 'Go');
    }
    if (hour.label === 'Go') return assert.equal(hour.go, null);
    assert.deepEqual([hour.go.pick.water.code, hour.go.pick.label], ['PLC57', 'Go']);
    assert.ok(hour.go.score >= 65 && hour.go.score < hour.score);
  });
  assert.ok(ties);
  const kent = buildHours({ weather: weather(), rivers, dnr: reported('Good', 'KEP52'), now: NOW }).all;
  assert.ok(kent.some(h => h.label === 'Good' && h.go?.pick.water.code === 'KEP52'));
  // A Go that the weather takes under 65 isn't one for that hour.
  const windy = buildHours({ weather: weather({ hour: () => ({ gustMph: 35 }) }), rivers, dnr: reported('Good', 'KEP52'), now: NOW }).all;
  assert.ok(windy.every(h => h.go === null));
});
test('an hour with no wind forecast is marked, and is never called the best', () => {
  for (const missing of [{ gustMph: null }, { feelsC: null }]) {
    const hours = build({ hour: n => ({ gustMph: 35, ...(n === 18 && missing) }) }, { species: 'bass' });
    assert.deepEqual(hours.filter(h => h.unsure).map(h => h.start), [TODAY + 17 * H]);
    assert.equal(hours[5].reason, 'Wind forecast is missing');
    const { later, sooner } = outlook(hours);
    assert.ok(!later.unsure && !sooner?.unsure);
    assert.match(outlookText(outlook(hours), NOW), /Wind forecast is missing for some hours\.$/);
  }
  const fromNow = outlook(build({ hour: n => ({ gustMph: n === 13 ? null : 35 }) }, { species: 'bass' }));
  assert.ok(fromNow.now.unsure && fromNow.later);
  assert.equal(outlook(build({ hour: () => ({ gustMph: null }) })), null);
});
test('waters are not ranked by an hour with no wind forecast', () => {
  const { places } = load({ hour: n => ({ gustMph: n === 20 ? null : 45 }) });
  for (const { hours, best } of places.filter(p => p.open)) assert.equal(best, Math.max(0, ...hours.filter(h => !h.unsure).map(h => h.score)));
});
test('weather that takes nothing off the score is not listed', () => {
  const [slight] = build({ hour: () => ({ gustMph: 15.1, feelsC: 9.9 }) });
  assert.deepEqual([slight.weather, slight.score], [[], slight.pick.score]);
  for (const h of build({ hour: n => ({ gustMph: 14 + n / 10, feelsC: 9.9 }) })) assert.equal(h.weather.length > 0, h.score < h.pick.score);
});
