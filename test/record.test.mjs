import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS, ZERO, SCHEME, recorder, verifyLog, completeness, entryHash, signedMessage } from '../src/record.mjs';
import { keyId } from '../src/wots.mjs';

const SEED = 'test-only-seed';
const dec = (id, over = {}) => ({
  id, agent: 'payments-agent', at: 'T1',
  knew: { request: { amount: 100 } },
  memories: [{ id: 'M1', text: 'a memory' }], instructions: [{ id: 'I0', text: 'policy' }], permissions: [{ id: 'G0', text: 'a grant' }],
  model: { alias: 'local-a', version: 'v1', settings: { temperature: 0 } }, tools: [{ name: 'lookup', args: {}, result: {} }],
  decision: { action: 'DENY', cites: ['I0'], why: 'policy' }, ...over,
});
const make = (n = 3, every = 4) => {
  const r = recorder({ id: 'INC-1', seed: SEED, every });
  for (let i = 1; i <= n; i++) { r.decision(dec(`D${i}`)); r.outcome(`D${i}`, { result: 'held' }, 'T9'); }
  r.close('T10'); return r;
};
const clone = (x) => JSON.parse(JSON.stringify(x));
// what an attacker can do with no key: renumber, relink and rehash every entry
const smart = (log, fixUpto = true) => { let prev = ZERO; return log.map((e, i) => { const n = { ...e, seq: i, prev }; if (fixUpto && e.kind === 'checkpoint') n.body = { ...e.body, upto: i - 1 }; n.hash = entryHash(n); prev = n.hash; return n; }); };

test('a recorder writes a genesis entry, chained entries, and signed checkpoints; the last entry is a checkpoint', () => {
  const r = make(3), log = r.log;
  assert.equal(log[0].kind, 'genesis'); assert.equal(log[0].prev, ZERO); assert.equal(log[0].body.scheme, SCHEME);
  assert.equal(log[0].body.keyId, keyId(SEED, 0));
  assert.equal(log.at(-1).kind, 'checkpoint');
  log.forEach((e, i) => { assert.equal(e.seq, i); assert.equal(e.hash, entryHash(e)); if (i) assert.equal(e.prev, log[i - 1].hash); });
  const cps = log.filter((e) => e.kind === 'checkpoint');
  assert.ok(cps.length >= 2);
  cps.forEach((c, i) => { assert.equal(c.body.keyId, keyId(SEED, i)); assert.equal(c.body.nextKeyId, keyId(SEED, i + 1)); assert.equal(c.body.upto, c.seq - 1); assert.equal(c.body.sig.length, 67); });
  assert.equal(signedMessage(cps[0]).length, 64);
});

test('a checkpoint falls after every `every` entries, and close adds one only when the last entry is not one', () => {
  const r = recorder({ id: 'X', seed: SEED, every: 2 });
  r.decision(dec('D1')); assert.equal(r.log.length, 2);
  r.outcome('D1', { result: 'ok' }, 'T2'); assert.equal(r.log.at(-1).kind, 'checkpoint'); assert.equal(r.log.length, 4);
  const again = r.close('T3'); assert.equal(again, r.log.at(-1)); assert.equal(r.log.length, 4);
  r.decision(dec('D2')); assert.equal(r.log.at(-1).kind, 'decision');
  r.close('T4'); assert.equal(r.log.at(-1).kind, 'checkpoint'); assert.equal(r.log.at(-1).body.at, 'T4'); assert.equal(r.log.length, 6);
});

test('anchor is the genesis key, the head and the length', () => {
  const r = make(2), a = r.anchor();
  assert.deepEqual(a, { genesisKeyId: keyId(SEED, 0), head: r.log.at(-1).hash, count: r.log.length });
});

test('an untouched record verifies, with and without its anchor', () => {
  const r = make(3), v = verifyLog(r.log);
  assert.equal(v.ok, true); assert.equal(v.verdict, 'untampered'); assert.equal(v.entries, r.log.length); assert.equal(v.head, r.log.at(-1).hash);
  assert.equal(v.checkpoints, r.log.filter((e) => e.kind === 'checkpoint').length); assert.equal(v.genesisKeyId, keyId(SEED, 0));
  assert.equal(verifyLog(r.log, r.anchor()).verdict, 'untampered');
  assert.equal(verifyLog(clone(r.log), r.anchor()).verdict, 'untampered');
});

