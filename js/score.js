import { SPECIES } from './data.js';

const HOUR = 3600e3;
export const GO = 65, MAYBE = 45;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export const RATINGS = { Excellent: 95, Good: 80, Fair: 55, Slow: 25 };

export function interpolate(points, x) {
  const i = points.findIndex(([px]) => x <= px);
  if (i === 0) return points[0][1];
  if (i === -1) return points.at(-1)[1];
  const [x0, y0] = points[i - 1], [x1, y1] = points[i];
  return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
}

// The last day only marks where the previous night ends.
export function windowsFor(days, now) {
  return days.slice(0, -1).flatMap(({ start: dayStart, sunrise, sunset }, i) => {
    const dawnEnd = sunrise + 2 * HOUR, duskStart = sunset - 2 * HOUR, duskEnd = sunset + HOUR;
    const noon = (dawnEnd + duskStart) / 2;
    return [
      ['dawn', 'dawn', sunrise - HOUR, dawnEnd],
      ['morning', 'day', dawnEnd, noon],
      ['afternoon', 'day', noon, duskStart],
      ['dusk', 'dusk', duskStart, duskEnd],
      ['night', 'night', duskEnd, days[i + 1].start],
    ].map(([id, light, start, end]) => ({ id, light, start, end, dayStart }));
  }).filter(w => w.end - now >= HOUR);
}

export function riverFactor(speciesId, changePct, hoursAhead) {
  if (changePct == null || hoursAhead > 48) return 1;
  if (changePct > 25) return .7;
  if (speciesId === 'catfish') {
    if (changePct >= 5) return 1.1;
    if (changePct < -5) return .9;
  }
  return 1;
}

export function reportWeight(ageDays) {
  if (!Number.isFinite(ageDays)) return 0;
  return Math.max(0, .5 * (1 - Math.max(0, ageDays) / 21));
}

// light is one part of the day, or a mix such as { dawn: .5, day: .5 }.
export function scorePick({ speciesId, c, light, cloudPct, abundance, river, report }) {
  const species = SPECIES[speciesId];
  const temperature = interpolate(species.temp, c);
  const mix = typeof light === 'string' ? { [light]: 1 } : light;
  const lightValue = Object.entries(mix).reduce((sum, [part, share]) =>
    sum + share * (species.light[part] + (part === 'day' ? species.cloudBonus * cloudPct / 100 : 0)), 0);
  const science = Math.min(100, 100 * temperature * lightValue * abundance * river);

  const factor = (id, value) => ({ id, value, good: value > .75, effect: Math.abs(value - .75) });
  const factors = [factor('temperature', temperature), factor('light', lightValue), factor('abundance', abundance)];
  if (river !== 1) factors.push({ id: 'river', value: river, good: river > 1, effect: Math.abs(river - 1) });

  let blended = science;
  const rating = Object.hasOwn(RATINGS, report?.rating) ? RATINGS[report.rating] : report?.rating;
  const w = Number.isFinite(rating) ? reportWeight(report.ageDays) : 0;
  if (w > 0) {
    blended = science * (1 - w) + rating * lightValue * w;
    if (rating >= RATINGS.Good) blended = Math.max(science, blended);
  }

  return {
    score: Math.round(clamp(blended, 0, 100)),
    factors: factors.sort((a, b) => b.effect - a.effect).map(({ effect, ...f }) => f),
  };
}

// Why a score high enough for Go isn't one, or null. Weather alone can't tell one summer day from the next,
// so Go also needs a good report.
export function whyNotGo(score, report, mode) {
  if (score < GO) return null;
  if (!report) return "Conditions look good, but there's no recent Good report from the DNR.";
  if (!(report.rating >= RATINGS.Good && report.ageDays <= 14)) {
    return "Conditions look good, but the DNR reports aren't good or recent enough for a Go.";
  }
  return mode === 'ice' ? "Ice fishing is never marked Go, because the app can't tell if ice is safe." : null;
}

export function labelFor(score, report, mode) {
  if (score < MAYBE) return 'Stay home';
  if (score < GO) return 'Maybe';
  return whyNotGo(score, report, mode) ? 'Good' : 'Go';
}

export const worthIt = pick => pick.label !== 'Stay home';

export function confidence({ measured, hasReport, daysAhead }) {
  const drops = !measured + !hasReport + (daysAhead > 3);
  return ['high', 'medium', 'low'][Math.min(drops, 2)];
}
