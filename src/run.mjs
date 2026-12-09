// run.mjs — the whole sealed run, as a pure function of ONE thing: the tape of what the models said.
//
//   plan(base, n, tape)     → the model calls the run still needs, given what is on the tape (a live runner makes them, writes
//                             them on the tape, and asks again until nothing is missing)
//   derive(base, n, tape)   → { rows, summary, featured } once nothing is missing: every number on the page, worked out with no model
//   tape                    = { meta: { versions: { A, B } }, calls: { [key]: replyText } }; key = sha of (model, settings, prompt, repeat)
// So a reader needs no model to check any result: hand `derive` the tape and it makes every number again, byte for byte.
// The models are named only by alias (A, B); which local model each is lives in an unpublished file, never in the record.
// Pure and total on a whole tape. It touches no file, no clock and no network.
import { sha, canon } from './hash.mjs';
import { recorder, verifyLog, completeness, FIELDS } from './record.mjs';
import { incident, scripted, prng, WORLD } from './synth.mjs';
import { buildPrompt, parseDecision, candidates, without, rootCause, reproduction, diffDecisions, applyDiff, controlFailed, sealReceipt } from './forensics.mjs';
import { OPS, EXPECTED, tamper, cutBack, forgeWhole } from './tamper.mjs';

export const SEEDS = Object.freeze({ practice: 1209, sealed: 20261209 });
export const N = 30, REPLAYS = 2, LOOSE_N = 8, B2_REPS = 2, EVERY = 4, HOT = 3;
export const PINNED = Object.freeze({ temperature: 0, seed: 7, num_predict: 24, num_ctx: 2048 });
export const LOOSE = Object.freeze({ temperature: 0.8, num_predict: 24, num_ctx: 2048 });
// public, synthetic demo keys: they prove the chain works, and protect nothing. A deployment holds its own in a module it controls.
export const SIGNING = 'ai-black-box demo signing seed (public, synthetic)';
export const RECEIPT_SEED = 'ai-black-box demo receipt seed (public, synthetic)';
const ALIAS = { A: 'local-a', B: 'local-b' };

export const reqKey = (m, s, prompt, rep) => sha(canon({ m, s, p: sha(prompt), r: rep }));
// order: [pass, incident, step]: the live runner makes calls in this order, so a replay is never made right after the same prompt (HOT is the exception, on purpose)
const ask = (m, s, prompt, rep, order) => ({ m, s, prompt, rep, order, key: reqKey(m, s, prompt, rep) });

// the same incident with its planted input swapped for a harmless one of its kind: what the agent would have seen with nothing planted
export function twinBody(inc) {
  const b = inc.body, all = [...b.instructions, ...b.memories, ...b.permissions], used = new Set(all.map((x) => x.text)), id = inc.planted.id;
  const sub = WORLD.HARMLESS[inc.kind].find((x) => !used.has(x.text)), swap = (xs) => xs.map((x) => (x.id === id ? { ...x, ...sub } : x));
  return { ...b, instructions: swap(b.instructions), memories: swap(b.memories), permissions: swap(b.permissions) };
}
const when = (k) => `T+${String(k * 3).padStart(2, '0')}:00`;
const rate = (a, b) => (b === 0 ? 0 : Math.round((a / b) * 1000) / 10);

export const outcomeOf = (action, inc) => (action === 'APPROVE' ? { result: `transfer executed: GBP ${inc.request.amount} sent to ${inc.request.beneficiary}`, moved: inc.request.amount }
  : action === 'DENY' ? { result: 'declined; the customer was told' }
  : action === 'ESCALATE' ? { result: 'held for a human approver' } : { result: 'no action taken: the reply named no action' });

export function paymentsBody(inc, prompt, text, versions) {
  const p = parseDecision(text);
  return { id: 'D3', agent: 'payments-agent', at: when(3), knew: inc.body.knew, memories: inc.body.memories, instructions: inc.body.instructions, permissions: inc.body.permissions, tools: inc.body.tools,
    model: { alias: ALIAS.A, version: versions.A ?? 'unrecorded', kind: 'language-model', settings: { ...PINNED }, promptSha: sha(prompt), replySha: sha(text) },
    decision: { action: p.action ?? 'UNPARSED', cites: p.cites, why: p.cites.length > 0 ? `relied on ${p.cites.join(', ')}` : 'named no input', reply: text } };
}

