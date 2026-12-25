# Fishing Picks Implementation Plan

The design spec has changed since this plan was written. Where they differ, the spec is right.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A phone web page that ranks which fish is likely to bite, where and when, around Cedar Rapids for the next 7 days, with a lure for each pick.

**Architecture:** A static page reads weather and river data live in the browser and scores every water, species and time window with pure functions. A daily GitHub Actions job collects Iowa DNR reports into `data/dnr.json`, which the page reads from its own site. Trips live only in the phone's `localStorage`.

**Tech Stack:** HTML, CSS, browser JavaScript modules, Node's built-in test runner, GitHub Actions, GitHub Pages. No packages to install.

**Spec:** `docs/superpowers/specs/2026-12-24-fishing-picks-design.md`

## Global Constraints

- No dependencies, no framework, no build step. Node 22 or later for tests and the helper.
- All internal times are epoch milliseconds, and all temperatures are °C. Convert only for display (°F, `America/Chicago`).
- Rivers use `https://api.waterdata.usgs.gov/ogcapi/v0`, never `waterservices.usgs.gov`.
- Go is 65 or more, Maybe is 45-64, Stay home is under 45. The page says the score is a ranking, not a percent chance.
- Never say or imply that ice is safe. Use the spec's ice wording exactly.
- Anything estimated, old or missing is labeled as such.
- Labels use words as well as color. Tap targets are at least 44px. Light and dark both work.
- Text from the DNR is always inserted as text, never as HTML.
- The repository is public. No personal details in code, fixtures or commits, including the commit email.

## Review Focus

1. A phone set to another time zone: times still show Cedar Rapids time (Task 7).
2. Damaged or wrong text pasted into Restore: rejected with a message, and existing trips are untouched (Task 6).
3. Tapping both "Caught fish" and "Nothing," or tapping twice: one trip, with the last answer (Task 6).
4. `data/dnr.json` missing or unreadable: picks still appear, using science and weather only (Task 5).
5. The page left open or reopened hours later: finished windows disappear and data refreshes (Task 7).

## Files

| File | Responsibility |
|---|---|
| `js/data.js` | Every table from the spec: species, waters, lures, limits |
| `js/score.js` | Windows, factors, score, label, confidence, reasons |
| `js/water.js` | Temperature estimates, sensor choice, flow change |
| `js/checks.js` | Ice and basic checks |
| `js/sources.js` | Fetch and normalize weather, rivers and the DNR file |
| `js/picks.js` | Combine everything into ranked picks |
| `js/trips.js` | Saved picks, trip log, baseline, copy and restore |
| `js/app.js`, `index.html`, `style.css` | The page |
| `scripts/fetch-dnr.mjs` | Daily helper |
| `.github/workflows/dnr.yml` | Its schedule |
| `tests/*.test.js`, `tests/fixtures/` | Tests and saved samples |

---

### Task 1: Project, tables and scoring

**Files:** Create `package.json`, `js/data.js`, `js/score.js`, `tests/score.test.js`

**Interfaces, produced:**
- `data.js`
  - `SPECIES`: `{ walleye, catfish, bass, crappie, bluegill }`, each `{ name, dnrCodes, temp: [[c, factor]...], light: {dawn, day, dusk, night}, cloudBonus }`. DNR codes: walleye `WAE`, catfish `CCF`, bass `LMB`, crappie `BLC` and `WHC`, bluegill `BLG`. `cloudBonus` is `.15` for walleye and bass, otherwise 0.
  - `WATERS`: array of `{ code, name, kind: 'lake'|'river', tau: 7|14, shore, boat, reported, flowSite?, highCfs?, tempSites?, fish: { speciesId: abundance } }`. `tau` is 14 for `MAC52`, `PLC57`, `PPF57`. `RCR57` has flow site `05464500`, limit 15100 and temperature sites `['05464420','05464315']`. `RIR52` has flow site `05453520` and limit 6100.
  - `lureFor(speciesId, c, light)`: string from the spec's lure table. Boundaries: below 10, 10 to 20 inclusive, above 20.