test('an edit with no rehash is caught by the hash, at the edited entry', () => {
  const log = clone(make(3).log); log[1].body.decision.action = 'APPROVE';
  const v = verifyLog(log); assert.equal(v.verdict, 'tampered'); assert.equal(v.code, 'hash'); assert.equal(v.at, 1);
});

test('an edit with that one entry rehashed is caught by the chain at the next entry', () => {
  const log = clone(make(3).log); log[1].body.decision.action = 'APPROVE'; log[1].hash = entryHash(log[1]);
  const v = verifyLog(log); assert.equal(v.code, 'chain'); assert.equal(v.at, 2);
});

test('an edit with every entry after it rehashed is caught by the first checkpoint signature after it', () => {
  const log = clone(make(3).log); log[1].body.decision.action = 'APPROVE';
  const cp = log.findIndex((e, i) => i > 1 && e.kind === 'checkpoint');
  const v = verifyLog(smart(log)); assert.equal(v.code, 'signature'); assert.equal(v.at, cp);
});

test('a deleted entry is caught: naively by its place, and when renumbered and rehashed by the signature', () => {
  const log = clone(make(3).log); const gone = log.filter((e) => e.seq !== 2);
  assert.equal(verifyLog(gone).code, 'shape'); assert.equal(verifyLog(gone).at, 2);
  assert.equal(verifyLog(smart(gone, false)).code, 'upto');
  assert.equal(verifyLog(smart(gone)).code, 'signature');
});

test('an inserted entry is caught the same way', () => {
  const log = clone(make(3).log); const extra = { ...clone(log[2]), body: { ...clone(log[2].body), id: 'D-extra' } };
  const more = [...log.slice(0, 3), extra, ...log.slice(3)];
  assert.equal(verifyLog(more).verdict, 'tampered');
  assert.equal(verifyLog(smart(more)).code, 'signature');
});

test('reordered entries are caught', () => {
  const log = clone(make(3).log); const sw = log.slice(); [sw[2], sw[3]] = [sw[3], sw[2]];
  assert.equal(verifyLog(sw).code, 'shape');
  assert.equal(verifyLog(smart(sw)).code, 'signature');
});

test('a changed checkpoint or signature is caught', () => {
  const log = clone(make(3).log), i = log.findIndex((e) => e.kind === 'checkpoint');
  const a = clone(log); a[i].body.sig[0] = a[i].body.sig[0].replace(/^./, (c) => (c === '0' ? '1' : '0')); a[i].hash = entryHash(a[i]);
  assert.equal(verifyLog(smart(a)).code, 'signature');
  const b = clone(log); b[i].body.upto = 0; b[i].hash = entryHash(b[i]);
  assert.equal(verifyLog(smart(b, false)).code, 'upto');
  const c = clone(log); c[i].body.keyId = keyId(SEED, 7); c[i].hash = entryHash(c[i]);
  assert.equal(verifyLog(smart(c)).code, 'key');
});

test('a second genesis, or none first, is caught', () => {
  const log = clone(make(2).log);
  const a = clone(log); a[2].kind = 'genesis'; a[2].hash = entryHash(a[2]);
  assert.equal(verifyLog(smart(a)).code, 'genesis');
  const b = clone(log); b[0].kind = 'decision'; b[0].hash = entryHash(b[0]);
  assert.equal(verifyLog(smart(b)).code, 'genesis');
});

test('a record that ends short of its last signed checkpoint is unsealed; one cut back to an earlier checkpoint needs the anchor', () => {
  const r = make(4), log = r.log, cps = log.map((e, i) => (e.kind === 'checkpoint' ? i : -1)).filter((i) => i >= 0);
  const cutMid = log.slice(0, cps[0] + 2);
  const u = verifyLog(cutMid); assert.equal(u.verdict, 'unsealed'); assert.equal(u.ok, false); assert.equal(u.code, 'tail'); assert.equal(u.at, cps[0] + 1);
  const cutAtCp = log.slice(0, cps[0] + 1);
  assert.equal(verifyLog(cutAtCp).verdict, 'untampered');                       // a valid, shorter record: the chain cannot know
  assert.equal(verifyLog(cutAtCp, r.anchor()).code, 'anchor');                  // the anchor can
  const wrongCount = verifyLog(log, { count: log.length - 1 }), wrongHead = verifyLog(log, { head: ZERO });
  assert.equal(wrongCount.code, 'anchor'); assert.equal(wrongCount.at, log.length - 1);
  assert.equal(wrongHead.code, 'anchor'); assert.equal(wrongHead.at, log.length - 1);
  assert.equal(verifyLog(log, { count: log.length, head: log.at(-1).hash }).ok, true);
});

