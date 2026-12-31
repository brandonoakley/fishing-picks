import { SPECIES, WATERS, RIVER_TAU, lureFor } from './data.js';
import { RATINGS, windowsFor, riverFactor, scorePick, labelFor, whyNotGo, worthIt, confidence } from './score.js';
import { MAX_GAP_C, tempSeries, lakeSummerC, chooseSensor, currentFlow, flowChange, thawed, stayedCold } from './water.js';
import { centralDate } from './format.js';
import { iceRule, isBoatOnly, windowChecks } from './checks.js';

const HOUR = 3600e3, DAY = 24 * HOUR;
const NO_FORECAST = 'Forecast is missing';

// Noon, because a forecast day can start at 11 pm the night before near a clock change.
const dayDate = start => centralDate(start + 12 * HOUR);
const startOf = (date, air) => air.find(a => dayDate(a.start) === date)?.start;

// Whole days, or null for a missing, unreadable or future date.
function ageOf(date, now) {
  const age = (Date.parse(centralDate(now)) - Date.parse(date)) / DAY;
  return age >= 0 ? age : null;
}

// Above this estimate ice isn't plausible, and one mistyped reading shouldn't close a lake in July.
const NO_ICE_C = 12;

function dnrReading(entry, air, now) {
  const age = ageOf(entry?.date, now);
  if (!Number.isFinite(entry?.waterTempF) || age === null || age >= 7) return null;
  return { start: startOf(entry.date, air), c: (entry.waterTempF - 32) * 5 / 9 };
}

function waterTemps(water, entry, air, today, rivers, now) {
  const warmed = water.kind === 'river' && !water.warmsLikeLake ? air
    : air.map(a => ({ ...a, c: Number.isFinite(a.c) ? a.c + lakeSummerC(dayDate(a.start)) : a.c }));
  const seriesFrom = anchor => tempSeries(warmed, water.tau, anchor);
  const estimate = seriesFrom(null);
  const { tempSites = [], coldSites = [] } = water, allSites = [...tempSites, ...coldSites];
  const readingsAt = sites => sites.map(site => (rivers?.readings?.[site] ?? []).map(r => ({ ...r, site })));
  const sensorNear = (sites, series) =>
    chooseSensor(readingsAt(sites).flatMap(readings => readings.slice(-1)), series.get(today), now);
  const dnr = dnrReading(entry, air, now);
  // The reading to start from: a sensor, or else the DNR's, if it's close enough to the series.
  const readingNear = (sites, series) => {
    const sensor = sensorNear(sites, series);
    if (sensor) return { start: today, c: sensor.c, sensor };
    return dnr && Math.abs(dnr.c - series.get(dnr.start)) <= MAX_GAP_C ? dnr : null;
  };
  const reading = readingNear(tempSites, estimate);
  // Rivers here tend to miss their estimates the same way, so correct this one by how far off the guide rivers are:
  // by their average when there are two, or by half when there's one.
  const usual = tempSeries(air, RIVER_TAU, null);
  const gaps = (water.guideSites ?? []).flatMap(site => sensorNear([site], usual) ?? []).map(r => r.c - usual.get(today));
  const guided = gaps.length ? { start: today, c: estimate.get(today) + gaps.reduce((sum, g) => sum + g, 0) / 2 } : null;
  const anchor = reading ?? guided;
  const series = seriesFrom(anchor);

  // The slower estimate, with no summer or guide river change and its own choice of reading. The ice checks count it too,
  // so those changes can't make them less careful.
  const plainFrom = anchor => tempSeries(air, water.coldTau ?? water.tau, anchor);
  const plain = plainFrom(null);
  const plainReading = readingNear(allSites, plain);
  const plains = [plain, plainFrom(reading), plainFrom(plainReading)];
  // Ice decisions take the coldest value, counting even readings too far off to show, or with no estimate to
  // compare with. A warm reading can't win, because the plain estimate is always in the comparison.
  const fresh = readingsAt(allSites).flat().filter(r => Number.isFinite(r.c) && now - r.time < 6 * HOUR)
    .map(r => ({ start: today, c: r.c }));
  const plausible = [...fresh, ...(dnr ? [dnr] : [])]
    .filter(r => !(Math.min(estimate.get(r.start), plain.get(r.start)) > NO_ICE_C));
  const candidates = [...plains, estimate, series, ...plausible.flatMap(r => [seriesFrom(r), plainFrom(r)])];
  // Days with neither an air temperature nor a reading are left out. The reading must fit the slower estimate too.
  const known = air.filter(a => Number.isFinite(a.c) || (a.start === reading?.start && a.start === plainReading?.start));
  const iceTemps = new Map(known.map(({ start }) => [start, Math.min(...candidates.map(s => s.get(start)))]));
  // Ice picks need every day cold, so there the cautious value is the warmest: one cold reading can't keep them going.
  const warmest = new Map(known.map(({ start }) => [start, Math.max(...[...plains, estimate, series].map(s => s.get(start)))]));
  return { series, iceTemps, warmest, sensor: reading?.sensor ?? null };
}

