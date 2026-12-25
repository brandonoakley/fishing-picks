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

// A missing value takes nothing off; the pick's own warning says that it's missing.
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
    return { id: light, light, mix, start, end: start + HOUR, dayStart: days.findLast(d => d.start <= start).start };
  });
}

function labelOf(score, pick) {
  if (score < MAYBE) return 'Stay home';
  if (score < GO) return 'Maybe';
  return pick.label === 'Go' ? 'Go' : 'Good';
}

// The best water and fish for each hour. score is null where the forecast is missing or no water fits the filters.
export function buildHours({ weather, rivers, dnr, now }, filters = {}) {
  if (!weather) return [];
  const windows = hourWindows(weather.days, now);
  const { picks, refused } = buildPicks({ weather, rivers, dnr, now, windows });
  const byHour = new Map(windows.map(w => [w, { best: null, reasons: [] }]));
  for (const pick of picks) {
    const slot = byHour.get(pick.window);
    if (matchesPlace(pick, filters) && !(slot.best?.score >= pick.score)) slot.best = pick;
  }
  for (const { water, window, reason, missing } of refused) {
    if (filters.access === 'boat' ? water.boat : filters.access !== 'shore' || water.shore) {
      byHour.get(window).reasons.push({ reason, missing });
    }
  }
  // Gusts, rain and storms are stamped at the end of the hour they cover.
  const forecast = new Map(weather.hours.map(h => [h.time, h]));
  return windows.map(window => {
    const { start } = window, { best, reasons } = byHour.get(window);
    if (!best) {
      // With nothing to fish, say why, starting with a danger rather than a gap in the forecast.
      const known = reasons.filter(r => !r.missing).map(r => r.reason);
      const reason = known.find(r => r === 'Lightning risk') ?? known[0] ?? reasons[0]?.reason ?? 'No water matches these filters';
      return { start, score: known.length ? 0 : null, label: known.length ? 'Stay home' : null, pick: null, reason, weather: [] };
    }
    const factors = weatherFactors(forecast.get(start + HOUR) ?? {});
    const score = Math.round(factors.reduce((s, f) => s * f.value, best.score));
    return { start, score, label: labelOf(score, best), pick: best, reason: null, weather: factors.map(f => f.text) };
  });
}

// What the top line says: now, and whether a later hour is clearly better.
export function outlook(hours) {
  const now = hours[0];
  const best = hours.reduce((a, b) => (b.score ?? -1) > (a?.score ?? -1) ? b : a, null);
  if (!best || best.score === null) return null;
  const clear = 5, from = now.score ?? 0;
  const soon = hours.slice(1, 13).reduce((a, b) => (b.score ?? -1) > (a?.score ?? -1) ? b : a, null);
  const later = best !== now && best.score - from >= clear ? best : null;
  return {
    now, later,
    sooner: later && soon !== later && soon.score - from >= clear && later.score - soon.score >= clear ? soon : null,
    worthIt: best.score >= MAYBE,
  };
}
