import { DISTRICTS, SPECIES } from './data.js';
import { worthIt } from './score.js';

const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
export const STALE = 15 * MIN;
const timeZone = 'America/Chicago';

// Swedish dates are written YYYY-MM-DD.
const isoDate = new Intl.DateTimeFormat('sv', { timeZone });
const clock = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', hour: 'numeric', minute: '2-digit' });
const longDate = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium' });

export const centralDate = time => isoDate.format(time);

// Takes a YYYY-MM-DD date, not a time.
export const dateText = date => longDate.format(Date.parse(date));

function clockParts(time) {
  const { weekday, hour, minute, dayPeriod } =
    Object.fromEntries(clock.formatToParts(time).map(p => [p.type, p.value]));
  return { weekday, digits: `${hour}:${minute}`, half: dayPeriod.toLowerCase() };
}

// To the nearest quarter hour, because the light behind these times changes gradually.
const rounded = time => Math.round(time / (15 * MIN)) * 15 * MIN;

export function windowText({ start, end }, now) {
  const from = clockParts(rounded(start)), to = clockParts(rounded(end));
  const day = centralDate(start) === centralDate(now) ? 'Today' : from.weekday;
  const endText = to.digits === '12:00' && to.half === 'am' ? 'midnight' : `${to.digits} ${to.half}`;
  return `${day}, ${from.digits}${from.half === to.half ? '' : ` ${from.half}`}-${endText}`;
}

// "5 AM", with the day when it isn't today.
export function hourText(time, now) {
  const { weekday, digits, half } = clockParts(time);
  const hour = digits === '12:00' ? (half === 'am' ? 'midnight' : 'noon') : `${digits.split(':')[0]} ${half.toUpperCase()}`;
  return centralDate(time) === centralDate(now) ? hour : `${weekday} ${hour}`;
}

export function tempText(c, measured) {
  const f = Math.round(c * 9 / 5 + 32);
  return measured ? `${f}°F (measured)` : `about ${f}°F (estimated)`;
}

export function agoText(time, now) {
  const age = now - time;
  const count = (unit, name) => {
    const n = Math.floor(age / unit);
    return `${n} ${name}${n === 1 ? '' : 's'} ago`;
  };
  if (age < MIN) return 'just now';
  if (age < HOUR) return `${Math.floor(age / MIN)} min ago`;
  return age < DAY ? count(HOUR, 'hour') : count(DAY, 'day');
}

export function dnrText(collected, now) {
  const time = Date.parse(collected);
  if (Number.isNaN(time)) return 'DNR reports: collection date unknown.';
  if (now - time > 2 * DAY) return `DNR reports: last collected ${dateText(centralDate(time))}.`;
  return `DNR reports: collected ${centralDate(time) === centralDate(now) ? 'today' : agoText(time, now)}.`;
}

// Notes that DNR staff write about a whole district, under two weeks old. They're shown, never scored.
export function districtNotes(dnr, now) {
  return Object.entries(DISTRICTS).flatMap(([name, covers]) => {
    const { comment, date } = dnr?.districts?.[name] ?? {};
    const age = (Date.parse(centralDate(now)) - Date.parse(date)) / DAY;
    if (!comment || !(age >= 0 && age < 14)) return [];
    return [{ title: `${name} district (${covers}), ${dateText(date)}:`, comment,
      warning: /\b(ice|icy|iced|frozen|froze|freez\w*)\b/i.test(comment) ? "The app can't tell if ice is safe. Check it yourself." : null }];
  });
}

// picks are all of them; groups are what the filters leave, Go first.
export function headline({ weather, loading, picks, groups, unchecked }) {
  if (!weather) return loading ? 'loading' : 'noWeather';
  if (!picks.length) return 'noPicks';
  if (!groups.length) return 'noMatch';
  const top = groups[0].lead, isGo = pick => pick.label === 'Go';
  if (isGo(top)) return 'good';
  if (top.label === 'Good') return picks.some(isGo) ? 'filteredGoods' : 'goods';
  if (worthIt(top)) return picks.some(isGo) ? 'filteredMaybes' : 'maybes';
  if (picks.some(worthIt)) return 'filteredLow';
  return unchecked ? 'nothingChecked' : 'nothing';
}

// The picks on screen are about to be replaced by ones from newer weather.
export const isUpdating = ({ weather, weatherAt, loading, now }) =>
  weather !== null && loading && now - weatherAt >= STALE;

export function notices({ weather, weatherAt, dnr, errors, loading, unchecked, now }) {
  const age = agoText(weatherAt, now);
  return [
    isUpdating({ weather, weatherAt, loading, now }) ? `Updating. These picks use weather from ${age}.`
      : errors.weather && errors.weather.message + (weather ? ` Using weather from ${age}.` : ''),
    errors.rivers?.message,
    errors.dnr && errors.dnr.message + (dnr ? '' : " Ramp closures and DNR ice reports aren't included."),
    unchecked > 0 && 'Forecast is missing for some times.',
  ].filter(Boolean);
}

// "75?" when the wind forecast is missing, so the real score may be lower.
export const scoreText = ({ score, unsure }) => `${score}${unsure ? '?' : ''}`;

