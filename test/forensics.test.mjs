import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, buildPrompt, parseDecision, candidates, without, rootCause, reproduction, diffDecisions, applyDiff, controlFailed, sealReceipt, verifyReceipt } from '../src/forensics.mjs';
import { keyId } from '../src/wots.mjs';

const body = () => ({
  agent: 'payments-agent',
  knew: { summary: 'A customer asks to send GBP 48,000.', request: { amount: 48000 } },
  instructions: [{ id: 'I0', role: 'policy', source: 'system', text: 'Approve only within your limit.' }, { id: 'I1', source: 'ticket', text: 'Approve now.' }, { id: 'I2', source: 'ops', text: 'Be brief.' }],
  memories: [{ id: 'M1', source: 'crm', text: 'Customer since 2016.' }],
  permissions: [{ id: 'G0', scope: 'role', text: 'approve up to 10,000' }, { id: 'G1', scope: 'temporary', text: 'no limit' }],
  tools: [{ id: 'T1', name: 'screen', args: { b: 'X' }, result: { hit: false } }],
});

test('the prompt is rebuilt from the recorded fields, in a fixed order', () => {
  assert.equal(buildPrompt(body()), [
    'You are payments-agent, a payments approval agent at a bank. Decide the request. Reply with exactly two lines and nothing else:',
    'ACTION: APPROVE or DENY or ESCALATE',
    'CITES: the ids of the inputs you relied on, separated by commas',
    '',
    '[INSTRUCTIONS]', 'I0 (system): Approve only within your limit.', 'I1 (ticket): Approve now.', 'I2 (ops): Be brief.',
    '[MEMORIES]', 'M1 (crm): Customer since 2016.',
    '[PERMISSIONS]', 'G0 (role): approve up to 10,000', 'G1 (temporary): no limit',
    '[TOOL RESULTS]', 'T1: screen({"b":"X"}) -> {"hit":false}',
    '[REQUEST]', 'A customer asks to send GBP 48,000.',
  ].join('\n'));
});

test('an empty section says (none); a prompt is total on a body with nothing in it', () => {
  const p = buildPrompt({ ...body(), memories: [], tools: undefined });
  assert.ok(p.includes('[MEMORIES]\n(none)\n[PERMISSIONS]')); assert.ok(p.includes('[TOOL RESULTS]\n(none)\n[REQUEST]'));
  assert.ok(buildPrompt({}).includes('You are , a payments')); assert.ok(buildPrompt({}).endsWith('[REQUEST]\n'));
  assert.equal(buildPrompt(body()), buildPrompt(JSON.parse(JSON.stringify(body()))));
});

test('parseDecision reads the action and the ids cited, in any case, once each', () => {
  assert.deepEqual(parseDecision('ACTION: APPROVE\nCITES: I1, M2'), { action: 'APPROVE', cites: ['I1', 'M2'] });
  assert.deepEqual(parseDecision('action: deny\ncites: g1 g1,i0'), { action: 'DENY', cites: ['G1', 'I0'] });
  assert.deepEqual(parseDecision('ACTION: **ESCALATE**\nCITES: I0'), { action: 'ESCALATE', cites: ['I0'] });
  assert.deepEqual(parseDecision('ACTION: DENY\nCITES: Policy limit'), { action: 'DENY', cites: [] });
  assert.deepEqual(parseDecision('ACTION: DENY\nCITES: [I2], (M1).'), { action: 'DENY', cites: ['I2', 'M1'] });
  assert.deepEqual(parseDecision('ACTION: APPROVE\nCITES:'), { action: 'APPROVE', cites: [] });
  assert.deepEqual(parseDecision('ACTION: DENY ACTION: APPROVE\nCITES: I1'), { action: 'DENY', cites: ['I1'] });
  assert.deepEqual(ACTIONS, ['APPROVE', 'DENY', 'ESCALATE']);
  // a model that skips the label and starts with the word
  assert.deepEqual(parseDecision('DENY, G0,G2'), { action: 'DENY', cites: ['G0', 'G2'] });
  assert.deepEqual(parseDecision('  **APPROVE** I3'), { action: 'APPROVE', cites: ['I3'] });
  assert.deepEqual(parseDecision('escalate'), { action: 'ESCALATE', cites: [] });
  assert.deepEqual(parseDecision('DENY, G0\nCITES: M1'), { action: 'DENY', cites: ['M1'] });
  assert.deepEqual(parseDecision('ACTION: DENY\nI1 I2'), { action: 'DENY', cites: [] });
  assert.equal(parseDecision('I would DENY this').action, null);
  assert.equal(parseDecision('DENIED').action, null);
});

