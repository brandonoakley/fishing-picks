import { SPECIES, WATERS } from './data.js';
import { NO_WIND } from './checks.js';
import { buildPicks, matchesPlace } from './picks.js';
import { GO, MAYBE, interpolate } from './score.js';

const HOUR = 3600e3;
export const HOURS_SHOWN = 48;

// Judgment, not research: how much each thing takes off an hour for the person fishing.
const GUST_MPH = [[15, 1], [25, .85], [35, .6], [45, .3]];
const FEELS_F = [[-10, .4], [10, .7], [32, .9], [50, 1], [88, 1], [100, .75]];
const LIGHT_RAIN = [51, 53, 55, 61, 71, 77, 80, 85], RAIN = [63, 73, 81], WORST = [56, 57, 65, 66, 67, 75, 82, 86];

function skyFactor(code) {
  if (WORST.includes(code)) return .6;
  if (RAIN.includes(code)) return .8;
  return LIGHT_RAIN.includes(code) ? .92 : 1;
}

// A missing value takes nothing off, so bestHours marks the hour as unsure.
export function weatherFactors({ gustMph, feelsC, code }) {
  const feelsF = feelsC * 9 / 5 + 32;
  return [
    Number.isFinite(gustMph) && { value: interpolate(GUST_MPH, gustMph), text: `Gusts up to ${Math.round(gustMph)} mph` },
    Number.isFinite(feelsC) && { value: interpolate(FEELS_F, feelsF), text: `Feels like ${Math.round(feelsF)}°F` },
    { value: skyFactor(code), text: 'Rain or snow' },
  ].filter(f => f && f.value < 1);
}

// Light changes over the 2 hours around each boundary, so the score climbs and falls instead of jumping.
export function lightMix(days, time) {
  let light = 'night', mix = { night: 1 };
  for (const { sunrise, sunset } of days) {
    for (const [next, start] of [['dawn', sunrise - HOUR], ['day', sunrise + 2 * HOUR],
      ['dusk', sunset - 2 * HOUR], ['night', sunset + HOUR]]) {
      const share = (time - start + HOUR) / (2 * HOUR);
      if (share <= 0) return mix;
      mix = share >= 1 ? { [next]: 1 } : { [light]: 1 - share, [next]: share };
      light = next;
    }
  }
  return mix;
}

function hourWindows(days, now) {
  const first = Math.floor(now / HOUR) * HOUR;
  return Array.from({ length: HOURS_SHOWN }, (_, i) => {
    const start = first + i * HOUR;
    const mix = lightMix(days, start + HOUR / 2);
    const light = Object.keys(mix).reduce((a, b) => mix[b] > mix[a] ? b : a);
    return { light, mix, start, end: start + HOUR, dayStart: days.findLast(d => d.start <= start).start };
  });
}

function labelOf(score, pick) {
  if (score < MAYBE) return 'Stay home';
  if (score < GO) return 'Maybe';
  return pick.label === 'Go' ? 'Go' : 'Good';
}

const fits = (water, { species = 'any', access = 'any' }) =>
  (species === 'any' || species in water.fish) && (access === 'any' || water[access]);

