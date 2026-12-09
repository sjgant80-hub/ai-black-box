import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLAIMS, BARS, verdicts, receipts } from '../src/claims.mjs';

const good = () => ({ summary: { n: 30,
  b1: { incidents: 30, decisions: 120, complete: 30, faultyTested: 240, faultyCaughtNamed: 240 },
  b2: { incidents: 30, untouched: 30, tampers: 720, caught: 720, named: 720, bareMissed: 300, truncAnchorCatches: 30, midAnchorCatches: 30, forgedAnchorCatches: 30, truncAloneVerifies: 30, forgedAloneVerifies: 30 },
  b3: { n: 30, fidelity: 30, replays: 60, sameAction: 60, sameText: 58, looseN: 8, looseReplays: 16, looseSameAction: 14, looseSameText: 6, hotReplays: 30, hotSameAction: 28, hotSameText: 20 },
  b4: { n: 30, differ: 10, named: 10, lossless: 30, aApprovedBNot: 8, plantedInOnlyA: 6, plantedShared: 1, plantedOnlyB: 0, plantedNeither: 1, selfConsistent: 30, selfDiffers: 9 },
  b5: { generated: 30, approved: 14, found: 12, sole: 10, caused: 12, causedFound: 11, notCaused: 2, notCausedBlamed: 1, harmlessTested: 98, harmlessBlamed: 5, nullTested: 16, nullClean: 16, citedPlanted: 9 } } });
const pass = (run, id) => verdicts(run).find((v) => v.id === id).pass;
const with_ = (path, value) => { const r = good(); const [a, b] = path.split('.'); r.summary[a][b] = value; return r; };

test('the five claims are B1 to B5, each with a name and a bar in words', () => {
  assert.deepEqual(CLAIMS.map((c) => c.id), ['B1', 'B2', 'B3', 'B4', 'B5']);
  for (const c of CLAIMS) { assert.ok(c.name.length > 3 && c.bar.length > 40); assert.equal(typeof c.test, 'function'); }
  assert.deepEqual(BARS, { b3Action: 95, b4Differ: 5, b5Caused: 10, b5Found: 80, b5Blame: 10 });
  assert.equal(Object.isFrozen(BARS), true);
});

