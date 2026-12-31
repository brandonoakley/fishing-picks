import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseDistricts, parseReport, run } from '../scripts/fetch-dnr.mjs';

const page = (name) => readFileSync(new URL(`fixtures/${name}.html`, import.meta.url), 'utf8');
const linn = page('linn'), johnson = page('johnson'), jones = page('jones'), delaware = page('delaware'), headings = page('headings'), districts = page('districts');

test('Linn page', () => {
  const r = parseReport(linn);
  assert.deepEqual(Object.keys(r), ['RCR57', 'PLC57']);
  assert.deepEqual(r.PLC57, { ice: 'None', ramp: 'Useable', waterTempF: null, date: '2026-12-22', fish: [] });
  assert.equal(r.RCR57.date, '2026-12-16');
  assert.deepEqual(r.RCR57.fish, [{ code: 'WAE', name: 'Walleye', rating: 'Fair',
    comment: 'Use a jig tipped with a soft plastic or minnow.', date: '2026-12-16' }]);
});

test('Johnson page', () => {
  const r = parseReport(johnson);
  assert.deepEqual(Object.keys(r), ['COR52', 'RIR52', 'MAC52']);
  const fish = Object.fromEntries(r.MAC52.fish.map((f) => [f.code, [f.rating, f.date]]));
  assert.deepEqual(fish.BLC, ['Slow', '2026-12-22']);
  assert.deepEqual(fish.WHC, ['Fair', '2026-12-22']);
  assert.equal(r.MAC52.date, '2026-12-22');
  assert.deepEqual(r.RIR52.fish.map((f) => [f.code, f.rating, f.date]),
    [['WAE', 'Fair', '2026-12-16'], ['WHB', 'Fair', '2026-12-16']]);
  assert.deepEqual(r.COR52.fish, []);
});

test('Jones page', () => {
  assert.deepEqual(parseReport(jones), { RWR53: { ice: 'None', ramp: 'Useable', waterTempF: null, date: '2026-12-16', fish: [{ code: 'WAE', name: 'Walleye',
      rating: 'Fair', comment: 'Use a jig tipped with a soft plastic or minnow.', date: '2026-12-16' }] } });
});

test('Delaware page: an unrated walleye with a tip, and no trout stream', () => {
  const r = parseReport(delaware);
  assert.deepEqual(Object.keys(r), ['RMR28']);
  assert.equal(r.RMR28.ice, 'None');
  assert.equal(r.RMR28.date, '2026-12-23');
  assert.deepEqual(r.RMR28.fish.map((f) => [f.code, f.rating, f.date]), [['WAE', 'Status Unsure', '2026-12-23']]);
  assert.match(r.RMR28.fish[0].comment, /^Cast and retrieve jigs/);
});

test('h6 species, unsure rating, temperature, blanks and entities', () => {
  const r = parseReport(headings);
  assert.deepEqual(Object.keys(r), ['COR52']);
  assert.deepEqual(r.COR52, { ice: null, ramp: null, waterTempF: 38,
    date: '2026-12-23', fish: [
      { code: 'BLC', name: 'Black Crappie', rating: 'Status Unsure', comment: null, date: null },
      { code: 'WAE', name: 'Walleye', rating: 'Good', comment: 'Jigs & minnows.', date: '2026-12-23' },
    ] });
});

test('impossible date counts as none; entities decode once', () => {
  const r = parseReport(headings.replace('12/23/2026', '13/45/2026').replace('Jigs &amp; minnows', 'a&#160;&amp;lt; &#99999999; b'));
  assert.equal(r.COR52.date, null);
  assert.equal(r.COR52.fish[1].date, null);
  assert.equal(r.COR52.fish[1].comment, 'a &lt; &#99999999; b.');
});

test('only "Last updated on" dates a rating', () => {
  const r = parseReport(headings.replace('Last updated on 12/23/2026', 'Stocked 10/01/2026'));
  assert.equal(r.COR52.fish[1].date, null);
  assert.equal(r.COR52.date, null);
});

test('one-digit month and day are zero-padded', () => {
  const r = parseReport(headings.replace('12/23/2026', '1/5/2027'));
  assert.equal(r.COR52.fish[1].date, '2027-01-05');
  assert.equal(r.COR52.date, '2027-01-05');
});

test('a footer date does not date the last water', () => {
  assert.equal(parseReport(`${johnson}<footer>Page built 12/31/2026</footer>`).MAC52.date, '2026-12-22');
});

test('a missing ice line is not an error', () => {
  const r = parseReport(headings.replace(/.*Ice Condition.*\n/, ''));
  assert.equal(r.COR52.ice, null);
});

test('a value wrapped in a tag still parses', () => {
  const r = parseReport(linn.replace('</b> None', '</b> <span>Not Recommended</span>'));
  assert.equal(r.RCR57.ice, 'Not Recommended');
});

for (const [why, html, code] of [
  ['fish line markup', johnson.replaceAll('</a> - ', '</a></b> - '), 'RIR52'],
  ['wrapped rating', johnson.replace('</a> - Slow', '</a> - <span>Slow</span>'), 'MAC52'],
  ['fish link URL', johnson.replaceAll('FishDetails/', 'Species/'), 'RIR52'],
  ['temperature label', linn.replace('Water Temperature', 'Water Temp'), 'RCR57'],
  ['ramp label', linn.replace('Ramp Condition:', 'Ramp:'), 'RCR57'],
  ['ice label', linn.replace('Ice Condition:', 'Ice Conditions:'), 'RCR57'],
  ['no-reports sentence', linn.replace('There are no active fish reports', 'Nothing yet'), 'PLC57'],
]) {
  test(`changed ${why} is an error naming the water`, () => {
    assert.throws(() => parseReport(html), new RegExp(code));
  });
}

