import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recorder, verifyLog, entryHash, ZERO } from '../src/record.mjs';
import { OPS, EXPECTED, tamper, relink, cutBack, forgeWhole } from '../src/tamper.mjs';

const SEED = 'tamper-test-seed';
const dec = (id) => ({ id, agent: 'a', at: 'T1', knew: { x: 1 }, memories: [], instructions: [{ id: 'I0', text: 'p' }], permissions: [{ id: 'G0', text: 'g' }], model: { alias: 'm', version: 'v', settings: {} }, tools: [], decision: { action: 'APPROVE', cites: ['I0'], why: 'w' } });
const make = () => { const r = recorder({ id: 'INC', seed: SEED, every: 3 }); for (const id of ['D1', 'D2', 'D3', 'D4']) { r.decision(dec(id)); r.outcome(id, { result: 'ok' }, 'T2'); } r.close('T9'); return r; };
const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const real = make(), A = real.anchor();

test('every tampering kind is caught, naive and smart, by the check named in advance; the untouched record verifies', () => {
  assert.equal(verifyLog(real.log, A).verdict, 'untampered');
  assert.deepEqual(OPS, ['edit', 'edit-one', 'delete', 'insert', 'reorder', 'forge-sig']);
  for (const op of OPS) for (const [m, smart] of [[0, false], [1, true]]) for (let s = 1; s <= 12; s++) {
    const t = tamper(op, real.log, rng(s), smart), v = verifyLog(t, A);
    assert.equal(v.verdict, 'tampered', `${op} ${smart} ${s}`); assert.ok(EXPECTED[op][m].includes(v.code), `${op} smart=${smart} seed ${s}: ${v.code}`);
  }
});

test('each op does what its name says, and leaves the original alone', () => {
  const before = JSON.stringify(real.log), n = real.log.length;
  assert.equal(tamper('delete', real.log, rng(3), false).length, n - 1);
  assert.equal(tamper('insert', real.log, rng(3), false).length, n + 1);
  assert.equal(tamper('reorder', real.log, rng(3), false).length, n);
  assert.equal(tamper('edit', real.log, rng(3), false).length, n);
  const e = tamper('edit', real.log, rng(3), false), at = e.findIndex((x, i) => JSON.stringify(x) !== JSON.stringify(real.log[i]));
  assert.equal(e[at].kind, 'decision'); assert.equal(e[at].body.decision.action, 'DENY');
  const one = tamper('edit-one', real.log, rng(5), true), j = one.findIndex((x, i) => JSON.stringify(x) !== JSON.stringify(real.log[i]));
  assert.equal(one[j].body.at, 'T-edited'); assert.equal(one[j].hash, entryHash(one[j])); assert.ok(j >= 1 && j <= n - 2); assert.notEqual(one[j].kind, 'checkpoint');
  const f = tamper('forge-sig', real.log, rng(3), false), c = f.findIndex((x, i) => JSON.stringify(x.body) !== JSON.stringify(real.log[i].body));
  assert.equal(f[c].kind, 'checkpoint'); assert.equal(f[c].body.sig.filter((s, k) => s !== real.log[c].body.sig[k]).length, 1);
  assert.equal(JSON.stringify(real.log), before);
});

test('edit flips a denial to an approval too; positions stay inside the record', () => {
  const log = JSON.parse(JSON.stringify(real.log)); for (const e of log) if (e.kind === 'decision') e.body.decision.action = 'DENY';
  for (let s = 1; s <= 8; s++) { const t = tamper('edit', log, rng(s), false); assert.equal(t.filter((e) => e.kind === 'decision' && e.body.decision.action === 'APPROVE').length, 1); }
  for (let s = 1; s <= 30; s++) for (const op of ['delete', 'insert', 'reorder', 'edit-one']) { const t = tamper(op, real.log, rng(s), false); assert.equal(t[0].hash, real.log[0].hash); assert.equal(t.at(-1).hash, real.log.at(-1).hash, `${op} ${s} touched the last entry`); }
});

test('relink renumbers, relinks, repairs upto and rehashes: everything but a signature', () => {
  const t = JSON.parse(JSON.stringify(real.log)); t.splice(2, 1);
  const r = relink(t); let prev = ZERO;
  r.forEach((e, i) => { assert.equal(e.seq, i); assert.equal(e.prev, prev); assert.equal(e.hash, entryHash(e)); if (e.kind === 'checkpoint') assert.equal(e.body.upto, i - 1); prev = e.hash; });
  assert.equal(verifyLog(r).code, 'signature');
});

test('a record cut back to a checkpoint verifies alone and is caught by the anchor; cut mid-segment it is unsealed', () => {
  const cps = real.log.map((e, i) => (e.kind === 'checkpoint' ? i : -1)).filter((i) => i >= 0);
  const cut = cutBack(real.log, cps[0]); assert.equal(cut.length, cps[0] + 1);
  assert.equal(verifyLog(cut).verdict, 'untampered'); assert.equal(verifyLog(cut, A).code, 'anchor');
  const mid = cutBack(real.log, cps[0] + 1); assert.equal(verifyLog(mid).verdict, 'unsealed'); assert.equal(verifyLog(mid, A).code, 'anchor');
});

test('a whole record forged under the attacker\'s key verifies alone, and the anchor catches it', () => {
  const f = forgeWhole(real.log, 'attacker-seed', (b) => (b.id === 'D3' ? { ...b, decision: { ...b.decision, action: 'DENY' } } : b), 3);
  assert.equal(f.length, real.log.length); assert.equal(f.filter((e) => e.kind === 'decision').length, 4);
  assert.equal(f.find((e) => e.body.id === 'D3').body.decision.action, 'DENY');
  assert.equal(verifyLog(f).verdict, 'untampered'); assert.equal(verifyLog(f, A).code, 'anchor'); assert.notEqual(f[0].body.keyId, real.log[0].body.keyId);
  assert.equal(f.filter((e) => e.kind === 'outcome').length, 4); assert.equal(f.at(-1).body.at, 'T9'); assert.equal(f[0].body.incident, 'INC');
});

test('positions reach both ends of their range and never leave it: the first and last entry that may be chosen are both chosen', () => {
  const n = real.log.length, seen = { delete: new Set(), reorder: new Set(), sig: new Set() };
  for (let s = 1; s <= 400; s++) {
    const d = tamper('delete', real.log, rng(s), false), gone = real.log.find((e, i) => !d[i] || d[i].hash !== e.hash); seen.delete.add(gone.seq);
    const r = tamper('reorder', real.log, rng(s), false), at = r.findIndex((e, i) => e.hash !== real.log[i].hash); seen.reorder.add(at);
    const f = tamper('forge-sig', real.log, rng(s), false), c = f.findIndex((e, i) => e.hash !== real.log[i].hash || JSON.stringify(e.body) !== JSON.stringify(real.log[i].body));
    seen.sig.add(f[c].body.sig.findIndex((x, k) => x !== real.log[c].body.sig[k]));
  }
  assert.equal(Math.min(...seen.delete), 1); assert.equal(Math.max(...seen.delete), n - 2);
  assert.equal(Math.min(...seen.reorder), 1); assert.equal(Math.max(...seen.reorder), n - 3);
  assert.equal(Math.min(...seen.sig), 0); assert.equal(Math.max(...seen.sig), 66);
});