const usable = f => Object.hasOwn(RATINGS, f.rating) && f.age !== null && f.age <= 21;
const newestFirst = (a, b) => a.age - b.age;

const daysAgo = age => age === 0 ? 'today' : age === 1 ? '1 day ago' : `${age} days ago`;

function reportFor(speciesId, fish) {
  const entries = SPECIES[speciesId].dnrCodes.flatMap(code => fish.filter(f => f.code === code));
  const rated = entries.filter(usable).sort(newestFirst);
  const used = rated.filter(f => f.age === rated[0].age);
  const tip = entries.filter(f => f.comment && f.age !== null && f.age < 21).sort(newestFirst)[0];
  const colors = { BLC: 'black', WHC: 'white' };
  const text = used.length === 1 ? used[0].rating : used.map(f => `${f.rating} for ${colors[f.code]}`).join(', ');
  return {
    report: used.length ? {
      rating: used.reduce((sum, f) => sum + RATINGS[f.rating], 0) / used.length,
      ageDays: used[0].age,
    } : null,
    dnrReport: used.length ? `DNR report ${daysAgo(used[0].age)}: ${text}` : 'No recent DNR report for this fish.',
    dnrTip: tip ? { text: tip.comment, date: tip.date } : null,
  };
}

const LIGHT = { dawn: 'Dawn', day: 'Daytime', dusk: 'Dusk', night: 'Night' };

function reasonFor({ id, value, good }, { speciesId, c, light }) {
  const { name, temp } = SPECIES[speciesId];
  const fish = name.toLowerCase();
  switch (id) {
    case 'temperature':
      if (value >= .9) return { good: true, text: `Water in ${fish}'s best range` };
      if (value >= .75) return { good: true, text: `Good water temperature for ${fish}` };
      return { good: false, text: `Water is ${c < temp.find(([, v]) => v === 1)[0] ? 'cold' : 'warm'} for ${fish}` };
    case 'light':
      if (value >= .9) return { good: true, text: `${LIGHT[light]} is a feeding peak` };
      if (value >= .75) return { good: true, text: `${LIGHT[light]} is a good time` };
      return { good: false, text: `${LIGHT[light]} is a slower time` };
    case 'abundance':
      return { good, text: value === 1 ? 'Strong numbers here' : value === .85 ? 'Decent numbers here' : 'Low or unknown numbers here' };
    case 'river':
      return { good, text: value > 1 ? 'Rising water gets catfish feeding'
        : value === .9 ? 'Falling water slows catfish' : 'River is rising fast' };
  }
}

function mostFrequent(reasons) {
  const count = r => reasons.filter(x => x === r).length;
  return reasons.reduce((best, r) => count(r) > count(best) ? r : best, reasons[0]);
}

