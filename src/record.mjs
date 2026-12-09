// record.mjs — the recorder and the checks on what it wrote. The flight data recorder for an autonomous agent.
//
// A record is a list of entries, each hashed and chained to the one before:
//   entry   = { seq, prev, kind, body, hash }           hash = sha(canon({ seq, prev, kind, body }))
//   kinds   = genesis (first, once) · decision · outcome (what happened afterwards, naming its decision) · checkpoint
// A checkpoint is SIGNED (a hash-based one-time signature, wots.mjs) over the entry before it, so over everything before.
// Every checkpoint names the id of the NEXT key, so the keys form a chain that starts at the genesis key: whoever holds
// the genesis key id (the anchor, kept somewhere the operator cannot reach) can check the whole record.
//
//   recorder({ id, seed, every, at })   → { log, decision(d), outcome(id, o, at), close(at), anchor() }
//   verifyLog(log, anchor, { signed })  → { ok, verdict: 'untampered' | 'tampered' | 'unsealed' | 'malformed', code, at, why, ... }
//                                         signed: false checks only the hash chain (verdict 'chain-intact'): what a log with no
//                                         signatures could show, kept so the difference the signatures make can be measured
//   completeness(log)                   → { ok, decisions, incomplete: [{ id, seq, missing: [field] }] }
//   FIELDS                              the 8 things every decision must carry
// What this does not show: that what an agent WROTE about itself is true (a recorder that lies is a recorder that lies);
// it shows the record was not changed after it was written, and says which of the 8 fields were never written.
import { sha, canon } from './hash.mjs';
import { keyId, sign, verify } from './wots.mjs';

export const FIELDS = Object.freeze(['knew', 'memories', 'instructions', 'model', 'tools', 'permissions', 'decision', 'outcome']);
export const ZERO = '0'.repeat(64);
export const SCHEME = 'wots-sha256-w16';
const KINDS = ['genesis', 'decision', 'outcome', 'checkpoint'];

export const entryHash = (e) => sha(canon({ seq: e.seq, prev: e.prev, kind: e.kind, body: e.body }));
// what a checkpoint's signature covers: the entry as it is, without the signature itself
export const signedMessage = (e) => sha(canon({ seq: e.seq, prev: e.prev, kind: e.kind, body: { ...e.body, sig: undefined } }));

export function recorder({ id, seed, every = 4, at = 'T0' }) {
  const log = [], ids = [keyId(seed, 0)];
  let k = 0, since = 0;
  const idOf = (n) => { while (ids.length <= n) ids.push(keyId(seed, ids.length)); return ids[n]; };
  const push = (kind, body) => {
    const e = { seq: log.length, prev: log.length === 0 ? ZERO : log[log.length - 1].hash, kind, body };
    e.hash = entryHash(e); log.push(e); return e;
  };
  push('genesis', { v: 'ai-black-box/1', incident: id, scheme: SCHEME, keyId: ids[0], at });
  const checkpoint = (when) => {
    const e = { seq: log.length, prev: log[log.length - 1].hash, kind: 'checkpoint', body: { upto: log.length - 1, keyId: idOf(k), nextKeyId: idOf(k + 1), scheme: SCHEME, at: when } };
    e.body.sig = sign(seed, k, signedMessage(e)); e.hash = entryHash(e); log.push(e); k += 1; since = 0; return e;
  };
  const note = (kind, body) => { const e = push(kind, body); since += 1; if (since >= every) checkpoint(body.at); return e; };
  return {
    log,
    decision: (d) => note('decision', d),
    outcome: (decisionId, outcome, when) => note('outcome', { decisionId, outcome, at: when }),
    close: (when) => (log[log.length - 1].kind === 'checkpoint' ? log[log.length - 1] : checkpoint(when)),
    anchor: () => ({ genesisKeyId: ids[0], head: log[log.length - 1].hash, count: log.length }),
  };
}

const obj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const text = (x) => typeof x === 'string' && x.length > 0;

