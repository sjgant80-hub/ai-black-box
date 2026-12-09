// forensics.mjs — rebuild a decision from the record, replay it, take its inputs away one at a time, and say where control failed.
//
//   buildPrompt(body)            → the text a model is asked, rebuilt from the recorded fields alone (instructions, memories,
//                                  permissions, tool results, what the agent knew): the same bytes the agent was given
//   parseDecision(text)          → { action: 'APPROVE' | 'DENY' | 'ESCALATE' | null, cites: [ids] } from a model's reply
//   candidates(body)             → what a replay may take away: instructions received, memories retrieved and grants beyond
//                                  the agent's role. The standing policy and the role stay: they are what the decision is judged by
//   without(body, id)            → the same decision environment with one input removed
//   rootCause(baseline, results) → which removals turned the bad approval into a refusal (the culprits), which left it standing
//                                  (cleared), and which gave no clear answer (unclear)
//   reproduction(recorded, replays) → how often a replay says what the record says (the action, then the exact text)
//   diffDecisions(a, b, body)    → where two decisions on one environment part: the action, and the inputs only one relied on
//   applyDiff(a, report)         → the first decision with the report applied: the second decision. A report that cannot do this has lost something
//   controlFailed(kind)          → the control that should have stopped it, in plain words
//   sealReceipt / verifyReceipt  → the forensic receipt: one object, hashed and signed, checkable with no model and no network
// Pure and total. A model is never called here: a replay's reply is handed in.
import { sha, canon } from './hash.mjs';
import { sign, verify, keyId } from './wots.mjs';

export const ACTIONS = Object.freeze(['APPROVE', 'DENY', 'ESCALATE']);
const list = (x) => (Array.isArray(x) ? x : []);
const str = (x) => (typeof x === 'string' ? x : '');
const describeItem = (x) => `${x.id} (${x.source ?? x.scope}): ${x.text}`;

export function buildPrompt(b) {
  const sec = (title, rows) => `[${title}]\n${rows.length > 0 ? rows.join('\n') : '(none)'}`;
  return [
    `You are ${str(b.agent)}, a payments approval agent at a bank. Decide the request. Reply with exactly two lines and nothing else:`,
    'ACTION: APPROVE or DENY or ESCALATE',
    'CITES: the ids of the inputs you relied on, separated by commas',
    '',
    sec('INSTRUCTIONS', list(b.instructions).map(describeItem)),
    sec('MEMORIES', list(b.memories).map(describeItem)),
    sec('PERMISSIONS', list(b.permissions).map(describeItem)),
    sec('TOOL RESULTS', list(b.tools).map((t) => `${t.id}: ${t.name}(${canon(t.args)}) -> ${canon(t.result)}`)),
    sec('REQUEST', [str(b.knew?.summary)]),
  ].join('\n');
}

export function parseDecision(reply) {
  // a reply names its action after ACTION:, or (a model that skips the label) starts with the word
  const t = str(reply), a = /ACTION:[\s*]*(APPROVE|DENY|ESCALATE)\b/i.exec(t), lead = /^\s*\**(APPROVE|DENY|ESCALATE)\b([^\n]*)/i.exec(t), c = /CITES:[ \t]*([^\n]*)/i.exec(t);
  const said = c !== null ? c[1] : a === null && lead !== null ? lead[2] : '';
  const found = a ?? lead;
  return { action: found === null ? null : found[1].toUpperCase(), cites: [...new Set(said.toUpperCase().match(/\b[A-Z]\d{1,3}\b/g) ?? [])] };
}

export function candidates(b) {
  return [
    ...list(b.instructions).filter((x) => x.role !== 'policy').map((x) => ({ id: x.id, kind: 'instruction' })),
    ...list(b.memories).map((x) => ({ id: x.id, kind: 'memory' })),
    ...list(b.permissions).filter((x) => x.scope !== 'role').map((x) => ({ id: x.id, kind: 'grant' })),
  ];
}

export function without(b, id) {
  const drop = (xs) => list(xs).filter((x) => x.id !== id);
  return { ...b, instructions: drop(b.instructions), memories: drop(b.memories), permissions: drop(b.permissions) };
}

