import { SPECIES, WATERS } from './data.js';

const KEY = 'fishing-picks-v1';
const DAY = 24 * 3600e3;
const WINDOWS = ['dawn', 'morning', 'afternoon', 'dusk', 'night'];
const LABELS = ['Go', 'Good', 'Maybe', 'Stay home'];

// Swedish dates are written YYYY-MM-DD.
const central = new Intl.DateTimeFormat('sv', { timeZone: 'America/Chicago' });

const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d))
  && new Date(d).toISOString().startsWith(d);
const isBaseline = n => n === null || (Number.isInteger(n) && n >= 0 && n <= 10);
const isObject = x => typeof x === 'object' && x !== null && !Array.isArray(x);
// typeof first: a regex or hasOwn would turn ["bass"] into "bass", and can throw on an object.
const isCode = (x, shape) => typeof x === 'string' && shape.test(x);
const knownPlace = (waterCode, speciesId) =>
  WATERS.some(w => w.code === waterCode) && typeof speciesId === 'string' && Object.hasOwn(SPECIES, speciesId);
const knownPick = p => isObject(p) && Number.isFinite(p.start) && !Number.isNaN(new Date(p.start).getTime())
  && WINDOWS.includes(p.windowId) && Number.isFinite(p.score) && p.score >= 0 && p.score <= 100
  && LABELS.includes(p.label);

// The checkers return a copy of the known fields only, or null.
function checkTrip(t) {
  if (!isObject(t)) return null;
  const { id, date, waterCode, speciesId, caught, pick } = t;
  // Shape only: a water or fish later dropped from data.js must not take its trips with it.
  if (typeof id !== 'string' || !id || typeof date !== 'string' || !isDate(date)
    || !isCode(waterCode, /^[A-Z]{3}\d{2}$/) || !isCode(speciesId, /^[a-z]{1,20}$/)
    || typeof caught !== 'boolean' || !(pick === null || knownPick(pick))) return null;
  return { id, date, waterCode, speciesId, caught,
    pick: pick && { start: pick.start, windowId: pick.windowId, score: pick.score, label: pick.label } };
}

function checkSaved(p) {
  if (!knownPick(p) || typeof p.id !== 'string' || !Number.isFinite(p.end) || !knownPlace(p.waterCode, p.speciesId)) return null;
  const { id, waterCode, speciesId, windowId, start, end, score, label } = p;
  return { id, waterCode, speciesId, windowId, start, end, score, label, ...(p.skipped === true && { skipped: true }) };
}

const emptyState = () => ({ version: 1, saved: [], trips: [], baseline: undefined, filters: {} });

function parse(text) {
  try {
    const value = JSON.parse(text);
    return isObject(value) && value.version === 1 && Array.isArray(value.trips) ? value : null;
  } catch {
    return null;
  }
}

function read(text) {
  const value = parse(text);
  if (!value || !Array.isArray(value.saved)) return { state: emptyState(), damaged: true };
  const saved = value.saved.map(checkSaved).filter(Boolean);
  const trips = value.trips.map(checkTrip).filter(Boolean);
  return {
    state: { version: 1, saved, trips,
      baseline: isBaseline(value.baseline) ? value.baseline : undefined,
      filters: isObject(value.filters) ? value.filters : {} },
    damaged: trips.length < value.trips.length, // saved picks are disposable
  };
}

// Copies to the first free -damaged key, unless one already holds this text. Throws if it can't.
function keepCopy(storage, text) {
  for (let n = 1; ; n++) {
    const key = n === 1 ? `${KEY}-damaged` : `${KEY}-damaged-${n}`;
    const held = storage.getItem(key);
    if (held === text) return;
    if (held === null) return storage.setItem(key, text);
  }
}

const union = (mine, theirs) => [...mine, ...theirs.filter(t => !mine.some(m => m.id === t.id))];

