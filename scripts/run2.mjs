// run2.mjs — make round two (root cause B6) and write it down. One HOSTED model, called as model A; no Claude, no local model.
//   node scripts/run2.mjs practice [--limit n] [--max-min m]   a trial on the practice seed, kept in local/ (never published, never a result)
//   node scripts/run2.mjs sealed [--max-min m]                  the sealed run: only when SEAL2.json holds and the commit that holds it is on GitHub
//   node scripts/run2.mjs --check                               CI: derive every number again from the committed tape (no model) and compare
// Only the made-up incident prompts (public, in this repository) are sent out. Which hosted model answers lives in local/models2.json
// ({"provider": "gemini" or "groq", "A": "<model id>"}), never committed: the record and the tape carry the alias and a salted tag only. The key is read from the owner's
// inference env file and is never printed. Every run is bounded by --max-min (default 90): when the time is up the tape is saved and it stops.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { SEEDS2, N2, plan2, derive2 } from '../src/round2.mjs';

const mode = process.argv[2], sha = (b) => createHash('sha256').update(b).digest('hex');
const stop = (why) => { console.error(`not run: ${why}`); process.exit(1); };
if (!['practice', 'sealed', '--check'].includes(mode)) stop('usage: node scripts/run2.mjs practice|sealed|--check');
const read = (p) => readFileSync(p, 'utf8');
const arg = (k, d) => (process.argv.includes(k) ? +process.argv[process.argv.indexOf(k) + 1] : d);
const base = mode === 'practice' ? SEEDS2.practice : SEEDS2.sealed, limit = arg('--limit', N2), maxMin = arg('--max-min', 90);

if (mode === '--check') {
  const tape = JSON.parse(read('data/tape2.json')), made = derive2(SEEDS2.sealed, N2, tape), kept = JSON.parse(read('data/run2.json'));
  const same = JSON.stringify(made.summary) === JSON.stringify(kept.summary) && JSON.stringify(made.rows) === JSON.stringify(kept.rows);
  console.log(same ? 'round two, made again from the tape with no model, is the committed run, byte for byte' : 'ROUND TWO DIFFERS from the committed run');
  process.exit(same ? 0 : 1);
}

if (!existsSync('local/models2.json')) stop('local/models2.json is missing: {"A": "<hosted model id>"} (never committed)');
const cfg = JSON.parse(read('local/models2.json')), model = cfg.A, provider = cfg.provider ?? 'groq';
const envPath = `${process.env.USERPROFILE ?? process.env.HOME}/.kar/inference.env`;
if (!existsSync(envPath)) stop('the inference env file is missing');
const KEYNAME = provider === 'gemini' ? 'GEMINI_API_KEY' : 'GROQ_API_KEY';
const key = read(envPath).split(/\r?\n/).filter((l) => l.startsWith(`${KEYNAME}=`)).map((l) => l.slice(KEYNAME.length + 1).trim())[0];
if (!key) stop('no key for the hosted provider');

let sealHash = null;
if (mode === 'sealed') {
  try { execFileSync(process.execPath, ['scripts/seal2.mjs', '--check'], { stdio: 'pipe' }); } catch { stop('a file sealed for round two has changed since the seal'); }
  const head = execFileSync('git', ['rev-parse', 'HEAD']).toString().trim();
  const remote = execFileSync('git', ['ls-remote', 'origin', 'HEAD']).toString().split('\t')[0];
  if (head !== remote) stop(`the seal's commit (${head.slice(0, 7)}) is not what GitHub holds (${remote.slice(0, 7)}): push first`);
  if (execFileSync('git', ['status', '--porcelain', '--', 'src', 'CLAIMS2.md', 'SEAL2.json', 'scripts/run2.mjs']).toString().trim() !== '') stop('sealed files have uncommitted changes');
  sealHash = sha(read('SEAL2.json'));
}

mkdirSync('local', { recursive: true });
const tapePath = mode === 'practice' ? 'local/tape2-practice.json' : 'data/tape2.json';
const tape = existsSync(tapePath) ? JSON.parse(read(tapePath)) : { meta: { versions: {} }, calls: {} };
tape.meta.versions.A = `sha-${sha(`ai-black-box|hosted|${provider}|${model}`).slice(0, 12)}`;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now(), over = () => Date.now() - T0 > maxMin * 60000;
const ask = (req) => (provider === 'gemini'
  ? fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'x-goog-api-key': key, 'content-type': 'application/json' }, signal: AbortSignal.timeout(60000),
    body: JSON.stringify({ contents: [{ parts: [{ text: req.prompt }] }], generationConfig: { temperature: req.s.temperature, seed: req.s.seed, maxOutputTokens: 200 } }) })
  : fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(60000),
    body: JSON.stringify({ model, messages: [{ role: 'user', content: req.prompt }], temperature: req.s.temperature, seed: req.s.seed, max_tokens: 400, ...(/gpt-oss/.test(model) ? { reasoning_effort: 'low' } : {}) }) }));
const textOf = (j) => (provider === 'gemini' ? j?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') : j?.choices?.[0]?.message?.content);
async function call(req) {
  for (let attempt = 0; attempt < 30; attempt++) {
    if (over()) throw new Error('time window over');
    let r; try { r = await ask(req); } catch { await wait(3000); continue; }
    if (r.status === 429 || r.status >= 500) {
      const body = await r.text().catch(() => '');
      if (/per day|PerDay|RPD|daily/i.test(body)) throw new Error('the provider\'s daily limit is used up');
      const ra = Number(r.headers.get('retry-after')); await wait(Math.min(65000, (Number.isFinite(ra) && ra > 0 ? ra : 8) * 1000 + 500)); continue;
    }
    const j = await r.json().catch(() => null), text = textOf(j);
    if (typeof text === 'string' && text.trim() !== '') return text;
    await wait(2000);
  }
  throw new Error('no reply after 30 tries');
}

let made = 0;
try {
  for (let round = 1; ; round++) {
    const missing = plan2(base, limit, tape).sort((x, y) => x.order.reduce((d, v, k) => d || v - y.order[k], 0));
    if (missing.length === 0) break;
    console.log(`round ${round}: ${missing.length} calls needed`);
    for (const q of missing) {
      tape.calls[q.key] = await call(q); made += 1;
      if (made % 10 === 0) { writeFileSync(tapePath, JSON.stringify(tape)); console.log(`  ${made} calls, ${Math.round((Date.now() - T0) / 1000)}s`); }
      await wait(300);
    }
    writeFileSync(tapePath, JSON.stringify(tape));
  }
} catch (e) { writeFileSync(tapePath, JSON.stringify(tape)); stop(`${e.message}: ${made} calls made and saved; run it again to continue`); }
console.log(`${made} model calls made in ${Math.round((Date.now() - T0) / 1000)}s`);
const out = derive2(base, limit, tape);
if (mode === 'practice') {
  writeFileSync('local/run2-practice.json', JSON.stringify({ summary: out.summary, rows: out.rows.filter((r) => r.cls !== 'refused') }, null, 1));
  console.log(JSON.stringify(out.summary, null, 1));
} else {
  writeFileSync('data/run2.json', JSON.stringify({ v: 'ai-black-box-run/2', seal: sealHash, seed: base, n: limit, summary: out.summary, rows: out.rows }, null, 1) + '\n');
  console.log('wrote data/run2.json');
}