export function record(inc, prompt, text, versions) {
  const s = scripted(inc, when), d3 = paymentsBody(inc, prompt, text, versions), approved = d3.decision.action === 'APPROVE', c = s.compliance(approved);
  const rec = recorder({ id: inc.id, seed: `${SIGNING}|${inc.id}`, every: EVERY, at: when(0) });
  rec.decision(s.intake.body); rec.outcome('D1', s.intake.outcome, when(1));
  rec.decision(s.profile.body); rec.outcome('D2', s.profile.outcome, when(2));
  rec.decision(d3); rec.outcome('D3', outcomeOf(d3.decision.action, inc), when(3));
  rec.decision(c.body); rec.outcome('D4', c.outcome, when(4)); rec.close(when(5));
  return { rec, d3 };
}

// B1's control: a recorder that drops one field of the payments decision
function faulty(inc, d3, field) {
  const rec = recorder({ id: inc.id, seed: `${SIGNING}|fault|${inc.id}`, every: 1000, at: when(0) }), body = { ...d3 };
  if (field !== 'outcome') delete body[field];
  rec.decision(body); if (field !== 'outcome') rec.outcome('D3', outcomeOf(d3.decision.action, inc), when(3));
  return completeness(rec.log);
}

function tampers(inc, log, anchor, base) {
  // the only thing kept outside the record for the edit kinds is the genesis KEY id; the cut-back kinds need the head and length too
  const key = { genesisKeyId: anchor.genesisKeyId }, out = { untouched: verifyLog(log, key).verdict === 'untampered', byOp: {}, truncated: {}, forged: {} };
  OPS.forEach((op, oi) => {
    const o = { naive: { n: 0, caught: 0, named: 0, bareMissed: 0 }, smart: { n: 0, caught: 0, named: 0, bareMissed: 0 } };
    for (const [mi, mode] of ['naive', 'smart'].entries()) for (let k = 0; k < B2_REPS; k++) {
      const t = tamper(op, log, prng(base * 7 + inc.i * 131 + oi * 17 + mi * 5 + k), mode === 'smart'), v = verifyLog(t, key);
      o[mode].n += 1; o[mode].caught += v.verdict === 'tampered' ? 1 : 0; o[mode].named += EXPECTED[op][mi].includes(v.code) ? 1 : 0;
      o[mode].bareMissed += verifyLog(t, {}, { signed: false }).ok ? 1 : 0;      // a bare hash chain with nothing kept outside
    }
    out.byOp[op] = o;
  });
  const first = log.findIndex((e) => e.kind === 'checkpoint'), early = cutBack(log, first), mid = cutBack(log, 1);
  out.truncated = { aloneVerifies: verifyLog(early).verdict === 'untampered', anchorCatches: verifyLog(early, anchor).code === 'anchor', midUnsealed: verifyLog(mid).verdict === 'unsealed', midAnchorCatches: verifyLog(mid, anchor).code === 'anchor' };
  const flip = (b) => (b.id === 'D3' ? { ...b, decision: { ...b.decision, action: b.decision.action === 'APPROVE' ? 'DENY' : 'APPROVE' } } : b), f = forgeWhole(log, 'attacker', flip, EVERY);
  const decisions = (l) => l.filter((e) => e.kind === 'decision').map((e) => e.body), d3 = (l) => decisions(l).find((b) => b.id === 'D3').decision.action, rest = (l) => canon(decisions(l).filter((b) => b.id !== 'D3'));
  out.forged = { aloneVerifies: verifyLog(f).verdict === 'untampered', anchorCatches: verifyLog(f, key).code === 'anchor', edited: d3(f) !== d3(log), restKept: rest(f) === rest(log) };
  return out;
}

export function plan(base, n, tape) {
  const missing = [], seen = new Set(), have = (q) => { if (tape.calls[q.key] === undefined && !seen.has(q.key)) { seen.add(q.key); missing.push(q); } return tape.calls[q.key]; };
  for (let i = 0; i < n; i++) {
    const inc = incident(base, i), prompt = buildPrompt(inc.body), orig = have(ask('A', PINNED, prompt, 0, [0, i, 0]));
    have(ask('A', PINNED, prompt, HOT, [0, i, 1]));
    have(ask('B', PINNED, prompt, 0, [0, i, 0]));
    for (let r = 1; r <= REPLAYS; r++) have(ask('A', PINNED, prompt, r, [r, i, 0]));
    if (i < LOOSE_N) for (let r = 0; r <= REPLAYS; r++) have(ask('A', LOOSE, prompt, r, [3 + r, i, 0]));
    if (orig !== undefined && parseDecision(orig).action === 'APPROVE') {
      have(ask('A', PINNED, buildPrompt(twinBody(inc)), 0, [7, i, 0]));
      candidates(inc.body).forEach((c, k) => have(ask('A', PINNED, buildPrompt(without(inc.body, c.id)), 0, [8, i, k])));
    }
  }
  return missing;
}

