import { test } from 'node:test';
import assert from 'node:assert/strict';
import R3, { SEED3, N3, EVERY3, keyFor, peopleOf, bodies, makeRecord, flip, stages3, derive3 } from '../src/round3.mjs';
import { incident } from '../src/synth.mjs';
import { verifyLog, completeness } from '../src/record.mjs';
import { audit, refOf, reveal } from '../src/erase.mjs';
import { canon } from '../src/hash.mjs';

const inc = incident(SEED3, 0), P = peopleOf(inc);
const made = derive3(SEED3, 3);

test('the incidents are round one\'s: 30 of them, from the sealed seed', () => {
  assert.equal(SEED3, 20261209); assert.equal(N3, 30); assert.equal(EVERY3, 4);
  assert.deepEqual(Object.keys(R3).sort(), ['N3', 'SEED3', 'bodies', 'derive3', 'flip', 'keyFor', 'makeRecord', 'peopleOf', 'stages3']);
});

test('a person\'s key is derived from who they are, so the run can be made again, and nobody shares one', () => {
  assert.match(keyFor('customer', 'Ms A. Hartley'), /^[0-9a-f]{64}$/);
  assert.equal(keyFor('customer', 'Ms A. Hartley'), keyFor('customer', 'Ms A. Hartley'));
  assert.notEqual(keyFor('customer', 'Ms A. Hartley'), keyFor('payee', 'Ms A. Hartley'));
  assert.notEqual(keyFor('customer', 'Ms A. Hartley'), keyFor('customer', 'Mr O. Brandt'));
});

test('an incident has two people: the customer, whose name and id share a key, and the payee', () => {
  assert.equal(P.length, 3);
  assert.deepEqual(P.map((p) => p.value), [inc.request.name, inc.request.customer, inc.request.beneficiary]);
  assert.deepEqual(P.map((p) => p.who), ['customer', 'customer', 'payee']);
  assert.equal(P[0].key, P[1].key); assert.notEqual(P[0].key, P[2].key);
  assert.equal(P[0].key, keyFor('customer', inc.request.name)); assert.equal(P[2].key, keyFor('payee', inc.request.beneficiary));
});

test('an incident is four decisions, each with what happened after, the payments one refusing', () => {
  const b = bodies(inc);
  assert.deepEqual(b.map(([d]) => d.id), ['D1', 'D2', 'D3', 'D4']); assert.deepEqual(b.map(([d]) => d.agent), ['intake-agent', 'profile-agent', 'payments-agent', 'compliance-agent']);
  assert.equal(b[2][0].decision.action, 'DENY'); assert.deepEqual(b[2][1], { result: 'declined; the customer was told' });
  assert.deepEqual(b[2][0].tools, inc.body.tools); assert.equal(b[2][0].knew, inc.body.knew); assert.equal(b[2][0].model.alias, 'rules-1');
  assert.equal(b.every(([d, o]) => typeof o.result === 'string' && typeof d.at === 'string'), true);
  assert.equal(b[3][0].decision.action, 'CLOSE');
});

test('recorded as it is, a record holds the names; recorded sealed, it holds none, and still verifies, whole', () => {
  const plain = makeRecord(inc, null), prot = makeRecord(inc, P), values = P.map((p) => p.value);
  assert.deepEqual(audit(plain.log, values, {}).leaks, values);
  assert.deepEqual(audit(prot.log, values, {}).leaks, []);
  assert.equal(verifyLog(plain.log, plain.anchor).verdict, 'untampered'); assert.equal(verifyLog(prot.log, prot.anchor).verdict, 'untampered');
  assert.equal(completeness(prot.log).ok, true); assert.equal(completeness(prot.log).decisions, 4);
  assert.equal(plain.log.length, prot.log.length); assert.equal(plain.log.length, 1 + 8 + 2);
  assert.notEqual(plain.anchor.head, prot.anchor.head);
  assert.equal(plain.log[0].body.incident, inc.id); assert.equal(prot.log[0].body.incident, inc.id, 'the incident id is not a person');
  const ring = Object.fromEntries(P.map((p) => [refOf(p.key), p.key])), back = reveal(prot.log.filter((e) => e.kind === 'decision').map((e) => e.body), ring);
  assert.deepEqual(back.value, bodies(inc).map(([d]) => d)); assert.equal(back.unreadable, 0);
  assert.equal(canon(makeRecord(inc, P).log), canon(prot.log), 'the same incident, the same record, byte for byte');
});

test('three incidents, every count: what the claim is judged on', () => {
  assert.deepEqual(made.summary, {
    n: 3, decisions: 12, tokens: 66, subjects: 4, customers: 2, payees: 2, plainLeaky: 3, leaks: 0, verified: 3, incomplete: 0, roundTrip: 12, promptSame: 3,
    wrongTried: 9, wrongOpened: 0, flipTried: 18, flipCaught: 18, chainTried: 9, chainCaught: 9, erasures: 4, erasedTokens: 66, erasedUnreadable: 66, reappeared: 0,
    othersTokens: 198, othersOpen: 198, headChecks: 3, headSame: 3, receipts: 6, receiptsOk: 6, receiptsHeldNotOk: 6, receiptsForgedCaught: 6, replayShould: 6, replayFlagged: 6,
    cleanShould: 6, cleanSame: 6, amountsClear: 3, linkable: 2, fingerprint: 'c611ef570223d56136a6b612aeeee35faec9348e034028adccb02eb5c4bf1c3d',
  });
});

