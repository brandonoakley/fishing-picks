import { WATERS } from './data.js';

const HOUR = 3600e3, DAY = 24 * HOUR;

// shortcut: one forecast point for all waters, split per water if picks look wrong at the edges
const WEATHER = 'https://api.open-meteo.com/v1/forecast?latitude=41.98&longitude=-91.67'
  + '&daily=temperature_2m_mean,sunrise,sunset&hourly=cloud_cover,wind_gusts_10m,apparent_temperature,weather_code'
  + '&past_days=60&forecast_days=8&timezone=America/Chicago&timeformat=unixtime&wind_speed_unit=mph';
const USGS = 'https://api.waterdata.usgs.gov/ogcapi/v0/collections';
// A sensor in icy water can read just below 0.
const COLDEST_C = -5;
const MESSAGES = {
  weather: "Couldn't get the forecast. Check your signal, then tap Retry.", rivers: "Couldn't get river levels.", dnr: "Couldn't get the DNR reports.",
};
// Two waters can share a gauge, so ask for each only once.
const TEMP_SITES = [...new Set(WATERS.flatMap(w => [...(w.tempSites ?? []), ...(w.coldSites ?? []), ...(w.guideSites ?? [])]))];
const FLOW_SITES = [...new Set(WATERS.flatMap(w => w.flowSite ?? []))];

function parseWeather({ daily, hourly }, now) {
  // shortcut: every day is 24 hours from the last, so around clock changes a night can end an hour off;
  // work out local midnights if that matters
  const all = daily.time.map((t, i) => ({
    start: t * 1000, c: daily.temperature_2m_mean[i], sunrise: daily.sunrise[i] * 1000, sunset: daily.sunset[i] * 1000,
  }));
  const days = all.filter(d => d.start + DAY > now).slice(0, 8).map(({ c, ...day }) => day);
  const complete = days.length === 8 && days.every((d, i) => d.start < d.sunrise && d.sunrise < d.sunset
    && (i ? d.start - days[i - 1].start <= 25 * HOUR : d.start <= now));
  if (!complete) throw new Error('The forecast is missing a day or its sun times');
  return {
    days,
    air: all.map(({ start, c }) => ({ start, c })),
    hours: hourly.time.map((t, i) => ({
      time: t * 1000, cloud: hourly.cloud_cover[i], gustMph: hourly.wind_gusts_10m[i],
      feelsC: hourly.apparent_temperature[i], code: hourly.weather_code[i],
    })),
  };
}

// Oldest first, without blank or non-numeric values or any below `lowest`, such as -999999 for "no data".
const parseRiver = ({ features }, lowest) => features
  .map(({ properties: p }) => ({
    site: p.monitoring_location_id.replace('USGS-', ''),
    time: Date.parse(p.time),
    value: String(p.value ?? '').trim() === '' ? NaN : Number(p.value),
  }))
  .filter(r => Number.isFinite(r.value) && r.value >= lowest && Number.isFinite(r.time))
  .map(r => ({ ...r, value: Math.max(0, r.value) }))
  .sort((a, b) => a.time - b.time);

export async function loadAll(fetchFn, now) {
  const get = async (url, options) => {
    const res = await fetchFn(url, { ...options, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };
  const loadWeather = async () => parseWeather(await get(WEATHER), now);
  const loadDnr = async () => {
    const file = await get('data/dnr.json', { cache: 'no-cache' });
    if (!file?.waters) throw new Error('The DNR file has no waters');
    return file;
  };
  const loadReadings = async () => {
    const found = parseRiver(await get(`${USGS}/latest-continuous/items?f=json`
      + `&monitoring_location_id=${TEMP_SITES.map(s => `USGS-${s}`).join()}&parameter_code=00010&limit=50`), COLDEST_C);
    return Object.fromEntries(TEMP_SITES.map(site =>
      [site, found.filter(r => r.site === site).map(({ value, time }) => ({ c: value, time }))]));
  };
  const loadFlow = async site => {
    const since = new Date(now - 30 * HOUR).toISOString();
    const found = parseRiver(await get(`${USGS}/continuous/items?f=json&monitoring_location_id=USGS-${site}`
      + `&parameter_code=00060&time=${since}/..&limit=300`), 0);
    return [site, found.map(({ value, time }) => ({ time, cfs: value }))];
  };

  const [weather, dnr, readings, ...flows] = await Promise.allSettled(
    [loadWeather(), loadDnr(), loadReadings(), ...FLOW_SITES.map(loadFlow)]);

  const errors = {};
  for (const [source, results] of Object.entries({ weather: [weather], rivers: [readings, ...flows], dnr: [dnr] })) {
    const failed = results.find(r => r.status === 'rejected');
    if (failed) errors[source] = new Error(MESSAGES[source], { cause: failed.reason });
  }
  return {
    weather: weather.value ?? null,
    rivers: {
      readings: readings.value ?? {},
      flow: Object.fromEntries(flows.flatMap(f => f.value ? [f.value] : [])),
    },
    dnr: dnr.value ?? null,
    errors,
  };
}