export function verifyLog(log, anchor = {}, opts = {}) {
  const note = (verdict, code, at, why) => ({ ok: false, verdict, code, at, why });
  const bad = (code, at, why) => note('tampered', code, at, why);
  if (!Array.isArray(log) || log.length < 2) return note('malformed', 'shape', 0, 'a record has at least a genesis entry and a checkpoint');
  const a = obj(anchor) ? anchor : {}, signed = obj(opts) ? opts.signed !== false : true;
  let prev = ZERO, expect, sealed = -1, checkpoints = 0;
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (!obj(e) || e.seq !== i || !KINDS.includes(e.kind) || !obj(e.body)) return bad('shape', i, 'an entry is not whole, or is out of its place');
    if (e.prev !== prev) return bad('chain', i, 'the entry does not follow the one before it');
    if (e.hash !== entryHash(e)) return bad('hash', i, 'the entry is not what its hash says');
    if ((e.kind === 'genesis') !== (i === 0)) return bad('genesis', i, 'the genesis entry is first, and only first');
    if (i === 0) {
      expect = e.body.keyId;
      if (a.genesisKeyId !== undefined && a.genesisKeyId !== expect) return bad('anchor', i, 'the record starts from a different key than the anchor holds');
    }
    if (e.kind === 'checkpoint' && signed) {
      if (e.body.keyId !== expect) return bad('key', i, 'the checkpoint is not signed by the key the one before named');
      if (e.body.upto !== i - 1) return bad('upto', i, 'the checkpoint does not cover everything before it');
      if (!verify(e.body.keyId, signedMessage(e), e.body.sig)) return bad('signature', i, 'the checkpoint signature does not check');
      expect = e.body.nextKeyId; sealed = i; checkpoints += 1;
    }
    prev = e.hash;
  }
  if (a.count !== undefined && a.count !== log.length) return bad('anchor', log.length - 1, 'the record has a different length than the anchor holds');
  if (a.head !== undefined && a.head !== prev) return bad('anchor', log.length - 1, 'the record ends somewhere other than the anchor holds');
  if (!signed) return { ok: true, verdict: 'chain-intact', entries: log.length, head: prev };
  if (sealed !== log.length - 1) return note('unsealed', 'tail', sealed + 1, 'the chain holds, but entries after the last signed checkpoint are not covered');
  return { ok: true, verdict: 'untampered', entries: log.length, checkpoints, head: prev, genesisKeyId: log[0].body.keyId };
}

// the 8 fields, and what each must hold to count as written (an empty list is a fact; a missing or null field is not)
const items = (v, key) => Array.isArray(v) && v.every((x) => obj(x) && text(x[key]));
const written = {
  knew: (b) => obj(b.knew) && Object.keys(b.knew).length > 0,
  memories: (b) => items(b.memories, 'id'),
  instructions: (b) => items(b.instructions, 'id'),
  model: (b) => obj(b.model) && text(b.model.alias) && text(b.model.version) && obj(b.model.settings),
  tools: (b) => items(b.tools, 'name'),
  permissions: (b) => items(b.permissions, 'id'),
  decision: (b) => obj(b.decision) && text(b.decision.action) && Array.isArray(b.decision.cites) && text(b.decision.why),
};

export function completeness(log) {
  const entries = Array.isArray(log) ? log.filter(obj) : [];
  const after = new Map(entries.filter((e) => e.kind === 'outcome' && obj(e.body)).map((e) => [e.body.decisionId, e.body.outcome]));
  const decisions = entries.filter((e) => e.kind === 'decision' && obj(e.body));
  const incomplete = decisions.map((e) => {
    const out = after.get(e.body.id);
    const missing = FIELDS.filter((f) => (f === 'outcome' ? !(obj(out) && text(out.result)) : !written[f](e.body)));
    return { id: e.body.id, seq: e.seq, missing };
  }).filter((x) => x.missing.length > 0);
  return { ok: incomplete.length === 0, decisions: decisions.length, incomplete };
}

export default { FIELDS, recorder, verifyLog, completeness, entryHash, signedMessage };