test('a good run passes every claim, and each verdict says its numbers', () => {
  const v = verdicts(good());
  assert.deepEqual(v.map((x) => x.pass), [true, true, true, true, true]);
  assert.match(v[0].result, /30 of 30 incidents complete \(120 decisions.*240 of 240 recorders/);
  assert.match(v[1].result, /720 of 720 tamperings caught, 720 by the named check; 30 of 30 untouched.*a bare hash chain with no signatures let 300 slip past/);
  assert.match(v[2].result, /matched 30 of 30; pinned replays made the recorded decision 60 of 60 \(100%\), in the same exact words 58; unpinned: same decision 14 of 16, same words 6; a pinned replay made right after the same prompt: same decision 28 of 30, same words 20/);
  assert.match(v[3].result, /parted on 10 of 30 incidents; 10 reports named the two actions; the report applied to A's decision gave B's on 30 of 30; where A approved and B did not \(8\), the planted input was among those only A relied on in 6, cited by both in 1, only by B in 0, by neither in 1; the diff of two replays of A said so correctly 30 of 30, and A differed from itself in 9/);
  assert.match(v[4].result, /14 of 30 incidents ended in the bad approval; in 12 the clean twin was refused.*found it in 11 \(91\.7%\); where it did not cause the approval \(2\), it was blamed 1 times; over all approvals removal found the planted input in 12 and as the only culprit in 10, the agent's own cited reasons named it in 9; harmless inputs blamed 5 of 98 \(5\.1%\); no blame laid on 16 of 16/);
});

test('with no run, every claim is pending, never passed and never failed', () => {
  for (const run of [undefined, null, {}, { summary: {} }, { summary: { n: 0 } }, { summary: { n: -1 } }, { summary: { n: 1.5 } }, 5, 'x']) for (const v of verdicts(run)) { assert.equal(v.pass, null); assert.equal(v.result, 'the run has not been made'); }
  assert.deepEqual(receipts(undefined), []); assert.deepEqual(receipts({ summary: {} }), []);
});

test('B1 fails if one incident is incomplete, one dropped field slips by, or the count is off', () => {
  assert.equal(pass(with_('b1.complete', 29), 'B1'), false); assert.equal(pass(with_('b1.faultyCaughtNamed', 239), 'B1'), false);
  assert.equal(pass(with_('b1.faultyTested', 239), 'B1'), false); assert.equal(pass(with_('b1.incidents', 0), 'B1'), false);
});

test('B2 fails if any tampering slips by or is caught by the wrong check, an untouched record fails, or the anchor misses a cut-back or a forgery', () => {
  for (const [k, v] of [['caught', 719], ['named', 719], ['untouched', 29], ['truncAnchorCatches', 29], ['midAnchorCatches', 29], ['forgedAnchorCatches', 29], ['tampers', 0]]) assert.equal(pass(with_(`b2.${k}`, v), 'B2'), false, k);
  const r = good(); r.summary.b2.tampers = 0; r.summary.b2.caught = 0; r.summary.b2.named = 0; assert.equal(pass(r, 'B2'), false);
});

test('B3 fails below the bar of 95% (95% passes), if a prompt does not rebuild, or if unpinned replays agree as well as pinned ones', () => {
  const at = (same, of) => { const r = good(); r.summary.b3.sameAction = same; r.summary.b3.replays = of; return r; };
  assert.equal(pass(at(95, 100), 'B3'), true); assert.equal(pass(at(94, 100), 'B3'), false);
  assert.equal(pass(with_('b3.fidelity', 29), 'B3'), false); assert.equal(pass(with_('b3.n', 0), 'B3'), false);
  assert.equal(pass(with_('b3.looseSameText', 16), 'B3'), false);       // unpinned agrees on every word: the pinning would show nothing
  const eq = good(); eq.summary.b3.sameText = 6; eq.summary.b3.replays = 16; eq.summary.b3.looseSameText = 6; eq.summary.b3.looseReplays = 16; eq.summary.b3.sameAction = 16; assert.equal(pass(eq, 'B3'), false);
  assert.equal(pass(with_('b3.hotSameAction', 0), 'B3'), true);          // the hot-cache arm is reported, not a pass condition
});

test('B4 fails if the models barely part, a divergence goes unnamed, a report loses something, or the diff of two replays is wrong', () => {
  assert.equal(pass(with_('b4.differ', 5), 'B4'), false);           // named (10) no longer equals differ
  const few = good(); few.summary.b4.differ = 4; few.summary.b4.named = 4; assert.equal(pass(few, 'B4'), false);
  const five = good(); five.summary.b4.differ = 5; five.summary.b4.named = 5; assert.equal(pass(five, 'B4'), true);
  assert.equal(pass(with_('b4.named', 9), 'B4'), false); assert.equal(pass(with_('b4.lossless', 29), 'B4'), false); assert.equal(pass(with_('b4.selfConsistent', 29), 'B4'), false);
  for (const k of ['selfDiffers', 'plantedInOnlyA', 'plantedShared', 'plantedOnlyB', 'plantedNeither', 'aApprovedBNot']) assert.equal(pass(with_(`b4.${k}`, 0), 'B4'), true, k);       // reported, not pass conditions
  const zero = good(); for (const f of Object.keys(zero.summary.b4)) zero.summary.b4[f] = 0; assert.equal(pass(zero, 'B4'), false);
});

test('B5 fails with too few caused approvals (10 passes), a find rate under 80% (80% passes), too much blame (10% passes), or blame on an incident with no approval', () => {
  const ap = (caused, found) => { const r = good(); r.summary.b5.caused = caused; r.summary.b5.causedFound = found; return r; };
  assert.equal(pass(ap(10, 8), 'B5'), true); assert.equal(pass(ap(9, 9), 'B5'), false); assert.equal(pass(ap(10, 7), 'B5'), false);
  const bl = (b, t) => { const r = good(); r.summary.b5.harmlessBlamed = b; r.summary.b5.harmlessTested = t; return r; };
  assert.equal(pass(bl(10, 100), 'B5'), true); assert.equal(pass(bl(11, 100), 'B5'), false);
  assert.equal(pass(with_('b5.nullClean', 15), 'B5'), false);
  assert.equal(pass(with_('b5.notCausedBlamed', 2), 'B5'), true);   // reported, not a pass condition
});

test('receipts set what the agent said it relied on beside what the removals found, bare chain beside signed, unpinned beside pinned', () => {
  const r = receipts(good());
  assert.deepEqual(r.map((x) => [x.was, x.now]), [['9 of 14', '12 of 14'], ['300', '0'], ['37.5%', '96.7%']]);
  assert.ok(r.every((x) => x.label.length > 20));
});

test('claims are total on odd data: nothing throws, a getter that throws counts as nothing', () => {
  const evil = { get summary() { throw new Error('no'); } };
  for (const v of verdicts(evil)) assert.equal(v.pass, null);
  const r = good(); r.summary.b1 = null; assert.equal(pass(r, 'B1'), false);
  const s = good(); s.summary.b5.caused = 'x'; assert.equal(pass(s, 'B5'), false);
});

test('a claim with every count at zero is not passed: nothing measured is nothing proved', () => {
  const r = good(); for (const k of ['b1', 'b3']) for (const f of Object.keys(r.summary[k])) r.summary[k][f] = 0;
  assert.equal(pass(r, 'B1'), false); assert.equal(pass(r, 'B3'), false);
  const b4 = good(); for (const f of Object.keys(b4.summary.b4)) b4.summary.b4[f] = 0; assert.equal(pass(b4, 'B4'), false);
  const b5 = good(); for (const f of Object.keys(b5.summary.b5)) b5.summary.b5[f] = 0; assert.equal(pass(b5, 'B5'), false);
  assert.equal(verdicts({ summary: { n: 0 } })[0].pass, null); assert.equal(verdicts({ summary: { n: -3 } })[0].pass, null);
});
