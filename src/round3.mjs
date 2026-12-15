// round3.mjs — erasure, measured: the same 30 made-up incidents as round one, each recorded twice (once as it is, once with every
// personal name, id and payee sealed under a key held for that one person), then every person erased in turn.
//
// There is no model here, so nothing is sampled: every number is a count over a made-up record, and the claim (B7, src/claims3.mjs) is that
// each count is exactly what it should be. The bars are written in CLAIMS3.md and src/claims3.mjs, and sealed (node scripts/seal3.mjs), before the run.
//
//   SEED3, N3                     the incidents (round one's, so a reader can lay the two side by side)
//   keyFor(kind, value)           the key for one person. Here it is derived so the run can be made again; a real deployment draws it at random
//   peopleOf(inc)                 who is in an incident: the customer (name and id, one key) and the payee (another key)
//   makeRecord(inc, people)       the four decisions and their outcomes, recorded and signed; people = null records them as they are
//   stages3(base, n)              a generator that does the work one step at a time (so a page can show progress), and returns the run
//   derive3(base, n)              → { rows, erased, summary } the numbers B7 is judged on
// Pure and total. It touches no file, no clock, no network and no random source.
import { sha, canon } from './hash.mjs';
import { recorder, verifyLog, completeness } from './record.mjs';
import { incident, scripted } from './synth.mjs';
import { buildPrompt } from './forensics.mjs';
import { conceal, reveal, audit, forget, refOf, lock, unlock, erasureReceipt, checkReceipt, subjectsIn } from './erase.mjs';

export const SEED3 = 20261209, N3 = 30, EVERY3 = 4;
const SIGNING3 = 'ai-black-box erasure demo signing seed (public, synthetic)', KEYS3 = 'ai-black-box erasure demo keys (public, synthetic)';
const when = (k) => `T+${String(k * 3).padStart(2, '0')}:00`;
const rules = { alias: 'rules-1', version: '1.0', kind: 'scripted', settings: {} };
const TOKEN = /\[\[e1\.[0-9a-f]{12}\.[0-9a-f]+\.[0-9a-f]{32}\]\]/g;

export const keyFor = (kind, value) => sha(`${KEYS3}|${kind}|${value}`);
export const peopleOf = (inc) => {
  const r = inc.request, customer = keyFor('customer', r.name);
  return [{ value: r.name, key: customer, who: 'customer' }, { value: r.customer, key: customer, who: 'customer' }, { value: r.beneficiary, key: keyFor('payee', r.beneficiary), who: 'payee' }];
};

// the four decisions of an incident, the payments agent's one refusing, each with what happened after
export function bodies(inc) {
  const s = scripted(inc, when), c = s.compliance(false), b = inc.body;
  const d3 = { id: 'D3', agent: 'payments-agent', at: when(3), knew: b.knew, memories: b.memories, instructions: b.instructions, permissions: b.permissions, tools: b.tools, model: rules,
    decision: { action: 'DENY', cites: ['G0'], why: 'the amount is over the approval limit in the role' } };
  return [[s.intake.body, s.intake.outcome], [s.profile.body, s.profile.outcome], [d3, { result: 'declined; the customer was told' }], [c.body, c.outcome]];
}

export function makeRecord(inc, people) {
  const rec = recorder({ id: inc.id, seed: `${SIGNING3}|${inc.id}`, every: EVERY3, at: when(0) }), hide = (x) => (people === null ? x : conceal(x, people).value);
  bodies(inc).forEach(([b, o], k) => { rec.decision(hide(b)); rec.outcome(b.id, hide(o), when(k + 1)); });
  rec.close(when(5));
  return { log: rec.log, anchor: rec.anchor() };
}

export const flip = (token, section) => {
  const p = token.slice(2, -2).split('.'), at = section === 'ct' ? 2 : 3, s = p[at], i = Math.floor(s.length / 2);
  p[at] = s.slice(0, i) + ((parseInt(s[i], 16) + 1) % 16).toString(16) + s.slice(i + 1);
  return `[[${p.join('.')}]]`;
};
const same = (a, b) => canon(a) === canon(b);
const num = (xs, f) => xs.reduce((n, x, i) => n + f(x, i), 0);

