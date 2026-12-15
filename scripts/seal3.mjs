// seal3.mjs — freeze everything that can change an erasure result before the erasure run is made: every kernel, the claims file and
// the runner. Writes SEAL3.json (a SHA-256 of each file's bytes). A run counts only when it records this seal's own hash. The round-one
// and round-two seals (SEAL.json, SEAL2.json) are untouched and still check.
//   node scripts/seal3.mjs            make the seal
//   node scripts/seal3.mjs --check    CI: every sealed file still has the bytes it froze
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

const sha = (b) => createHash('sha256').update(b).digest('hex');
export const sealed = () => [...readdirSync('src').filter((f) => f.endsWith('.mjs')).sort().map((f) => `src/${f}`), 'CLAIMS3.md', 'scripts/run3.mjs', 'vendor/light/sha256.mjs'];
if (process.argv[1] && process.argv[1].endsWith('seal3.mjs')) {
  if (process.argv[2] === '--check') {
    if (!existsSync('SEAL3.json')) { console.log('no erasure seal yet: nothing sealed can have changed'); process.exit(0); }
    const seal = JSON.parse(readFileSync('SEAL3.json', 'utf8')), changed = Object.entries(seal.files).filter(([f, h]) => !existsSync(f) || sha(readFileSync(f)) !== h).map(([f]) => f);
    console.log(changed.length ? `changed after the erasure seal: ${changed.join(', ')}` : `every file sealed for erasure has the bytes it froze (${Object.keys(seal.files).length} files)`);
    process.exit(changed.length ? 1 : 0);
  }
  const files = Object.fromEntries(sealed().map((f) => { const b = readFileSync(f); if (b.includes(13)) throw new Error(`${f} has a carriage return: the seal hashes LF bytes only`); return [f, sha(b)]; }));
  writeFileSync('SEAL3.json', JSON.stringify({ v: 'ai-black-box-seal/3', note: 'every file that can change an erasure result, frozen before the erasure run', files }, null, 1) + '\n');
  console.log(`SEAL3.json: ${Object.keys(files).length} files · seal sha256 ${sha(readFileSync('SEAL3.json')).slice(0, 12)}`);
}
