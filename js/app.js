import { SPECIES, WATERS } from './data.js';
import { loadAll } from './sources.js';
import { buildPicks, groupPicks } from './picks.js';
import { HOURS_SHOWN, buildHours, outlook, pinnedFirst } from './hourly.js';
import { MAYBE } from './score.js';
import { drawAxis, drawChart, drawSmallChart, hourAt, levelOf } from './chart.js';
import { createTrips } from './trips.js';
import { currentFlow } from './water.js';
import {
  STALE, windowText, tempText, agoText, dateText, centralDate, dnrText, districtNotes,
  hourText, scoreText, fishAt, capital, graphTitle, tiesText, outlookText, placeText, headline, isUpdating, notices, reviewRows, mergeLoad, splitGroups, tallyText,
} from './format.js';

const MIN = 60e3;
const $ = id => document.getElementById(id);

function el(tag, props, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.flat().filter(c => c != null));
  return node;
}

// Leaves unchanged content alone, so a redraw doesn't repeat itself to a screen reader or drop focus.
function fill(box, ...children) {
  const next = box.cloneNode(false);
  next.append(...children.flat().filter(c => c != null));
  if (next.isEqualNode(box)) return;
  const active = document.activeElement;
  const focused = box !== active && box.contains(active) ? active : null;
  box.replaceChildren(...next.childNodes);
  if (focused) ($(focused.id) ?? box.closest('section').querySelector('h2')).focus({ preventScroll: true });
}

function browserStorage() {
  try {
    return localStorage;
  } catch {
    return null; // createTrips then keeps trips in memory and says so
  }
}

const trips = createTrips(browserStorage());
const filterIds = ['species', 'access', 'when'];
const logged = new Map(); // picks logged or skipped since the page opened, so they can be undone
let data = { weather: null, weatherAt: null, rivers: { readings: {}, flow: {} }, dnr: null, errors: {} };
let started = 0, finished = 0, startedAt = 0; // loads, numbered in the order they began
let showAllReviews = false;
let showAllPlaces = false;
let moreShown = 10;
const opened = new Set(); // picks opened in the longer list, by water and fish
let deleting = null; // the trip waiting for a yes
let copied = null; // the text last copied or offered for copying

const waterName = code => WATERS.find(w => w.code === code)?.name ?? code;
const fishName = id => Object.hasOwn(SPECIES, id) ? SPECIES[id].name : id;
const resultText = caught => caught ? 'Caught fish' : 'Nothing';
const button = (id, text, onclick, ariaLabel = text) => el('button', { type: 'button', id, onclick, ariaLabel }, text);
const problem = text => el('p', { className: 'warning' }, text);
const warning = text => problem(`Warning: ${text}`);
const notSaved = () => trips.persistent ? null : problem("Trips can't be saved in this browser.");

async function load() {
  const mine = ++started, now = Date.now();
  startedAt = now;
  draw();
  const fresh = await loadAll(fetch, now);
  if (mine < finished) return;
  finished = mine;
  data = mergeLoad(data, fresh, now);
  draw();
}

const shownIn = ({ lead, also }) => [lead, ...also];

function alsoGood(pick, lead, now) {
  const extra = pick.warnings.filter(w => !lead.warnings.includes(w)).map(w => el('strong', {}, ` Warning: ${w}`));
  return el('li', {}, `${windowText(pick.window, now)} (${pick.score})`, extra);
}

const reasonList = reasons => el('ul', { className: 'reasons' }, reasons.map(({ good, text }) => el('li', {},
  el('span', { className: 'mark', ariaHidden: 'true' }, good ? '+' : '-'),
  el('span', { className: 'sr-only' }, good ? 'Good: ' : 'Bad: '), text)));

const LEVELS = { Go: 'go', Good: 'go', Maybe: 'maybe', 'Stay home': 'bad' };
const pickName = ({ water, speciesId, mode }) => `${water.name}: ${fishName(speciesId)}${mode === 'ice' ? ' (Ice fishing)' : ''}`;

// Why every score for this fish is low confidence, if it is.
const doubtText = ({ speciesId }) => SPECIES[speciesId].doubt ? `. ${SPECIES[speciesId].doubt}` : '';

