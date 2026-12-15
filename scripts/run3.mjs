// run3.mjs — make the erasure run (B7) and write it down. No model, no network, no random source: every number is a count.
//   node scripts/run3.mjs sealed     the sealed run: only when SEAL3.json holds and the commit that holds it is on GitHub
//   node scripts/run3.mjs --check    CI: make every number again and compare with the committed run
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { SEED3, N3, derive3 } from '../src/round3.mjs';

const mode = process.argv[2], sha = (b) => createHash('sha256').update(b).digest('hex');
const stop = (why) => { console.error(`not run: ${why}`); process.exit(1); };
if (!['sealed', '--check'].includes(mode)) stop('usage: node scripts/run3.mjs sealed|--check');

if (mode === '--check') {
  const made = derive3(SEED3, N3), kept = JSON.parse(readFileSync('data/run3.json', 'utf8'));
  const same = JSON.stringify(made.summary) === JSON.stringify(kept.summary) && JSON.stringify(made.rows) === JSON.stringify(kept.rows) && JSON.stringify(made.erased) === JSON.stringify(kept.erased);
  console.log(same ? 'the erasure run, made again with no model, is the committed run, byte for byte' : 'THE ERASURE RUN DIFFERS from the committed run');
  process.exit(same ? 0 : 1);
}

try { execFileSync(process.execPath, ['scripts/seal3.mjs', '--check'], { stdio: 'pipe' }); } catch { stop('a file sealed for erasure has changed since the seal'); }
const head = execFileSync('git', ['rev-parse', 'HEAD']).toString().trim(), remote = execFileSync('git', ['ls-remote', 'origin', 'HEAD']).toString().split('\t')[0];
if (head !== remote) stop(`the seal's commit (${head.slice(0, 7)}) is not what GitHub holds (${remote.slice(0, 7)}): push first`);
if (execFileSync('git', ['status', '--porcelain', '--', 'src', 'CLAIMS3.md', 'SEAL3.json', 'scripts/run3.mjs']).toString().trim() !== '') stop('sealed files have uncommitted changes');
const r = derive3(SEED3, N3);
writeFileSync('data/run3.json', JSON.stringify({ v: 'ai-black-box-run/3', seal: sha(readFileSync('SEAL3.json')), seed: SEED3, n: N3, summary: r.summary, rows: r.rows, erased: r.erased }, null, 1) + '\n');
console.log(`wrote data/run3.json · ${r.summary.tokens} sealed texts, ${r.summary.erasures} people erased`);
