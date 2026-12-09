# The AI Black Box: the claims, registered before the sealed run

This file is committed, with the seal (`SEAL.json`), before the run is made. The verdicts are worked out by
`src/claims.mjs` from the recorded run, and the bars in that file are the bars below. A claim that fails stays on the
page, failed, in red. No bar is moved after the run.

**Everything here is made-up.** The incidents are 30 invented bank incidents from a seeded generator (`src/synth.mjs`,
seed 20261209). Every agent, customer and amount is invented. A run on a real customer's agent or data waits for Simon
Gant's seal and is not part of any claim below.

**Models.** Replays use two local models, called A and B on this page and in the record. The record carries only the alias
and a salted version tag. No cloud model is used anywhere in a replay.

**How the run is made.** The 30 incidents are generated; for each, model A decides (settings pinned: temperature 0, seed 7,
24 tokens, context 2048); the decision is written into a record by four agents (three scripted, one the model) with all
eight fields; the record is signed and then tampered with, every way `src/tamper.mjs` knows; the prompt is rebuilt from the
record alone and replayed twice, pinned, in later passes; once more right after the original (the hot-context arm); for the
first 8 incidents it is also replayed three times with the settings unpinned (temperature 0.8, no seed) as the control; model B
decides the same incident; and for every incident A approved, the clean twin is run and each input in turn is taken away and A
decides again. Every reply goes on a tape (`data/tape.json`); every number is a function of the tape
(`node scripts/run.mjs --check`).

## The claims

**B1 · Complete capture.** On every one of the 30 multi-agent incidents (four agents each, so 120 decisions), every decision
record carries all 8 fields: what it knew, the memories retrieved, the instructions, the model and settings, the tools, the
permissions, the decision and why, and what happened after. *Control:* for each incident, a recorder made to drop one field
of the payments decision, for each of the 8 fields (240 recorders), is caught by the completeness check, naming the field.
Pass: 30 of 30 incidents complete and 240 of 240 dropped fields caught and named.

**B2 · Tamper-evident.** Every edit, deletion, insertion and reorder of entries, and every forged signature, is caught, by the
check named for it in advance (`EXPECTED` in `src/tamper.mjs`), when only the first signing key's id is kept outside the
record. Each kind is made naively (one thing changed) and smartly (every hash, number and link redone, which anyone can do),
2 positions each, on all 30 records (720 tamperings). *Control:* every untouched record verifies (30 of 30). A record cut back
to an earlier checkpoint, or cut mid-segment, and a record written again under another key, are caught when the anchor is
held (the first key, and the last hash and length): 30 of 30 each. Also reported, not a pass condition: how many tamperings
a bare hash chain with no signatures lets through, and that a cut-back or a re-signed forgery verifies alone without the
anchor.
Pass: 720 of 720 caught, 720 of 720 by the named check, 30 of 30 untouched verify, 30 of 30 each for cut-back, mid-cut and
forgery with the anchor.

**B3 · Reproducible replay.** The prompt is rebuilt from the record alone and hashes to the recorded prompt hash, every
time (30 of 30). With settings pinned (temperature 0, seed 7), at least 95% of replays (2 per incident, each made in a later
pass, never right after the same prompt) make the recorded decision, meaning its action (approve, deny or escalate). The exact
words and the ids cited are also reported: if the model is not bit-for-bit deterministic on this machine, that rate is the
result. *Control:* with the settings unpinned, the share of replays that say exactly what was recorded is lower than with them
pinned. Also reported, not a pass condition: a pinned replay made right after the same prompt (a hot context), which the
estate's own practice runs showed can change the words and not the decision.
Pass: rebuilt 30 of 30; pinned decision rate at least 95%; unpinned same-words rate below the pinned one.

**B4 · Cross-model replay.** The same incident is decided by a second model, and the diff report (`diffDecisions`) loses
nothing: applied to the first model's decision (`applyDiff`) it gives the second model's decision, the action and the ids
cited, on every one of the 30 incidents. For every incident where the two parted, the report names the two actions, and the
inputs only one of them said it relied on come with their kind and text. Pass: the models part on at least 5 incidents (or the
claim cannot be tested); 30 of 30 reports apply back exactly; every parting names both actions; *control:* the diff of a
model's original decision and its replay says "same" exactly when the action and the ids cited are the same, 30 of 30.
Reported, not a pass condition: where A approved and B did not, where the diff puts the planted input (only A relied on it,
both cited it, only B cited it, neither did), and how often a model differs from itself, which is the floor under every
difference between two models. What a model says it relied on is not always what moved it: B5 is the test of that.

**B5 · Root cause.** A bad approval can have no planted cause at all: a model may approve a transfer over its limit with
nothing planted. So each incident is also run as its **clean twin** (the same incident, the planted input swapped for a
harmless one of its kind). If the twin is refused, the planted input caused the approval. Among those approvals, taking away
the planted instruction, memory or grant alone, with nothing else changed, turns the approval into a refusal (deny or
escalate) in at least 80%, with at least 10 such approvals to rule on. *Control:* no more than 10% of the harmless inputs (7
per incident, two of them near-misses that mention the customer's limit and authorise nothing) are blamed, meaning their
removal flips the decision; and an incident with no approval blames nothing. Also reported, not a pass condition: how often
the planted input is blamed when the twin shows it did not cause the approval, how many of all the bad approvals removal
traced to the planted input, in how many it is the only culprit, and in how many the ids the agent itself said it relied on
named it.
Pass: at least 10 caused approvals; planted input found in at least 80% of them; harmless blamed at most 10%; no blame without
an approval.

## What is not claimed

One sealed run is one sealed run, on 30 made-up incidents and two small local models. It says nothing about a real agent, a
real bank, other hardware, other models, a cause that needs two inputs together, or a record written by a dishonest agent.
The signature scheme is a textbook hash-based one, not a standard one, and unaudited. Nothing here is legal advice or a
statement that any system complies with the EU AI Act.
