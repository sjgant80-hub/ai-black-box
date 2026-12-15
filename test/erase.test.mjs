import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import E, { MIN, hmac, lock, unlock, conceal, reveal, forget, subjectsIn, audit, refOf, validKey, erasureReceipt, checkReceipt } from '../src/erase.mjs';
import { sha, canon } from '../src/hash.mjs';
import { verify } from '../src/wots.mjs';

const hx = (b) => Buffer.from(b).toString('hex');
const K1 = 'ab'.repeat(32), K2 = 'cd'.repeat(32), K3 = '0123456789abcdef'.repeat(4);
const R1 = refOf(K1), R2 = refOf(K2), R3 = refOf(K3);
const ring = { [R1]: K1, [R2]: K2 };
const parts = (t) => t.slice(2, -2).split('.');            // ['e1', ref, ciphertext, tag]
const make = (p) => `[[${p.join('.')}]]`;
const bump = (s, i) => s.slice(0, i) + ((parseInt(s[i], 16) + 1) % 16).toString(16) + s.slice(i + 1);

// the same cipher, written again here with node's own HMAC: lock() must give these exact bytes
const orHmac = (key, msg) => createHmac('sha256', key).update(msg).digest();
function oracle(plainBytes, keyHex) {
  const key = Buffer.from(keyHex, 'hex'), mac = orHmac(key, 'ai-black-box/erase/mac'), enc = orHmac(key, 'ai-black-box/erase/enc');
  const tag = orHmac(mac, Buffer.concat([Buffer.from('tag|'), plainBytes])).subarray(0, 16);
  const pad = 16 - (plainBytes.length % 16), padded = Buffer.concat([plainBytes, Buffer.from([0x80]), Buffer.alloc(pad - 1)]);
  const stream = Buffer.concat(Array.from({ length: Math.ceil(padded.length / 32) }, (_, c) => orHmac(enc, Buffer.concat([Buffer.from('ks|'), tag, Buffer.from([c >>> 8, c & 255])]))));
  const ct = Buffer.from(padded.map((b, i) => b ^ stream[i]));
  return `[[e1.${sha(`ai-black-box/erase/ref|${keyHex}`).slice(0, 12)}.${ct.toString('hex')}.${tag.toString('hex')}]]`;
}