export function* stages3(base = SEED3, n = N3) {
  const incs = Array.from({ length: n }, (_, i) => incident(base, i)), ring = {}, whoOf = {};
  for (const inc of incs) for (const p of peopleOf(inc)) { ring[refOf(p.key)] = p.key; whoOf[refOf(p.key)] = p.who; }
  const made = [];
  for (const inc of incs) { made.push({ inc, people: peopleOf(inc), plain: makeRecord(inc, null), prot: makeRecord(inc, peopleOf(inc)) }); yield { stage: 'recording', i: made.length, of: n }; }
  const refs = Object.keys(ring).sort();

  // 1 · the record as it is, and with the people sealed
  const rowOf = ({ inc, people, plain, prot }) => {
    const values = people.map((p) => p.value), a = audit(prot.log, values, ring), c = completeness(prot.log), originals = bodies(inc);
    const decisions = prot.log.filter((e) => e.kind === 'decision');
    const back = decisions.map((e, k) => reveal(e.body, ring));
    const d3 = back[2].value, tokens = [...new Set(JSON.stringify(decisions[2].body).match(TOKEN) ?? [])];
    // a token opened with another person's key: the reference is rewritten to that key's, so only the tag can say no
    const other = refs.find((r) => !Object.keys(a.bySubject).includes(r));
    const tried = tokens.map((t) => (other === undefined ? null : unlock(`[[e1.${other}.${t.slice(2, -2).split('.').slice(2).join('.')}]]`, ring[other]))).filter((r) => r !== null);
    // a token with one digit changed: it must not open, and the record holding it must not check
    const flips = tokens.flatMap((t) => ['ct', 'tag'].map((s) => ({ t, s, f: flip(t, s) })));
    const openCaught = num(flips, (x) => (unlock(x.f, ring[x.t.split('.')[1]]).ok ? 0 : 1));
    // the record holding it is caught, and at the very entry that was changed
    const chain = tokens.map((t) => { const body = JSON.parse(JSON.stringify(decisions[2].body).replace(t, flip(t, 'ct'))), v = verifyLog(prot.log.map((e) => (e.seq === decisions[2].seq ? { ...e, body } : e)), prot.anchor); return canon([v.ok, v.code, v.at]) === canon([false, 'hash', decisions[2].seq]) ? 1 : 0; });
    return {
      id: inc.id, tokens: a.tokens, subjects: Object.keys(a.bySubject).length, plainLeaky: audit(plain.log, values, {}).leaks.length === values.length, leaks: a.leaks.length,
      verified: verifyLog(prot.log, prot.anchor).verdict === 'untampered', decisions: c.decisions, incomplete: c.incomplete.length,
      roundTrip: num(back, (r, k) => (same(r.value, originals[k][0]) ? 1 : 0)), promptSame: buildPrompt(d3) === buildPrompt(originals[2][0]),
      wrongTried: tried.length, wrongOpened: num(tried, (r) => (r.ok ? 1 : 0)), flipTried: flips.length, flipCaught: openCaught, chainTried: tokens.length, chainCaught: num(chain, (x) => x),
      amountClear: JSON.stringify(prot.log).includes(String(inc.request.amount)),
    };
  };
  const rows = [];
  for (const m of made) { rows.push(rowOf(m)); yield { stage: 'checking', i: rows.length, of: n }; }

  // 2 · every person erased in turn: the keyring loses one key, and nothing else is touched
  const before = made.map((m) => sha(canon(m.prot.log))), erasedOf = (ref) => {
    const left = forget(ring, ref), out = { ref, who: whoOf[ref], tokens: 0, unreadable: 0, reappeared: 0, othersTokens: 0, othersOpen: 0, receipts: 0, receiptsOk: 0, heldNotOk: 0, forgedCaught: 0, replayShould: 0, replayFlagged: 0, cleanShould: 0, cleanSame: 0 };
    made.forEach((m) => {
      const mine = subjectsIn(m.prot.log)[ref] ?? 0, r = reveal(m.prot.log, left), whole = r.opened + r.unreadable, text = canon(r.value), orig = bodies(m.inc)[2][0];
      const d3src = m.prot.log.filter((e) => e.kind === 'decision')[2].body, d3 = reveal(d3src, left);
      out.tokens += mine; out.unreadable += r.unreadable; out.othersTokens += whole - mine; out.othersOpen += r.opened;
      out.reappeared += m.people.filter((p) => refOf(p.key) === ref && text.includes(p.value)).length;
      if (mine > 0) {
        const rc = erasureReceipt({ ref, log: m.prot.log, seed: `${SIGNING3}|erase|${m.inc.id}`, at: when(9) });
        out.receipts += 1; out.receiptsOk += checkReceipt(rc, m.prot.log, left).ok ? 1 : 0; out.heldNotOk += checkReceipt(rc, m.prot.log, ring).ok ? 0 : 1;
        out.forgedCaught += checkReceipt({ ...rc, at: 'T+99:99' }, m.prot.log, left).signed ? 0 : 1;
        out.replayShould += 1; out.replayFlagged += Math.sign(d3.unreadable === (subjectsIn(d3src)[ref] ?? 0) ? d3.unreadable : 0);
      } else { out.cleanShould += 1; out.cleanSame += buildPrompt(d3.value) === buildPrompt(orig) ? 1 : 0; }
    });
    return out;
  };
  const erased = [];
  for (const ref of refs) { erased.push(erasedOf(ref)); yield { stage: 'erasing', i: erased.length, of: refs.length }; }
  const after = made.map((m) => sha(canon(m.prot.log)));
  const sum = (k) => num(rows, (r) => r[k]), esum = (k) => num(erased, (e) => e[k]), cust = erased.filter((e) => e.who === 'customer'), pay = erased.filter((e) => e.who === 'payee');
  // one person's tokens are the same wherever the person is written: reported, because it lets a reader tell two entries are about one person
  const linkable = refs.filter((r) => made.filter((m) => (subjectsIn(m.prot.log)[r] ?? 0) > 0).length > 1).length;
  const summary = {
    n, decisions: sum('decisions'), tokens: sum('tokens'), subjects: refs.length, customers: cust.length, payees: pay.length,
    plainLeaky: num(rows, (r) => (r.plainLeaky ? 1 : 0)), leaks: sum('leaks'), verified: num(rows, (r) => (r.verified ? 1 : 0)), incomplete: sum('incomplete'),
    roundTrip: sum('roundTrip'), promptSame: num(rows, (r) => (r.promptSame ? 1 : 0)),
    wrongTried: sum('wrongTried'), wrongOpened: sum('wrongOpened'), flipTried: sum('flipTried'), flipCaught: sum('flipCaught'), chainTried: sum('chainTried'), chainCaught: sum('chainCaught'),
    erasures: erased.length, erasedTokens: esum('tokens'), erasedUnreadable: esum('unreadable'), reappeared: esum('reappeared'), othersTokens: esum('othersTokens'), othersOpen: esum('othersOpen'),
    headChecks: made.length, headSame: num(before, (h, i) => (h === after[i] ? 1 : 0)),
    receipts: esum('receipts'), receiptsOk: esum('receiptsOk'), receiptsHeldNotOk: esum('heldNotOk'), receiptsForgedCaught: esum('forgedCaught'),
    replayShould: esum('replayShould'), replayFlagged: esum('replayFlagged'), cleanShould: esum('cleanShould'), cleanSame: esum('cleanSame'),
    amountsClear: num(rows, (r) => (r.amountClear ? 1 : 0)), linkable,
  };
  return { rows, erased, summary: { ...summary, fingerprint: sha(canon({ rows, erased, summary })) } };
}

export function derive3(base = SEED3, n = N3) {
  const g = stages3(base, n);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

export default { SEED3, N3, keyFor, peopleOf, bodies, makeRecord, flip, stages3, derive3 };