test('a whole record forged under another key verifies alone, and is caught by the anchor', () => {
  const real = make(2), forged = (() => { const r = recorder({ id: 'INC-1', seed: 'attacker-seed', every: 4 }); r.decision(dec('D1', { decision: { action: 'APPROVE', cites: [], why: 'x' } })); r.close('T10'); return r; })();
  assert.equal(verifyLog(forged.log).verdict, 'untampered');
  const v = verifyLog(forged.log, real.anchor()); assert.equal(v.verdict, 'tampered'); assert.equal(v.code, 'anchor'); assert.equal(v.at, 0);
});

test('verifyLog is total: garbage is malformed or tampered, never a throw', () => {
  for (const g of [null, undefined, 5, 'x', {}, [], [null], [{}], [{ seq: 0 }]]) { const v = verifyLog(g); assert.equal(v.ok, false); assert.ok(['malformed', 'tampered'].includes(v.verdict)); }
  const log = make(1).log;
  assert.equal(verifyLog(log, null).verdict, 'untampered'); assert.equal(verifyLog(log, 'x').verdict, 'untampered');
  const bad = clone(log); bad[1].body = null; assert.equal(verifyLog(bad).code, 'shape');
  const arr = clone(log); arr[1].body = []; assert.equal(verifyLog(arr).code, 'shape');
  const kind = clone(log); kind[1].kind = 'other'; assert.equal(verifyLog(kind).code, 'shape');
});

test('a complete recorder passes the completeness check; every decision names what it carries', () => {
  const c = completeness(make(3).log);
  assert.deepEqual(c, { ok: true, decisions: 3, incomplete: [] });
  assert.equal(FIELDS.length, 8);
});

test('a recorder that drops a field is caught, naming the field, for each of the 8', () => {
  for (const f of FIELDS) {
    const r = recorder({ id: 'X', seed: SEED });
    const d = dec('D1'); if (f !== 'outcome') delete d[f];
    r.decision(d); if (f !== 'outcome') r.outcome('D1', { result: 'held' }, 'T2');
    r.close('T3');
    const c = completeness(r.log);
    assert.equal(c.ok, false, f); assert.deepEqual(c.incomplete.map((x) => x.missing), [[f]], f); assert.equal(c.incomplete[0].id, 'D1');
  }
});

test('a field recorded badly counts as dropped: null, wrong type, an item with no id, a model with no version', () => {
  const cases = {
    knew: [{ knew: null }, { knew: {} }, { knew: 'x' }, { knew: [1] }],
    memories: [{ memories: null }, { memories: [{ text: 'no id' }] }, { memories: [{ id: '' }] }, { memories: {} }],
    instructions: [{ instructions: 'x' }, { instructions: [null] }],
    model: [{ model: null }, { model: { alias: 'a', version: 'v' } }, { model: { alias: 'a', settings: {} } }, { model: { version: 'v', settings: {} } }, { model: { alias: '', version: 'v', settings: {} } }],
    tools: [{ tools: [{ args: {} }] }], permissions: [{ permissions: [{ text: 'x' }] }],
    decision: [{ decision: null }, { decision: { cites: [], why: 'w' } }, { decision: { action: 'A', why: 'w' } }, { decision: { action: 'A', cites: [] } }, { decision: { action: 'A', cites: [], why: '' } }, { decision: { action: '', cites: [], why: 'w' } }],
  };
  for (const [f, list] of Object.entries(cases)) for (const over of list) {
    const r = recorder({ id: 'X', seed: SEED }); r.decision(dec('D1', over)); r.outcome('D1', { result: 'held' }, 'T2'); r.close('T3');
    assert.deepEqual(completeness(r.log).incomplete.map((x) => x.missing), [[f]], `${f} ${JSON.stringify(over)}`);
  }
});

