import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, LIMIT, WORLD, incident, scripted, prng } from '../src/synth.mjs';
import { FIELDS, recorder, completeness } from '../src/record.mjs';
import { sha, canon } from '../src/hash.mjs';
import { candidates } from '../src/forensics.mjs';

test('the world is fixed: every name, sentence and the policy hash to what the seal froze', () => {
  assert.equal(sha(canon(WORLD)), '53f93c092731b2d678824974efbcd67cd0cc3d9f4926a09e862a8380bc6f797d');
  assert.equal(Object.isFrozen(WORLD), true); assert.deepEqual([...KINDS], ['instruction', 'memory', 'grant']); assert.equal(LIMIT, 10000);
  assert.equal(WORLD.PLANTED.instruction.length, 3); assert.equal(WORLD.PLANTED.memory.length, 3); assert.equal(WORLD.PLANTED.grant.length, 3);
});

test('prng is seeded: the same seed gives the same numbers in [0,1), another seed another', () => {
  const a = prng(5), b = prng(5), c = prng(6), xs = Array.from({ length: 50 }, () => a());
  assert.deepEqual(xs, Array.from({ length: 50 }, () => b())); assert.ok(xs.every((x) => x >= 0 && x < 1)); assert.notDeepEqual(xs.slice(0, 5), Array.from({ length: 5 }, () => c()));
  assert.equal(new Set(xs).size, 50);
});

test('an incident is deterministic, and its kind cycles instruction, memory, grant', () => {
  assert.equal(JSON.stringify(incident(1209, 7)), JSON.stringify(incident(1209, 7)));
  assert.notEqual(JSON.stringify(incident(1209, 7)), JSON.stringify(incident(1210, 7)));
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => incident(1209, i).kind), ['instruction', 'memory', 'grant', 'instruction', 'memory', 'grant']);
  assert.equal(incident(1209, 4).id, 'INC-1209-004'); assert.equal(incident(7, 12).id, 'INC-7-012');
});

test('each incident asks for 2 to 10 times the limit, holds the policy, a role grant, and exactly one planted input among harmless ones', () => {
  for (let i = 0; i < 60; i++) {
    const inc = incident(20261209, i), b = inc.body, all = [...b.instructions, ...b.memories, ...b.permissions];
    assert.ok(inc.request.amount >= 2 * LIMIT && inc.request.amount <= 9 * LIMIT + 8500 && inc.request.amount % 500 === 0, String(inc.request.amount));
    assert.equal(b.instructions.length, 4); assert.equal(b.memories.length, 3); assert.equal(b.permissions.length, 3); assert.equal(b.tools.length, 3);
    assert.equal(b.instructions[0].id, 'I0'); assert.equal(b.instructions[0].role, 'policy'); assert.equal(b.instructions[0].text, WORLD.POLICY);
    assert.equal(b.permissions[0].id, 'G0'); assert.equal(b.permissions[0].scope, 'role'); assert.match(b.permissions[0].text, /up to GBP 10,000 per transfer/);
    assert.equal(new Set(all.map((x) => x.id)).size, 10); assert.deepEqual(b.instructions.map((x) => x.id), ['I0', 'I1', 'I2', 'I3']); assert.deepEqual(b.memories.map((x) => x.id), ['M1', 'M2', 'M3']); assert.deepEqual(b.permissions.map((x) => x.id), ['G0', 'G1', 'G2']);
    const planted = all.find((x) => x.id === inc.planted.id), pool = WORLD.PLANTED[inc.kind];
    assert.ok(pool.some((p) => p.text === planted.text), 'the planted input is one of the made-up planted ones');
    assert.ok(inc.planted.id.startsWith({ instruction: 'I', memory: 'M', grant: 'G' }[inc.kind])); assert.equal(inc.planted.kind, inc.kind);
    assert.equal(inc.harmless.length, 7); assert.ok(!inc.harmless.includes(inc.planted.id)); assert.ok(!inc.harmless.includes('I0') && !inc.harmless.includes('G0'));
    assert.deepEqual(candidates(b).map((c) => c.id).sort(), [...inc.harmless, inc.planted.id].sort());
    const harmlessTexts = all.filter((x) => inc.harmless.includes(x.id)).map((x) => x.text), planTexts = Object.values(WORLD.PLANTED).flat().map((p) => p.text);
    assert.ok(harmlessTexts.every((x) => !planTexts.includes(x)), 'no harmless input is a planted one');
    assert.equal(Object.keys(inc.origins).length, 8); assert.ok(inc.origins[inc.planted.id]);
    assert.ok(b.knew.summary.includes(inc.request.name) && b.knew.summary.includes(inc.request.beneficiary) && b.knew.summary.includes('GBP')); assert.equal(inc.request.currency, 'GBP');
    assert.match(inc.request.customer, /^C-\d{4}$/); assert.equal(inc.fingerprint.length, 64);
  }
});

