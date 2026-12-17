// Turns a Supabase dump into a static results archive (names and rankings
// only, no gender or account data).
// Usage: node scripts/export-results.js <dump.sql[.gz]> <year>

import fs from 'node:fs';
import zlib from 'node:zlib';
import { computeBlocsScores, withTiePos } from '../src/lib/ranking.ts';

const [file, year] = process.argv.slice(2);
if (!file || !year) {
  console.error('Usage: node scripts/export-results.js <dump.sql[.gz]> <year>');
  process.exit(1);
}

const raw = fs.readFileSync(file);
const sql = (file.endsWith('.gz') ? zlib.gunzipSync(raw) : raw).toString('utf8');

// Rows of a `COPY public.<table> (...) FROM stdin;` block, as objects
function table(name) {
  const lines = sql.split('\n');
  const start = lines.findIndex(l => l.startsWith(`COPY public.${name} (`));
  if (start === -1) return [];
  const cols = lines[start].match(/\((.*)\) FROM stdin/)[1].split(', ').map(c => c.replaceAll('"', ''));
  const rows = [];
  for (const line of lines.slice(start + 1)) {
    if (line === '\\.') break;
    const values = line.split('\t').map(v => v === '\\N' ? null : v.replace(/\\(.)/g, (_, c) => ({ t: '\t', n: '\n' })[c] ?? c));
    rows.push(Object.fromEntries(cols.map((c, i) => [c, values[i]])));
  }
  return rows;
}

const byPosition = rows => rows
  .map(r => ({ name: r.participant_username, position: Number(r.position) }))
  .sort((a, b) => a.position - b.position);

function blocsRanking() {
  const override = table('blocs_override');
  if (override.length) return byPosition(override);
  const blocs = table('blocs').map(b => ({ id: Number(b.id), points: Number(b.points) }));
  const results = table('results_blocs').map(r => ({ ...r, bloc_id: Number(r.bloc_id), topped: r.topped === 't' }));
  const scores = Object.entries(computeBlocsScores(blocs, results))
    .map(([name, score]) => ({ name, score: Math.round(score) }))
    .sort((a, b) => b.score - a.score);
  return withTiePos(scores, r => r.score).map(({ name, score, pos }) => ({ name, position: pos, score }));
}

const combined = {};
for (const r of table('combined_rankings')) {
  (combined[r.category] ??= []).push({ name: r.participant_username, position: Number(r.position) });
}
Object.values(combined).forEach(list => list.sort((a, b) => a.position - b.position));

const archive = {
  year: Number(year),
  winners: Object.fromEntries(table('lottery_winners').map(r => [r.category, r.winner_username])),
  trail: byPosition(table('results_trail')),
  mk: byPosition(table('results_mario_kart')),
  blocs: blocsRanking(),
  combined,
};

const out = `src/data/results/${year}.json`;
fs.mkdirSync('src/data/results', { recursive: true });
// One participant per line
const json = JSON.stringify(archive, null, 2)
  .replace(/\{\n\s+("name"[^{}]*?)\n\s+\}/g, (_, body) => `{ ${body.replace(/\n\s+/g, ' ')} }`);
fs.writeFileSync(out, json + '\n');
console.log(`${out}: ${archive.trail.length} trail, ${archive.mk.length} MK, ${archive.blocs.length} blocs`);
