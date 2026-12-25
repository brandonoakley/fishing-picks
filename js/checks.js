import { ICE_RISK_C } from './data.js';

const refuse = note => ({ allow: false, mode: 'open', note });
const open = note => ({ allow: true, mode: 'open', note });

export function iceRule({ kind, status, ageDays, c, thawed }) {
  const text = (status ?? '').trim().toLowerCase();
  if (!['', 'none', 'fishable'].includes(text)) return refuse('The DNR ice status does not allow picks.');
  // null < 14 is true, so an undated report must be caught first
  const current = Number.isFinite(ageDays) && ageDays >= 0 && ageDays < 14 ? text : '';
  const river = kind === 'river';
  if (current === 'fishable' && river) return refuse('The DNR reports ice. No river picks.');
  if (!Number.isFinite(c)) return { ...refuse('Water temperature is unknown.'), unknown: true };
  if (current === 'fishable') {
    return { allow: true, mode: 'ice', note: "The app can't tell if ice is safe. Check thickness yourself." };
  }
  if (current === 'none') return open(c <= ICE_RISK_C ? 'Ice may be forming. Stay off it.' : null);
  if (c <= ICE_RISK_C) {
    return river ? open('Ice is possible. Stay off it.')
      : refuse('Ice is possible and there is no current DNR ice report.');
  }
  if (river || thawed === true) return open(null);
  return refuse("No current DNR ice report, and the water hasn't stayed warm long enough.");
}

const RAMP_BLOCKS = { closed: 'Boat ramp is closed', 'not recommended': "Boat ramp isn't recommended" };

const NO_WIND = 'Wind forecast is missing';

export function windowChecks({ water, cfs, changePct, hoursAhead, hours, ramp }) {
  const warnings = [];
  const boatOnly = water.boat && !water.shore;
  let river = null;

  if (water.flowSite) {
    const known = Number.isFinite(cfs) && cfs >= 0;
    if (!known) warnings.push('River level unknown, check before you go.');
    else if (cfs > water.highCfs) {
      if (!(Number.isFinite(hoursAhead) && hoursAhead > 48)) river = 'River is very high';
      else warnings.push('Very high now, check again before you go.');
    }
    if (changePct > 25 && hoursAhead <= 48) warnings.push('Rising fast.');
    if (known && !Number.isFinite(changePct) && !(hoursAhead > 48)) warnings.push('River trend unknown');
  }

  const lightning = hours.some(h => [95, 96, 99].includes(h.code)) ? 'Lightning risk' : null;

  const gust = Math.max(...hours.map(h => h.gustMph).filter(Number.isFinite));
  const gusty = gust >= 30 ? `Gusts up to ${Math.round(gust)} mph` : null;
  if (gusty) warnings.push(gusty);
  if (hours.some(h => Number.isFinite(h.feelsC) && h.feelsC < -17.8)) warnings.push('Wind chill below 0°F');

  const noGust = hours.some(h => !Number.isFinite(h.gustMph)) ? NO_WIND : null;
  if (noGust || hours.some(h => !Number.isFinite(h.feelsC))) warnings.push(NO_WIND);

  const rampBlock = RAMP_BLOCKS[ramp?.trim().toLowerCase()] ?? null;

  return {
    blocked: river ?? lightning ?? (boatOnly ? rampBlock ?? gusty ?? noGust : null),
    warnings,
    shoreOnly: rampBlock !== null,
  };
}
