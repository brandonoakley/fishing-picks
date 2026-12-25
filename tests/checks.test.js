import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WATERS } from '../js/data.js';
import { iceRule, windowChecks } from '../js/checks.js';

const CHECK = "The app can't tell if ice is safe. Check thickness yourself.";
const FORMING = 'Ice may be forming. Stay off it.';
const POSSIBLE = 'Ice is possible. Stay off it.';
const WARMED = 'The DNR reported ice, but the water may have warmed since.';

// kind, status, age today, c, thawed, allow, mode, note, days ahead, cold every day since the report
const ICE = [
  ['lake', 'Fishable', 3, 1, false, true, 'ice', CHECK],
  ['river', 'Fishable', 3, 1, false, false],
  // a thaw since the report rules out ice picks, even once the water is cold again
  ['lake', 'Fishable', 3, 1, false, false, 'open', WARMED, 0, false],
  ['river', 'Fishable', 3, 1, false, false, 'open', WARMED, 0, false],
  ['lake', 'Fishable', 3, 1, true, false, 'open', WARMED, 2, false],
  ['river', 'Fishable', 3, 1, true, false, 'open', WARMED, 2, false],
  // "Fishable" on water above 4C: refused, unless the estimate has been above 4C for a week
  ['lake', 'Fishable', 3, 4, false, true, 'ice', CHECK],
  ['river', 'Fishable', 3, 4, false, false],
  ['lake', 'Fishable', 3, 4.1, false, false, 'open', WARMED],
  ['river', 'Fishable', 3, 4.1, false, false, 'open', WARMED],
  ['lake', 'Fishable', 3, 4.1, true, true, 'open', null],
  ['river', 'Fishable', 3, 4.1, true, true, 'open', null],
  ['lake', 'Not Recommended', 40, 8, true, false],
  ['river', 'Not Recommended', 2, 8, true, false],
  ['lake', 'Thin', 1, 8, true, false],
  ['lake', 'None', 3, 2, false, true, 'open', FORMING],
  ['river', 'None', 3, 1, false, true, 'open', FORMING],
  ['lake', 'None', 3, 8, false, true, 'open', null],
  ['lake', 'None', 14, 1, false, false],
  ['lake', null, null, 1, false, false],
  ['river', null, null, 1, false, true, 'open', POSSIBLE],
  ['lake', null, null, 3, false, false],
  ['lake', null, null, 12, true, true, 'open', null],
  ['river', 'None', null, 5, false, true, 'open', null],
  // status text ignores case and spaces; blank is no status
  ['lake', ' fishABLE ', 13, 3, false, true, 'ice', CHECK],
  ['lake', ' NONE ', 3, 8, false, true, 'open', null],
  ['lake', 'not recommended', null, 20, true, false],
  ['river', 'Status Unsure', null, 20, true, false],
  ['lake', '  ', 1, 1, true, false],
  ['river', '', 1, 1, false, true, 'open', POSSIBLE],
  // an old or undated "Fishable" is no current status
  ['lake', 'Fishable', 14, 1, true, false],
  ['lake', 'Fishable', null, 12, true, true, 'open', null],
  ['river', 'Fishable', 14, 1, false, true, 'open', POSSIBLE],
  // the 4C boundary, and thawed only matters for a lake above it
  ['lake', null, null, 4, true, false],
  ['river', null, null, 4, false, true, 'open', POSSIBLE],
  ['lake', null, null, 4.1, true, true, 'open', null],
  ['lake', null, null, 4.1, false, false],
  ['river', null, null, 4.1, false, true, 'open', null],
  ['lake', 'None', 3, 4, true, true, 'open', FORMING],
  ['river', 'None', 3, 4, false, true, 'open', FORMING],
  ['lake', 'None', 3, 4.1, false, true, 'open', null],
  ['river', 'None', 3, 4.1, false, true, 'open', null],
  // a future-dated status is not current; 0 to under 14 days is
  ['lake', 'Fishable', -300, 2, false, false],
  ['lake', 'None', -1, 1, false, false],
  ['lake', 'None', 13, 1, false, true, 'open', FORMING],
  ['lake', 'None', 0, 1, false, true, 'open', FORMING],
  ['lake', 'Fishable', 0, 1, false, true, 'ice', CHECK],
  // a status that allows fishing must still be under 14 days old on the day itself
  ['lake', 'Fishable', 10, 1, false, true, 'ice', CHECK, 3],
  ['lake', 'Fishable', 10, 1, false, false, undefined, undefined, 4],
  ['lake', 'Fishable', 10, 6, true, true, 'open', null, 4],
  ['lake', 'None', 10, 1, false, true, 'open', FORMING, 3],
  ['lake', 'None', 10, 1, false, false, undefined, undefined, 4],
  ['lake', 'None', 10, 6, false, true, 'open', null, 3],
  ['lake', 'None', 10, 6, false, false, undefined, undefined, 4],
  ['river', 'None', 10, 1, false, true, 'open', POSSIBLE, 4],
  ['lake', 'None', -1, 1, false, false, undefined, undefined, 2],
  // one that forbids it counts from today
  ['river', 'Fishable', 13, 1, false, false, undefined, undefined, 6],
  ['river', 'Fishable', 13, 6, false, false, 'open', WARMED, 6],
  ['lake', 'Not Recommended', 13, 6, true, false, undefined, undefined, 6],
];

