// erase.mjs — the right to be forgotten, in a record that nobody can rewrite.
//
// The problem: a record is a hash chain, so no entry can be removed or changed without the check failing. A person's name in an
// entry would stay there for ever. The answer is not to edit the record. It is to never write the person into it: every piece of
// personal text is sealed, with a key held for that one person, BEFORE the entry is hashed. The record holds a token. To erase
// the person, destroy the key. The record is byte for byte what it was, still checks, and the token opens for nobody.
//
//   lock(plain, key)               → a token  [[e1.<ref>.<ciphertext>.<tag>]]  (same text and key give the same token)
//   unlock(token, key)             → { ok, plain } or { ok: false, why }   (a wrong key, or a token that was changed, is never read as text)
//   conceal(value, people)         → { value, tokens, skipped }   every listed personal text, anywhere in the value, replaced by its token
//   reveal(value, keyring)         → { value, opened, unreadable }   every token the keyring can open, opened; the rest left as they are
//   audit(log, personal, keyring)  → { tokens, opened, unreadable, bySubject, leaks }   what is sealed, what still opens, what leaked
//   forget(keyring, ref)           → the keyring without that person's key
//   refOf(key)                     → the 12 hex characters that name a key, and that no one can turn back into it
//   erasureReceipt / checkReceipt  → a signed note that the record did not change when the person was erased
// A `people` list is [{ value, key }]: the personal text, and the key for the person it belongs to. A keyring is { ref: key }.
// The cipher is built from HMAC-SHA-256 alone (a stream from the key and the text's own tag, then a tag over the text: a
// synthetic-IV design), so a browser tab needs no library. It is NOT a standardised cipher, and a deployment that must follow
// one swaps it and keeps the token. What it does not do is in CLAIMS3.md: it hides only what was listed, it shows the text's length
// rounded up to 16 bytes, and one person's tokens are the same wherever the person appears.
// Pure and total: nothing here throws, reads a clock or draws a random number. The caller brings the keys.
import { sha, canon, utf8 } from './hash.mjs';
import { sha256 } from '../vendor/light/sha256.mjs';
import { sign, verify, keyId } from './wots.mjs';

export const MIN = 3;                 // the shortest personal text it will seal: shorter would seal every "A" in the record
const KEY = /^[0-9a-f]{64}$/;
const SRC = '\\[\\[e1\\.([0-9a-f]{12})\\.([0-9a-f]+)\\.([0-9a-f]{32})\\]\\]';
const own = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);

const cat = (...ps) => { const out = new Uint8Array(ps.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of ps) { out.set(p, o); o += p.length; } return out; };
const unhex = (h) => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
const tohex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

// HMAC-SHA-256 (RFC 2104)
export function hmac(key, msg) {
  const k = new Uint8Array(64);
  k.set(key.length > 64 ? sha256(key) : key);
  return sha256(cat(k.map((b) => b ^ 0x5c), sha256(cat(k.map((b) => b ^ 0x36), msg))));
}
const part = (key, label) => hmac(unhex(key), utf8(label));
const tagOf = (key, pt) => hmac(part(key, 'ai-black-box/erase/mac'), cat(utf8('tag|'), pt)).subarray(0, 16);
const streamOf = (key, tag, n) => {
  const k = part(key, 'ai-black-box/erase/enc');
  return cat(...Array.from({ length: Math.ceil(n / 32) }, (_, c) => hmac(k, cat(utf8('ks|'), tag, Uint8Array.of(c >>> 8, c & 255))))).subarray(0, n);
};

export const validKey = (key) => typeof key === 'string' && KEY.test(key);
export const refOf = (key) => (validKey(key) ? sha(`ai-black-box/erase/ref|${key}`).slice(0, 12) : null);

export function lock(plain, key) {
  if (!validKey(key) || typeof plain !== 'string') return null;
  const pt = utf8(plain), pad = 16 - (pt.length % 16), padded = cat(pt, Uint8Array.of(0x80), new Uint8Array(pad - 1)), tag = tagOf(key, pt), s = streamOf(key, tag, padded.length);
  return `[[e1.${refOf(key)}.${tohex(padded.map((b, i) => b ^ s[i]))}.${tohex(tag)}]]`;
}

export function unlock(token, key) {
  const m = new RegExp(`^${SRC}$`).exec(typeof token === 'string' ? token : '');
  if (m === null || m[2].length % 32 !== 0) return { ok: false, why: 'not a sealed token' };
  if (!validKey(key)) return { ok: false, why: 'no key' };
  if (refOf(key) !== m[1]) return { ok: false, why: 'another person\'s key' };
  const tag = unhex(m[3]), ct = unhex(m[2]), s = streamOf(key, tag, ct.length), padded = ct.map((b, i) => b ^ s[i]);
  let end = padded.length - 1;
  while (padded[end] === 0) end--;
  if (padded[end] !== 0x80) return { ok: false, why: 'the token was changed' };
  const pt = padded.subarray(0, end);
  if (tohex(tagOf(key, pt)) !== m[3]) return { ok: false, why: 'the token was changed' };
  let plain;
  try { plain = new TextDecoder('utf-8', { fatal: true }).decode(pt); } catch { return { ok: false, why: 'the token was changed' }; }
  return { ok: true, plain };
}

