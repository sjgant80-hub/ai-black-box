import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sha, canon, utf8 } from '../src/hash.mjs';

test('sha is SHA-256 of the UTF-8 bytes', () => {
  assert.equal(sha(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.deepEqual([...utf8('é')], [0xc3, 0xa9]);
  assert.equal(utf8(12).length, 2);
});

test('canon sorts keys, drops undefined and functions, and is the same text for the same value', () => {
  assert.equal(canon({ b: 1, a: [true, null, 'x'] }), '{"a":[true,null,"x"],"b":1}');
  assert.equal(canon({ a: undefined, b: () => 1, c: Symbol('s'), d: 0 }), '{"d":0}');
  assert.equal(canon({ z: { y: 1, x: 2 } }), '{"z":{"x":2,"y":1}}');
  assert.equal(canon([undefined, 1]), '[null,1]');
  assert.equal(canon('he said "hi"'), '"he said \\"hi\\""');
  assert.equal(canon(-0.5), '-0.5');
  assert.equal(canon(0), '0');
});

test('canon is total: non-finite numbers, undefined, functions, bigint and deep nesting are null, never a throw', () => {
  assert.equal(canon(NaN), 'null'); assert.equal(canon(Infinity), 'null'); assert.equal(canon(undefined), 'null');
  assert.equal(canon(null), 'null'); assert.equal(canon(() => 1), 'null'); assert.equal(canon(10n), 'null'); assert.equal(canon(Symbol('s')), 'null');
  let deep = 1; for (let i = 0; i < 41; i++) deep = [deep];
  assert.equal(canon(deep), '[' .repeat(41) + 'null' + ']'.repeat(41));
  let deepObj = 1; for (let i = 0; i < 41; i++) deepObj = { k: deepObj };
  assert.equal(canon(deepObj), '{"k":'.repeat(41) + 'null' + '}'.repeat(41));
  let okObj = 1; for (let i = 0; i < 40; i++) okObj = { k: okObj };
  assert.equal(canon(okObj), '{"k":'.repeat(40) + '1' + '}'.repeat(40));
  let ok = 1; for (let i = 0; i < 40; i++) ok = [ok];
  assert.equal(canon(ok), '['.repeat(40) + '1' + ']'.repeat(40));
});