const assertRefused = r => {
  assert.equal(r.allow, false);
  assert.ok(typeof r.note === 'string' && r.note.length > 0);
  assert.doesNotMatch(r.note, /\bsafe\b/i);
};

for (const [kind, status, ageDays, c, thawed, allow, mode, note, ahead = 0, stayedCold = c <= 4] of ICE) {
  test(`ice: ${kind} ${JSON.stringify(status)} age ${ageDays}+${ahead} at ${c}C thawed ${thawed} cold since ${stayedCold}`, () => {
    const r = iceRule({ kind, status, ageDays, ageOnDay: ageDays === null ? null : ageDays + ahead, c, thawed, stayedCold });
    if (mode) assert.deepEqual(r, { allow, mode, note });
    else assertRefused(r);
  });
}

for (const c of [null, undefined, NaN, Infinity]) {
  test(`ice: water temperature ${c} refuses and says it is unknown`, () => {
    for (const kind of ['lake', 'river']) {
      for (const [status, ageDays] of [[null, null], ['None', 3], ['Fishable', 3]]) {
        const r = iceRule({ kind, status, ageDays, ageOnDay: ageDays, c, thawed: true, stayedCold: false });
        assertRefused(r);
        if (status !== 'Fishable') assert.match(r.note, /temperature is unknown/i);
        else if (c !== Infinity) assert.equal(r.note, WARMED); // a day with no value counts as warm
      }
    }
  });
}

test('ice: DNR status is checked before temperature', () => {
  const r = iceRule({ kind: 'lake', status: 'Not Recommended', ageDays: 1, ageOnDay: 1, c: null, thawed: true });
  assertRefused(r);
  assert.match(r.note, /DNR/);
});

const water = code => WATERS.find(w => w.code === code);
const cedar = water('RCR57'), iowa = water('RIR52'), macbride = water('MAC52'), coralville = water('COR52');
const calm = { code: 0, gustMph: 10, feelsC: 5 };
const check = over => windowChecks(
  { water: macbride, cfs: null, changePct: null, hoursAhead: 1, hours: [calm], ramp: null, ...over });
const river = over => check({ water: cedar, cfs: 5000, changePct: 0, ...over });
const CLEAR = { blocked: null, warnings: [], shoreOnly: false };
const NO_WIND = 'Wind forecast is missing', NO_TREND = 'River trend unknown';
const HIGH = 'Very high now, check again before you go.';
const UNKNOWN = 'River level unknown, check before you go.';

