// wots.mjs — a hash-based signature a quantum computer does not break, built from SHA-256 alone, so a browser tab can
// check it with no library: Winternitz one-time signatures (w = 16, 67 chains of 32 bytes; a signature is 67 hex strings).
//   keyId(seed, index)            → the key's public id: 64 hex (the hash of the 67 chain ends)
//   sign(seed, index, msgHex)     → the signature (an array of 67 hex strings), or null if msgHex is not 64 hex
//   verify(id, msgHex, sig)       → true only when sig, climbed to the top of every chain, hashes to id
// ONE KEY SIGNS ONE MESSAGE: the recorder chains its keys (each checkpoint names the next key's id), so no key is used twice.
// This is the textbook construction with the chain position and index mixed into every step; it is NOT a standardised
// scheme (SLH-DSA and ML-DSA are). It is here so the seals need no library and no elliptic curve; a deployment that must
// follow a standard swaps the scheme named in the record (`scheme`) and keeps the chain. Total: bad input is false/null.
import { sha256, hex } from '../vendor/light/sha256.mjs';
import { utf8 } from './hash.mjs';

export const L = 67;           // 64 digits of the message + 3 digits of its checksum
const TOP = 15;                // a digit climbs at most 15 steps
const HEX64 = /^[0-9a-f]{64}$/;

const unhex = (h) => Uint8Array.from(h.match(/../g), (b) => parseInt(b, 16));
const cat = (parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const step = (i, j, x) => sha256(cat([utf8(`wots|${i}|${j}|`), x]));
const climb = (i, from, x, n) => { let v = x; for (let j = from; j < from + n; j++) v = step(i, j, v); return v; };
const secret = (seed, index, i) => sha256(utf8(`${seed}|${index}|${i}`));
const rootOf = (ends) => hex(sha256(cat(ends)));

// the 67 digits: the message's 64 hex digits, then the checksum of what they leave unused (so no digit can be raised)
export function digits(msgHex) {
  if (typeof msgHex !== 'string' || !HEX64.test(msgHex)) return null;
  const d = [...msgHex].map((c) => parseInt(c, 16)), sum = d.reduce((a, x) => a + (TOP - x), 0);
  return [...d, (sum >> 8) & 15, (sum >> 4) & 15, sum & 15];
}

export const keyId = (seed, index) => rootOf(Array.from({ length: L }, (_, i) => climb(i, 0, secret(seed, index, i), TOP)));

export function sign(seed, index, msgHex) {
  const d = digits(msgHex);
  return d === null ? null : d.map((x, i) => hex(climb(i, 0, secret(seed, index, i), x)));
}

export function verify(id, msgHex, sig) {
  const d = digits(msgHex);
  if (d === null || !HEX64.test(String(id)) || !Array.isArray(sig) || sig.length !== L || !sig.every((s) => HEX64.test(String(s)))) return false;
  return rootOf(d.map((x, i) => climb(i, x, unhex(sig[i]), TOP - x))) === id;
}

export default { L, digits, keyId, sign, verify };
