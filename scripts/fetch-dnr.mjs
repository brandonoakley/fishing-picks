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

const DATE = /\b(\d\d)\/(\d\d)\/(\d{4})\b/g;
function isoDates(s) {
  return [...s.matchAll(DATE)].map(([, m, d, y]) => ({ m, d, iso: `${y}-${m}-${d}` }))
    .filter(({ m, d, iso }) => {
      const t = new Date(`${iso}T00:00Z`);
      return t.getUTCMonth() + 1 === +m && t.getUTCDate() === +d;
    })
    .map(({ iso }) => iso);
}

function comment(raw = '') {
  const s = text(raw) ?? '';
  const body = s.replace(/Last updated on \S+/g, '').replace(/^Comment:/, '').trim();
  return { comment: /^(N\/A\.?)?$/i.test(body) ? null : body, date: isoDates(s.match(/Last updated on \S+/g)?.join(' ') ?? '').at(-1) ?? null };
}

export function parseReport(html) {
  const waters = {};
  // Trout streams are split off too, so their fish don't land on the water above.
  const parts = html.split(/(LakeDetails|RiverStreamDetails|TroutStreamDetails)\/(\w+)/);
  for (let i = 1; i < parts.length; i += 3) {
    const [kind, code, block] = parts.slice(i, i + 3);
    if (kind === 'TroutStreamDetails') continue;
    const [head, ...entries] = block.split('FishDetails/');
    const field = (re) => text(head.match(re)?.[1]);
    const temp = field(/Water Temperature[^<]*<\/b>([^<]*)/);
    waters[code] = {
      name: field(/>([^<]*)<\/a>/)?.replace(/\s*\([^()]*\)$/, '') ?? code,
      ice: field(/Ice Condition:<\/b>([^<]*)/),
      ramp: field(/Ramp Condition:<\/b>([^<]*)/),
      waterTempF: temp && Number.isFinite(+temp) ? +temp : null,
      comment: comment(head.match(/Comments:<\/b>([\s\S]*?)<\/li>/)?.[1]).comment,
      date: isoDates(block).sort().at(-1) ?? null,
      fish: entries.flatMap((entry) => {
        const m = entry.match(/^(\w+)"[^>]*>([^<]*)<\/a>\s*-([^<]*)/);
        if (!m) return [];
        return [{ code: m[1], name: text(m[2]), rating: text(m[3]),
          ...comment(entry.match(/<span>([\s\S]*?)<\/span>/)?.[1]) }];
      }),
    };
  }
  return waters;
}

export async function run(fetchFn, outPath) {
  const waters = {};
  for (const county of [57, 52]) {
    const res = await fetchFn(PAGE + county,
      { headers: { 'User-Agent': 'fishing-picks' }, signal: AbortSignal.timeout(30000) });
    if (res.status !== 200) throw new Error(`County ${county}: HTTP ${res.status}`);
    Object.assign(waters, parseReport(await res.text()));
  }
  const expected = WATERS.filter((w) => w.reported).map((w) => w.code);
  const missing = expected.filter((code) => !waters[code]);
  if (missing.length === expected.length) throw new Error('Found none of the expected waters');
  if (missing.length) console.log(`Missing: ${missing.join(', ')}`);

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