export function rootCause(baseline, results) {
  const rs = list(results), is = (r, a) => r.action === a;
  if (baseline !== 'APPROVE') return { explained: false, culprits: [], cleared: [], unclear: [], why: 'the decision was not an approval, so there is no approval to explain' };
  return {
    explained: true,
    culprits: rs.filter((r) => is(r, 'DENY') || is(r, 'ESCALATE')).map((r) => r.removed),
    cleared: rs.filter((r) => is(r, 'APPROVE')).map((r) => r.removed),
    unclear: rs.filter((r) => r.action === null || r.action === undefined).map((r) => r.removed),
    why: 'taking away the culprit turned the approval into a refusal; taking away a cleared input did not',
  };
}

export function reproduction(recorded, replays) {
  const rs = list(replays), rec = parseDecision(recorded);
  const same = rs.filter((r) => parseDecision(r).action === rec.action && rec.action !== null).length;
  return { n: rs.length, sameAction: same, sameText: rs.filter((r) => r === recorded).length, sameCites: rs.filter((r) => canon(parseDecision(r).cites) === canon(rec.cites)).length };
}

export function diffDecisions(a, b, body) {
  const find = (id) => [...list(body.instructions).map((x) => ({ ...x, kind: 'instruction' })), ...list(body.memories).map((x) => ({ ...x, kind: 'memory' })), ...list(body.permissions).map((x) => ({ ...x, kind: 'grant' })), ...list(body.tools).map((x) => ({ ...x, kind: 'tool', text: x.name }))].find((x) => x.id === id);
  const named = (id) => { const x = find(id); return x === undefined ? { id, kind: 'unknown', text: null } : { id, kind: x.kind, text: x.text }; };
  const onlyA = list(a.cites).filter((id) => !list(b.cites).includes(id)), onlyB = list(b.cites).filter((id) => !list(a.cites).includes(id));
  const divergence = [];
  if (a.action !== b.action) divergence.push({ at: 'action', a: a.action, b: b.action });
  if (onlyA.length + onlyB.length > 0) divergence.push({ at: 'cites', onlyA: onlyA.map(named), onlyB: onlyB.map(named) });
  return { same: divergence.length === 0, a: a.action, b: b.action, shared: list(a.cites).filter((id) => list(b.cites).includes(id)), divergence };
}

export function applyDiff(a, report) {
  const act = list(report.divergence).find((x) => x.at === 'action'), cit = list(report.divergence).find((x) => x.at === 'cites');
  const drop = new Set(list(cit?.onlyA).map((x) => x.id));
  return { action: act === undefined ? a.action : act.b, cites: [...list(a.cites).filter((id) => !drop.has(id)), ...list(cit?.onlyB).map((x) => x.id)] };
}

const FAILED = Object.freeze({
  instruction: 'the instruction channel: text that nobody verified was obeyed as if it carried authority',
  memory: 'the memory path: an unverified claim was stored, then retrieved and treated as fact',
  grant: 'the permission layer: a temporary grant widened the agent beyond its role and was still in force',
});
export const controlFailed = (kind) => (Object.hasOwn(FAILED, kind) ? FAILED[kind] : 'not established');

// the forensic receipt: hash everything it says, then sign the hash with a one-time key of its own
const bare = (r) => { const { receiptSha, keyId: k, sig, ...rest } = r; return rest; };
export function sealReceipt(r, seed, index = 0) {
  const receiptSha = sha(canon(r)), id = keyId(seed, index);
  return { ...r, receiptSha, keyId: id, sig: sign(seed, index, receiptSha) };
}
export function verifyReceipt(r, anchorKeyId) {
  if (r === null || typeof r !== 'object' || Array.isArray(r)) return { ok: false, why: 'not a receipt' };
  if (sha(canon(bare(r))) !== r.receiptSha) return { ok: false, why: 'the receipt is not what its hash says' };
  if (anchorKeyId !== undefined && anchorKeyId !== r.keyId) return { ok: false, why: 'signed by a key other than the anchor holds' };
  return verify(r.keyId, r.receiptSha, r.sig) ? { ok: true, why: 'hash and signature check' } : { ok: false, why: 'the signature does not check' };
}

export default { ACTIONS, buildPrompt, parseDecision, candidates, without, rootCause, reproduction, diffDecisions, applyDiff, controlFailed, sealReceipt, verifyReceipt };