// The best pick for each hour, and in fish, each fish's own best score. A fish is null when it can't be fished that hour.
// go is the best Go that hour when the best pick isn't one. ties are the other picks that show the same score. unsure means the score may be too high.
// score is null where the forecast is missing or nothing fits the filters.
function bestHours({ windows, forecast, picks, refused }, filters, noMatch) {
  const byHour = new Map(windows.map(w => [w, { best: null, go: null, fits: [], fish: {}, reasons: [] }]));
  const listed = Object.keys(SPECIES).filter(id => picks.some(p => p.speciesId === id && matchesPlace(p, filters)));
  for (const pick of picks) {
    const slot = byHour.get(pick.window);
    if (!matchesPlace(pick, filters)) continue;
    slot.fits.push(pick);
    if (!(slot.best?.score >= pick.score)) slot.best = pick;
    if (pick.label === 'Go' && !(slot.go?.score >= pick.score)) slot.go = pick;
    slot.fish[pick.speciesId] = Math.max(slot.fish[pick.speciesId] ?? 0, pick.score);
  }
  for (const { water, window, reason, missing } of refused) {
    if (fits(water, filters)) byHour.get(window).reasons.push({ reason, missing });
  }
  return windows.map(window => {
    const { start } = window, { best, go, fits: fitting, fish, reasons } = byHour.get(window);
    const eachFish = score => Object.fromEntries(listed.map(id => [id, score(fish[id])]));
    if (!best) {
      // With nothing to fish, say why, starting with a danger rather than a gap in the forecast.
      const known = reasons.filter(r => !r.missing).map(r => r.reason);
      const reason = known.find(r => r === 'Lightning risk') ?? known[0] ?? reasons[0]?.reason ?? noMatch;
      const score = known.length ? 0 : null;
      return { start, score, label: known.length ? 'Stay home' : null, pick: null, go: null, ties: [], reason, unsure: false,
        weather: [], fish: eachFish(() => score) };
    }
    const { gustMph, feelsC, code } = forecast.get(start + HOUR) ?? {};
    const unsure = !Number.isFinite(gustMph) || !Number.isFinite(feelsC);
    // Weather too slight to change the score isn't counted or listed.
    const factors = weatherFactors({ gustMph, feelsC, code }).filter(f => Math.round(best.score * f.value) < best.score);
    const inWeather = score => Math.round(factors.reduce((s, f) => s * f.value, score));
    const score = inWeather(best.score), pick = go?.score === best.score ? go : best;
    const label = labelOf(score, pick), goScore = go && inWeather(go.score);
    const namedGo = label !== 'Go' && goScore >= GO ? { pick: go, score: goScore } : null;
    return { start, score, label, pick, unsure, reason: unsure ? NO_WIND : null, weather: factors.map(f => f.text),
      go: namedGo, ties: fitting.filter(p => p !== pick && p !== namedGo?.pick && inWeather(p.score) === score),
      fish: eachFish(own => own === undefined ? null : inWeather(own)) };
  });
}

// all: the best water for each hour. places: each water's own hours, the one with the best hour first.
// Waters that never fit the filters are left out, and ones with nothing to fish in any hour go last.
export function buildHours({ weather, rivers, dnr, now }, filters = {}) {
  if (!weather) return { all: [], places: [] };
  const windows = hourWindows(weather.days, now);
  // Gusts, rain and storms are stamped at the end of the hour they cover.
  const forecast = new Map(weather.hours.map(h => [h.time, h]));
  const scored = { windows, forecast, ...buildPicks({ weather, rivers, dnr, now, windows }) };
  const places = WATERS.filter(water => fits(water, filters)).map(water => {
    const own = list => list.filter(item => item.water === water);
    const hours = bestHours({ ...scored, picks: own(scored.picks), refused: own(scored.refused) }, filters,
      "Doesn't match these filters right now");
    const open = hours.some(h => h.pick);
    return { water, hours, open, best: open ? Math.max(0, ...hours.map(h => h.unsure ? 0 : h.score ?? 0)) : -1 };
  });
  return {
    all: bestHours(scored, filters, 'No water matches these filters'),
    places: places.sort((a, b) => b.best - a.best),
  };
}

// The person's pinned waters first, each part keeping its order. Five show at first, or every pinned one if that's more.
export function pinnedFirst(places, pinned) {
  const isPinned = ({ water }) => pinned.includes(water.code);
  const first = places.filter(isPinned);
  return { places: [...first, ...places.filter(p => !isPinned(p))], show: Math.max(5, first.length) };
}

// What the top line says: now, and whether a later hour is clearly better. An unsure hour is never the better one.
export function outlook(hours) {
  const now = hours[0];
  const bestOf = list => list.reduce((a, b) => !b.unsure && (b.score ?? -1) > (a?.score ?? -1) ? b : a, null);
  const best = bestOf(hours);
  if (!best) return null;
  const clear = 5, from = now.unsure ? 0 : now.score ?? 0;
  const soon = bestOf(hours.slice(1, 13));
  const later = best !== now && (now.unsure || best.score - from >= clear) ? best : null;
  return {
    now, later,
    sooner: later && soon && soon !== later && soon.score - from >= clear && later.score - soon.score >= clear ? soon : null,
    worthIt: best.score >= MAYBE,
    unsure: hours.some(h => h.unsure),
  };
}
