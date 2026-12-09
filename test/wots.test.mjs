import { test } from 'node:test';
import assert from 'node:assert/strict';
import { L, digits, keyId, sign, verify } from '../src/wots.mjs';
import { sha } from '../src/hash.mjs';

const SEED = 'test-only-seed', M = sha('a message');

test('digits: the message digits, then the checksum of what they leave unused', () => {
  assert.equal(digits('0'.repeat(64)).length, 67);
  assert.deepEqual(digits('0'.repeat(64)).slice(64), [3, 12, 0]);   // 64 x 15 = 960 = 0x3C0
  assert.deepEqual(digits('f'.repeat(64)).slice(64), [0, 0, 0]);
  assert.deepEqual(digits('1' + '0'.repeat(63)).slice(0, 2), [1, 0]);
  assert.deepEqual(digits('1' + '0'.repeat(63)).slice(64), [3, 11, 15]);  // 14 + 63 x 15 = 959 = 0x3BF
  assert.deepEqual(digits('a'.repeat(64)).slice(64), [1, 4, 0]);          // 64 x 5 = 320 = 0x140
  assert.equal(L, 67);
});

test('digits is null for anything that is not 64 lowercase hex', () => {
  for (const bad of [null, undefined, 5, '', 'g'.repeat(64), 'A'.repeat(64), 'a'.repeat(63), 'a'.repeat(65), ['a'.repeat(64)]]) assert.equal(digits(bad), null);
});

test('a key id is 64 hex, the same for the same seed and index, different for another', () => {
  const a = keyId(SEED, 0);
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.equal(keyId(SEED, 0), a);
  assert.notEqual(keyId(SEED, 1), a);
  assert.notEqual(keyId('other-seed', 0), a);
});

test('a signature verifies under its own key id and message', () => {
  const id = keyId(SEED, 3), sig = sign(SEED, 3, M);
  assert.equal(sig.length, 67);
  assert.ok(sig.every((s) => /^[0-9a-f]{64}$/.test(s)));
  assert.equal(verify(id, M, sig), true);
});

test('it fails for a different message, a different key id, or any one changed part', () => {
  const id = keyId(SEED, 3), sig = sign(SEED, 3, M);
  assert.equal(verify(id, sha('another message'), sig), false);
  assert.equal(verify(keyId(SEED, 4), M, sig), false);
  assert.equal(verify(id, M, sign(SEED, 4, M)), false);
  for (const i of [0, 33, 63, 64, 66]) { const t = sig.slice(); t[i] = t[i].replace(/^./, (c) => (c === '0' ? '1' : '0')); assert.equal(verify(id, M, t), false, `part ${i}`); }
});

test('it is total: bad input is false or null, never a throw', () => {
  const id = keyId(SEED, 0), sig = sign(SEED, 0, M);
  assert.equal(sign(SEED, 0, 'nope'), null);
  assert.equal(verify(id, 'nope', sig), false);
  assert.equal(verify('nope', M, sig), false);
  assert.equal(verify(id, M, null), false);
  assert.equal(verify(id, M, sig.slice(1)), false);
  assert.equal(verify(id, M, [...sig, sig[0]]), false);
  assert.equal(verify(id, M, sig.map((s, i) => (i === 5 ? 'zz' : s))), false);
  assert.equal(verify(id, M, sig.map((s, i) => (i === 5 ? 7 : s))), false);
  assert.equal(verify([id], M, sig), false);
});

test('a signature for one message does not carry to a message with every digit raised or lowered', () => {
  // the checksum is what stops a forger climbing a chain further: raise a digit and the checksum digit falls, which it cannot undo
  const m1 = '0'.repeat(64), m2 = '1' + '0'.repeat(63);
  const id = keyId(SEED, 9), s1 = sign(SEED, 9, m1);
  assert.equal(verify(id, m1, s1), true);
  assert.equal(verify(id, m2, s1), false);
  assert.equal(verify(id, m1, sign(SEED, 9, m2)), false);
});