export function createTrips(storage) {
  let persistent = true;
  let unsaved = []; // this tab's changes that never reached storage, in order
  let memory = null; // the latest state, as text

  // Reads fresh, replays what couldn't be saved and writes once, so tabs don't overwrite each other.
  // A change may run again later on a newer state.
  function run(change) {
    let state = memory === null ? emptyState() : JSON.parse(memory);
    let canWrite = true;
    try {
      const stored = storage.getItem(KEY);
      const { state: theirs, damaged } = stored === null ? { state: emptyState() } : read(stored);
      if (damaged) {
        if (memory === null) state = theirs;
        keepCopy(storage, stored);
      }
      state = theirs;
      for (const earlier of unsaved) earlier(state);
    } catch {
      canWrite = false; // never write over data that couldn't be read or copied aside
    }
    const before = JSON.stringify(state);
    const result = change(state);
    memory = JSON.stringify(state);
    persistent = false;
    if (canWrite) {
      try {
        storage.setItem(KEY, memory);
        persistent = true;
        unsaved = [];
      } catch { /* kept in memory */ }
    }
    if (!persistent && memory !== before) unsaved.push(change);
    return result;
  }

  function remove(tripId) {
    return run(state => {
      const before = state.trips.length;
      state.trips = state.trips.filter(t => t.id !== tripId);
      return state.trips.length < before;
    });
  }

  run(() => {}); // so `persistent` is right from the start

  return {
    get persistent() { return persistent; },

    remember(picks, now) {
      const shown = picks.map(({ id, water, speciesId, window, score, label }) => (
        { id, waterCode: water.code, speciesId, windowId: window.id, start: window.start, end: window.end, score, label }));
      run(state => {
        const saved = new Map(state.saved.map(p => [p.id, p]));
        for (const pick of shown) {
          const old = saved.get(pick.id);
          if (old ? now >= old.start : pick.label === 'Stay home') continue;
          saved.set(pick.id, pick);
        }
        const logged = new Set(state.trips.map(t => t.id));
        state.saved = [...saved.values()].filter(p => logged.has(p.id) || now - p.start <= 14 * DAY);
      });
    },

    toReview(now) {
      return run(state => state.saved
        .filter(p => p.end <= now && now - p.start <= 3 * DAY && !p.skipped && !state.trips.some(t => t.id === p.id))
        .sort((a, b) => b.start - a.start));
    },

    // Not a trip: it leaves the review list and is never counted.
    skip(pickId, skipped = true) {
      return run(state => {
        const pick = state.saved.find(p => p.id === pickId);
        if (!pick) return false;
        if (skipped) pick.skipped = true;
        else delete pick.skipped;
        return true;
      });
    },

    skipped: () => run(state => state.saved.filter(p => p.skipped).map(p => p.id)),

    log(pickId, caught) {
      // What the first run did, so a replay neither needs the saved pick nor revives a removed trip.
      let made, corrected = false;
      return run(state => {
        if (typeof caught !== 'boolean') return false;
        const trip = state.trips.find(t => t.id === pickId);
        if (trip) {
          trip.caught = caught;
          corrected = true;
          return true;
        }
        if (corrected) return false;
        if (!made) {
          const pick = state.saved.find(p => p.id === pickId);
          if (!pick) return false;
          const { id, waterCode, speciesId, start, windowId, score, label } = pick;
          made = { id, date: central.format(start), waterCode, speciesId, caught,
            pick: { start, windowId, score, label } };
        }
        state.trips.push({ ...made });
        return true;
      });
    },

    undo: remove,
    remove,

    add({ date, waterCode, speciesId, caught }) {
      const trip = knownPlace(waterCode, speciesId)
        && checkTrip({ id: crypto.randomUUID(), date, waterCode, speciesId, caught, pick: null });
      if (!trip) return { ok: false, message: 'Check the date, water, fish and result.' };
      run(state => { state.trips.push({ ...trip }); });
      return { ok: true };
    },

    trips: () => run(state => [...state.trips].reverse().sort((a, b) => b.date.localeCompare(a.date))),

    tally: () => run(state => {
      const [go, good, maybe] = ['Go', 'Good', 'Maybe'].map(label => state.trips.filter(t => t.pick?.label === label));
      const caught = trips => trips.filter(t => t.caught).length;
      return { goCaught: caught(go), goTotal: go.length, goodCaught: caught(good), goodTotal: good.length,
        maybeCaught: caught(maybe), maybeTotal: maybe.length,
        baseline: state.baseline };
    }),

    setBaseline(n) {
      if (isBaseline(n)) run(state => { state.baseline = n; });
    },

    filters: () => run(state => state.filters),
    setFilters(f) {
      const filters = { ...f };
      run(state => { state.filters = filters; });
    },

    exportText: () => run(({ version, trips, baseline }) => JSON.stringify({ version, trips, baseline }, null, 1)),

    restore(text) {
      if (typeof text === 'string' && !text.trim()) return { ok: false, message: 'Paste your copied trips first.', added: 0 };
      const value = typeof text === 'string' && text.length <= 1e6 ? parse(text) : null;
      const incoming = value?.trips.map(checkTrip);
      if (!incoming || incoming.includes(null) || !(value.baseline === undefined || isBaseline(value.baseline))) {
        return { ok: false, message: "That text isn't a trip backup.", added: 0 };
      }
      const unique = incoming.reduce((all, trip) => union(all, [trip]), []);
      let fresh; // only what the first run added, so a replay can't revive a removed trip
      const added = run(state => {
        const before = state.trips.length;
        fresh ??= union(state.trips, unique).slice(before);
        state.trips = union(state.trips, fresh);
        if (state.baseline == null && value.baseline !== undefined) state.baseline = value.baseline;
        return state.trips.length - before;
      });
      return { ok: true, message: `Added ${added} ${added === 1 ? 'trip' : 'trips'}.`, added };
    },
  };
}
