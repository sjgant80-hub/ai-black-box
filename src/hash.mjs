// hash.mjs — the two things every other kernel needs: a SHA-256 of text, and a canonical text for a value.
//   sha(text)   → 64 lowercase hex characters (SHA-256 of the UTF-8 bytes; LIGHT's pure, synchronous sha256, so Node and a
//                 browser tab give the same bytes)
//   canon(x)    → one text for one value: object keys sorted, no spaces, undefined and functions left out of objects,
//                 a number that is not finite is null, nesting deeper than 40 is null. Total: it never throws.
// A record's hashes are hashes of canon(...), so the same record hashes the same on any machine.
import { sha256, hex } from '../vendor/light/sha256.mjs';

export const utf8 = (s) => new TextEncoder().encode(String(s));
export const sha = (s) => hex(sha256(utf8(s)));

const left = (v) => v !== undefined && typeof v !== 'function' && typeof v !== 'symbol';
export function canon(x, depth = 0) {
  if (depth > 40 || x === null || x === undefined) return 'null';
  if (typeof x === 'number') return Number.isFinite(x) ? JSON.stringify(x) : 'null';
  if (typeof x === 'string' || typeof x === 'boolean') return JSON.stringify(x);
  if (Array.isArray(x)) return `[${x.map((v) => canon(v, depth + 1)).join(',')}]`;
  if (typeof x === 'object') return `{${Object.keys(x).sort().filter((k) => left(x[k])).map((k) => `${JSON.stringify(k)}:${canon(x[k], depth + 1)}`).join(',')}}`;
  return 'null';
}

export default { sha, canon, utf8 };