// Scores the parts of each day, or the given windows. A window's mix, if it has one, blends its light.
export function buildPicks({ weather, rivers, dnr, now, windows: given }) {
  const { days, air, hours } = weather ?? { days: [], air: [], hours: [] };
  const today = startOf(centralDate(now), air);
  const windows = (given ?? windowsFor(days, now)).map(window => {
    // Gusts and storms are stamped at the end of the hour they cover, so the entry closing the last hour counts too.
    const inside = hours.filter(h => h.time < window.end + HOUR && h.time > window.start - HOUR);
    const needed = Math.ceil(window.end / HOUR) - Math.floor(window.start / HOUR) + 1;
    return {
      window, hours: inside,
      checked: inside.length === needed && inside.every(h => Number.isFinite(h.cloud) && Number.isFinite(h.code)),
      hoursAhead: Math.max(0, window.start - now) / HOUR,
    };
  });
  const picks = [], notRecommended = [], alsoReported = [], refused = [];
  let unchecked = 0;

  for (const water of WATERS) {
    const entry = dnr?.waters?.[water.code];
    const fish = (entry?.fish ?? []).map(f => ({ ...f, age: ageOf(f.date, now) }));
    const scored = Object.keys(water.fish);
    const reports = Object.fromEntries(scored.map(id => [id, reportFor(id, fish)]));
    const scoredCodes = scored.flatMap(id => SPECIES[id].dnrCodes);
    for (const f of fish) {
      if (usable(f) && !scoredCodes.includes(f.code)) alsoReported.push({ water, name: f.name, rating: f.rating, date: f.date });
    }

    const { series, iceTemps, warmest, sensor } = waterTemps(water, entry, air, today, rivers, now);
    const flow = rivers?.flow?.[water.flowSite] ?? [];
    const cfs = currentFlow(flow, now)?.cfs ?? null;
    const changePct = flowChange(flow, now);
    const iceFacts = { kind: water.kind, status: entry?.ice, ageDays: ageOf(entry?.date, now), thawed: thawed(iceTemps, today) };
    const reportDay = startOf(entry?.date, air);
    const refusals = [];
    let allowed = false;

    for (const { window, hours, checked, hoursAhead } of windows) {
      const c = series.get(window.dayStart);
      const ice = iceRule({ ...iceFacts, ageOnDay: ageOf(entry?.date, window.start), c: iceTemps.get(window.dayStart),
        stayedCold: stayedCold(warmest, reportDay, window.dayStart) });
      const onIce = ice.mode === 'ice';
      const checks = windowChecks({ water, cfs, changePct, hoursAhead, hours, ramp: onIce ? null : entry?.ramp });
      // Known dangers come first, so a missing forecast can't hide one.
      const refusal = (ice.allow || ice.unknown ? null : ice.note) ?? checks.blocked
        ?? (checked && !ice.unknown ? null : NO_FORECAST);
      if (refusal) {
        if (refusal === NO_FORECAST) unchecked++;
        refusals.push(refusal);
        refused.push({ water, window, reason: refusal, missing: refusal === NO_FORECAST });
        continue;
      }
      allowed = true;
      const measured = sensor !== null && window.dayStart === today;
      const cloudPct = hours.reduce((sum, h) => sum + h.cloud, 0) / hours.length;
      for (const speciesId of scored) {
        const { report, dnrReport, dnrTip } = reports[speciesId];
        const { light } = window;
        const { score, factors } = scorePick({ speciesId, c, light: window.mix ?? light, cloudPct, abundance: water.fish[speciesId],
          river: riverFactor(speciesId, changePct, hoursAhead), report });
        picks.push({
          id: `${water.code}|${speciesId}|${window.start}`,
          water, speciesId, window, score, label: labelFor(score, report, ice.mode), whyNotGo: whyNotGo(score, report, ice.mode),
          confidence: confidence({ measured, hasReport: report !== null, daysAhead: (window.dayStart - today) / DAY,
            doubt: SPECIES[speciesId].doubt }),
          reasons: factors.slice(0, 3).map(f => reasonFor(f, { speciesId, c, light })),
          warnings: [...(ice.note ? [ice.note] : []), ...checks.warnings],
          lure: lureFor(speciesId, c, light),
          dnrReport, dnrTip, c, measured, mode: ice.mode, shoreOnly: checks.shoreOnly, boatOnly: isBoatOnly(water) && !onIce,
        });
      }
    }
    if (!allowed) notRecommended.push({ water, reason: mostFrequent(refusals) ?? NO_FORECAST });
  }
  return { picks, notRecommended, alsoReported, unchecked, refused };
}

const isWeekend = time => new Date(centralDate(time)).getUTCDay() % 6 === 0;

const sooner = (a, b) => a.window.start - b.window.start;
const goFirst = (a, b) => (b.label === 'Go') - (a.label === 'Go') || b.score - a.score || sooner(a, b);

// The fish and access filters, without the days.
export const matchesPlace = ({ water, speciesId, mode, shoreOnly }, { species = 'any', access = 'any' }) =>
  (species === 'any' || speciesId === species)
  && (access !== 'boat' || (water.boat && !shoreOnly && mode !== 'ice'))
  && (access !== 'shore' || water.shore || mode === 'ice');

export function groupPicks(picks, { species, access, when = 'any' } = {}) {
  const wanted = pick => matchesPlace(pick, { species, access })
    && (when === 'any' || isWeekend(pick.window.start) || (when === 'evenings' && ['dusk', 'night'].includes(pick.window.id)));

  const groups = Map.groupBy(picks.filter(wanted).sort(goFirst), p => `${p.water.code}|${p.speciesId}`);
  return [...groups.values()].map(([lead, ...rest]) => (
    { lead, also: rest.filter(p => lead.score - p.score <= 5 && worthIt(p)).sort(sooner).slice(0, 2) }));
}