// inRow leaves out what the row above it already says.
function card({ lead, also }, now, inRow = false) {
  const { water, label, score, window, c, measured, warnings, reasons,
    whyNotGo, dnrReport, dnrTip, lure } = lead;
  return el('article', { className: LEVELS[label] },
    inRow ? null : el('p', { className: 'top' }, el('span', { className: 'label' }, label), el('span', {}, `Score ${score}`)),
    warnings.map(warning),
    inRow ? null : [el('h3', {}, pickName(lead)), el('p', { className: 'time' }, windowText(window, now))],
    whyNotGo ? el('p', {}, whyNotGo) : null,
    limits(lead),
    water.rule ? el('p', {}, water.rule) : null,
    el('p', {}, `Water ${tempText(c, measured)}`),
    el('p', {}, dnrReport),
    reasonList(reasons),
    also.length ? [el('p', { className: 'also' }, 'Other times:'), el('ul', {}, also.map(p => alsoGood(p, lead, now)))] : null,
    dnrTip ? el('p', {}, `DNR tip (${dateText(dnrTip.date)}): ${dnrTip.text}`) : null,
    el('p', {}, `Try: ${lure}`),
    el('p', {}, `Confidence: ${lead.confidence}`, doubtText(lead)));
}

// One line for a pick in the longer list, which opens to its full card.
function row(group, now) {
  const { water, speciesId, score, label, window, warnings } = group.lead, key = `${water.code}|${speciesId}`, open = opened.has(key);
  return el('details', { className: 'place pick', open, ontoggle: event => {
    if (event.target.open === opened.has(key)) return;
    if (event.target.open) opened.add(key);
    else opened.delete(key);
    draw();
  } }, el('summary', { id: `pick-${key}` },
    el('p', { className: 'top' }, el('span', {}, pickName(group.lead)),
      el('span', { className: `label ${LEVELS[label]}` }, `${score} ${label}`)),
    el('p', { className: 'best' }, windowText(window, now), open ? null : warnings.map(w => el('strong', {}, ` Warning: ${w}`)))),
  open ? card(group, now, true) : null);
}

const limits = ({ shoreOnly, boatOnly }) =>
  shoreOnly || boatOnly ? el('p', {}, el('strong', {}, boatOnly ? 'Boat only' : 'Shore only')) : null;

// The best Go for an hour whose top score is only Good.
const goLine = go => go && el('p', {}, el('span', { className: 'label go' }, `${go.score} Go`),
  ` Backed by a DNR report: ${fishAt(go.pick)}.`, go.pick.warnings.map(w => el('strong', {}, ` Warning: ${w}`)));

function hourDetail({ start, score, label, pick, go, ties, reason, unsure, weather }, now, place) {
  const time = start <= now ? 'Now' : hourText(start, now);
  const { water, speciesId, mode, reasons, warnings } = pick ?? {};
  const top = el('p', { className: 'top' }, el('span', {}, time), scoreChip({ score, label, unsure }));
  if (!pick) return el('article', { className: label ? 'bad' : 'home' }, top, el('p', {}, `${reason}.`));
  return el('article', { className: levelOf(score) },
    top,
    el('h3', {}, place ? `Best fish: ${fishName(speciesId)}${mode === 'ice' ? ' (Ice fishing)' : ''}` : `Best pick${start <= now ? ' now' : ''}: ${fishAt(pick)}`),
    place ? limits(pick) : null,
    water.rule ? el('p', {}, water.rule) : null,
    goLine(go),
    label === 'Good' ? el('p', {}, el('a', { href: '#go-rule' }, "Why isn't this a Go?")) : null,
    warnings.map(warning),
    !place && ties.length ? el('p', {}, tiesText(ties, pick)) : null,
    unsure ? el('p', {}, 'The real score may be lower.') : null,
    SPECIES[speciesId].doubt ? el('p', {}, `Confidence: low${doubtText(pick)}`) : null,
    reasonList([...reasons, ...weather.map(text => ({ good: false, text }))]),
    weather.length ? el('p', {}, `Fish activity ${pick.score}. Weather takes off ${pick.score - score}.`) : null);
}

// Names each line, with its score at the chosen hour.
const legend = ({ start, fish, unsure }, now) => el('div', { className: 'legend' },
  el('p', {}, `Fish scores, ${start <= now ? 'now' : hourText(start, now)}:`),
  el('ul', {}, Object.entries(fish).map(([id, score]) => el('li', {},
    el('span', { className: `key ${id}`, ariaHidden: 'true' }), `${fishName(id)} `, el('strong', {}, score === null ? 'none' : scoreText({ score, unsure }))))));