test('the layout checks skip waters the app does not report on', () => {
  const r = parseReport('<a href="/x/LakeDetails/ZZZ99">Other (Linn)</a>');
  assert.deepEqual(r.ZZZ99.fish, []);
});

test('no water headings', () => {
  assert.deepEqual(parseReport('<html><p>Down for maintenance</p></html>'), {});
});

const out = () => {
  const dir = mkdtempSync(join(tmpdir(), 'dnr-'));
  const file = join(dir, 'dnr.json');
  writeFileSync(file, 'last good');
  return { dir, file };
};
const serve = (...bodies) => async () => new Response(bodies.shift());

test('saves merged waters, county by county, and reports the missing', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  const { dir, file } = out();
  const urls = [];
  // one water dropped from Linn and Johnson, and no ice line on the remaining Linn water
  const pages = serve(linn.slice(0, linn.indexOf('LakeDetails/PLC57')).replace(/.*Ice Condition.*\n/, ''),
    johnson.slice(0, johnson.indexOf('LakeDetails/MAC52')), jones, delaware, '', '', '', districts);
  await run((url, options) => {
    urls.push(url);
    assert.equal(options.headers['User-Agent'], 'fishing-picks');
    assert.ok(options.signal);
    return pages();
  }, file);
  assert.deepEqual(urls.map((u) => new URL(u).search), ['?County=57', '?County=52', '?County=53', '?County=28', '?County=16', '?County=48', '?County=6', '']);
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  assert.ok(!Number.isNaN(Date.parse(saved.collected)));
  assert.deepEqual(Object.keys(saved.waters), ['RCR57', 'COR52', 'RIR52', 'RWR53', 'RMR28']);
  assert.deepEqual(saved.districts, parseDistricts(districts));
  assert.deepEqual(log.mock.calls.map((c) => c.arguments[0]),
    ['Missing: MAC52, PLC57, RCR16, IOW48, HAN06, CEN53', 'No ice condition: RCR57']);
  assert.deepEqual(readdirSync(dir), ['dnr.json']);
});

test('district notes for these waters, without staff names or numbers', () => {
  const notes = parseDistricts(districts);
  assert.deepEqual(Object.keys(notes).sort(), ['Macbride', 'Manchester']);
  assert.equal(notes.Macbride.date, '2026-12-30');
  assert.match(notes.Macbride.comment, /^Patches of ice form overnight.*in the region\.$/);
  assert.equal(notes.Manchester.date, '2026-12-23');
  assert.match(notes.Manchester.comment, /^Most interior river.*most up to date reports\.$/);
  assert.doesNotMatch(JSON.stringify(notes), /Example|555/);
});

test('a blank or undated district note is left out', () => {
  assert.deepEqual(Object.keys(parseDistricts(districts.replaceAll('Last updated on 12/30/2026', ''))), ['Manchester']);
  assert.deepEqual(Object.keys(parseDistricts(districts.replace(/Patches of ice[^<]*Last/, 'N/A Last'))), ['Manchester']);
  assert.deepEqual(parseDistricts('<p>Down for maintenance</p>'), {});
});

test('a problem with the district notes still saves the reports', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  for (const last of [() => new Response('', { status: 429 }), () => { throw new Error('timed out'); }]) {
    const { file } = out();
    const pages = serve(linn, johnson, jones, delaware, '', '', '');
    await run((url) => (new URL(url).search ? pages() : last()), file);
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    assert.ok(saved.waters.MAC52);
    assert.deepEqual(saved.districts, {});
  }
  assert.deepEqual(log.mock.calls.map((c) => c.arguments[0]).filter((l) => l.startsWith('District')),
    ['District notes failed: HTTP 429', 'District notes failed: timed out']);
});

// Their waters can all go weeks without a report, which must not hold up the others.
test('empty pages from the smaller counties still save the other counties', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  const { file } = out();
  await run(serve(linn, johnson, '<p></p>', '<p></p>'), file);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(file, 'utf8')).waters), ['RCR57', 'PLC57', 'COR52', 'RIR52', 'MAC52']);
  assert.deepEqual(log.mock.calls.map((c) => c.arguments[0]), ['Missing: RCR16, RWR53, RMR28, IOW48, HAN06, CEN53', 'No district note: Macbride, Manchester']);
});

for (const [why, fetchFn, message] of [
  ['failed request', async () => { throw new Error('offline'); }, /offline/],
  ['second request failing', (() => { let n = 0; return async () => { if (n++) throw new Error('offline'); return new Response(linn); }; })(), /offline/],
  ['non-200', async () => new Response('refused', { status: 403 }), /403/],
  ['no expected waters', serve('<p></p>', '<p></p>'), /County 57: found none/],
  ['only Johnson empty', serve(linn, '<p></p>'), /County 52: found none/],
  ['only Linn empty', serve('<p></p>', johnson), /County 57: found none/],
  ['Linn page holding only Johnson waters', serve(johnson, johnson), /County 57: found none/],
  ['changed Jones markup', serve(linn, johnson, jones.replace('Ramp Condition:', 'Ramp:')), /RWR53/],
  ['changed fish markup', serve(linn, johnson.replaceAll('</a> - ', '</a></b> - ')), /RIR52/],
]) {
  test(`${why} leaves the old file alone`, async () => {
    const { dir, file } = out();
    await assert.rejects(run(fetchFn, file), message);
    assert.equal(readFileSync(file, 'utf8'), 'last good');
    assert.deepEqual(readdirSync(dir), ['dnr.json']);
  });
}
