import { hourText, scoreText } from './format.js';
import { GO, MAYBE } from './score.js';

const STEP = 26, SIDE = 26, TOP = 34, PLOT = 170, BASE = TOP + PLOT, HEIGHT = BASE + 50;
const AXIS = 52;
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

// Says what the bands mean. It sits beside the graph, so it stays put while the graph scrolls.
export function drawAxis() {
  const text = (score, words, name = '') => svg('text', { class: name, x: AXIS / 2, y: y(score) + 5 }, words);
  return svg('svg', { class: 'axis', width: AXIS, height: HEIGHT, viewBox: `0 0 ${AXIS} ${HEIGHT}`, 'aria-hidden': 'true' },
    text(84, 'Good'), text(GO, GO, 'score'), text((GO + MAYBE) / 2, 'Maybe'), text(MAYBE, MAYBE, 'score'), text(28, 'Stay'), text(18, 'home'));
}

// The numbers to print: every third hour and the chosen one, giving way to the best hour where they'd touch.
export function numbered(hours, chosen) {
  const best = hours.reduce((a, { score, unsure }, i) => !unsure && score > (hours[a]?.score ?? 0) ? i : a, -1);
  const clear = (i, from) => from < 0 || Math.abs(i - from) > 1;
  return { best, shown: hours.map((_, i) => i).filter(i =>
    i === best || (clear(i, best) && (i === chosen || (i % 3 === 0 && clear(i, chosen))))) };
}

// One line per fish. The background says what a height means: red to stay home, amber for maybe, green for good.
export function drawChart(hours, chosen, now) {
  const width = x(hours.length - 1) + SIDE;
  const point = hours[chosen], { best, shown } = numbered(hours, chosen);
  const fishLines = Object.keys(point.fish).map(id => [id, stretches(hours.map(h => h.fish[id])).map(pathOf)]);
  return svg('svg', { width, height: HEIGHT, viewBox: `0 0 ${width} ${HEIGHT}`, 'aria-hidden': 'true' },
    BANDS.map(([name, from, to]) =>
      svg('rect', { class: `band ${name}`, x: 0, width, y: y(to), height: y(from) - y(to) })),
    [MAYBE, GO].map(at => svg('line', { class: 'limit', x1: 0, x2: width, y1: y(at), y2: y(at) })),
    unsureStripes(hours),
    svg('line', { class: 'chosen', x1: x(chosen), x2: x(chosen), y1: TOP, y2: BASE }),
    // An outline in the page's background color keeps a line clear of the band behind it.
    fishLines.flatMap(([id, paths]) => [...paths.map(d => svg('path', { class: 'outline', d })),
      ...paths.map(d => svg('path', { class: `fish-line ${id}`, d }))]),
    Object.entries(point.fish).map(([id, score]) => score === null ? null
      : svg('circle', { class: `dot ${id}`, cx: x(chosen), cy: y(score), r: 5 })),
    shown.map(i => {
      const { score } = hours[i], text = score === null ? '?' : scoreText(hours[i]);
      // "Best 100" is wide, so it stays inside the edges.
      return svg('text', { class: 'score', x: i === best ? Math.min(width - 36, Math.max(36, x(i))) : x(i), y: y(score ?? 0) - 12 },
        i === best ? `Best ${text}` : text);
    }),
    hours.flatMap(({ start }, i) => {
      if (i % 3) return [];
      // "Fri 5 AM" puts the day on its own line, once per day.
      const [day, ...time] = hourText(start, now).split(' ');
      const named = /^[A-Z]/.test(day), previous = i ? hourText(hours[i - 3].start, now).split(' ')[0] : null;
      return [
        svg('text', { x: x(i), y: BASE + 20 }, i === 0 ? 'Now' : named ? time.join(' ') : hourText(start, now)),
        named && day !== previous ? svg('text', { class: 'score', x: x(i), y: BASE + 40 }, day) : null,
      ];
    }));
}