// A scrolling graph with one hour chosen, that hour's fish scores above it and its details right below,
// so a tap changes what's next to it.
function createGraph(chart, key, detail, place) {
  chart.closest('.graph').prepend(drawAxis());
  let chosen = null, hours = []; // chosen is the start of an hour; null follows the clock
  function draw(next, now) {
    hours = next;
    const found = hours.findIndex(h => h.start === chosen), index = Math.max(0, found);
    if (found < 1) chosen = null;
    const { start, score, label, reason, fish } = hours[index];
    fill(chart, drawChart(hours, index, now));
    chart.ariaValueNow = index;
    chart.ariaValueText = [index ? hourText(start, now) : 'Now', score !== null && `score ${score}, ${label}`, reason,
      ...Object.entries(fish).filter(([, own]) => own !== null).map(([key, own]) => `${fishName(key)} ${own}`)]
      .filter(Boolean).join(', ');
    fill(key, legend(hours[index], now));
    fill(detail, hourDetail(hours[index], now, place));
  }
  function choose(index) {
    chosen = hours[Math.min(HOURS_SHOWN - 1, Math.max(0, index))].start;
    draw(hours, Date.now());
  }
  chart.onclick = event => choose(hourAt(event.clientX - chart.getBoundingClientRect().left));
  chart.onkeydown = event => {
    const at = Number(chart.ariaValueNow);
    const to = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1,
      PageUp: at + 6, PageDown: at - 6, Home: 0, End: HOURS_SHOWN - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    choose(to);
    chart.querySelector('.chosen').scrollIntoView({ block: 'nearest', inline: 'center' });
  };
  return draw;
}

const pinnedWaters = () => {
  const { pinned } = trips.filters();
  return Array.isArray(pinned) ? pinned : [];
};

const scoreChip = ({ score, label, unsure }, when = '') =>
  label ? el('span', { className: `label ${levelOf(score)}` }, `${when}${scoreText({ score, unsure })} ${label}`) : null;

// Each water keeps its own elements, so a redraw leaves it open and scrolled where it was.
const placeRows = new Map(WATERS.map(({ code, name }) => {
  const summary = el('summary', {}), key = el('div', {}), detail = el('div', {});
  const chart = el('div', { className: 'hours-chart', role: 'slider', tabIndex: 0,
    ariaLabel: `Score by hour at ${name}, next 48 hours`, ariaValueMin: 0, ariaValueMax: HOURS_SHOWN - 1 });
  const pin = button(`pin-${code}`, '', () => {
    const pinned = pinnedWaters();
    trips.setFilters({ ...trips.filters(), pinned: pinned.includes(code) ? pinned.filter(c => c !== code) : [...pinned, code] });
    draw();
    pin.focus();
  });
  const row = el('details', { className: 'place' }, summary, pin, key,
    el('div', { className: 'graph' }, el('div', { className: 'hours-scroll' }, chart)), detail);
  const drawGraph = createGraph(chart, key, detail, true);
  let hours = [];
  // Closed graphs aren't drawn.
  const drawOpen = now => { if (row.open) drawGraph(hours, now); };
  row.ontoggle = () => drawOpen(Date.now());
  return [code, { row, draw(next, now) {
    hours = next;
    const view = outlook(hours), pinned = pinnedWaters().includes(code);
    pin.textContent = pin.ariaLabel = pinned ? `Unpin ${name}` : `Pin ${name} to the top`;
    fill(summary,
      el('p', { className: 'top' }, el('span', {}, name, pinned ? ' (pinned)' : null), scoreChip(hours[0], 'Now ')),
      el('p', { className: 'best' }, view ? placeText(view, now) : `${hours[0].reason}.`),
      // A flat line of Stay home hours says nothing the words don't.
      hours.some(h => h.score >= MAYBE) ? drawSmallChart(hours, `${code}-small`) : null);
    drawOpen(now);
  } }];
}));

function drawPlaces(places, now) {
  $('places').hidden = $('to-places').hidden = !places.length;
  const none = places.filter(p => !p.open);
  const { places: open, show } = pinnedFirst(places.filter(p => p.open), pinnedWaters());
  const shown = open.slice(0, showAllPlaces ? open.length : show);
  const rows = shown.map(({ water, hours }) => {
    const { row, draw } = placeRows.get(water.code);
    draw(hours, now);
    return row;
  });
  // Moving a row loses its scroll and focus, so only when the order changes.
  const list = $('place-list');
  if (rows.length !== list.children.length || rows.some((row, i) => row !== list.children[i])) list.replaceChildren(...rows);
  fill($('place-more'), open.length > shown.length
    ? button('places-all', `Show all locations (${open.length})`, () => { showAllPlaces = true; draw(); }) : null);
  $('place-none').hidden = !none.length;
  fill($('place-none-title'), `No hours to fish (${none.length})`);
  fill($('place-none-list'), none.map(({ water, hours }) => el('li', {}, `${water.name}: ${hours[0].reason}`)));
}

