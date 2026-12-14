// seal2.mjs — freeze everything that can change a round-two result before the round-two run is made: every kernel, the claims file and
// the runner. Writes SEAL2.json (a SHA-256 of each file's bytes). A run counts only when it records this seal's own hash. Round one's seal
// (SEAL.json) is untouched and still checks.
//   node scripts/seal2.mjs            make the seal
//   node scripts/seal2.mjs --check    CI: every sealed file still has the bytes it froze
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

const sha = (b) => createHash('sha256').update(b).digest('hex');
export const sealed = () => [...readdirSync('src').filter((f) => f.endsWith('.mjs')).sort().map((f) => `src/${f}`), 'CLAIMS2.md', 'scripts/run2.mjs', 'vendor/light/sha256.mjs'];
if (process.argv[1] && process.argv[1].endsWith('seal2.mjs')) {
  if (process.argv[2] === '--check') {
    if (!existsSync('SEAL2.json')) { console.log('no round-two seal yet: nothing sealed can have changed'); process.exit(0); }
    const seal = JSON.parse(readFileSync('SEAL2.json', 'utf8')), changed = Object.entries(seal.files).filter(([f, h]) => !existsSync(f) || sha(readFileSync(f)) !== h).map(([f]) => f);
    console.log(changed.length ? `changed after the round-two seal: ${changed.join(', ')}` : `every file sealed for round two has the bytes it froze (${Object.keys(seal.files).length} files)`);
    process.exit(changed.length ? 1 : 0);
  }
  const files = Object.fromEntries(sealed().map((f) => { const b = readFileSync(f); if (b.includes(13)) throw new Error(`${f} has a carriage return: the seal hashes LF bytes only`); return [f, sha(b)]; }));
  writeFileSync('SEAL2.json', JSON.stringify({ v: 'ai-black-box-seal/2', note: 'every file that can change a round-two result, frozen before the round-two run', files }, null, 1) + '\n');
  console.log(`SEAL2.json: ${Object.keys(files).length} files · seal sha256 ${sha(readFileSync('SEAL2.json')).slice(0, 12)}`);
}