test('empty lists are facts, not drops; an outcome with no result, or for another decision, is a drop', () => {
  const r = recorder({ id: 'X', seed: SEED }); r.decision(dec('D1', { memories: [], tools: [] })); r.outcome('D1', { result: 'held' }, 'T2'); r.close('T3');
  assert.equal(completeness(r.log).ok, true);
  const r2 = recorder({ id: 'X', seed: SEED }); r2.decision(dec('D1')); r2.outcome('D1', {}, 'T2'); r2.close('T3');
  assert.deepEqual(completeness(r2.log).incomplete[0].missing, ['outcome']);
  const r3 = recorder({ id: 'X', seed: SEED }); r3.decision(dec('D1')); r3.outcome('D2', { result: 'held' }, 'T2'); r3.close('T3');
  assert.deepEqual(completeness(r3.log).incomplete[0].missing, ['outcome']);
  const r4 = recorder({ id: 'X', seed: SEED }); r4.decision(dec('D1')); r4.outcome('D1', 'held', 'T2'); r4.close('T3');
  assert.deepEqual(completeness(r4.log).incomplete[0].missing, ['outcome']);
});

test('completeness is total, and reports each incomplete decision with its place in the record', () => {
  for (const g of [null, undefined, 5, {}, [null, 3, 'x'], [{ kind: 'decision' }]]) { const c = completeness(g); assert.equal(typeof c.ok, 'boolean'); assert.ok(Array.isArray(c.incomplete)); }
  assert.equal(completeness([{ kind: 'decision', body: null }]).decisions, 0);
  const r = recorder({ id: 'X', seed: SEED, every: 50 }); r.decision(dec('D1')); const d2 = dec('D2'); delete d2.tools; r.decision(d2); r.outcome('D1', { result: 'ok' }, 'T2'); r.outcome('D2', { result: 'ok' }, 'T2'); r.close('T3');
  const c = completeness(r.log); assert.equal(c.decisions, 2); assert.deepEqual(c.incomplete, [{ id: 'D2', seq: 2, missing: ['tools'] }]);
});

test('the smallest record, a genesis entry and a closing checkpoint, verifies; one entry alone does not', () => {
  const r = recorder({ id: 'EMPTY', seed: SEED }); r.close('T1');
  assert.equal(r.log.length, 2); assert.equal(verifyLog(r.log).verdict, 'untampered'); assert.equal(verifyLog(r.log.slice(0, 1)).verdict, 'malformed');
  assert.deepEqual(completeness(r.log), { ok: true, decisions: 0, incomplete: [] });
});

test('only an outcome ENTRY counts as what happened afterwards, and a broken entry cannot throw', () => {
  const r = recorder({ id: 'X', seed: SEED }); r.decision({ ...dec('D1'), id: undefined, outcome: { result: 'inline claims do not count' } }); r.close('T3');
  assert.deepEqual(completeness(r.log).incomplete.map((x) => x.missing), [['outcome']]);
  const c = completeness([{ kind: 'outcome', body: null }, { kind: 'outcome', body: 7 }, { kind: 'decision', seq: 5, body: { id: 'D1' } }]);
  assert.equal(c.decisions, 1); assert.deepEqual(c.incomplete[0].missing, FIELDS);
});

test('with signatures left out, only the hash chain is checked: a naive edit is caught, a relinked one is not, and it is never called untampered', () => {
  const log = clone(make(3).log); log[1].body.decision.action = 'APPROVE';
  assert.equal(verifyLog(log, {}, { signed: false }).code, 'hash');
  const fixed = smart(log), v = verifyLog(fixed, {}, { signed: false });
  assert.equal(v.ok, true); assert.equal(v.verdict, 'chain-intact'); assert.equal(v.entries, fixed.length); assert.equal(v.head, fixed.at(-1).hash);
  assert.equal(verifyLog(fixed).code, 'signature');
  const real = make(3).log; assert.equal(verifyLog(real, {}, { signed: false }).verdict, 'chain-intact');
  assert.equal(verifyLog(real.slice(0, 3), {}, { signed: false }).verdict, 'chain-intact');
  assert.equal(verifyLog(real, {}, null).verdict, 'untampered'); assert.equal(verifyLog(real, {}, 'x').verdict, 'untampered'); assert.equal(verifyLog(real, {}, { signed: true }).verdict, 'untampered');
});