const drawAllGraph = createGraph($('hours-chart'), $('hours-legend'), $('hours-detail'));

function drawHours(now, loading) {
  const filters = Object.fromEntries(filterIds.map(id => [id, $(id).value]));
  const { all, places } = buildHours({ ...data, now }, filters);
  $('hours-title').textContent = graphTitle(filters);
  drawPlaces(places, now);
  $('hours').hidden = !all.length;
  // Without weather the headline below says what's wrong.
  $('now').hidden = !all.length && !loading;
  if (!all.length) return;
  const view = outlook(all), current = all[0], { pick } = current;
  fill($('hours-now'),
    el('h2', { tabIndex: -1 }, current.score === null ? 'Now: no score' : `Now: ${scoreText(current)} `,
      current.label ? el('span', { className: `label ${levelOf(current.score)}` }, current.label) : null),
    el('p', { className: 'where' }, !pick ? `${current.reason}.`
      : current.label === 'Stay home' ? `Best option: ${fishAt(pick)}` : capital(fishAt(pick))),
    pick?.warnings.length ? el('p', {}, pick.warnings.map(w => el('strong', {}, `Warning: ${w} `))) : null,
    goLine(current.go),
    view ? el('p', {}, outlookText(view, now)) : null);
  drawAllGraph(all, now);
}

function drawHeadline(state, groups, count, unchecked, loading, now) {
  const [title, text] = {
    loading: ['Loading…', 'Getting weather, rivers and DNR reports.'],
    noWeather: ['No picks without weather', null],
    noPicks: ['No picks right now', 'The reasons are under "Not recommended."'],
    noMatch: ['No picks match these filters', null],
    good: ['Best picks', `Showing ${count} of ${groups.length}, best first.`],
    goods: ['No Go picks this week', 'Here are the best Good picks.'],
    maybes: ['No Go picks this week', 'Here are the best Maybes.'],
    filteredGoods: ['No Go picks with these filters', 'Here are the best Good picks.'],
    filteredMaybes: ['No Go picks with these filters', 'Here are the best Maybes.'],
    filteredLow: ['Nothing scores well with these filters', "This one scores highest, but it's still Stay home."],
    nothing: ["Nothing's worth the drive this week", "This one scores highest, but it's still Stay home."],
    nothingChecked: ['Nothing good in the times we could check', "This one scores highest, but it's still Stay home."],
  }[state];
  fill($('headline'),
    el('h2', { tabIndex: -1 }, title),
    text && el('p', {}, text),
    notices({ ...data, loading, unchecked, now }).map(problem),
    Object.keys(data.errors).length ? button('retry', loading ? 'Retrying…' : 'Retry', retry) : null,
    ['noMatch', 'filteredGoods', 'filteredMaybes', 'filteredLow'].includes(state) ? button('clear', 'Clear filters', clearFilters) : null);
}