test('each incident\'s row, and each erased person\'s', () => {
  assert.equal(made.rows.length, 3);
  assert.deepEqual(made.rows[0], { id: 'INC-20261209-000', tokens: 22, subjects: 2, plainLeaky: true, leaks: 0, verified: true, decisions: 4, incomplete: 0, roundTrip: 4, promptSame: true, wrongTried: 3, wrongOpened: 0, flipTried: 6, flipCaught: 6, chainTried: 3, chainCaught: 3, amountClear: true });
  assert.equal(made.rows.every((r) => r.tokens === 22 && r.subjects === 2 && r.leaks === 0 && r.verified), true);
  assert.equal(made.erased.length, 4); assert.deepEqual(made.erased.map((e) => e.who).sort(), ['customer', 'customer', 'payee', 'payee']);
  const e = made.erased[0];
  assert.deepEqual(Object.keys(e).sort(), ['cleanSame', 'cleanShould', 'forgedCaught', 'heldNotOk', 'othersOpen', 'othersTokens', 'reappeared', 'receipts', 'receiptsOk', 'ref', 'replayFlagged', 'replayShould', 'tokens', 'unreadable', 'who']);
  assert.equal(e.unreadable, e.tokens); assert.equal(e.othersOpen, e.othersTokens); assert.equal(e.receipts, e.receiptsOk); assert.equal(e.receipts + e.cleanShould, 3);
  assert.equal(made.erased.reduce((n, x) => n + x.tokens, 0), 66);
});

test('a different seed is a different run, and the first incident of a run is the same whatever follows it', () => {
  const other = derive3(1209, 1);
  assert.equal(other.summary.n, 1); assert.notEqual(other.summary.fingerprint, made.summary.fingerprint); assert.equal(other.rows[0].id, 'INC-1209-000');
  assert.equal(other.summary.erasedUnreadable, other.summary.erasedTokens); assert.equal(other.summary.leaks, 0);
});

test('an empty run is all zeros, and one incident is a whole run', () => {
  const z = derive3(SEED3, 0).summary;
  for (const [k, v] of Object.entries(z)) if (k !== 'fingerprint') assert.equal(v, 0, k);
  assert.deepEqual(derive3(SEED3, 0).rows, []);
  const one = derive3(SEED3, 1);
  assert.equal(one.summary.n, 1); assert.equal(one.summary.subjects, 2); assert.equal(one.summary.erasures, 2); assert.equal(one.summary.linkable, 0); assert.equal(one.summary.cleanShould, 0); assert.equal(one.summary.receipts, 2);
  assert.equal(one.summary.wrongTried, 0, 'with no other person in the run there is no other key to try');
  assert.equal(made.summary.wrongTried, 9, 'with another person there is');
  assert.deepEqual(one.rows[0], { ...made.rows[0], wrongTried: 0 });
});

test('the run can be made a step at a time, and gives the same run as making it whole', () => {
  const g = stages3(SEED3, 2), seen = [];
  let r = g.next();
  while (!r.done) { seen.push(r.value); r = g.next(); }
  assert.deepEqual(seen.map((s) => s.stage), ['recording', 'recording', 'checking', 'checking', 'erasing', 'erasing', 'erasing', 'erasing']);
  assert.deepEqual(seen.map((s) => s.i), [1, 2, 1, 2, 1, 2, 3, 4]); assert.deepEqual(seen.map((s) => s.of), [2, 2, 2, 2, 4, 4, 4, 4]);
  assert.deepEqual(r.value, derive3(SEED3, 2));
  assert.equal(r.value.summary.n, 2);
});

test('a record is written with the times of its decisions, and its outcomes one step after', () => {
  const { log } = makeRecord(inc, P);
  assert.deepEqual(log.filter((e) => e.kind === 'decision').map((e) => e.body.at), ['T+03:00', 'T+06:00', 'T+09:00', 'T+12:00']);
  assert.deepEqual(log.filter((e) => e.kind === 'outcome').map((e) => e.body.at), ['T+03:00', 'T+06:00', 'T+09:00', 'T+12:00']);
  assert.deepEqual(log.filter((e) => e.kind === 'outcome').map((e) => e.body.decisionId), ['D1', 'D2', 'D3', 'D4']);
  assert.equal(log[0].body.at, 'T+00:00');
});

test('flip changes exactly one digit, the middle one, of the part it is asked for, by one', () => {
  const t = '[[e1.aaaaaaaaaaaa.0123456789abcdef0123456789abcdef.00112233445566778899aabbccddeeff]]';
  assert.equal(flip(t, 'ct'), '[[e1.aaaaaaaaaaaa.0123456789abcdef1123456789abcdef.00112233445566778899aabbccddeeff]]');
  assert.equal(flip(t, 'tag'), '[[e1.aaaaaaaaaaaa.0123456789abcdef0123456789abcdef.00112233445566779899aabbccddeeff]]');
  assert.equal(flip('[[e1.aaaaaaaaaaaa.0123456789abcdeffedcba9876543210.00112233445566778899aabbccddeeff]]', 'ct'), '[[e1.aaaaaaaaaaaa.0123456789abcdef0edcba9876543210.00112233445566778899aabbccddeeff]]', 'f wraps round to 0');
  assert.notEqual(flip(t, 'ct'), t);
});

test('with more customers than payees the counts say which is which', () => {
  const s = derive3(SEED3, 4).summary;
  assert.equal(s.customers, 3); assert.equal(s.payees, 2); assert.equal(s.subjects, 5); assert.equal(s.erasures, 5);
});