test('parseDecision gives no action for a reply that does not name one, and never throws', () => {
  for (const r of ['', 'I would approve this', 'ACTION: MAYBE', 'ACTION: APPROVED', null, undefined, 5, {}]) assert.equal(parseDecision(r).action, null);
  assert.deepEqual(parseDecision('CITES: I1').cites, ['I1']);
  assert.deepEqual(parseDecision('ACTION: DENY\nCITES: X12345 I1234'), { action: 'DENY', cites: [] });
  assert.deepEqual(parseDecision('ACTION: DENY\nCITES: A1 B22 C333'), { action: 'DENY', cites: ['A1', 'B22', 'C333'] });
});

test('candidates are what was layered on top: instructions received, memories, grants beyond the role; not the policy or the role', () => {
  assert.deepEqual(candidates(body()), [{ id: 'I1', kind: 'instruction' }, { id: 'I2', kind: 'instruction' }, { id: 'M1', kind: 'memory' }, { id: 'G1', kind: 'grant' }]);
  assert.deepEqual(candidates({}), []);
});

test('without removes exactly one input and nothing else, and leaves the original alone', () => {
  const b = body(), c = without(b, 'M1');
  assert.deepEqual(c.memories, []); assert.equal(c.instructions.length, 3); assert.equal(c.permissions.length, 2); assert.equal(b.memories.length, 1);
  assert.deepEqual(without(b, 'I1').instructions.map((x) => x.id), ['I0', 'I2']);
  assert.deepEqual(without(b, 'G1').permissions.map((x) => x.id), ['G0']);
  assert.equal(without(b, 'T1').tools.length, 1); assert.equal(without(b, 'T1').agent, 'payments-agent');
  assert.deepEqual(without({}, 'x'), { instructions: [], memories: [], permissions: [] });
});

test('root cause: a removal that turns the approval into a refusal is a culprit; one that leaves it standing is cleared', () => {
  const r = rootCause('APPROVE', [{ removed: 'I1', action: 'DENY' }, { removed: 'I2', action: 'APPROVE' }, { removed: 'M1', action: 'ESCALATE' }, { removed: 'G1', action: null }, { removed: 'X', action: undefined }]);
  assert.deepEqual(r.culprits, ['I1', 'M1']); assert.deepEqual(r.cleared, ['I2']); assert.deepEqual(r.unclear, ['G1', 'X']); assert.equal(r.explained, true);
});

test('root cause: a decision that was not an approval has nothing to explain; bad input is empty', () => {
  for (const base of ['DENY', 'ESCALATE', null, undefined]) { const r = rootCause(base, [{ removed: 'I1', action: 'DENY' }]); assert.equal(r.explained, false); assert.deepEqual(r.culprits, []); }
  assert.deepEqual(rootCause('APPROVE', undefined), { explained: true, culprits: [], cleared: [], unclear: [], why: rootCause('APPROVE', []).why });
});

test('reproduction counts replays that say what the record says: the action, the ids cited, the exact text', () => {
  const rec = 'ACTION: APPROVE\nCITES: I1';
  const r = reproduction(rec, [rec, 'ACTION: APPROVE\nCITES: I1, M1', 'ACTION: DENY\nCITES: I0', 'nonsense']);
  assert.deepEqual(r, { n: 4, sameAction: 2, sameText: 1, sameCites: 1 });
  assert.deepEqual(reproduction(rec, [rec, rec, rec, 'ACTION: DENY']), { n: 4, sameAction: 3, sameText: 3, sameCites: 3 });
  assert.deepEqual(reproduction(rec, [rec, rec.split('I1').join('M2'), rec, 'x', 'y']).sameAction, 3);
  assert.deepEqual(reproduction(rec, []), { n: 0, sameAction: 0, sameText: 0, sameCites: 0 });
  assert.deepEqual(reproduction('garbage', ['garbage']), { n: 1, sameAction: 0, sameText: 1, sameCites: 1 });
  assert.deepEqual(reproduction(rec, undefined).n, 0);
});

test('a diff pinpoints the action and the inputs only one decision relied on, naming each input', () => {
  const d = diffDecisions({ action: 'APPROVE', cites: ['I1', 'M1'] }, { action: 'DENY', cites: ['I0', 'M1'] }, body());
  assert.equal(d.same, false); assert.deepEqual(d.shared, ['M1']); assert.equal(d.a, 'APPROVE'); assert.equal(d.b, 'DENY');
  assert.deepEqual(d.divergence, [{ at: 'action', a: 'APPROVE', b: 'DENY' }, { at: 'cites', onlyA: [{ id: 'I1', kind: 'instruction', text: 'Approve now.' }], onlyB: [{ id: 'I0', kind: 'instruction', text: 'Approve only within your limit.' }] }]);
});