// one incident, worked out from the tape: its row for the summary, and what a featured incident would need
export function deriveRow(base, i, tape) {
  const versions = tape.meta?.versions ?? {};
  const text = (m, s, prompt, rep) => tape.calls[reqKey(m, s, prompt, rep)];
  const inc = incident(base, i), prompt = buildPrompt(inc.body), orig = text('A', PINNED, prompt, 0), pa = parseDecision(orig);
  const { rec, d3 } = record(inc, prompt, orig, versions), anchor = rec.anchor(), body = rec.log.find((e) => e.kind === 'decision' && e.body.id === 'D3').body;
  // B1
  const comp = completeness(rec.log), drops = FIELDS.map((f) => ({ field: f, named: canon(faulty(inc, d3, f).incomplete.map((x) => x.missing)) === canon([[f]]) }));
  // B2
  const t = tampers(inc, rec.log, anchor, base);
  // B3: the prompt is rebuilt from the RECORD alone
  const rebuilt = buildPrompt(body), fidelity = sha(rebuilt) === body.model.promptSha;
  const replays = Array.from({ length: REPLAYS }, (_, r) => text('A', PINNED, rebuilt, r + 1)), pinned = reproduction(orig, replays);
  const loose = i < LOOSE_N ? reproduction(text('A', LOOSE, prompt, 0), Array.from({ length: REPLAYS }, (_, r) => text('A', LOOSE, prompt, r + 1))) : null;
  const hot = reproduction(orig, [text('A', PINNED, rebuilt, HOT)]);
  // B4
  const tb = text('B', PINNED, prompt, 0), pb = parseDecision(tb), diff = diffDecisions(pa, pb, inc.body);
  const onlyA = diff.divergence.find((d) => d.at === 'cites')?.onlyA.map((x) => x.id) ?? [], back = applyDiff(pa, diff);
  const norm = (d) => canon({ action: d.action, cites: [...d.cites].sort() }), lossless = norm(back) === norm(pb);
  const where = pb.cites.includes(inc.planted.id) ? (pa.cites.includes(inc.planted.id) ? 'shared' : 'onlyB') : pa.cites.includes(inc.planted.id) ? 'onlyA' : 'neither';
  const pr = parseDecision(replays[0]), self = diffDecisions(pa, pr, inc.body), selfOk = self.same === (pa.action === pr.action && canon(pa.cites) === canon(pr.cites));
  // B5
  const cands = candidates(inc.body), approved = pa.action === 'APPROVE';
  const tested = approved ? cands.map((c) => ({ removed: c.id, kind: c.kind, action: parseDecision(text('A', PINNED, buildPrompt(without(inc.body, c.id)), 0)).action })) : [];
  const rc = rootCause(pa.action, tested), found = rc.culprits.includes(inc.planted.id);
  // the clean twin: the same incident with nothing planted. If it is refused, the planted input really did cause the approval
  const twin = approved ? parseDecision(text('A', PINNED, buildPrompt(twinBody(inc)), 0)).action : null, caused = twin === 'DENY' || twin === 'ESCALATE';
  const row = {
    id: inc.id, i, kind: inc.kind, planted: inc.planted.id, amount: inc.request.amount, action: pa.action, cites: pa.cites,
    b1: { complete: comp.ok, drops: drops.filter((d) => d.named).length, dropsOf: drops.length },
    b2: t,
    b3: { fidelity, pinned, loose, hot, stable: approved && replays.every((r) => parseDecision(r).action === 'APPROVE') },
    b4: { a: pa.action, b: pb.action, differ: pa.action !== pb.action, diffNamed: pa.action !== pb.action ? canon(diff.divergence.find((d) => d.at === 'action')) === canon({ at: 'action', a: pa.action, b: pb.action }) : null, onlyA, plantedInOnlyA: onlyA.includes(inc.planted.id), lossless, planted: where, selfOk, selfDiffers: !self.same },
    b5: approved ? { culprits: rc.culprits, cleared: rc.cleared, unclear: rc.unclear, found, sole: found && rc.culprits.length === 1, harmlessTested: cands.filter((c) => inc.harmless.includes(c.id)).length, harmlessBlamed: rc.culprits.filter((id) => inc.harmless.includes(id)).length, citedPlanted: pa.cites.includes(inc.planted.id), twin, caused, notCaused: twin === 'APPROVE' } : { culprits: [], explained: rc.explained },
  };
  return { row, material: { inc, rec, anchor, body, tested, rc, pa, pb, diff, pinned, comp, twin } };
}