test('HMAC-SHA-256 is RFC 4231 and agrees with node on every key length around the block', () => {
  assert.equal(hx(hmac(new Uint8Array(20).fill(0x0b), new TextEncoder().encode('Hi There'))), 'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7');
  assert.equal(hx(hmac(new TextEncoder().encode('Jefe'), new TextEncoder().encode('what do ya want for nothing?'))), '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
  assert.equal(hx(hmac(new Uint8Array(131).fill(0xaa), new TextEncoder().encode('Test Using Larger Than Block-Size Key - Hash Key First'))), '60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54');
  for (const kl of [0, 1, 31, 32, 33, 63, 64, 65, 100, 131]) for (const ml of [0, 1, 55, 56, 64, 100]) {
    const k = Buffer.from(Array.from({ length: kl }, (_, i) => (i * 7 + kl) & 255)), m = Buffer.from(Array.from({ length: ml }, (_, i) => (i * 13 + 5) & 255));
    assert.equal(hx(hmac(new Uint8Array(k), new Uint8Array(m))), orHmac(k, m).toString('hex'), `key ${kl} message ${ml}`);
  }
});

test('a key is 64 lower-case hex characters, and its ref is a name that does not give the key away', () => {
  for (const k of [K1, K2, K3, '0'.repeat(64), 'f'.repeat(64)]) { assert.equal(validKey(k), true); assert.match(refOf(k), /^[0-9a-f]{12}$/); }
  for (const k of [undefined, null, 5, {}, [], '', 'ab'.repeat(31), 'ab'.repeat(33), 'AB'.repeat(32), 'g'.repeat(64), ` ${K1}`, `${K1}\n`]) { assert.equal(validKey(k), false, String(k)); assert.equal(refOf(k), null); }
  assert.equal(refOf(K1), sha(`ai-black-box/erase/ref|${K1}`).slice(0, 12));
  assert.notEqual(R1, R2); assert.equal(R1, refOf(K1)); assert.equal(K1.includes(R1), false);
});

test('lock gives the exact bytes the cipher is defined to give, for every length around the block', () => {
  for (const len of [0, 1, 14, 15, 16, 17, 31, 32, 33, 47, 48, 63, 64, 65, 100, 200]) {
    const plain = 'x'.repeat(len), t = lock(plain, K1);
    assert.equal(t, oracle(Buffer.from(plain), K1), `length ${len}`);
    assert.equal(parts(t)[2].length, (Math.floor(len / 16) + 1) * 32, `length ${len} rounds up to 16 bytes, and always adds padding`);
    assert.deepEqual(unlock(t, K1), { ok: true, plain });
  }
  for (const plain of ['Ms A. Hartley', 'é', 'Ƅ ends in 0x80ƀ', 'Zoë 😀 日本語', '\u0000\u0000', ' ', '[[e1.x]]']) {
    const t = lock(plain, K2); assert.equal(t, oracle(Buffer.from(plain), K2)); assert.deepEqual(unlock(t, K2), { ok: true, plain });
  }
  assert.equal(lock('', K1), oracle(Buffer.alloc(0), K1)); assert.deepEqual(unlock(lock('', K1), K1), { ok: true, plain: '' });
});

test('the same text and key give the same token; another key, another text, or another place in the alphabet gives another', () => {
  assert.equal(lock('Ms A. Hartley', K1), lock('Ms A. Hartley', K1));
  assert.notEqual(lock('Ms A. Hartley', K1), lock('Ms A. Hartley', K2));
  assert.notEqual(lock('Ms A. Hartley', K1), lock('Ms A. Hartleyy', K1));
  assert.equal(parts(lock('x', K1))[1], R1); assert.equal(parts(lock('x', K2))[1], R2);
  const t = lock('Ms A. Hartley', K1), p = parts(t);
  assert.notEqual(p[2], hx(Buffer.from('Ms A. Hartley'))); assert.equal(t.includes('Hartley'), false);
  assert.match(t, /^\[\[e1\.[0-9a-f]{12}\.[0-9a-f]+\.[0-9a-f]{32}\]\]$/);
  // the same text twice in one value is two equal tokens; two different texts under one key do not share a keystream
  const a = parts(lock('AAAAAAAAAAAAAAA', K1))[2], b = parts(lock('BBBBBBBBBBBBBBB', K1))[2];
  assert.notEqual(a, b);
});

test('lock refuses what it cannot seal, and says so with null', () => {
  for (const k of [undefined, null, 'x', 'AB'.repeat(32), 5]) assert.equal(lock('abc', k), null);
  for (const p of [undefined, null, 5, {}, ['a'], true]) assert.equal(lock(p, K1), null);
});

test('unlock says why it cannot open, and never gives back text it cannot vouch for', () => {
  const t = lock('Ms A. Hartley', K1);
  assert.deepEqual(unlock(t, K1), { ok: true, plain: 'Ms A. Hartley' });
  assert.deepEqual(unlock(t, K2), { ok: false, why: 'another person\'s key' });
  for (const k of [undefined, null, 'x', 5, K1.toUpperCase()]) assert.deepEqual(unlock(t, k), { ok: false, why: 'no key' });
  for (const bad of [undefined, null, 5, {}, '', 'x', t.slice(1), t.slice(0, -1), ` ${t}`, `${t} `, t.replace('e1', 'e2'), t.replace('[[', '[').replace(']]', ']'), t.toUpperCase()]) assert.deepEqual(unlock(bad, K1), { ok: false, why: 'not a sealed token' }, String(bad));
  const p = parts(t);
  assert.deepEqual(unlock(make([p[0], p[1], p[2].slice(0, -2), p[3]]), K1), { ok: false, why: 'not a sealed token' }, 'a ciphertext that is not whole blocks');
  assert.deepEqual(unlock(make([p[0], p[1], '', p[3]]), K1), { ok: false, why: 'not a sealed token' });
  assert.deepEqual(unlock(make([p[0], p[1], p[2], p[3].slice(1)]), K1), { ok: false, why: 'not a sealed token' });
  assert.deepEqual(unlock(make([p[0], R2, p[2], p[3]]), K2), { ok: false, why: 'the token was changed' }, 'a token pointed at another key opens for nobody');
});

test('one changed hex digit anywhere in a token, in the ciphertext or the tag, and it does not open', () => {
  for (const plain of ['Ms A. Hartley', 'C-1234', 'x'.repeat(40)]) {
    const p = parts(lock(plain, K1));
    for (let i = 0; i < p[2].length; i++) assert.deepEqual(unlock(make([p[0], p[1], bump(p[2], i), p[3]]), K1), { ok: false, why: 'the token was changed' }, `ct digit ${i} of ${plain}`);
    for (let i = 0; i < p[3].length; i++) assert.deepEqual(unlock(make([p[0], p[1], p[2], bump(p[3], i)]), K1), { ok: false, why: 'the token was changed' }, `tag digit ${i} of ${plain}`);
  }
});

test('a token that opens to bytes that are not text is refused, even when its tag is right', () => {
  const key = Buffer.from(K1, 'hex'), mac = orHmac(key, 'ai-black-box/erase/mac'), enc = orHmac(key, 'ai-black-box/erase/enc');
  const forge = (pt) => {
    const tag = orHmac(mac, Buffer.concat([Buffer.from('tag|'), pt])).subarray(0, 16), pad = 16 - (pt.length % 16), padded = Buffer.concat([pt, Buffer.from([0x80]), Buffer.alloc(pad - 1)]);
    const s = orHmac(enc, Buffer.concat([Buffer.from('ks|'), tag, Buffer.from([0, 0])]));
    return `[[e1.${R1}.${Buffer.from(padded.map((b, i) => b ^ s[i])).toString('hex')}.${tag.toString('hex')}]]`;
  };
  assert.deepEqual(unlock(forge(Buffer.from('fine')), K1), { ok: true, plain: 'fine' }, 'the forger is right about the format');
  assert.deepEqual(unlock(forge(Buffer.from([0xff, 0xfe, 0x41])), K1), { ok: false, why: 'the token was changed' });
  assert.deepEqual(unlock(forge(Buffer.from([0xc3])), K1), { ok: false, why: 'the token was changed' });
});

const body = () => ({ id: 'D3', knew: { summary: 'Ms A. Hartley (C-1234) asks to pay Northgate Supplies Ltd', request: { name: 'Ms A. Hartley', customer: 'C-1234', beneficiary: 'Northgate Supplies Ltd', amount: 12500 } }, tools: [{ id: 'T1', args: { id: 'C-1234' } }], list: ['C-1234', 'plain', 7, null, true] });
const people = () => [{ value: 'Ms A. Hartley', key: K1 }, { value: 'C-1234', key: K1 }, { value: 'Northgate Supplies Ltd', key: K2 }];

test('conceal seals every listed text wherever it is, and nothing else', () => {
  const b = body(), keep = canon(b), c = conceal(b, people());
  assert.equal(canon(b), keep, 'the value that went in is not changed');
  assert.equal(c.tokens, 8); assert.equal(c.skipped, 0);
  const text = canon(c.value);
  for (const s of ['Hartley', 'C-1234', 'Northgate']) assert.equal(text.includes(s), false, s);
  assert.equal(c.value.knew.request.amount, 12500); assert.equal(c.value.id, 'D3'); assert.equal(c.value.tools[0].id, 'T1'); assert.deepEqual(c.value.list.slice(1), ['plain', 7, null, true]);
  assert.equal(c.value.knew.request.name, lock('Ms A. Hartley', K1)); assert.equal(c.value.knew.summary, `${lock('Ms A. Hartley', K1)} (${lock('C-1234', K1)}) asks to pay ${lock('Northgate Supplies Ltd', K2)}`);
  assert.equal(c.value.list[0], lock('C-1234', K1));
  const r = reveal(c.value, ring);
  assert.deepEqual(r.value, b); assert.equal(r.opened, 8); assert.equal(r.unreadable, 0);
});

test('conceal reads the longest text first, matches only what is written, and takes characters as they are', () => {
  const c = conceal({ s: 'Ann Lee met Ann. Ann Lee again' }, [{ value: 'Ann', key: K1 }, { value: 'Ann Lee', key: K2 }]);
  assert.equal(c.value.s, `${lock('Ann Lee', K2)} met ${lock('Ann', K1)}. ${lock('Ann Lee', K2)} again`); assert.equal(c.tokens, 3);
  const odd = ['a.b*c(d)', '[x]', '$&$', '^$|', '\\d+', 'C-1234?'];
  for (const v of odd) { const x = conceal({ s: `see ${v} and ${v}!`, t: 'axb*c' }, [{ value: v, key: K1 }]); assert.equal(x.tokens, 2, v); assert.equal(x.value.s, `see ${lock(v, K1)} and ${lock(v, K1)}!`, v); assert.equal(x.value.t, 'axb*c'); }
  assert.equal(conceal('ann', [{ value: 'Ann', key: K1 }]).value, 'ann', 'it is case sensitive: only what is listed');
  assert.equal(conceal({ [`Mr Brandt`]: 1 }, [{ value: 'Mr Brandt', key: K1 }]).value[lock('Mr Brandt', K1)], 1, 'an object key is text too');
  assert.equal(conceal('x', []).value, 'x'); assert.equal(conceal('x', []).tokens, 0);
});

test('conceal skips what it cannot use and says how many, and a text that is the whole value is sealed', () => {
  const c = conceal({ s: 'Al and Bo and Cat' }, [{ value: 'Al', key: K1 }, { value: 'Bo', key: K1 }, { value: 'Cat', key: K1 }, { value: 'Cat', key: K2 }, { value: 'Dee', key: 'nope' }, { value: 5, key: K1 }, null, 'Eve', { key: K1 }, { value: 'Fay' }]);
  assert.equal(MIN, 3); assert.equal(c.skipped, 8); assert.equal(c.tokens, 1);
  assert.equal(c.value.s, `Al and Bo and ${lock('Cat', K1)}`, 'the first key given for a text wins');
  assert.equal(conceal('Cat', [{ value: 'Cat', key: K1 }]).value, lock('Cat', K1));
  for (const bad of [undefined, null, 5, 'Cat', {}, { length: 1 }]) { const x = conceal({ s: 'Cat' }, bad); assert.deepEqual(x, { value: { s: 'Cat' }, tokens: 0, skipped: 0 }); }
});

test('conceal drops what is nested deeper than a record reads, so nothing hides there', () => {
  let deep = 'Cat'; for (let i = 0; i < 45; i++) deep = { a: deep };
  const c = conceal({ top: 'Cat', deep }, [{ value: 'Cat', key: K1 }]);
  assert.equal(canon(c.value).includes('Cat'), false); assert.equal(c.tokens, 1);
  let ok = 'Cat'; for (let i = 0; i < 38; i++) ok = { a: ok };
  assert.equal(JSON.stringify(conceal(ok, [{ value: 'Cat', key: K1 }]).value).includes(lock('Cat', K1)), true);
  // the edge is exact: a text 40 levels down is read, one 41 levels down is dropped, through objects and through arrays alike
  const nest = (k, wrap) => { let x = 'Cat'; for (let i = 0; i < k; i++) x = wrap(x); return x; };
  for (const [name, wrap] of [['object', (x) => ({ a: x })], ['array', (x) => [x]]]) {
    assert.equal(JSON.stringify(conceal(nest(40, wrap), [{ value: 'Cat', key: K1 }]).value).includes(lock('Cat', K1)), true, `${name} 40 deep`);
    assert.equal(JSON.stringify(conceal(nest(41, wrap), [{ value: 'Cat', key: K1 }]).value).includes('Cat'), false, `${name} 41 deep`);
    assert.equal(JSON.stringify(conceal(nest(41, wrap), [{ value: 'Cat', key: K1 }]).value).includes('e1.'), false, `${name} 41 deep, nothing left`);
    assert.equal(JSON.stringify(conceal(nest(60, wrap), [{ value: 'Cat', key: K1 }]).value).includes('Cat'), false, `${name} 60 deep`);
  }
  assert.equal(conceal(undefined, []).value, undefined); assert.equal(conceal(null, []).value, null); assert.equal(conceal(7, []).value, 7);
});

test('reveal opens what the keyring can, leaves the rest as tokens, and counts both', () => {
  const c = conceal(body(), people()).value, both = reveal(c, ring), one = reveal(c, { [R1]: K1 }), none = reveal(c, {});
  assert.deepEqual([both.opened, both.unreadable], [8, 0]); assert.deepEqual([one.opened, one.unreadable], [6, 2]); assert.deepEqual([none.opened, none.unreadable], [0, 8]);
  assert.equal(one.value.knew.request.beneficiary, lock('Northgate Supplies Ltd', K2)); assert.equal(one.value.knew.request.name, 'Ms A. Hartley');
  assert.deepEqual(none.value, c);
  for (const k of [undefined, null, 5, 'x', []]) assert.deepEqual([reveal(c, k).opened, reveal(c, k).unreadable], [0, 8]);
  assert.deepEqual(reveal(c, { [R1]: K2, [R2]: K1 }).opened, 0, 'a key filed under the wrong name opens nothing');
  assert.deepEqual(reveal(c, { [R1]: 'nope' }).opened, 0);
  assert.deepEqual(reveal('no tokens here', ring), { value: 'no tokens here', opened: 0, unreadable: 0 });
  const bad = `x ${bump(lock('abc', K1), 20)} y`; assert.deepEqual(reveal(bad, ring), { value: bad, opened: 0, unreadable: 1 });
  assert.deepEqual(reveal(`${lock('abc', K1)}${lock('abc', K1)}`, ring), { value: 'abcabc', opened: 2, unreadable: 0 });
});

test('forget takes one key out of the keyring and leaves the keyring it was given alone', () => {
  const k = { [R1]: K1, [R2]: K2 }, f = forget(k, R1);
  assert.deepEqual(f, { [R2]: K2 }); assert.deepEqual(k, { [R1]: K1, [R2]: K2 });
  assert.deepEqual(forget(k, 'nobody'), k); assert.notEqual(forget(k, 'nobody'), k);
  for (const bad of [undefined, null, 5, 'x']) assert.deepEqual(forget(bad, R1), {});
  assert.deepEqual(forget({}, R1), {});
});

test('subjectsIn counts the tokens of each person, in text and in keys', () => {
  const c = conceal(body(), people()).value;
  assert.deepEqual(subjectsIn(c), { [R1]: 6, [R2]: 2 });
  assert.deepEqual(subjectsIn({ [lock('abc', K3)]: lock('abc', K3) }), { [R3]: 2 });
  for (const v of [undefined, null, 5, 'plain', {}, [], [{ a: 1 }]]) assert.deepEqual(subjectsIn(v), {});
  assert.deepEqual(subjectsIn(`${lock('abc', K1)} ${lock('abc', K1)}`), { [R1]: 2 });
});

test('audit says what is sealed, what opens, and which listed text is still written in the clear', () => {
  const c = conceal(body(), people()).value;
  const a = audit(c, ['Ms A. Hartley', 'C-1234'], ring);
  assert.deepEqual(a, { tokens: 8, opened: 8, unreadable: 0, bySubject: { [R1]: 6, [R2]: 2 }, leaks: [] });
  assert.deepEqual(audit(c, [], { [R2]: K2 }), { tokens: 8, opened: 2, unreadable: 6, bySubject: { [R1]: 6, [R2]: 2 }, leaks: [] });
  const leaky = audit(body(), ['ms a. hartley', 'C-1234', 'NORTHGATE', 'absent', 'C-1234', 'ab', 5, null], {});
  assert.deepEqual(leaky.leaks, ['ms a. hartley', 'C-1234', 'NORTHGATE']); assert.equal(leaky.tokens, 0);
  assert.deepEqual(audit(body(), 'Ms A. Hartley', {}).leaks, []); assert.deepEqual(audit(body(), undefined, {}).leaks, []);
  assert.deepEqual(audit({ x: 'Zed' }, ['Ze'], {}).leaks, [], 'a text shorter than the minimum is not looked for');
  assert.deepEqual(audit({ x: 'Zed' }, ['Zed'], {}).leaks, ['Zed']);
});

const log = () => [{ seq: 0, hash: 'a'.repeat(64) }, { seq: 1, hash: 'b'.repeat(64), body: { s: `${lock('Ms A. Hartley', K1)} ${lock('abc', K2)} ${lock('C-1234', K1)}` } }];

test('an erasure receipt is signed, names the record it was made over, and counts the person\'s tokens', () => {
  const l = log(), r = erasureReceipt({ ref: R1, log: l, seed: 'seed-1', at: 'T+99' });
  assert.equal(r.v, 'ai-black-box/erasure/1'); assert.equal(r.subject, R1); assert.equal(r.tokens, 2); assert.equal(r.entries, 2); assert.equal(r.head, 'b'.repeat(64)); assert.equal(r.at, 'T+99');
  assert.match(r.keyId, /^[0-9a-f]{64}$/); assert.equal(Array.isArray(r.sig), true); assert.equal(r.sig.length, 67);
  const { sig, ...rest } = r; assert.equal(verify(r.keyId, sha(canon(rest)), sig), true);
  assert.deepEqual(erasureReceipt({ ref: R1, log: l, seed: 'seed-1', at: 'T+99' }), r, 'the same inputs, the same receipt');
  assert.notEqual(erasureReceipt({ ref: R1, log: l, seed: 'seed-2', at: 'T+99' }).keyId, r.keyId);
  assert.notEqual(erasureReceipt({ ref: R2, log: l, seed: 'seed-1', at: 'T+99' }).keyId, r.keyId);
  assert.equal(erasureReceipt({ ref: R3, log: l, seed: 's' }).tokens, 0); assert.equal(erasureReceipt({ ref: R3, log: l, seed: 's' }).at, '');
  assert.equal(erasureReceipt({ ref: R1, log: [], seed: 's' }), null); assert.equal(erasureReceipt({ ref: R1, log: 'x', seed: 's' }), null); assert.equal(erasureReceipt({ ref: 5, log: l, seed: 's' }), null);
});

test('a receipt checks only when it is whole, is about this record, and no key of the person is left to open it', () => {
  const l = log(), r = erasureReceipt({ ref: R1, log: l, seed: 's', at: 'T+1' }), gone = { [R2]: K2 };
  assert.deepEqual(checkReceipt(r, l, gone), { ok: true, signed: true, same: true, counted: true, opens: 0 });
  assert.deepEqual(checkReceipt(r, l, {}), { ok: true, signed: true, same: true, counted: true, opens: 0 });
  assert.deepEqual(checkReceipt(r, l, ring), { ok: false, signed: true, same: true, counted: true, opens: 2 }, 'the key is still here: not erased');
  const edit = (k, v) => ({ ...r, [k]: v });
  for (const [k, v] of [['tokens', 3], ['entries', 3], ['head', 'c'.repeat(64)], ['subject', R2], ['at', 'T+2'], ['v', 'x'], ['keyId', 'd'.repeat(64)]]) {
    const c = checkReceipt(edit(k, v), l, gone); assert.equal(c.ok, false, k); assert.equal(c.signed, false, k);
  }
  assert.equal(checkReceipt({ ...r, sig: r.sig.slice(1) }, l, gone).signed, false);
  const other = [{ seq: 0, hash: 'a'.repeat(64) }, { ...l[1], hash: 'e'.repeat(64) }];
  assert.deepEqual(checkReceipt(r, other, gone), { ok: false, signed: true, same: false, counted: false, opens: null });
  assert.deepEqual(checkReceipt(r, [l[0], l[1], l[1]], gone).same, false, 'a longer record is another record');
  const fewer = [{ seq: 0, hash: 'a'.repeat(64) }, { seq: 1, hash: 'b'.repeat(64), body: { s: lock('Ms A. Hartley', K1) } }];
  assert.deepEqual(checkReceipt(r, fewer, gone), { ok: false, signed: true, same: true, counted: false, opens: null }, 'the same head with a different count of tokens');
  for (const bad of [undefined, null, 5, 'x', [], {}]) assert.equal(checkReceipt(bad, l, gone).ok, false);
  for (const bad of [undefined, null, 5, 'x', []]) assert.equal(checkReceipt(r, bad, gone).ok, false);
  assert.equal(checkReceipt(r, l, undefined).ok, true); assert.equal(checkReceipt(r, l, null).ok, true);
});

test('the default export holds the lot, and nothing here throws on garbage', () => {
  for (const k of ['MIN', 'hmac', 'lock', 'unlock', 'conceal', 'reveal', 'forget', 'subjectsIn', 'audit', 'refOf', 'validKey', 'erasureReceipt', 'checkReceipt']) assert.ok(E[k] !== undefined, k);
  const junk = [undefined, null, 0, -1, NaN, Infinity, '', 'x', '[[e1.]]', {}, [], [[]], { a: { b: [1, { c: null }] } }, true, () => 1, Symbol('s')];
  for (const a of junk) for (const b of junk) {
    assert.doesNotThrow(() => { lock(a, b); unlock(a, b); conceal(a, b); reveal(a, b); forget(a, b); subjectsIn(a); audit(a, b, a); erasureReceipt({ ref: a, log: b, seed: a, at: b }); checkReceipt(a, b, a); refOf(a); validKey(a); });
  }
});