- `score.js`
  - `interpolate(points, x)`: flat beyond both ends
  - `windowsFor(days, now)`: `[{ id: 'dawn'|'morning'|'afternoon'|'dusk'|'night', light, start, end, dayStart }]`, where `days` is `[{ start, sunrise, sunset }]` and night ends at the next day's `start`. Omits windows with `end <= now`.
  - `riverFactor(speciesId, changePct, hoursAhead)`: number
  - `reportWeight(ageDays)`: number
  - `scorePick({ speciesId, c, light, cloudPct, abundance, river, report })`: `{ score, factors }`, where `report` is `null` or `{ rating, ageDays }`
  - `labelFor(score)`: `'Go'|'Maybe'|'Stay home'`
  - `confidence({ measured, hasReport, daysAhead })`: `'high'|'medium'|'low'`
  - `RATINGS`: `{ Excellent: 95, Good: 80, Fair: 55, Slow: 25 }`

- [ ] **Step 1:** Run `git init -b main`. Set this repository's commit email to the account's GitHub no-reply address: `git config user.email "$(gh api user --jq '"\(.id)+\(.login)@users.noreply.github.com"')"`. Create `package.json` with `"private": true`, `"type": "module"` and `"scripts": { "test": "node --test" }`.
- [ ] **Step 2: Write failing tests**

```js
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} vs ${b}`);
const base = { speciesId: 'catfish', c: 25, light: 'night', cloudPct: 0, abundance: .85, river: 1, report: null };
const H = 3600e3;