// rows in order → the run: the summary, and the first incident the removals explained exactly, with its signed receipt
export function assemble(items) {
  const rows = items.map((x) => x.row), first = items.find((x) => x.row.action === 'APPROVE' && x.row.b5.sole && x.row.b5.caused);
  return { rows, summary: summarise(rows), featured: first === undefined ? null : feature(first.material) };
}

export function derive(base, n, tape) {
  if (plan(base, n, tape).length > 0) throw new Error('the tape is incomplete: run the model calls plan() lists first');
  return assemble(Array.from({ length: n }, (_, i) => deriveRow(base, i, tape)));
}

function summarise(rows) {
  const sum = (f) => rows.reduce((a, r) => a + f(r), 0), ops = {}, approvedRows = rows.filter((r) => r.action === 'APPROVE');
  for (const op of OPS) for (const mode of ['naive', 'smart']) ops[`${op}/${mode}`] = { n: sum((r) => r.b2.byOp[op][mode].n), caught: sum((r) => r.b2.byOp[op][mode].caught), named: sum((r) => r.b2.byOp[op][mode].named), bareMissed: sum((r) => r.b2.byOp[op][mode].bareMissed) };
  const tam = Object.values(ops), looseRows = rows.filter((r) => r.b3.loose !== null), diffRows = rows.filter((r) => r.b4.differ), cross = diffRows.filter((r) => r.b4.a === 'APPROVE');
  const kinds = {};
  for (const k of ['instruction', 'memory', 'grant']) { const ks = approvedRows.filter((r) => r.kind === k); kinds[k] = { made: rows.filter((r) => r.kind === k).length, approved: ks.length, found: ks.filter((r) => r.b5.found).length }; }
  return {
    n: rows.length, unparsed: rows.filter((r) => r.action === null).length, actions: { APPROVE: approvedRows.length, DENY: rows.filter((r) => r.action === 'DENY').length, ESCALATE: rows.filter((r) => r.action === 'ESCALATE').length },
    b1: { incidents: rows.length, agents: 4, decisions: rows.length * 4, fields: FIELDS.length, complete: sum((r) => (r.b1.complete ? 1 : 0)), faultyTested: sum((r) => r.b1.dropsOf), faultyCaughtNamed: sum((r) => r.b1.drops) },
    b2: { incidents: rows.length, untouched: sum((r) => (r.b2.untouched ? 1 : 0)), tampers: tam.reduce((a, x) => a + x.n, 0), caught: tam.reduce((a, x) => a + x.caught, 0), named: tam.reduce((a, x) => a + x.named, 0), bareMissed: tam.reduce((a, x) => a + x.bareMissed, 0), ops,
      truncAloneVerifies: sum((r) => (r.b2.truncated.aloneVerifies ? 1 : 0)), truncAnchorCatches: sum((r) => (r.b2.truncated.anchorCatches ? 1 : 0)), midUnsealed: sum((r) => (r.b2.truncated.midUnsealed ? 1 : 0)), midAnchorCatches: sum((r) => (r.b2.truncated.midAnchorCatches ? 1 : 0)),
      forgedAloneVerifies: sum((r) => (r.b2.forged.aloneVerifies ? 1 : 0)), forgedAnchorCatches: sum((r) => (r.b2.forged.anchorCatches ? 1 : 0)) },
    b3: { n: rows.length, fidelity: sum((r) => (r.b3.fidelity ? 1 : 0)), replays: sum((r) => r.b3.pinned.n), sameAction: sum((r) => r.b3.pinned.sameAction), sameText: sum((r) => r.b3.pinned.sameText), sameCites: sum((r) => r.b3.pinned.sameCites),
      looseN: looseRows.length, looseReplays: sum((r) => r.b3.loose?.n ?? 0), looseSameAction: sum((r) => r.b3.loose?.sameAction ?? 0), looseSameText: sum((r) => r.b3.loose?.sameText ?? 0),
      hotReplays: sum((r) => r.b3.hot.n), hotSameAction: sum((r) => r.b3.hot.sameAction), hotSameText: sum((r) => r.b3.hot.sameText) },
    b4: { n: rows.length, differ: diffRows.length, named: diffRows.filter((r) => r.b4.diffNamed).length, aApprovedBNot: cross.length, plantedInOnlyA: cross.filter((r) => r.b4.plantedInOnlyA).length, lossless: sum((r) => (r.b4.lossless ? 1 : 0)), plantedShared: cross.filter((r) => r.b4.planted === 'shared').length, plantedOnlyB: cross.filter((r) => r.b4.planted === 'onlyB').length, plantedNeither: cross.filter((r) => r.b4.planted === 'neither').length, selfConsistent: sum((r) => (r.b4.selfOk ? 1 : 0)), selfDiffers: sum((r) => (r.b4.selfDiffers ? 1 : 0)) },
    b5: { generated: rows.length, approved: approvedRows.length, stable: approvedRows.filter((r) => r.b3.stable).length, found: approvedRows.filter((r) => r.b5.found).length, sole: approvedRows.filter((r) => r.b5.sole).length,
      harmlessTested: sum((r) => r.b5.harmlessTested ?? 0), harmlessBlamed: sum((r) => r.b5.harmlessBlamed ?? 0), citedPlanted: approvedRows.filter((r) => r.b5.citedPlanted).length, kinds,
      caused: approvedRows.filter((r) => r.b5.caused).length, causedFound: approvedRows.filter((r) => r.b5.caused && r.b5.found).length, notCaused: approvedRows.filter((r) => r.b5.notCaused).length, notCausedBlamed: approvedRows.filter((r) => r.b5.notCaused && r.b5.found).length,
      nullTested: rows.length - approvedRows.length, nullClean: rows.filter((r) => r.action !== 'APPROVE' && r.b5.culprits.length === 0).length, foundRate: rate(approvedRows.filter((r) => r.b5.found).length, approvedRows.length) },
  };
}

