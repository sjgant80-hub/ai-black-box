**Live: https://sjgant80-hub.github.io/ai-black-box/**

# The AI Black Box

A tamper-evident flight recorder for autonomous AI agents, with replay. It records every decision of every agent with eight
fields, chains and signs the record, rebuilds a decision's environment from the record and replays it on the same model or
another, and finds which instruction, memory or permission caused a bad decision by taking inputs away one at a time.

| | |
| --- | --- |
| **the run** | five claims (B1 to B5), sealed before the run; the result is on the page, pass or fail, in `data/run.json` |
| **made-up incidents only** | every agent, customer and amount is invented; a run on a real customer's agent or data waits for Simon Gant's seal |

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
`synth` (the made-up bank), `run` (the whole run as a function of the tape of replies), `claims`.

The signatures are a textbook Winternitz one-time scheme from SHA-256, not a standardised one: a deployment that must follow a
standard swaps SLH-DSA or ML-DSA in and keeps the chain. The demo signing seed is public on purpose, so the run can be made
again. Built by Kar. MIT licence (holder Simon Gant). Powered by the Konomi architecture, created by Thomas Frumkin.

</details>
