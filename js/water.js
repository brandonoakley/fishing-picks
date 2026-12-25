import { ICE_RISK_C } from './data.js';

const HOUR = 3600e3, DAY = 24 * HOUR;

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

export function chooseSensor(readings, estimate, now) {
  const good = readings.find(r =>
    Number.isFinite(r.c) && now - r.time <= 6 * HOUR && Math.abs(r.c - estimate) <= 4);
  return good ? { c: good.c, site: good.site } : null;
}

export function flowChange(series, now) {
  const valid = series.filter(r => Number.isFinite(r.cfs) && r.cfs >= 0);
  const newest = valid.at(-1);
  if (!newest || now - newest.time >= 6 * HOUR) return null;
  const gap = r => Math.abs(newest.time - 24 * HOUR - r.time);
  const earlier = valid.filter(r => gap(r) <= 3 * HOUR).sort((a, b) => gap(a) - gap(b))[0];
  return earlier?.cfs ? (newest.cfs - earlier.cfs) / earlier.cfs * 100 : null;
}

export function thawed(series, today) {
  const week = [...series].filter(([day]) => day > today - 7 * DAY && day <= today);
  // a missing day must not read as open water
  return week.length === 7 && week.every(([, c]) => c > ICE_RISK_C);
}