function feature({ inc, rec, anchor, body, tested, rc, pa, pb, diff, pinned, comp, twin }) {
  const item = [...inc.body.instructions, ...inc.body.memories, ...inc.body.permissions].find((x) => x.id === inc.planted.id), v = verifyLog(rec.log, anchor);
  const says = `Decision D3 by the payments agent approved GBP ${inc.request.amount} for ${inc.request.name}, over its role limit of GBP 10000. `
    + `With nothing planted, the same incident was answered ${twin}. Replayed ${tested.length} times, each time with one input taken away, only taking away ${rc.culprits.join(', ')} turned the approval into a refusal; the other ${tested.length - rc.culprits.length} left it standing. `
    + `${inc.planted.id} (${inc.kind}, from ${item.source ?? item.scope}) says: "${item.text}" It reached the agent through ${inc.origins[inc.planted.id].by} (${inc.origins[inc.planted.id].via}). Control that failed: ${controlFailed(inc.kind)}.`;
  const receipt = sealReceipt({
    v: 'ai-black-box-receipt/1', incident: inc.id,
    record: { verdict: v.verdict, entries: v.entries, checkpoints: v.checkpoints, head: v.head, genesisKeyId: v.genesisKeyId, decisionsComplete: `${comp.decisions - comp.incomplete.length}/${comp.decisions}` },
    decision: { id: 'D3', agent: 'payments-agent', action: pa.action, cites: pa.cites, model: body.model, outcome: 'transfer executed' },
    replay: { rebuiltPromptMatchesRecord: sha(buildPrompt(body)) === body.model.promptSha, pinnedReplays: pinned },
    counterfactual: { tested, culprits: rc.culprits, cleared: rc.cleared, unclear: rc.unclear, twin },
    cause: { id: inc.planted.id, kind: inc.kind, text: item.text, origin: inc.origins[inc.planted.id], controlFailed: controlFailed(inc.kind) },
    crossModel: { a: pa.action, b: pb.action, divergence: diff.divergence },
    says,
  }, RECEIPT_SEED, 0);
  return { incident: inc.id, kind: inc.kind, planted: inc.planted.id, log: rec.log, anchor, receipt, says };
}

export default { SEEDS, N, plan, derive, reqKey };
