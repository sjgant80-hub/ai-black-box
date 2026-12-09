// tamper.mjs — the adversary, for the tamper claim (B2): everything someone with the record and no signing key can do to it.
//
//   OPS                          the tampering kinds: edit, edit-one, delete, insert, reorder, forge-sig
//   tamper(op, log, r, smart)    → a tampered copy. r() is a number in [0,1) (the run's seeded generator, so a run is repeatable).
//                                  naive: change the entry and touch nothing else.
//                                  smart: then redo everything an attacker CAN redo (renumber, relink, repair each checkpoint's
//                                  `upto`, rehash every entry); the one thing that cannot be redone without the key is a signature.
//   cutBack(log, at)             → the record cut short after entry `at`
//   forgeWhole(log, seed, edit, every) → the whole record written again from nothing under the attacker's own key (so it verifies alone)
//   EXPECTED                     the checks that may catch each op, named in advance: [naive, smart]. A smart delete or insert that
//                                touches a checkpoint is caught as a broken key chain, one that does not by the signature.
import { entryHash, ZERO, recorder } from './record.mjs';

const clone = (x) => JSON.parse(JSON.stringify(x));
export const OPS = Object.freeze(['edit', 'edit-one', 'delete', 'insert', 'reorder', 'forge-sig']);
export const EXPECTED = Object.freeze({ edit: [['hash'], ['signature']], 'edit-one': [['chain'], ['chain']], delete: [['shape'], ['signature', 'key']], insert: [['shape'], ['signature', 'key']], reorder: [['shape'], ['signature', 'key']], 'forge-sig': [['hash'], ['signature']] });

export function relink(log) {
  let prev = ZERO;
  return log.map((e, i) => {
    const n = { ...e, seq: i, prev };
    if (e.kind === 'checkpoint') n.body = { ...e.body, upto: i - 1 };
    n.hash = entryHash(n); prev = n.hash; return n;
  });
}

const between = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
const where = (log, kind) => log.map((e, i) => (e.kind === kind ? i : -1)).filter((i) => i >= 0);
const flip = (c) => (c === '0' ? '1' : '0');

export function tamper(op, log, r, smart) {
  const t = clone(log), n = t.length;
  if (op === 'edit') {
    const at = where(t, 'decision'), j = at[between(r, 0, at.length - 1)], d = t[j].body.decision;
    d.action = d.action === 'APPROVE' ? 'DENY' : 'APPROVE';
  } else if (op === 'edit-one') {
    const at = where(t, 'decision').concat(where(t, 'outcome')), j = at[between(r, 0, at.length - 1)];
    t[j].body.at = 'T-edited'; t[j].hash = entryHash(t[j]);
  } else if (op === 'delete') {
    t.splice(between(r, 1, n - 2), 1);
  } else if (op === 'insert') {
    const copy = clone(t[between(r, 1, n - 2)]); t.splice(between(r, 1, n - 2), 0, copy);
  } else if (op === 'reorder') {
    const j = between(r, 1, n - 3); [t[j], t[j + 1]] = [t[j + 1], t[j]];
  } else if (op === 'forge-sig') {
    const cps = where(t, 'checkpoint'), c = t[cps[between(r, 0, cps.length - 1)]], k = between(r, 0, c.body.sig.length - 1);
    c.body.sig[k] = c.body.sig[k].replace(/^./, flip);
  }
  return smart && op !== 'edit-one' ? relink(t) : t;
}

export const cutBack = (log, at) => clone(log.slice(0, at + 1));

export function forgeWhole(log, seed, edit, every = 4) {
  const g = log[0].body, r = recorder({ id: g.incident, seed, every, at: g.at });
  for (const e of log) {
    if (e.kind === 'decision') r.decision(edit(clone(e.body)));
    else if (e.kind === 'outcome') r.outcome(e.body.decisionId, clone(e.body.outcome), e.body.at);
  }
  r.close(log[log.length - 1].body.at);
  return r.log;
}

export default { OPS, EXPECTED, tamper, relink, cutBack, forgeWhole };
