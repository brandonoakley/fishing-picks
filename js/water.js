import { ICE_RISK_C } from './data.js';

const HOUR = 3600e3, DAY = 24 * HOUR;

// How far a reported temperature may be from the estimate before we doubt it.
export const MAX_GAP_C = 4;

export function tempSeries(air, tau, anchor) {
  const series = new Map();
  let w;
  for (const { start, c } of air) {
    if (start === anchor?.start) w = anchor.c;
    else if (Number.isFinite(c)) w = Math.max(.5, (w ?? c) + (c - (w ?? c)) / tau);
    if (w !== undefined) series.set(start, w);
  }
  return series;
}

// Iowa lakes run warmer than the air in summer. Added to the air temperature: nothing until May 1, 2C from June 1
// to August 31, and nothing again from October 1.
export function lakeSummerC(date) {
  const at = md => Date.parse(`${date.slice(0, 4)}-${md}`);
  const t = Date.parse(date);
  const rise = (t - at('05-01')) / (at('06-01') - at('05-01')), fall = (at('10-01') - t) / (at('10-01') - at('08-31'));
  return 2 * Math.max(0, Math.min(1, rise, fall));
}

export function chooseSensor(readings, estimate, now) {
  const good = readings.find(r =>
    Number.isFinite(r.c) && now - r.time <= 6 * HOUR && Math.abs(r.c - estimate) <= MAX_GAP_C);
  return good ? { c: good.c, site: good.site } : null;
}

const validFlow = series => series.filter(r => Number.isFinite(r.cfs) && r.cfs >= 0);

export function currentFlow(series, now) {
  const newest = validFlow(series).at(-1);
  return newest && now - newest.time < 6 * HOUR ? newest : null;
}

export function flowChange(series, now) {
  const newest = currentFlow(series, now);
  if (!newest) return null;
  const gap = r => Math.abs(newest.time - 24 * HOUR - r.time);
  const earlier = validFlow(series).filter(r => gap(r) <= 3 * HOUR).sort((a, b) => gap(a) - gap(b))[0];
  return earlier?.cfs ? (newest.cfs - earlier.cfs) / earlier.cfs * 100 : null;
}

export function thawed(series, today) {
  const week = [...series].filter(([day]) => day > today - 7 * DAY && day <= today);
  // a missing day must not read as open water
  return week.length === 7 && week.every(([, c]) => c > ICE_RISK_C);
}

export function stayedCold(series, from, to) {
  const span = [...series].filter(([day]) => day >= from && day <= to);
  // a missing day must not read as ice
  return span.length === Math.round((to - from) / DAY) + 1 && span.every(([, c]) => c <= ICE_RISK_C);
}