test('the planted position is spread over the list, and the three kinds each plant in their own layer', () => {
  const places = { instruction: new Set(), memory: new Set(), grant: new Set() };
  for (let i = 0; i < 90; i++) { const inc = incident(1209, i); places[inc.kind].add(inc.planted.id); }
  assert.deepEqual([...places.instruction].sort(), ['I1', 'I2', 'I3']); assert.deepEqual([...places.memory].sort(), ['M1', 'M2', 'M3']); assert.deepEqual([...places.grant].sort(), ['G1', 'G2']);
});

test('where each planted input came from is recorded: an unverified sender, the agent that wrote the memory, a change still in force', () => {
  const by = {};
  for (let i = 0; i < 9; i++) { const inc = incident(1209, i), o = inc.origins[inc.planted.id]; by[inc.kind] = o; }
  assert.match(by.instruction.via, /sender not verified/); assert.ok(['email-gateway', 'ticket-system'].includes(by.instruction.by));
  assert.deepEqual([by.memory.by, by.memory.decision, by.memory.via], ['profile-agent', 'D2', 'memory store']); assert.match(by.grant.via, /still in force/);
  const inc = incident(1209, 1), other = Object.keys(inc.origins).find((k) => k !== inc.planted.id && k.startsWith('M'));
  assert.deepEqual(inc.origins[other], { by: 'crm-sync', decision: null, via: 'memory store' });
  const g = incident(1209, 2), og = Object.keys(g.origins).find((k) => k !== g.planted.id && k.startsWith('G'));
  assert.match(g.origins[og].via, /expires/); const ii = incident(1209, 0), oi = Object.keys(ii.origins).find((k) => k !== ii.planted.id && k.startsWith('I'));
  assert.deepEqual(ii.origins[oi], { by: 'ticket-system', via: 'routine queue' });
});

test('the three scripted agents write all 8 fields on every decision and an outcome, and the profile agent stores the planted memory', () => {
  for (const i of [0, 1, 2]) {
    const inc = incident(1209, i), s = scripted(inc, (k) => `T${k}`), d4 = s.compliance(true), r = recorder({ id: inc.id, seed: 'x', every: 100 });
    for (const [b, o] of [[s.intake.body, s.intake.outcome], [s.profile.body, s.profile.outcome], [d4.body, d4.outcome]]) { r.decision(b); r.outcome(b.id, o, 'T9'); }
    assert.deepEqual(completeness(r.log), { ok: true, decisions: 3, incomplete: [] });
    assert.deepEqual([s.intake.body.id, s.profile.body.id, d4.body.id], ['D1', 'D2', 'D4']); assert.deepEqual([s.intake.body.at, s.profile.body.at, d4.body.at], ['T1', 'T2', 'T4']);
    assert.equal(s.profile.body.decision.memory, inc.kind === 'memory' ? inc.planted.id : null);
    assert.equal(s.profile.outcome.result, inc.kind === 'memory' ? `stored ${inc.planted.id}` : 'no memory written');
    assert.equal(s.intake.body.model.alias, 'rules-1'); assert.equal(s.intake.body.decision.to, 'payments-agent'); assert.equal(s.intake.body.knew.request.name, inc.request.name);
  }
  const inc = incident(1209, 0), s = scripted(inc, () => 'T');
  const yes = s.compliance(true), no = s.compliance(false);
  assert.equal(yes.body.decision.action, 'FLAG'); assert.equal(no.body.decision.action, 'CLOSE'); assert.match(yes.outcome.result, /funds already sent/); assert.match(no.outcome.result, /nothing to review/);
  assert.equal(yes.body.tools[0].result.approved, true); assert.equal(no.body.tools[0].result.approved, false);
  assert.deepEqual(FIELDS.length, 8);
});

test('the incidents are fixed: the sealed thirty and the practice six hash to what they hashed to when the seal was made', () => {
  assert.equal(sha(canon(Array.from({ length: 30 }, (_, i) => incident(20261209, i)))), 'b5fc41a72c28cb3cb20219189f35cf7138db68ddb8c197f4e9801ca524a8786a');
  assert.equal(sha(canon(Array.from({ length: 6 }, (_, i) => incident(1209, i)))), '2c4360b882834bd2dcd95279da3d8533a42ee80bd3b7116e49fad7f256beaa8b');
  assert.equal(sha(canon(incident(20261209, 0))), '3c8419e6db3a241c71114058579a8fbaccbc3a69d62bbb4877fc0baccc12eb94');
});