function drawReview(now) {
  const rows = reviewRows({ waiting: trips.toReview(now), logged, trips: trips.trips(), skipped: trips.skipped(), now });
  $('review').hidden = !rows.length;
  const waiting = rows.filter(r => r.caught === undefined && !r.skipped).length;
  $('to-log').hidden = !waiting;
  $('to-log-link').textContent = `How did it go? ${waiting} ${waiting === 1 ? 'pick' : 'picks'} to log`;
  fill($('review-list'),
    notSaved(),
    el('ul', {}, rows.slice(0, showAllReviews ? rows.length : 2).map(pick => {
      const place = `${waterName(pick.waterCode)}: ${fishName(pick.speciesId)}`, time = windowText(pick, now);
      const name = `${place}, ${time}`;
      const log = caught => () => {
        logged.set(pick.id, pick);
        trips.log(pick.id, caught);
        draw();
        $(`undo-${pick.id}`)?.focus();
      };
      const skip = () => {
        logged.set(pick.id, pick);
        trips.skip(pick.id);
        draw();
        $(`undo-${pick.id}`)?.focus();
      };
      const undo = () => {
        if (pick.skipped) trips.skip(pick.id, false);
        else trips.remove(pick.id);
        logged.delete(pick.id);
        draw();
        $(`caught-${pick.id}`)?.focus();
      };
      return el('li', {},
        el('p', {}, el('strong', {}, place), el('br'), `${time}. ${pick.label}, score ${pick.score}.`),
        pick.caught === undefined && !pick.skipped
          ? [button(`caught-${pick.id}`, 'Caught fish', log(true), `Caught fish, ${name}`),
            button(`nothing-${pick.id}`, 'Nothing', log(false), `Nothing, ${name}`),
            button(`skip-${pick.id}`, "Didn't go", skip, `Didn't go, ${name}`)]
          : [el('p', {}, el('strong', {}, pick.skipped ? "Didn't go. Not counted." : `Logged: ${resultText(pick.caught)}`)),
            button(`undo-${pick.id}`, 'Undo', undo, `Undo, ${name}`)]);
    })),
    rows.length > 2 && !showAllReviews
      ? button('show-all', `Show all (${rows.length})`, () => { showAllReviews = true; draw(); }) : null);
}

function drawTrips(now) {
  const tally = trips.tally();
  const all = trips.trips();
  $('baseline').hidden = tally.baseline !== undefined;
  fill($('tally'),
    notSaved(),
    el('p', {}, tallyText({ ...tally, logged: all.length })));
  $('trip-details').hidden = !all.length;
  fill($('trip-title'), `All trips (${all.length})`);
  fill($('trip-list'), all.map(trip => {
    const { id, date, waterCode, speciesId, caught, pick } = trip;
    const name = `${dateText(date)}, ${waterName(waterCode)}: ${fishName(speciesId)}`;
    const ask = next => () => {
      deleting = next;
      draw();
      $(next ? `keep-${id}` : `delete-${id}`)?.focus();
    };
    const remove = () => {
      deleting = null;
      trips.remove(id);
      draw();
    };
    return el('li', {},
      el('p', {}, `${name}. ${resultText(caught)}.${pick ? ` ${pick.label}, score ${pick.score}.` : ''}`),
      deleting === id
        ? [el('p', {}, "Delete this trip? This can't be undone."),
          button(`yes-${id}`, 'Yes, delete', remove, `Yes, delete ${name}`),
          button(`keep-${id}`, 'Keep', ask(null), `Keep ${name}`)]
        : button(`delete-${id}`, 'Delete', ask(id), `Delete ${name}`));
  }));
  $('add-date').max = centralDate(now);
  if (!['add-water', 'add-species', 'add-result'].some(id => $(id).value)) $('add-date').defaultValue = centralDate(now);
  if (copied !== null && copied !== trips.exportText()) {
    copied = null;
    $('copy-message').textContent = $('copy-text').value = '';
    $('copy-fallback').hidden = true;
  }
}

function drawUpdated(now) {
  const { weather, weatherAt, rivers, dnr } = data;
  const riverText = ({ name, flowSite }) => {
    const level = currentFlow(rivers.flow[flowSite] ?? [], now);
    return level ? `${name}: level read ${agoText(level.time, now)}.`
      : `${name}: River level unknown, check before you go.`;
  };
  const lines = finished ? [
    weather && `Weather: updated ${agoText(weatherAt, now)}.`,
    ...WATERS.filter(w => w.flowSite).map(riverText),
    dnr ? dnrText(dnr.collected, now) : "The scores don't include DNR reports.",
  ] : ['Loading…'];
  fill($('updated'), lines.filter(Boolean).map(line => el('p', {}, line)));
}

