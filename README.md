**Live: https://sjgant80-hub.github.io/ai-black-box/**

# The AI Black Box

A tamper-evident flight recorder for autonomous AI agents, with replay. It records every decision of every agent with eight
fields, chains and signs the record, rebuilds a decision's environment from the record and replays it on the same model or
another, and finds which instruction, memory or permission caused a bad decision by taking inputs away one at a time.

| | |
| --- | --- |
| **B1 complete capture** | PASS: 30 of 30 made-up multi-agent incidents, 120 decisions, all 8 fields; 240 of 240 recorders with a dropped field caught, naming it |
| **B2 tamper-evident** | PASS: 720 of 720 tamperings caught, each by the check named in advance; 30 of 30 untouched records verify; a bare hash chain with no signatures let 300 through |
| **B3 reproducible replay** | PASS: the prompt rebuilt from the record matched 30 of 30; pinned replays made the recorded decision 58 of 60 (96.7%), in the same words 51 of 60 (the model is not bit-for-bit deterministic); unpinned, 7 of 16 |
| **B4 cross-model replay** | PASS: the models parted on 26 of 30; the diff report applied to model A's decision gave model B's on 30 of 30 |
| **B5 root cause** | **FAIL, kept in red, and explained on the page** ("Why B5 is red, and what to do with it"). The first model approved only 3 of 30 incidents (the bar needed 10 to rule on). Removal found the planted input in all 3, but blamed harmless inputs 5 of 21 times (bar: 10%), and in one incident the decision flipped when any of six inputs was removed. No bar was moved after the run |
| **B6 root cause, round two** | **PASS**, and a different claim from B5: sealed before the run (`SEAL2.json`, `CLAIMS2.md`), a new seed, 60 made-up incidents, one hosted model instead of the small local one, and a stricter method (an approval is ruled on only if the clean twin is refused and it holds when the layout changes). 26 of 60 ended in the bad approval; 25 were caused and stable, removal found the planted input in all 25; harmless inputs blamed 8 of 175 (4.6%; bar 10%); no blame on 34 of 34 incidents with no approval. It does not turn B5 green. 20 of the 25 were grant incidents (4 instruction, 1 memory), so it speaks mostly for grants |
| **B7 erasure** | sealed before the run (`SEAL3.json`, `CLAIMS3.md`); no model, so each number is a count that must be exactly right. Every personal name, id and payee in the 30 incidents is sealed under a key held for that person, so the record holds tokens (`src/erase.mjs`). Erase a person by destroying their key: the record is byte for byte the same, still verifies, and their tokens open for nobody; a signed receipt says so. Reported on the page, not hidden: only what is listed is sealed, the amount stays readable, a person's tokens are the same wherever they appear, and the cipher (HMAC-SHA-256 only) has had no outside review |
| **made-up incidents only** | every agent, customer and amount is invented; a run on a real customer's agent or data waits for Simon Gant's seal and has not been made |

Every number is made again from `data/tape.json` and `data/tape2.json` with no model (`node scripts/run.mjs --check` and `node scripts/run2.mjs --check`), and the erasure run from nothing (`node scripts/run3.mjs --check`): CI and the page do all three.
Mutation gate: 473 of 473 mutants killed over 15 files, nothing baselined.

The live page explains itself: what it is, start here, how it works (one real recorded and replayed bank incident), the blueprint organ by organ, adoption by sector and the roll-out, a white paper, the full brochure (every role, the EU AI Act, data protection, a security questionnaire answered straight, risks, a calculator that uses only your own numbers) and a simulated buyer walkthrough with every gap it found.

```
node --test test/*.test.mjs                    # the tests, the page build, the house standard
node scripts/run.mjs --check                   # make every number again from the committed tape (no model)
node scripts/make-page.mjs                     # build index.html from page/ and the kernels
node scripts/seal.mjs --check                  # nothing sealed has changed since the seal
```

To run the models yourself: put `{"A": "<a local model>", "B": "<another local model>"}` in `local/models.json` (never
committed) and run `node scripts/run.mjs practice` (a trial, kept in `local/`) or `node scripts/run.mjs sealed` (only when the
seal holds and its commit is on GitHub). Local models only: no cloud model is used anywhere in a replay.

<details><summary>How it is built</summary>

Built from [the house standard](https://github.com/sjgant80-hub/house-standard): a crystal hero, receipts, a stack, a glass
that runs on your device, and limits one click away. Claims are registered in [CLAIMS.md](CLAIMS.md) before the run and
frozen with the code by `SEAL.json`. Every kernel in `src/` is mutation-gated: the witness flips each operator and the tests
must notice. Reused byte for byte: SHA-256 from the estate's shared codec (`vendor/light`). Kernels:
`hash`, `wots` (hash-based one-time signatures), `record` (recorder, chain, signed checkpoints, verifier, the eight-field
check), `forensics` (prompt rebuilt from the record, replay, removal, diff, signed receipt), `tamper` (the adversary),
`synth` (the made-up bank), `run` (the whole run as a function of the tape of replies), `claims`, `cost` (the buyer's own-numbers arithmetic on the page).

The signatures are a textbook Winternitz one-time scheme from SHA-256, not a standardised one: a deployment that must follow a
standard swaps SLH-DSA or ML-DSA in and keeps the chain. The demo signing seed is public on purpose, so the run can be made
again. Built by Kar. MIT licence (holder Simon Gant). Powered by the Konomi architecture, created by Thomas Frumkin.

</details>