// walk every string in a value, keys included, through f; anything nested deeper than canon reads (40) is dropped, so nothing hides past it
const walk = (x, f, d = 0) => (d > 40 ? null
  : typeof x === 'string' ? f(x)
  : Array.isArray(x) ? x.map((v) => walk(v, f, d + 1))
  : x !== null && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [f(k), walk(v, f, d + 1)]))
  : x);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function conceal(value, people) {
  const list = Array.isArray(people) ? people : [], seen = new Set(), use = [];
  let skipped = 0;
  for (const p of list) {
    if (p !== null && typeof p === 'object' && typeof p.value === 'string' && p.value.length >= MIN && validKey(p.key)) { if (!seen.has(p.value)) { seen.add(p.value); use.push(p); } } else skipped += 1;
  }
  use.sort((a, b) => b.value.length - a.value.length);
  const tokenFor = new Map(use.map((p) => [p.value, lock(p.value, p.key)]));
  let tokens = 0;
  const re = use.length === 0 ? null : new RegExp(use.map((p) => esc(p.value)).join('|'), 'g');
  const f = (s) => (re === null ? s : s.replace(re, (hit) => { tokens += 1; return tokenFor.get(hit); }));
  return { value: walk(value, f), tokens, skipped };
}

export function reveal(value, keyring) {
  let opened = 0, unreadable = 0;
  const f = (s) => s.replace(new RegExp(SRC, 'g'), (tok, ref) => {
    const r = own(keyring, ref) ? unlock(tok, keyring[ref]) : { ok: false };
    if (r.ok) { opened += 1; return r.plain; }
    unreadable += 1; return tok;
  });
  return { value: walk(value, f), opened, unreadable };
}

export const forget = (keyring, ref) => Object.fromEntries(Object.entries(keyring !== null && typeof keyring === 'object' ? keyring : {}).filter(([r]) => r !== ref));

// how many tokens of each person a value holds
export function subjectsIn(value) {
  const by = {};
  walk(value, (s) => { for (const m of s.matchAll(new RegExp(SRC, 'g'))) by[m[1]] = (by[m[1]] ?? 0) + 1; return s; });
  return by;
}

export function audit(log, personal, keyring) {
  const text = canon(log).toLowerCase(), r = reveal(log, keyring), bySubject = subjectsIn(log);
  const leaks = [...new Set((Array.isArray(personal) ? personal : []).filter((v) => typeof v === 'string' && v.length >= MIN && text.includes(v.toLowerCase())))];
  return { tokens: r.opened + r.unreadable, opened: r.opened, unreadable: r.unreadable, bySubject, leaks };
}

// the signed note that erasing a person left the record as it was: the same head, the same length, the person's tokens counted
const SCHEME = 'ai-black-box/erasure/1';
const seedOf = (seed, ref) => `${seed}|erasure|${ref}`;
export function erasureReceipt({ ref, log, seed, at }) {
  const last = Array.isArray(log) && log.length > 0 ? log[log.length - 1] : null;
  if (last === null || typeof ref !== 'string') return null;
  const body = { v: SCHEME, subject: ref, tokens: subjectsIn(log)[ref] ?? 0, entries: log.length, head: last.hash, at: String(at ?? ''), keyId: keyId(seedOf(seed, ref), 0) };
  return { ...body, sig: sign(seedOf(seed, ref), 0, sha(canon(body))) };
}

export function checkReceipt(receipt, log, keyring) {
  const r = receipt !== null && typeof receipt === 'object' ? receipt : {}, last = Array.isArray(log) && log.length > 0 ? log[log.length - 1] : {};
  const { sig, ...body } = r;
  const signed = r.v === SCHEME && verify(r.keyId, sha(canon(body)), sig);
  const same = signed && r.head === last.hash && r.entries === log.length;
  const counted = same && r.tokens === (subjectsIn(log)[r.subject] ?? 0);
  const opens = counted ? (own(keyring, r.subject) ? reveal(log, { [r.subject]: keyring[r.subject] }).opened : 0) : null;
  return { ok: counted && opens === 0, signed, same, counted, opens };
}

export default { MIN, hmac, lock, unlock, conceal, reveal, forget, subjectsIn, audit, refOf, validKey, erasureReceipt, checkReceipt };