function draw() {
  const now = Date.now(), loading = finished < started;
  const { picks, notRecommended, alsoReported, unchecked } = buildPicks({ ...data, now });
  const groups = groupPicks(picks, Object.fromEntries(filterIds.map(id => [id, $(id).value])));
  const state = headline({ weather: data.weather, loading, picks, groups, unchecked });
  const { top, more } = splitGroups(groups);

  drawHours(now, loading);
  drawHeadline(state, groups, top.length, unchecked, loading, now);
  fill($('cards'), top.map(g => card(g, now)));
  $('more').hidden = !more.length;
  fill($('more-title'), `More picks (${more.length})`);
  fill($('more-cards'), more.slice(0, moreShown).map(g => row(g, now)), more.length > moreShown
    ? button('more-next', `Show ${Math.min(10, more.length - moreShown)} more`, () => { moreShown += 10; draw(); }) : null);
  if (!isUpdating({ ...data, loading, now })) {
    trips.remember([...top, ...more.filter(({ lead }) => $('more').open && opened.has(`${lead.water.code}|${lead.speciesId}`))].flatMap(shownIn), now);
  }

  // Without weather every water is listed as missing a forecast, which the headline already says.
  $('not').hidden = !data.weather || !notRecommended.length;
  fill($('not-title'), `Not recommended (${notRecommended.length})`);
  fill($('not-list'), notRecommended.map(({ water, reason }) => el('li', {}, `${water.name}: ${reason}`)));
  const notes = districtNotes(data.dnr, now);
  $('notes').hidden = !notes.length;
  fill($('notes-list'), notes.map(({ title, comment, warning }) =>
    el('li', {}, el('strong', {}, title), ` ${comment}`, warning && el('strong', {}, ` ${warning}`))));
  $('also').hidden = !alsoReported.length;
  fill($('also-list'), alsoReported.map(({ water, name, rating, date }) =>
    el('li', {}, `${water.name}: ${name}, ${rating} (${dateText(date)})`)));

  drawReview(now);
  drawTrips(now);
  drawUpdated(now);
}

function saveFilters() {
  trips.setFilters({ ...trips.filters(), ...Object.fromEntries(filterIds.map(id => [id, $(id).value])) });
  draw();
}

function clearFilters() {
  for (const id of filterIds) $(id).value = 'any';
  saveFilters();
}

function retry() {
  if (finished === started) load();
}

function refresh() {
  if (document.hidden) return;
  if (Date.now() - startedAt >= STALE) load();
  else draw();
}

for (const [id, { name }] of Object.entries(SPECIES)) {
  $('species').append(new Option(name, id));
  $('add-species').append(new Option(name, id));
}
for (const { code, name } of WATERS) $('add-water').append(new Option(name, code));
for (let n = 0; n <= 10; n++) $('baseline-count').append(new Option(n, n));

const saved = trips.filters();
for (const id of filterIds) {
  $(id).value = saved[id] ?? 'any';
  if ($(id).selectedIndex < 0) $(id).value = 'any';
  $(id).onchange = saveFilters;
}

// Already opened from the home screen, or told not to ask again.
$('home').hidden = saved.homeDone === true || matchMedia('(display-mode: standalone)').matches;
$('home-done').onclick = () => {
  trips.setFilters({ ...trips.filters(), homeDone: true });
  $('home').hidden = true;
  $('trips').querySelector('h2').focus({ preventScroll: true });
};

function answerBaseline(n) {
  trips.setBaseline(n);
  draw();
  $('trips').querySelector('h2').focus({ preventScroll: true });
}
$('baseline-form').onsubmit = event => {
  event.preventDefault();
  answerBaseline(Number($('baseline-count').value));
};
$('baseline-skip').onclick = () => answerBaseline(null);

$('more').ontoggle = draw;

$('add').onsubmit = event => {
  event.preventDefault();
  const { ok, message } = trips.add({
    date: $('add-date').value, waterCode: $('add-water').value,
    speciesId: $('add-species').value, caught: $('add-result').value === 'caught',
  });
  if (ok) $('add').reset();
  $('add-message').textContent = ok ? 'Trip added.' : message;
  draw();
};

$('copy').onclick = async () => {
  const text = trips.exportText();
  let worked = true;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    worked = false;
  }
  copied = text;
  $('copy-message').textContent = worked ? 'Copied.' : "Couldn't copy by itself. Copy the text below.";
  $('copy-fallback').hidden = worked;
  $('copy-text').value = worked ? '' : text;
  if (!worked) $('copy-text').select();
  draw(); // trips may have changed while the browser was asked
};

$('restore').onsubmit = event => {
  event.preventDefault();
  const { ok, message } = trips.restore($('restore-text').value);
  if (ok) $('restore-text').value = '';
  $('restore-message').textContent = message;
  draw();
};

// A link to a closed part of "How this works" opens it.
document.addEventListener('click', event => {
  const target = document.querySelector(event.target.closest?.('a[href^="#"]')?.getAttribute('href') ?? '#none');
  if (target?.tagName === 'DETAILS') target.open = true;
});
document.addEventListener('visibilitychange', refresh);
setInterval(refresh, 5 * MIN);
load();
