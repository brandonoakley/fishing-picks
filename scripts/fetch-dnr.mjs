import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { WATERS } from '../js/data.js';

const PAGE = 'https://programs.iowadnr.gov/lakemanagement/FishingReport?County=';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };
// One pass, so "&amp;lt;" stays the text "&lt;".
const decode = (s) => s.replace(/&(amp|lt|gt|quot|nbsp|#\d+|#x[\da-f]+);/gi, (all, e) => {
  if (e[0] !== '#') return ENTITIES[e.toLowerCase()];
  const n = Number(e[1].toLowerCase() === 'x' ? `0${e.slice(1)}` : e.slice(1));
  return n <= 0x10ffff ? String.fromCodePoint(n) : all;
});
const text = (s = '') => decode(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim() || null;

const DATE = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g;
function isoDates(s) {
  return [...s.matchAll(DATE)]
    .map(([, m, d, y]) => ({ m, d, iso: `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` }))
    .filter(({ m, d, iso }) => {
      const t = new Date(`${iso}T00:00Z`);
      return t.getUTCMonth() + 1 === +m && t.getUTCDate() === +d;
    })
    .map(({ iso }) => iso);
}

// Only these date a report; a page footer or a date inside a comment must not.
const updated = (s) => isoDates((s.match(/Last updated on\s+[\d/]+/g) ?? []).join(' ')).sort().at(-1) ?? null;

function comment(raw = '') {
  const s = text(raw) ?? '';
  const body = s.replace(/Last updated on \S+/g, '').replace(/^Comment:/, '').trim();
  return { comment: /^(N\/A\.?)?$/i.test(body) ? null : body, date: updated(s) };
}

const REPORTED = WATERS.filter((w) => w.reported).map((w) => w.code);

export function parseReport(html) {
  const waters = {};
  // Trout streams are split off too, so their fish don't land on the water above.
  const parts = html.split(/(LakeDetails|RiverStreamDetails|TroutStreamDetails)\/(\w+)/);
  for (let i = 1; i < parts.length; i += 3) {
    const [kind, code, block] = parts.slice(i, i + 3);
    if (kind === 'TroutStreamDetails') continue;
    const [head, ...entries] = block.split('FishDetails/');
    const labels = new Map([...head.matchAll(/<li[^>]*>\s*<(b|strong)\b[^>]*>([\s\S]*?)<\/\1>([\s\S]*?)<\/li>/g)]
      .map((m) => [text(m[2]), m[3]]));
    const temperature = [...labels.keys()].find((label) => label?.startsWith('Water Temperature'));
    const temp = text(labels.get(temperature));
    const fish = entries.flatMap((entry) => {
      const m = entry.match(/^(\w+)"[^>]*>([^<]*)<\/a>\s*-\s*([^<\s][^<]*)/);
      if (!m) return [];
      return [{ code: m[1], name: text(m[2]), rating: text(m[3]),
        ...comment(entry.match(/<span>([\s\S]*?)<\/span>/)?.[1]) }];
    });
    // A layout change must fail the run, not overwrite good data with blanks.
    if (REPORTED.includes(code)) {
      const problem = !temperature ? 'no Water Temperature label'
        : !labels.has('Ramp Condition:') ? 'no Ramp Condition label'
        : [...labels.keys()].some((label) => /\bice\b/i.test(label) && label !== 'Ice Condition:') ? 'unfamiliar ice label'
        : fish.length !== entries.length ? `${entries.length} fish links but ${fish.length} read`
        : !fish.length && !block.includes('There are no active fish reports') ? 'no fish and no "no reports" note'
        : null;
      if (problem) throw new Error(`${code}: ${problem}`);
    }
    waters[code] = {
      name: text(head.match(/>([^<]*)<\/a>/)?.[1])?.replace(/\s*\([^()]*\)$/, '') ?? code,
      ice: text(labels.get('Ice Condition:')),
      ramp: text(labels.get('Ramp Condition:')),
      waterTempF: temp && Number.isFinite(+temp) ? +temp : null,
      comment: comment(labels.get('Comments:')).comment,
      date: updated(block),
      fish,
    };
  }
  return waters;
}

export async function run(fetchFn, outPath) {
  const waters = {};
  for (const county of [57, 52, 53, 28]) {
    const res = await fetchFn(PAGE + county,
      { headers: { 'User-Agent': 'fishing-picks' }, signal: AbortSignal.timeout(30000) });
    if (res.status !== 200) throw new Error(`County ${county}: HTTP ${res.status}`);
    const found = parseReport(await res.text());
    // Water codes end in their county number. A lone water may just have no report this week, so only
    // a county with several can show that the page has changed.
    const expected = REPORTED.filter((code) => code.endsWith(county));
    if (expected.length > 1 && !expected.some((code) => found[code])) {
      throw new Error(`County ${county}: found none of its expected waters`);
    }
    Object.assign(waters, found);
  }
  const missing = REPORTED.filter((code) => !waters[code]);
  if (missing.length) console.log(`Missing: ${missing.join(', ')}`);
  const noIce = REPORTED.filter((code) => waters[code] && waters[code].ice === null);
  if (noIce.length) console.log(`No ice condition: ${noIce.join(', ')}`);

  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(`${outPath}.tmp`, `${JSON.stringify({ collected: new Date().toISOString(), waters }, null, 2)}\n`);
  renameSync(`${outPath}.tmp`, outPath);
}

if (process.argv[1] === import.meta.filename) {
  try {
    await run(fetch, join(import.meta.dirname, '../data/dnr.json'));
  } catch (e) {
    console.error(`DNR collection failed: ${e.message}${e.cause ? ` (${e.cause.message})` : ''}`);
    process.exitCode = 1;
  }
}