test('calm conditions add nothing, and lakes get no river messages', () => {
  assert.deepEqual(river(), CLEAR);
  assert.deepEqual(check(), CLEAR);
  assert.deepEqual(check({ cfs: 99999, changePct: 90 }), CLEAR);
});
test('a very high river is blocked through 48 hours, then warns', () => {
  for (const hoursAhead of [47, 48]) {
    assert.deepEqual(river({ cfs: 15101, hoursAhead }), { ...CLEAR, blocked: 'River is very high' });
  }
  assert.deepEqual(river({ cfs: 15101, hoursAhead: 49 }), { ...CLEAR, warnings: [HIGH] });
  assert.deepEqual(river({ cfs: 15100 }), CLEAR);
  assert.equal(river({ water: iowa, cfs: 6101 }).blocked, 'River is very high');
  assert.equal(river({ water: water('RWR53'), cfs: 3991 }).blocked, 'River is very high');
  assert.equal(river({ water: water('RMR28'), cfs: 609 }).blocked, 'River is very high');
});
test('rising more than 25% warns, only within 48 hours', () => {
  assert.deepEqual(river({ changePct: 26, hoursAhead: 48 }), { ...CLEAR, warnings: ['Rising fast.'] });
  assert.deepEqual(river({ changePct: 25 }), CLEAR);
  assert.deepEqual(river({ changePct: 26, hoursAhead: 49 }), CLEAR);
});
test('unknown flow warns on a river, and so does an unknown change within 48 hours', () => {
  for (const cfs of [null, undefined, NaN]) {
    assert.deepEqual(river({ cfs }), { ...CLEAR, warnings: [UNKNOWN] });
  }
  for (const changePct of [null, undefined, NaN]) {
    assert.deepEqual(river({ changePct, hoursAhead: 48 }), { ...CLEAR, warnings: [NO_TREND] });
    assert.deepEqual(river({ changePct, hoursAhead: 49 }), CLEAR);
    assert.deepEqual(river({ cfs: null, changePct }).warnings, [UNKNOWN]);
  }
  assert.equal(river({ cfs: 15101, changePct: null }).blocked, 'River is very high');
});
test('a negative flow is unknown, and zero is a known flow', () => {
  for (const cfs of [-999999, -1]) {
    assert.deepEqual(river({ cfs }), { ...CLEAR, warnings: [UNKNOWN] });
  }
  assert.deepEqual(river({ cfs: 0 }), CLEAR);
});
test('a very high river blocks when hours ahead is missing', () => {
  for (const hoursAhead of [undefined, null, NaN]) {
    assert.deepEqual(river({ cfs: 15101, hoursAhead }), { ...CLEAR, blocked: 'River is very high' });
  }
});
for (const code of [95, 96, 99]) {
  test(`weather code ${code} in any hour blocks`, () => {
    assert.equal(check({ hours: [calm, { ...calm, code }] }).blocked, 'Lightning risk');
  });
}
test('30 mph gusts warn, and block only a boat-only water', () => {
  const hours = [calm, { ...calm, gustMph: 30 }];
  assert.deepEqual(check({ hours }), { ...CLEAR, warnings: ['Gusts up to 30 mph'] });
  assert.deepEqual(check({ water: coralville, hours }),
    { ...CLEAR, blocked: 'Gusts up to 30 mph', warnings: ['Gusts up to 30 mph'] });
  assert.equal(river({ hours }).blocked, null);
  assert.deepEqual(check({ water: coralville, hours: [{ ...calm, gustMph: 29.9 }] }), CLEAR);
  assert.deepEqual(check({ hours: [{ ...calm, gustMph: 41.6 }, ...hours] }).warnings, ['Gusts up to 42 mph']);
});
test('wind chill below 0F warns', () => {
  assert.deepEqual(check({ hours: [calm, { ...calm, feelsC: -17.9 }] }).warnings, ['Wind chill below 0°F']);
  assert.deepEqual(check({ hours: [{ ...calm, feelsC: -17.8 }] }), CLEAR);
});
test('a missing gust or feels-like value in any hour warns', () => {
  for (const missing of [null, undefined, NaN]) for (const field of ['gustMph', 'feelsC']) {
    assert.deepEqual(check({ hours: [calm, { ...calm, [field]: missing }] }), { ...CLEAR, warnings: [NO_WIND] });
  }
});
test('a missing gust blocks a boat-only water, and a missing feels-like does not', () => {
  const noGust = { ...calm, gustMph: null };
  const block = over => check({ water: coralville, ...over }).blocked;
  assert.equal(block({ hours: [calm, noGust] }), NO_WIND);
  assert.deepEqual(check({ water: coralville, hours: [{ ...calm, feelsC: null }] }), { ...CLEAR, warnings: [NO_WIND] });
  assert.equal(block({ hours: [noGust, { ...calm, gustMph: 35 }] }), 'Gusts up to 35 mph');
  assert.equal(block({ hours: [noGust], ramp: 'Closed' }), 'Boat ramp is closed');
  assert.equal(block({ hours: [{ ...noGust, code: 95 }] }), 'Lightning risk');
});
test('known wind dangers still warn beside missing values', () => {
  const blank = { code: null, gustMph: undefined, feelsC: null };
  assert.deepEqual(check({ hours: [blank, { ...calm, gustMph: 35, feelsC: -20 }] }).warnings,
    ['Gusts up to 35 mph', 'Wind chill below 0°F', NO_WIND]);
});
for (const [ramp, reason] of [['Closed', 'Boat ramp is closed'], ['Not recommended', "Boat ramp isn't recommended"]]) {
  test(`ramp "${ramp}" means shore only, and blocks a boat-only water`, () => {
    for (const text of [ramp, ramp.toUpperCase()]) {
      assert.deepEqual(check({ ramp: text }), { ...CLEAR, shoreOnly: true });
      assert.deepEqual(check({ water: coralville, ramp: text }), { ...CLEAR, blocked: reason, shoreOnly: true });
    }
  });
}
for (const ramp of ['Useable', 'Not applicable', null]) {
  test(`ramp ${JSON.stringify(ramp)} changes nothing`, () => {
    assert.deepEqual(check({ water: coralville, ramp }), CLEAR);
  });
}
test('the first block wins: river, lightning, ramp, gusts', () => {
  // no real water is both a river and boat-only
  const both = { water: { ...cedar, shore: false, boat: true }, cfs: 20000, ramp: 'Closed' };
  const hours = [{ code: 95, gustMph: 40, feelsC: 0 }];
  assert.equal(river({ ...both, hours }).blocked, 'River is very high');
  assert.equal(check({ water: coralville, ramp: 'Closed', hours }).blocked, 'Lightning risk');
  assert.equal(check({ water: coralville, ramp: 'Closed', hours: [{ ...calm, gustMph: 40 }] }).blocked,
    'Boat ramp is closed');
});
