// run.mjs — make the run and write it down.
//   node scripts/run.mjs practice          a trial on the practice seed, kept in local/ (never published, never a result)
//   node scripts/run.mjs sealed            the sealed run: only when the seal holds and the commit that holds it is on GitHub
//   node scripts/run.mjs --check           CI: derive every number again from the committed tape (no model) and compare, byte for byte
// The models are local (Ollama). Which local model is A and which is B lives in local/models.json, which is never committed:
// the record, the tape and the page carry only the aliases and a salted version tag. The night run owns this machine from
// 23:00 to 08:00 UTC: model calls refuse to start then.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { SEEDS, N, plan, derive } from '../src/run.mjs';

const mode = process.argv[2], sha = (b) => createHash('sha256').update(b).digest('hex');
const stop = (why) => { console.error(`not run: ${why}`); process.exit(1); };
if (!['practice', 'sealed', '--check'].includes(mode)) stop('usage: node scripts/run.mjs practice|sealed|--check');
const read = (p) => readFileSync(p, 'utf8');
const base = mode === 'practice' ? SEEDS.practice : SEEDS.sealed;
const limit = process.argv.includes('--limit') ? +process.argv[process.argv.indexOf('--limit') + 1] : N;

if (mode === '--check') {
  const tape = JSON.parse(read('data/tape.json')), made = derive(SEEDS.sealed, N, tape), kept = JSON.parse(read('data/run.json'));
  const same = JSON.stringify(made.summary) === JSON.stringify(kept.summary) && JSON.stringify(made.rows) === JSON.stringify(kept.rows) && JSON.stringify(made.featured) === JSON.stringify(JSON.parse(read('data/featured.json')));
  console.log(same ? 'the run, made again from the tape with no model, is the committed run, byte for byte' : 'THE RUN DIFFERS from the committed one');
  process.exit(same ? 0 : 1);
}

const hour = new Date().getUTCHours();
if (hour >= 23 || hour < 8) stop('the night run owns this machine from 23:00 to 08:00 UTC: no model calls');
if (!existsSync('local/models.json')) stop('local/models.json is missing: {"A": "<local model>", "B": "<local model>"} (never committed)');
const models = JSON.parse(read('local/models.json'));

let sealHash = null;
if (mode === 'sealed') {
  try { execFileSync(process.execPath, ['scripts/seal.mjs', '--check'], { stdio: 'pipe' }); } catch { stop('a sealed file has changed since the seal'); }
  const head = execFileSync('git', ['rev-parse', 'HEAD']).toString().trim();
  const remote = execFileSync('git', ['ls-remote', 'origin', 'HEAD']).toString().split('\t')[0];
  if (head !== remote) stop(`the seal's commit (${head.slice(0, 7)}) is not what GitHub holds (${remote.slice(0, 7)}): push first`);
  if (execFileSync('git', ['status', '--porcelain', '--', 'src', 'CLAIMS.md', 'SEAL.json']).toString().trim() !== '') stop('sealed files have uncommitted changes');
  sealHash = sha(read('SEAL.json'));
}

mkdirSync('local', { recursive: true });
const tapePath = mode === 'practice' ? 'local/tape-practice.json' : 'data/tape.json';
const tape = existsSync(tapePath) ? JSON.parse(read(tapePath)) : { meta: { versions: {} }, calls: {} };
const tags = await (await fetch('http://localhost:11434/api/tags')).json();
for (const k of ['A', 'B']) { const m = tags.models.find((x) => x.name === models[k]); if (!m) stop(`model ${k} is not installed`); tape.meta.versions[k] = `sha-${sha(`ai-black-box|${m.digest}`).slice(0, 12)}`; }

const call = async (req) => {
  const options = { ...req.s };            // a loose request has no seed, so each call is a fresh draw
  const r = await fetch('http://localhost:11434/api/generate', { method: 'POST', body: JSON.stringify({ model: models[req.m], prompt: req.prompt, stream: false, keep_alive: '30m', options }) });
  const j = await r.json(); if (typeof j.response !== 'string') throw new Error(`no reply: ${JSON.stringify(j).slice(0, 200)}`);
  return j.response;
};

let made = 0; const t0 = Date.now();
for (let round = 1; ; round++) {
  // by model, then by pass, incident and step, so a replay is never made right after the same prompt (except the hot-cache arm, on purpose)
  const cmp = (x, y) => (x.m !== y.m ? (x.m < y.m ? -1 : 1) : x.order.reduce((d, v, k) => d || v - y.order[k], 0));
  const all = plan(base, limit, tape).sort(cmp);
  const missing = all.some((q) => q.m === 'A') ? all.filter((q) => q.m === 'A') : all;      // model B only when model A has nothing left: one model switch, not many
  if (missing.length === 0) break;
  console.log(`round ${round}: ${missing.length} calls needed`);
  for (const q of missing) {
    const h = new Date().getUTCHours(); if (h >= 23 || h < 8) { writeFileSync(tapePath, JSON.stringify(tape)); stop('night window began: stopped, tape saved'); }
    tape.calls[q.key] = await call(q); made += 1;
    if (made % 10 === 0) { writeFileSync(tapePath, JSON.stringify(tape)); console.log(`  ${made} calls, ${Math.round((Date.now() - t0) / 1000)}s`); }
  }
  writeFileSync(tapePath, JSON.stringify(tape));
}
console.log(`${made} model calls made in ${Math.round((Date.now() - t0) / 1000)}s`);
const out = derive(base, limit, tape);
if (mode === 'practice') {
  writeFileSync('local/run-practice.json', JSON.stringify(out.summary, null, 1));
  console.log(JSON.stringify(out.summary, null, 1));
} else {
  writeFileSync('data/run.json', JSON.stringify({ v: 'ai-black-box-run/1', seal: sealHash, seed: base, n: limit, summary: out.summary, rows: out.rows }, null, 1) + '\n');
  writeFileSync('data/featured.json', JSON.stringify(out.featured, null, 1) + '\n');
  console.log('wrote data/run.json and data/featured.json');
}