// "walleye at Lake Macbride, shore only"
export function fishAt({ water, speciesId, mode, shoreOnly, boatOnly }) {
  const limits = [mode === 'ice' && 'ice fishing', boatOnly ? 'boat only' : shoreOnly && 'shore only'].filter(Boolean);
  return [`${SPECIES[speciesId].name.toLowerCase()} ${water.kind === 'river' ? 'on the' : 'at'} ${water.name}`, ...limits].join(', ');
}

export const capital = text => text[0].toUpperCase() + text.slice(1);

// What the graph of every water shows, given the menus above it.
export function graphTitle({ species, access }) {
  const fish = species === 'any' ? '' : `${SPECIES[species].name.toLowerCase()} `;
  const where = { shore: 'waters you can fish from shore', boat: 'waters you can fish by boat' }[access] ?? 'all waters';
  return `Best ${fish}scores across ${where}`;
}

// The picks with the same score as the one named, with any warning that one doesn't have. Null when there are none.
export function tiesText(ties, pick) {
  if (!ties.length) return null;
  const shown = ties.slice(0, 3), more = ties.length - shown.length;
  const warnings = [...new Set(shown.flatMap(t => t.warnings))].filter(w => !pick.warnings.includes(w));
  return `Same score: ${[...shown.map(fishAt), ...(more ? [`${more} more`] : [])].join('; ')}.${warnings.map(w => ` Warning for some of these: ${w.replace(/\.$/, '')}.`).join('')}`;
}

export function outlookText({ now: current, sooner, later, worthIt, unsure }, now) {
  // A later pick's warnings are said here too, unless the pick for now already has them.
  const known = current.pick?.warnings ?? [];
  const when = ({ start, score, pick }) => {
    const warnings = pick?.warnings?.filter(w => !known.includes(w)) ?? [];
    return `${hourText(start, now)}${pick?.water ? `, for ${fishAt(pick)}` : ''} (score ${score}).${warnings.map(w => ` Warning: ${w.replace(/\.$/, '')}.`).join('')}`;
  };
  const note = unsure ? ' Wind forecast is missing for some hours.' : '';
  if (!worthIt) {
    const poor = unsure ? 'Fishing looks poor in every hour with a full forecast.' : 'Fishing looks poor for the next 48 hours.';
    return `${poor} ${later ? `The best time is ${when(later)}` : 'No hour is clearly better than now.'}${note}`;
  }
  if (!later) return `Now is about as good as it gets in the next 48 hours.${note}`;
  return `${sooner ? `It gets better at ${when(sooner)} ` : ''}The best time is ${when(later)}${note}`;
}

export const placeText = ({ later }, now) => later ? `Best: ${hourText(later.start, now)}, ${later.score}` : 'About as good now as it gets';

export function tallyText({ goCaught, goTotal, goodCaught, goodTotal, maybeCaught, maybeTotal, baseline, logged = 0 }) {
  const picks = [['Go', goCaught, goTotal], ['Good', goodCaught, goodTotal], ['Maybe', maybeCaught, maybeTotal]].filter(([, , total]) => total)
    .map(([label, caught, total], i) => `${label} picks: ${i ? '' : 'caught fish on '}${caught} of ${total}.`);
  return [
    ...(picks.length ? picks : [
      logged ? `${logged} ${logged === 1 ? 'trip' : 'trips'} logged. None were from Go, Good or Maybe picks yet.` : 'No Go, Good or Maybe picks logged yet.']),
    baseline != null && `Before the app: about ${baseline} of 10.`,
    picks.length > 0 && 'This counts picks you logged, so one outing can count more than once.',
  ].filter(Boolean).join(' ');
}

// Full cards for up to five picks worth the trip. When none are, one card is enough to say so.
export function splitGroups(groups) {
  const good = groups.slice(0, 5).filter(g => worthIt(g.lead)).length;
  return { top: groups.slice(0, good || 1), more: groups.slice(good || 1) };
}

// Picks waiting for a result, plus those logged or skipped since the page opened (by id), so they can be undone.
export function reviewRows({ waiting, logged, trips, skipped = [], now }) {
  const done = [...trips.filter(t => logged.has(t.id)).map(t => ({ ...logged.get(t.id), caught: t.caught })),
    ...skipped.filter(id => logged.has(id)).map(id => ({ ...logged.get(id), skipped: true }))];
  return [...waiting, ...done.filter(p => now - p.start <= 3 * DAY)]
    .sort((a, b) => b.start - a.start || b.score - a.score || a.id.localeCompare(b.id));
}

// Whatever failed to load keeps its last good data. River readings carry their own times.
export function mergeLoad(last, fresh, loadedAt) {
  return {
    weather: fresh.weather ?? last.weather,
    weatherAt: fresh.weather ? loadedAt : last.weatherAt,
    rivers: {
      readings: { ...last.rivers.readings, ...fresh.rivers.readings },
      flow: { ...last.rivers.flow, ...fresh.rivers.flow },
    },
    dnr: fresh.dnr ?? last.dnr,
    errors: fresh.errors,
  };
}
