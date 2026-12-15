// claims3.mjs — the erasure claim, B7, a verdict worked out from the recorded erasure run (data/run3.json) and nothing else. A claim with no
// run behind it is PENDING (pass: null). The bars are written here BEFORE the run, then sealed (node scripts/seal3.mjs): the seal freezes
// every kernel, this file, run3.mjs and CLAIMS3.md. Rounds one and two (SEAL.json, SEAL2.json) are not touched.
//
//   BARS3            the one number the bar uses (every other bar is that a count is exactly what it should be: no tolerance)
//   CLAIM3           the claim, its bar in words, and the test that rules on a run
//   verdicts3(run)   → [{ id, name, bar, pass, result }]
// Pure and total. `run` is data/run3.json: { summary, rows, ... }. No model is called to make it, so nothing here is sampled.
const get = (o, k) => { try { return o == null ? undefined : o[k]; } catch { return undefined; } };
const int = (x) => Number.isInteger(x) && Math.max(x, 0) === x;
const n = (x) => (int(x) ? x : 0);

export const BARS3 = Object.freeze({
  incidents: 30,     // at least this many incidents, or there is too little to rule on
});

export const CLAIM3 = {
  id: 'B7', name: 'Erasure',
  bar: 'in the 30 made-up incidents of round one, each recorded as it is (the control: every one holds a personal name, id or payee in the clear) and again with every personal name, id and payee sealed under a key held for that one person: none of those texts is left in any sealed record; every sealed record still verifies as untampered and keeps all 8 fields on every decision; every decision opens back to exactly what was recorded, and the prompt rebuilt from it is the same prompt, in every incident; a token opened with another person\'s key, or with one digit changed, never opens, and a record holding a changed token never verifies; then with each person erased in turn (their key gone, nothing else touched) every one of that person\'s tokens is unreadable, none of their text comes back, every other person\'s tokens still open, the record is byte for byte the same, a signed erasure receipt for each checks and says the same head and length, a receipt checked while the key is still held does not pass, and a receipt that was changed does not verify; an erased person\'s decision is reported as one that cannot be replayed whole, and a decision that holds nobody erased still rebuilds the same prompt. No count may be off by one. Reported, not conditions: what the sealing left in the clear (amounts), and how many people are written the same way in every record they appear in',
  test: (run) => {
    const s = get(run, 'summary') ?? {}, all = (a, b) => int(a) && a === b && a > 0, none = (a) => a === 0;
    const checks = [
      n(s.n) >= BARS3.incidents,
      s.plainLeaky === s.n,
      none(s.leaks), s.verified === s.n, none(s.incomplete),
      all(s.roundTrip, s.decisions), s.promptSame === s.n,
      none(s.wrongOpened) && n(s.wrongTried) > 0, all(s.flipCaught, s.flipTried), all(s.chainCaught, s.chainTried),
      all(s.erasedUnreadable, s.erasedTokens), none(s.reappeared), all(s.othersOpen, s.othersTokens), s.headSame === s.headChecks && n(s.headChecks) > 0,
      all(s.receiptsOk, s.receipts), all(s.receiptsHeldNotOk, s.receipts), all(s.receiptsForgedCaught, s.receipts),
      all(s.replayFlagged, s.replayShould), all(s.cleanSame, s.cleanShould),
    ];
    return {
      pass: checks.every((x) => x === true),
      result: `${n(s.n)} incidents, ${n(s.decisions)} decisions, ${n(s.tokens)} sealed texts for ${n(s.subjects)} people (${n(s.customers)} customers, ${n(s.payees)} payees); unsealed, ${n(s.plainLeaky)} of ${n(s.n)} records held a personal text in the clear, sealed, ${n(s.leaks)} did; ${n(s.verified)} of ${n(s.n)} sealed records verify, ${n(s.incomplete)} decisions short of 8 fields; ${n(s.roundTrip)} of ${n(s.decisions)} decisions open back exactly, ${n(s.promptSame)} of ${n(s.n)} prompts rebuild the same; another person's key opened ${n(s.wrongOpened)} of ${n(s.wrongTried)}, a token with one digit changed opened ${n(s.flipTried) - n(s.flipCaught)} of ${n(s.flipTried)}, a record holding one verified ${n(s.chainTried) - n(s.chainCaught)} of ${n(s.chainTried)}; ${n(s.erasures)} people erased in turn: ${n(s.erasedUnreadable)} of ${n(s.erasedTokens)} of their tokens unreadable, their text came back ${n(s.reappeared)} times, ${n(s.othersOpen)} of ${n(s.othersTokens)} other tokens still open, record unchanged in ${n(s.headSame)} of ${n(s.headChecks)}; receipts ${n(s.receiptsOk)} of ${n(s.receipts)} check, ${n(s.receiptsHeldNotOk)} of ${n(s.receipts)} refuse while the key is held, ${n(s.receiptsForgedCaught)} of ${n(s.receipts)} changed ones refused; ${n(s.replayFlagged)} of ${n(s.replayShould)} erased decisions reported as not replayable whole, ${n(s.cleanSame)} of ${n(s.cleanShould)} untouched ones rebuild the same prompt; left in the clear: the amount, in ${n(s.amountsClear)} of ${n(s.n)} records; ${n(s.linkable)} of ${n(s.subjects)} people are written the same way wherever they appear`,
    };
  },
};

const whole = (run) => { const s = get(run, 'summary'); return s != null && int(get(s, 'n')) && s.n > 0; };

export function verdicts3(run) {
  const r = whole(run) ? CLAIM3.test(run) : { pass: null, result: 'the erasure run has not been made' };
  return [{ id: CLAIM3.id, name: CLAIM3.name, bar: CLAIM3.bar, pass: r.pass, result: r.result }];
}

export default { BARS3, CLAIM3, verdicts3 };
