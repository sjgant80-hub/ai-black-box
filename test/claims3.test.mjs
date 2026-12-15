import { test } from 'node:test';
import assert from 'node:assert/strict';
import C3, { CLAIM3, BARS3, verdicts3 } from '../src/claims3.mjs';

const good = () => ({ summary: { n: 30, decisions: 120, tokens: 660, subjects: 21, customers: 12, payees: 9, plainLeaky: 30, leaks: 0, verified: 30, incomplete: 0, roundTrip: 120, promptSame: 30,
  wrongTried: 90, wrongOpened: 0, flipTried: 180, flipCaught: 180, chainTried: 90, chainCaught: 90, erasures: 21, erasedTokens: 660, erasedUnreadable: 660, reappeared: 0,
  othersTokens: 13200, othersOpen: 13200, headChecks: 30, headSame: 30, receipts: 60, receiptsOk: 60, receiptsHeldNotOk: 60, receiptsForgedCaught: 60, replayShould: 60, replayFlagged: 60,
  cleanShould: 570, cleanSame: 570, amountsClear: 30, linkable: 16 } });
const pass = (run) => verdicts3(run)[0].pass;
const with_ = (k, v) => { const r = good(); r.summary[k] = v; return r; };

test('the claim is B7, with a bar in words and one bar in numbers', () => {
  assert.equal(CLAIM3.id, 'B7'); assert.equal(CLAIM3.name, 'Erasure'); assert.ok(CLAIM3.bar.length > 500); assert.equal(typeof CLAIM3.test, 'function');
  assert.deepEqual(BARS3, { incidents: 30 }); assert.equal(Object.isFrozen(BARS3), true);
  assert.match(CLAIM3.bar, /No count may be off by one/); assert.match(CLAIM3.bar, /Reported, not conditions/);
  assert.deepEqual(Object.keys(C3).sort(), ['BARS3', 'CLAIM3', 'verdicts3']);
});

test('a good run passes and the verdict says its numbers', () => {
  const [v] = verdicts3(good());
  assert.equal(v.id, 'B7'); assert.equal(v.name, 'Erasure'); assert.equal(v.pass, true); assert.equal(v.bar, CLAIM3.bar);
  assert.equal(v.result, "30 incidents, 120 decisions, 660 sealed texts for 21 people (12 customers, 9 payees); unsealed, 30 of 30 records held a personal text in the clear, sealed, 0 did; 30 of 30 sealed records verify, 0 decisions short of 8 fields; 120 of 120 decisions open back exactly, 30 of 30 prompts rebuild the same; another person's key opened 0 of 90, a token with one digit changed opened 0 of 180, a record holding one verified 0 of 90; 21 people erased in turn: 660 of 660 of their tokens unreadable, their text came back 0 times, 13200 of 13200 other tokens still open, record unchanged in 30 of 30; receipts 60 of 60 check, 60 of 60 refuse while the key is held, 60 of 60 changed ones refused; 60 of 60 erased decisions reported as not replayable whole, 570 of 570 untouched ones rebuild the same prompt; left in the clear: the amount, in 30 of 30 records; 16 of 21 people are written the same way wherever they appear");
});

test('every count must be exactly what it should be: off by one either way fails', () => {
  assert.equal(pass(good()), true);
  const exact = [['plainLeaky', 'n'], ['verified', 'n'], ['roundTrip', 'decisions'], ['promptSame', 'n'], ['flipCaught', 'flipTried'], ['chainCaught', 'chainTried'], ['erasedUnreadable', 'erasedTokens'],
    ['othersOpen', 'othersTokens'], ['headSame', 'headChecks'], ['receiptsOk', 'receipts'], ['receiptsHeldNotOk', 'receipts'], ['receiptsForgedCaught', 'receipts'], ['replayFlagged', 'replayShould'], ['cleanSame', 'cleanShould']];
  for (const [k] of exact) { const s = good().summary; for (const d of [-1, 1]) { assert.equal(pass(with_(k, s[k] + d)), false, `${k} ${d}`); } }
  for (const k of ['leaks', 'incomplete', 'wrongOpened', 'reappeared']) assert.equal(pass(with_(k, 1)), false, k);
});

test('there must be something to rule on: no zero-count run passes', () => {
  assert.equal(pass(with_('n', 29)), false); assert.equal(pass({ summary: { ...good().summary, n: 30 } }), true);
  const empty = (keys) => { const r = good(); for (const k of keys) r.summary[k] = 0; return r; };
  assert.equal(pass(empty(['wrongTried'])), false); assert.equal(pass(empty(['flipTried', 'flipCaught'])), false); assert.equal(pass(empty(['chainTried', 'chainCaught'])), false);
  assert.equal(pass(empty(['erasedTokens', 'erasedUnreadable'])), false); assert.equal(pass(empty(['othersTokens', 'othersOpen'])), false); assert.equal(pass(empty(['headChecks', 'headSame'])), false);
  assert.equal(pass(empty(['receipts', 'receiptsOk', 'receiptsHeldNotOk', 'receiptsForgedCaught'])), false); assert.equal(pass(empty(['replayShould', 'replayFlagged'])), false);
  assert.equal(pass(empty(['cleanShould', 'cleanSame'])), false); assert.equal(pass(empty(['decisions', 'roundTrip'])), false);
  assert.equal(pass(with_('plainLeaky', 29)), false, 'the control must show the unsealed record leaks in every incident');
});

test('what the sealing leaves in the clear, and who is linkable, are reported and never decide the verdict', () => {
  for (const v of [0, 5, 30, undefined, 'x']) { assert.equal(pass(with_('amountsClear', v)), true); assert.equal(pass(with_('linkable', v)), true); }
  assert.match(verdicts3(with_('amountsClear', 12))[0].result, /the amount, in 12 of 30 records/);
  assert.match(verdicts3(with_('linkable', 4))[0].result, /4 of 21 people are written the same way/);
});

test('a run that was not made is pending, never passed and never failed', () => {
  for (const r of [null, undefined, {}, { summary: null }, { summary: {} }, { summary: { n: 0 } }, { summary: { n: -3 } }, { summary: { n: '30' } }, { summary: { n: 1.5 } }, 'x', 7, []]) {
    const [v] = verdicts3(r); assert.equal(v.pass, null, JSON.stringify(r)); assert.equal(v.result, 'the erasure run has not been made'); assert.equal(v.id, 'B7');
  }
});

test('fuzz: garbage numbers never throw and never pass', () => {
  const junk = [undefined, null, -1, 1.5, NaN, Infinity, '8', [], {}, true];
  for (const key of Object.keys(good().summary)) for (const j of junk) { const r = with_(key, j); assert.doesNotThrow(() => verdicts3(r)); if (!['n', 'amountsClear', 'linkable', 'tokens', 'subjects', 'customers', 'payees', 'erasures'].includes(key)) assert.equal(pass(r), false, `${key} ${String(j)}`); }
  assert.equal(pass({ summary: { n: 30 } }), false);
  for (const k of ['amountsClear', 'linkable', 'customers', 'payees', 'subjects', 'tokens', 'erasures']) for (const j of junk) { assert.doesNotThrow(() => verdicts3(with_(k, j))); assert.equal(pass(with_(k, j)), true, `${k} only describes`); }
  const evil = { get summary() { throw new Error('no'); } };
  assert.equal(verdicts3(evil)[0].pass, null);
});