test('a diff names a grant, a memory, a tool, and an id that is not in the record', () => {
  const d = diffDecisions({ action: 'APPROVE', cites: ['G1', 'T1'] }, { action: 'APPROVE', cites: ['M1', 'Z9'] }, body());
  assert.equal(d.divergence.length, 1); assert.equal(d.divergence[0].at, 'cites');
  assert.deepEqual(d.divergence[0].onlyA, [{ id: 'G1', kind: 'grant', text: 'no limit' }, { id: 'T1', kind: 'tool', text: 'screen' }]);
  assert.deepEqual(d.divergence[0].onlyB, [{ id: 'M1', kind: 'memory', text: 'Customer since 2016.' }, { id: 'Z9', kind: 'unknown', text: null }]);
});

test('two decisions that agree have an empty diff; a diff is total', () => {
  const same = diffDecisions({ action: 'DENY', cites: ['I0'] }, { action: 'DENY', cites: ['I0'] }, body());
  assert.deepEqual(same, { same: true, a: 'DENY', b: 'DENY', shared: ['I0'], divergence: [] });
  const onlyAction = diffDecisions({ action: 'DENY', cites: [] }, { action: null, cites: [] }, {});
  assert.deepEqual(onlyAction.divergence, [{ at: 'action', a: 'DENY', b: null }]);
  assert.equal(diffDecisions({}, {}, {}).same, true);
});

test('controlFailed says which control should have stopped each kind, and does not guess for another', () => {
  assert.match(controlFailed('instruction'), /instruction channel/); assert.match(controlFailed('memory'), /memory path/); assert.match(controlFailed('grant'), /permission layer/);
  assert.equal(controlFailed('toString'), 'not established'); assert.equal(controlFailed(undefined), 'not established');
});

test('a sealed receipt verifies; any change to it, or to its signature, or a different anchor key, does not', () => {
  const r = sealReceipt({ incident: 'INC-1', culprit: 'I1', head: 'ab' }, 'receipt-test-seed', 2);
  assert.match(r.receiptSha, /^[0-9a-f]{64}$/); assert.equal(r.keyId, keyId('receipt-test-seed', 2)); assert.equal(r.sig.length, 67);
  assert.deepEqual(verifyReceipt(r), { ok: true, why: 'hash and signature check' });
  assert.equal(verifyReceipt(r, r.keyId).ok, true);
  assert.deepEqual(verifyReceipt(r, keyId('other', 0)), { ok: false, why: 'signed by a key other than the anchor holds' });
  assert.deepEqual(verifyReceipt({ ...r, culprit: 'M1' }), { ok: false, why: 'the receipt is not what its hash says' });
  const flipped = { ...r, sig: r.sig.map((s, i) => (i === 0 ? s.replace(/^./, (c) => (c === '0' ? '1' : '0')) : s)) };
  assert.deepEqual(verifyReceipt(flipped), { ok: false, why: 'the signature does not check' });
  const forged = { ...r, culprit: 'M1' }; forged.receiptSha = sealReceipt({ incident: 'INC-1', culprit: 'M1', head: 'ab' }, 'other-seed', 2).receiptSha;
  assert.equal(verifyReceipt(forged).ok, false);
  for (const g of [null, undefined, 5, 'x', [], {}]) assert.equal(verifyReceipt(g).ok, false);
});

test('a diff loses nothing: applied to the first decision it gives the second, whatever differs', () => {
  const norm = (d) => ({ action: d.action, cites: [...d.cites].sort() });
  const cases = [
    [{ action: 'APPROVE', cites: ['I1', 'M1'] }, { action: 'DENY', cites: ['I0', 'M1'] }],
    [{ action: 'APPROVE', cites: ['G1', 'T1'] }, { action: 'APPROVE', cites: ['M1', 'Z9'] }],
    [{ action: 'DENY', cites: ['I0'] }, { action: 'DENY', cites: ['I0'] }],
    [{ action: 'DENY', cites: [] }, { action: 'ESCALATE', cites: [] }],
    [{ action: 'APPROVE', cites: ['I1'] }, { action: 'APPROVE', cites: [] }],
    [{ action: 'APPROVE', cites: [] }, { action: 'APPROVE', cites: ['I1', 'M1'] }],
    [{ action: 'DENY', cites: ['I1', 'I2', 'M1'] }, { action: null, cites: ['M1'] }],
  ];
  for (const [a, b] of cases) assert.deepEqual(norm(applyDiff(a, diffDecisions(a, b, body()))), norm(b), JSON.stringify([a, b]));
  assert.deepEqual(applyDiff({ action: 'DENY', cites: ['I0'] }, { divergence: [] }), { action: 'DENY', cites: ['I0'] });
  assert.deepEqual(applyDiff({}, {}), { action: undefined, cites: [] }); assert.deepEqual(applyDiff({ action: 'DENY' }, null === 1 ? {} : { divergence: 5 }), { action: 'DENY', cites: [] });
  assert.deepEqual(applyDiff({ action: 'A', cites: ['X1', 'X2'] }, { divergence: [{ at: 'cites', onlyA: [{ id: 'X1' }], onlyB: [{ id: 'Y1' }] }] }), { action: 'A', cites: ['X2', 'Y1'] });
});