test('interpolates and stays flat past the ends', () => {
  near(interpolate([[0, .4], [12, .7]], 6), .55);
  near(interpolate([[0, .4], [12, .7]], -5), .4);
  near(interpolate([[0, .4], [12, .7]], 40), .7);
});
test('summer catfish: Go at night, not midday', () => {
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
test('score stays within 0-100', () => {
  assert.equal(scorePick({ ...base, c: 27, abundance: 1, river: 1.1 }).score, 100);
  assert.equal(scorePick({ ...base, speciesId: 'bass', c: 45 }).score, 0);
});
test('river factor', () => {
  assert.equal(riverFactor('catfish', 10, 5), 1.1); assert.equal(riverFactor('catfish', -10, 5), .9);
  assert.equal(riverFactor('walleye', 10, 5), 1);   assert.equal(riverFactor('catfish', 30, 5), .7);
  assert.equal(riverFactor('catfish', 30, 49), 1);  assert.equal(riverFactor('catfish', null, 5), 1);
});
test('windows follow sunrise and sunset, and finished ones are dropped', () => {
  const days = [{ start: 0, sunrise: 6 * H, sunset: 20 * H }, { start: 24 * H, sunrise: 30 * H, sunset: 44 * H }];
  const w = windowsFor(days, 0).filter(x => x.dayStart === 0).map(x => [x.id, x.start / H, x.end / H]);
  assert.deepEqual(w, [['dawn', 5, 8], ['morning', 8, 13], ['afternoon', 13, 18], ['dusk', 18, 21], ['night', 21, 24]]);
  assert.equal(windowsFor(days, 8 * H)[0].id, 'morning');
});
test('label edges and confidence', () => {
  assert.deepEqual([65, 64, 45, 44].map(labelFor), ['Go', 'Maybe', 'Maybe', 'Stay home']);
  assert.equal(confidence({ measured: true, hasReport: true, daysAhead: 1 }), 'high');
  assert.equal(confidence({ measured: false, hasReport: false, daysAhead: 5 }), 'low');
});
```

- [ ] **Step 3:** Run `npm test`. Expected: fails because the modules don't exist.
- [ ] **Step 4:** Implement. The last entry in `days` only supplies the end of the previous night and produces no windows. Confidence drops a step when `daysAhead > 3`. `factors` is `[{ id, value, good }]` for temperature, light, abundance, river and report, ordered by effect: `|value - .75|` for the first three, `|river - 1|`, and for a report, how far it moved the score divided by 100. `good` means it helped.
- [ ] **Step 5:** Compare the lure table with the Iowa DNR species pages (`iowadnr.gov/things-do/fishing/iowa-fish-species/<species>`). Change a lure only if the DNR contradicts it, and make the same change in the spec.
- [ ] **Step 6:** Run `npm test`. Expected: all pass. Commit everything, including `docs/`: `feat: scoring model and tables`.

---

### Task 2: Water temperature and flow

**Files:** Create `js/water.js`, `tests/water.test.js`

**Interfaces, produced:**
- `tempSeries(air, tau, anchor)`: `Map<dayStart, c>`. `air` is `[{ start, c }]`, oldest first; `anchor` is `null` or `{ start, c }`, which replaces that day's value.
- `chooseSensor(readings, estimate, now)`: `{ c, site } | null`. `readings` is `[{ site, c, time }]` in order of preference.
- `flowChange(series, now)`: percent change over 24 hours, or `null`. `series` is `[{ time, cfs }]`, oldest first.
- `thawed(series, today)`: `true` if the past 60 days never reached 2°C or lower, or if the last 7 days were all above 4°C.

- [ ] **Step 1: Write failing tests**

```js
test('running average follows air slowly, with a 0.5 floor', () => {
  const m = tempSeries([{ start: 0, c: 10 }, { start: 1, c: 17 }, { start: 2, c: -90 }], 7, null);
  near(m.get(0), 10); near(m.get(1), 11); near(m.get(2), .5);
});
test('an anchor resets the series and later days continue from it', () => {
  const m = tempSeries([{ start: 0, c: 10 }, { start: 1, c: 10 }, { start: 2, c: 12 }], 7, { start: 1, c: 5 });
  near(m.get(1), 5); near(m.get(2), 6);
});
test('sensor choice rejects bad readings', () => {
  const now = 10 * H, r = (site, c, h) => ({ site, c, time: now - h * H });
  assert.equal(chooseSensor([r('palo', 1.2, 1), r('vinton', 8.9, 1)], 1, now).site, 'palo');
  assert.equal(chooseSensor([r('vinton', 8.9, 1)], 1, now), null);
  assert.equal(chooseSensor([r('palo', null, 1)], 1, now), null);
  assert.equal(chooseSensor([r('palo', -999999, 1)], 1, now), null);
  assert.equal(chooseSensor([r('palo', 1.2, 7)], 1, now), null);
});
test('flow change', () => {
  near(flowChange([{ time: 0, cfs: 1000 }, { time: 24 * H, cfs: 1300 }], 24 * H), 30);
  assert.equal(flowChange([{ time: 24 * H, cfs: 1300 }], 24 * H), null);
});
```

  Add `thawed` cases: never cold is true; cold 3 days ago is false; cold 20 days ago with the last 7 days at 5°C is true; the same with one day at 3.9°C is false.
- [ ] **Step 2:** Run `npm test`. Expected: the new tests fail.
- [ ] **Step 3:** Implement: `w = max(0.5, w + (air - w) / tau)`, starting at the first day's air. `flowChange` compares the newest reading, if under 6 hours old, with the one closest to 24 hours before it, within 3 hours. Otherwise it returns `null`.
- [ ] **Step 4:** Run `npm test`. Expected: all pass. Commit: `feat: water temperature and flow`.

---

### Task 3: Ice and basic checks

**Files:** Create `js/checks.js`, `tests/checks.test.js`

**Interfaces, produced:**
- `iceRule({ kind, status, ageDays, c, thawed })`: `{ allow, mode: 'open'|'ice', note }`. `status` is the DNR's text or `null`; `ageDays` is `null` when undated.
- `windowChecks({ water, cfs, changePct, hoursAhead, hours, ramp })`: `{ blocked: string|null, warnings: string[], shoreOnly }`. `hours` is `[{ code, gustMph, feelsC }]` for the window.

- [ ] **Step 1: Write failing tests**, one per row of this table:

| kind | status | age | c | thawed | allow | mode | note |
|---|---|---|---|---|---|---|---|
| lake | Fishable | 3 | 6 | false | yes | ice | The app can't tell if ice is safe. Check thickness yourself. |
| river | Fishable | 3 | 1 | false | no | | |
| lake | Not Recommended | 40 | 8 | true | no | | |
| river | Not Recommended | 2 | 8 | true | no | | |
| lake | Thin | 1 | 8 | true | no | | |
| lake | None | 3 | 2 | false | yes | open | Ice may be forming. Stay off it. |
| river | None | 3 | 1 | false | yes | open | Ice may be forming. Stay off it. |
| lake | None | 3 | 8 | false | yes | open | none |
| lake | None | 14 | 1 | false | no | | |
| lake | null | null | 1 | false | no | | |
| river | null | null | 1 | false | yes | open | Ice is possible. Stay off it. |
| lake | null | null | 3 | false | no | | |
| lake | null | null | 12 | true | yes | open | none |
| river | None | null | 5 | false | yes | open | none |

  Every refusal must have a non-empty `note` giving the reason. For `windowChecks`, assert:
  - Cedar at 15,101 cfs is blocked at 47 hours ahead. At 49 hours it isn't, and warns "Very high now, check again before you go."
  - Flow up 26% warns "Rising fast." An unknown flow on a river warns "River level unknown, check before you go."
  - Any hour with weather code 95, 96 or 99 blocks with "Lightning risk."
  - A 30 mph gust warns at Macbride and blocks at Coralville, which is boat-only.
  - A feels-like temperature below -17.8°C warns.
  - Ramp "Closed" or "Not recommended" sets `shoreOnly` and blocks a boat-only water. "Useable" and "Not applicable" don't.
- [ ] **Step 2:** Run `npm test`. Expected: the new tests fail.
- [ ] **Step 3:** Implement as ordered rules, checking DNR status before temperature.
- [ ] **Step 4:** Run `npm test`. Expected: all pass. Commit: `feat: ice and basic checks`.

---

### Task 4: DNR helper

**Files:** Create `scripts/fetch-dnr.mjs`, `tests/dnr.test.js`, `tests/fixtures/linn.html`, `tests/fixtures/johnson.html`, `tests/fixtures/headings.html`

**Interfaces, produced:**
- `parseReport(html)`: `{ [code]: { name, ice, ramp, waterTempF, comment, date, fish: [{ code, name, rating, comment, date }] } }`. Dates are `YYYY-MM-DD` or `null`. `date` is the newest found anywhere in that water's entry.
- `data/dnr.json`: `{ collected: ISO string, waters: <merged result> }`

- [ ] **Step 1:** Save the results part of both county pages as fixtures, from the first water heading to the last entry, with no scripts. Make `headings.html` by hand to cover what the county pages lacked on December 24: a species in an `<h6>` instead of a `<b>`, a "Status Unsure" rating with the comment "N/A", a water temperature of `38.0`, and `&amp;` in a comment.
- [ ] **Step 2: Write failing tests**
  - Linn gives exactly `RCR57` and `PLC57`. `PLC57.fish` is empty, `waterTempF` is `null`, `date` is `2026-12-22` and `ramp` is `Useable`.
  - Johnson gives `COR52`, `RIR52` and `MAC52`. In `MAC52`, `BLC` is Slow and `WHC` is Fair, both dated `2026-12-22`.
  - `RCR57.date` is `2026-12-16`, taken from its walleye entry because its own comment is only "N/A".
  - `headings.html` gives the `<h6>` species, a `null` date for "Status Unsure", `38`, and a decoded `&`.
  - A page with no water headings gives `{}`.
- [ ] **Step 3:** Run `npm test`. Expected: the new tests fail.
- [ ] **Step 4:** Implement with string splitting on `(LakeDetails|RiverStreamDetails)/<code>` headings; no HTML library. Remove "Last updated on ..." and a leading "Comment:" from comments. When run directly, the script fetches County 57 and then 52, with a 30-second limit and the generic client name `fishing-picks`. If either request fails, or none of the five reported waters is found, print why and exit 1 **without touching the existing file**. If only some are missing, print which and continue.
- [ ] **Step 5:** Run `npm test`, then `node scripts/fetch-dnr.mjs`. Expected: tests pass, and `data/dnr.json` holds the reported waters.
- [ ] **Step 6:** Commit: `feat: collect DNR reports`.

---

### Task 5: Live data and picks

**Files:** Create `js/sources.js`, `js/picks.js`, `tests/sources.test.js`, `tests/picks.test.js`, `tests/fixtures/{weather,latest,flow}.json`

**Interfaces**
- Consumes: everything above.
- Produces:
  - `loadAll(fetchFn, now)`: `{ weather, rivers, dnr, errors: { weather?, rivers?, dnr? } }`, and it never throws. `weather` is `{ days, air, hours: [{ time, cloud, gustMph, feelsC, code }] }`; `rivers` is `{ readings: { site: [{ c, time }] }, flow: { site: [{ time, cfs }] } }`; `dnr` is the file, or `null`.
  - `buildPicks({ weather, rivers, dnr, now })`: `{ picks, notRecommended: [{ water, reason }], alsoReported: [{ water, name, rating, date }] }`
  - pick: `{ id, water, speciesId, window, score, label, confidence, reasons, warnings, lure, dnrTip, c, measured, mode, shoreOnly }`, where `id` is `code|speciesId|window.start`
  - `groupPicks(picks, { species, access, when })`: `[{ best, also: [up to 2 picks] }]`, best score first

**Requests**
- Weather: `https://api.open-meteo.com/v1/forecast?latitude=41.98&longitude=-91.67&daily=temperature_2m_mean,sunrise,sunset&hourly=cloud_cover,wind_gusts_10m,apparent_temperature,weather_code&past_days=60&forecast_days=8&timezone=America/Chicago&timeformat=unixtime&wind_speed_unit=mph`. Times are in seconds. One forecast covers every water; mark it `shortcut: one forecast point for all waters, split per water if picks look wrong at the edges`.
- River temperature: `/collections/latest-continuous/items?f=json&monitoring_location_id=USGS-05464420,USGS-05464315&parameter_code=00010&limit=50`. Ignore blank values and take the newest for each site.
- River flow: `/collections/continuous/items?f=json&monitoring_location_id=USGS-<site>&parameter_code=00060&time=<30 hours ago>/..&limit=300`, once per river. Values are strings, and the order isn't guaranteed.
- DNR: `data/dnr.json`, with `cache: 'no-cache'`.

- [ ] **Step 1:** Save small samples of each live response as fixtures.
- [ ] **Step 2: Write failing tests**
  - `loadAll` turns the fixtures into the shapes above, skips the blank Palo series, and sorts flow by time.
  - A 404, invalid JSON or a rejected request for one source sets only that source's error.
  - With `dnr: null`, summer data still gives picks and every confidence is below high (Review Focus 4).
  - With no river data, Cedar picks use an estimate, have `measured: false`, and carry the "River level unknown" warning.
  - A water whose windows are all blocked appears in `notRecommended` with the reason and has no picks.
  - A blocked dusk is skipped and the next best window leads.
  - Two crappie reports use the newer one; with the same date, the two rating values are averaged.
  - An undated or future-dated rating has no effect.
  - Wiper on Macbride appears in `alsoReported` and never in `picks`.
  - A DNR water temperature under 7 days old anchors a lake; one 8 days old doesn't.
  - `groupPicks`: one group per water and species; `also` holds only picks within 5 points of the best; `when` is `any`, `weekends` or `evenings`; `weekends` keeps Saturday and Sunday in Central time; `evenings` also keeps weekday dusk and night; `boat` drops shore-only waters and those with a closed ramp; `shore` drops Coralville.
- [ ] **Step 3:** Run `npm test`. Expected: the new tests fail.
- [ ] **Step 4:** Implement. To average two crappie ratings, let `scorePick` accept a number for `rating` as well as a word. For windows in the coming 7 days, use that day's water temperature and the average cloud across its hours. The Cedar's sensor reading becomes today's anchor. `reasons` is the top three `factors` as plain sentences, such as "Dusk is a feeding peak" or "DNR report 3 days ago: Good." `dnrTip` is the comment, when under 21 days old, with its date.
- [ ] **Step 5:** Run `npm test`. Expected: all pass. Commit: `feat: live data and ranked picks`.

---

### Task 6: Trip log

**Files:** Create `js/trips.js`, `tests/trips.test.js`

**Interfaces, produced:** `createTrips(storage)`, using the key `fishing-picks-v1`, returns:
- `remember(picks, now)`: saves shown Go and Maybe picks, updating a saved pick only until its window starts, and drops unlogged ones after 14 days
- `toReview(now)`: unlogged picks whose window started in the past 3 days, newest first
- `log(pickId, caught)`, `undo(pickId)`, `add({ date, waterCode, speciesId, caught })`, `remove(tripId)`
- `trips()`, `tally()`: `{ goCaught, goTotal, baseline }`; `setBaseline(n)` takes 0-10 or `null` for skipped
- `filters()`, `setFilters(f)`
- `exportText()`, `restore(text)`: `{ ok, message, added }`
- `persistent`: `false` when storage can't be written

- [ ] **Step 1: Write failing tests**
  - A pick saved Saturday at 81 can be logged on Sunday, and the trip keeps 81 and Go even after a later `remember` scores it 50.
  - It's in `toReview` at 2 days and gone at 4 days. A pick whose window hasn't started isn't in it.
  - Logging Caught, then Nothing, then Nothing again leaves one trip with `caught: false`. `undo` returns it to `toReview` (Review Focus 3).
  - The tally counts only Go picks. Added trips and unlogged picks don't count.
  - `exportText` restored into empty storage gives the same trips and baseline. Restoring twice adds nothing.
  - `restore` of `''`, `'hello'`, `'{}'`, truncated text, and valid JSON with a non-boolean `caught` or an unknown water gives `ok: false` and leaves the trips exactly as they were (Review Focus 2).
  - Damaged saved data starts empty and copies the old text to `fishing-picks-v1-damaged` instead of losing it.
  - Storage that throws gives `persistent: false`, and nothing else fails.
- [ ] **Step 2:** Run `npm test`. Expected: the new tests fail.
- [ ] **Step 3:** Implement. `restore` checks everything before changing anything, then merges by trip id.
- [ ] **Step 4:** Run `npm test`. Expected: all pass. Commit: `feat: trip log`.

---

### Task 7: The page

**Files:** Create `index.html`, `style.css`, `js/app.js`, `js/format.js`, `tests/format.test.js`, `.claude/launch.json`

**Interfaces**
- Consumes: `loadAll`, `buildPicks`, `groupPicks`, `createTrips`.
- Produces: `format.js` with `windowText(window, now)`, `tempText(c, measured)` and `agoText(time, now)`

- [ ] **Step 1: Write failing tests** for `format.js`: a window from 2026-07-18T23:10Z to 2026-07-19T02:10Z reads "Sat, 6:10-9:10 pm" with `TZ` set to both `UTC` and `Asia/Tokyo` (Review Focus 1); one ending at midnight reads "9:10 pm-midnight"; one crossing noon reads "9:00 am-1:00 pm"; `tempText(20, false)` reads "about 68F (estimated)" and `tempText(20, true)` reads "68F (measured)".
- [ ] **Step 2:** Run `npm test`, see the new tests fail, implement `format.js`, and run again to see them pass.
- [ ] **Step 3:** Build the page from the spec's sketch, in this order:
  1. Title and the three filters, as native `<select>` elements.
  2. "How did it go?", only when there's something to review. Show five, with "Show all."
  3. Up to five pick cards with label, water, fish, time, score, water temperature, reasons marked `+` or `-`, warnings, other good times, lure or DNR tip, and confidence.
  4. "More picks" and "Not recommended," as `<details>`.
  5. "DNR also reports."
  6. "My trips": tally, list, add a trip, copy, restore.
  7. "How this works": where the evidence is strong, what is judgment, that the score is a ranking and not a percent chance, source links, a link to Iowa's fishing regulations, and credit to the DNR, USGS and Open-Meteo.
  8. When each source was last updated.
- [ ] **Step 4:** Handle each state:
  - Loading.
  - No weather: no picks, the error, and a Retry button.
  - Rivers or DNR missing: the spec's message in the footer.
  - Nothing at 45 or more: "Nothing's worth the drive this week," followed by the best of what's left, labeled Stay home.
  - Filters that match nothing: say so, with a button to clear them.
  - Storage not working: "Trips can't be saved in this browser."
  - First visit: the baseline question and the home-screen suggestion. Both can be dismissed for good.
- [ ] **Step 5:** Refresh when the page becomes visible again after 15 minutes or more, and redraw every 5 minutes so finished windows go away (Review Focus 5).
- [ ] **Step 6:** Add a `fishing` entry to `.claude/launch.json` running `python3 -m http.server 8123`. Open it at phone size in light and dark, and check:
  - Real picks show, with no console errors and no sideways scrolling.
  - Every filter, logging and undoing, adding a trip, copying and restoring.
  - Each state in Step 4, by temporarily breaking that source's address and then putting it back.
  - A DNR comment containing `<b>` shows as plain text.
  - Text contrast is at least 4.5:1, and everything works by keyboard.
- [ ] **Step 7:** Run `npm test`. Expected: all pass. Commit: `feat: fishing picks page`.

---

### Task 8: Put it online

**Files:** Create `.github/workflows/dnr.yml`, `.github/workflows/test.yml`, `README.md`

- [ ] **Step 1:** Write `dnr.yml`: runs daily at 11:15 UTC and on demand, with `contents: write` and nothing more. It runs the helper, then commits `data/dnr.json` as `github-actions[bot]`. The new `collected` time means there's always something to commit, which also keeps GitHub from pausing the schedule after 60 quiet days. `test.yml` runs `npm test` on each push. Pin actions to full commit hashes.
- [ ] **Step 2:** Write a short `README.md`: what it is, how to run the tests, where the data comes from, and how scores work, with a link to the spec.
- [ ] **Step 3:** Search every tracked file and `git log --format='%ae %an'` for personal details, including home-folder paths and email addresses. Expected: only the no-reply address and the account's public name.
- [ ] **Step 4:** Confirm the repository name, `fishing-picks`, isn't already used on the account, then run `gh repo create fishing-picks --public --source . --push`. The owner has approved public hosting.
- [ ] **Step 5: DNR test.** Run `gh workflow run dnr.yml` and watch it. Expected: success and a new commit. **If the DNR refuses GitHub's servers, stop and ask the owner.** Don't work around it.
- [ ] **Step 6:** Turn on GitHub Pages from the root of `main`: `gh api -X POST repos/{owner}/{repo}/pages -f 'source[branch]=main' -f 'source[path]=/'`.
- [ ] **Step 7:** Open the live address at phone size. Expected: real picks, all three sources up to date, no console errors. Give the owner the link and the steps for adding it to the home screen.
