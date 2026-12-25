import { hourText, scoreText } from './format.js';
import { GO, MAYBE } from './score.js';

const STEP = 26, SIDE = 26, TOP = 34, PLOT = 170, BASE = TOP + PLOT, HEIGHT = BASE + 50;
const x = i => SIDE + i * STEP;
const y = score => BASE - score / 100 * PLOT;

export const levelOf = score => score >= GO ? 'go' : score >= MAYBE ? 'maybe' : 'bad';
export const hourAt = left => Math.round((left - SIDE) / STEP);

function svg(tag, attributes, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children.flat().filter(c => c != null));
  return node;
}

// Unbroken stretches of hours with a score, so a gap in the forecast shows as a gap.
function stretches(scores) {
  const found = [[]];
  scores.forEach((score, i) => score === null ? found.push([]) : found.at(-1).push([x(i), y(score)]));
  // A lone hour still needs some width to be seen.
  return found.filter(s => s.length)
    .map(s => s.length > 1 ? s : [[s[0][0] - 4, s[0][1]], [s[0][0] + 4, s[0][1]]]);
}

// Gray stripes over hours with no wind forecast, whose scores may be too high.
const unsureStripes = hours => hours.map(({ unsure }, i) => unsure
  ? svg('rect', { class: 'unsure', x: x(i) - STEP / 2, width: STEP, y: TOP, height: PLOT }) : null);

const pathOf = points => `M${points.map(p => p.join()).join(' L')}`;

const STOPS = [[0, 'bad'], [40, 'bad'], [47, 'maybe'], [60, 'maybe'], [66, 'go'], [100, 'go']];

// The line's color comes from its height: red under 45, through amber, to green at 65.
// The shading under it takes each hour's own color from top to bottom.
function curve(hours, id) {
  const heat = `${id}-heat`, shade = `${id}-shade`;
  return [
    svg('defs', {},
      svg('linearGradient', { id: heat, gradientUnits: 'userSpaceOnUse', x1: 0, x2: 0, y1: BASE, y2: TOP },
        STOPS.map(([at, name]) => svg('stop', { offset: at / 100, class: `stop-${name}` }))),
      svg('linearGradient', { id: shade, gradientUnits: 'userSpaceOnUse', x1: x(0), x2: x(hours.length - 1), y1: 0, y2: 0 },
        hours.map(({ score }, i) => svg('stop', { offset: i / (hours.length - 1), class: `stop-${levelOf(score ?? 0)}` })))),
    ...stretches(hours.map(h => h.score)).flatMap(line => [
      svg('path', { class: 'area', fill: `url(#${shade})`, d: `${pathOf(line)} L${line.at(-1)[0]},${BASE} L${line[0][0]},${BASE} Z` }),
      svg('path', { class: 'line', stroke: `url(#${heat})`, d: pathOf(line) }),
    ]),
  ];
}

// The best score alone, without numbers, squeezed to the width it's given. The scale is still 0 to 100.
// id keeps each graph's colors apart from the others on the page.
export function drawSmallChart(hours, id) {
  const left = x(0), top = TOP - 6;
  return svg('svg', { class: 'small', viewBox: `${left} ${top} ${x(hours.length - 1) - left} ${BASE - top + 3}`,
    preserveAspectRatio: 'none', 'aria-hidden': 'true' }, unsureStripes(hours), curve(hours, id));
}

const BANDS = [['bad', 0, MAYBE], ['maybe', MAYBE, GO], ['go', GO, 100]];

// One line per fish. The background says what a height means: red to stay home, amber for maybe, green for good.
// The numbers are the best fish's score.
export function drawChart(hours, chosen, now) {
  const width = x(hours.length - 1) + SIDE;
  const point = hours[chosen];
  return svg('svg', { width, height: HEIGHT, viewBox: `0 0 ${width} ${HEIGHT}`, 'aria-hidden': 'true' },
    BANDS.map(([name, from, to]) =>
      svg('rect', { class: `band ${name}`, x: 0, width, y: y(to), height: y(from) - y(to) })),
    unsureStripes(hours),
    svg('line', { class: 'chosen', x1: x(chosen), x2: x(chosen), y1: TOP, y2: BASE }),
    Object.keys(point.fish).flatMap(id => stretches(hours.map(h => h.fish[id])).map(line =>
      svg('path', { class: `fish-line ${id}`, d: pathOf(line) }))),
    Object.entries(point.fish).map(([id, score]) => score === null ? null
      : svg('circle', { class: `dot ${id}`, cx: x(chosen), cy: y(score), r: 5 })),
    hours.flatMap(({ start, score, unsure }, i) => {
      if (i % 3) return [];
      // "Fri 5 AM" puts the day on its own line, once per day.
      const [day, ...time] = hourText(start, now).split(' ');
      const named = /^[A-Z]/.test(day), previous = i ? hourText(hours[i - 3].start, now).split(' ')[0] : null;
      return [
        svg('text', { class: 'score', x: x(i), y: y(score ?? 0) - 12 }, score === null ? '?' : scoreText({ score, unsure })),
        svg('text', { x: x(i), y: BASE + 20 }, i === 0 ? 'Now' : named ? time.join(' ') : hourText(start, now)),
        named && day !== previous ? svg('text', { class: 'score', x: x(i), y: BASE + 40 }, day) : null,
      ];
    }));
}
