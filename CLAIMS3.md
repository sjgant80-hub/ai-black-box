# The AI Black Box, erasure: the claim, registered before the run

This file is committed, with the erasure seal (`SEAL3.json`), before the run is made. The verdict is worked out by
`src/claims3.mjs` from the recorded run (`data/run3.json`), and the bars in that file are the bars below. If the claim fails it
stays on the page, failed, in red. No bar is moved after the run. Rounds one and two (`CLAIMS.md`, `CLAIMS2.md`, `SEAL.json`,
`SEAL2.json`) are not touched: B5 there stays failed.

**Everything here is made-up.** The incidents are the 30 invented bank incidents of round one (`src/synth.mjs`, seed 20261209).
Every agent, customer and amount is invented. A run on a real customer's agent or data waits for Simon Gant's seal and is not
part of any claim.

**Why this claim.** A record that nobody can rewrite cannot hold a person's name for long: a customer has the right to ask for
it to go, and a hash chain has no way to delete one entry. The answer built here (`src/erase.mjs`) is to never write the person
into the record. Every personal text (a name, an id, a payee) is sealed under a key held for that one person before the entry is
hashed, so the record holds a token. To erase the person, destroy the key. The record is byte for byte what it was, it still
verifies, and the token opens for nobody. A signed receipt says the record did not change.

**What kind of claim this is.** There is no model and nothing is sampled. Each number is a count over made-up records and the
claim is that each count is exactly what it should be. The code was built and tried on these same incidents before it was
sealed, so a pass means the sealed code does what it says on these incidents. It does not say it would on data it was never tried
on, and it is not a proof about the cipher. It is a test of a mechanism, held to a bar with no tolerance.

## The claim

**B7 · Erasure.** Each of the 30 incidents is recorded twice by the same recorder: as it is, and with every personal name, id and
payee sealed. The people are the customer (name and id, one key) and the payee (another key).

1. **Control.** The unsealed record holds a personal text in the clear in all 30 incidents. (If it did not, the next line
   would prove nothing.)
2. **Nothing left.** No listed text is left in any sealed record, anywhere, in text or in a key.
3. **Still a record.** Every sealed record verifies as untampered, and every decision in it still carries all 8 fields.
4. **It opens back.** With the keys, every decision opens to exactly what was recorded, and the prompt rebuilt from the payments
   decision is the same prompt, in all 30.
5. **Wrong key, changed token.** A token opened under another person's key never opens. A token with one hex digit changed, in
   the ciphertext or in the tag, never opens. A record holding a changed token never verifies.
6. **Erasing each person in turn** (each customer and each payee, with their key gone and nothing else touched): every one of
   that person's tokens is unreadable; none of their text comes back; every other person's tokens still open; the record is byte
   for byte the same afterwards.
7. **The receipt.** For every record the person is in, a signed erasure receipt checks, and states the same head and length;
   checked while the key is still held it does not pass; with one field changed it does not verify.
8. **Replay is honest.** A decision that held an erased person is reported as one that cannot be rebuilt whole. A decision that
   held nobody erased still rebuilds the same prompt.

Pass: every line above, with no count off by one, and at least 30 incidents.

**Reported, not conditions:** what the sealing leaves in the clear (the amount, which is a number and was not listed), and how
many people are written the same way wherever they appear (a person's token is the same in every record they are in, so a reader can
tell that two entries are about one person, though not who).

## What is not claimed

- **Only what was listed is sealed.** A name nobody listed stays readable. Free text that mentions a person, a number that
  identifies them, an amount with a date, and the shape of a record can still point at someone. Listing the personal texts is
  the operator's job and this claim cannot check it.
- **The key is the whole of erasure.** Destroying the key makes the token unreadable here. Nothing can show that every copy of the
  key, or a backup of the keyring, is gone. The receipt proves the record did not change and that no key you present opens it. It
  does not prove no other key exists.
- **Length is not hidden.** A text's length is shown rounded up to 16 bytes.
- **One person, one token.** The same text and key give the same token, so two entries about one person can be told to be about one
  person. A deployment that needs unlinkable entries keys each record separately and gives up erasing a person across records at once.
- **The cipher is built from HMAC-SHA-256 alone** (a synthetic-IV design), so a browser tab needs no library. It is checked here
  against RFC 4231 vectors and an independent implementation, and it is not a standardised cipher. It has had no outside
  review. A deployment that must follow a standard swaps it and keeps the token.
- **Erasing breaks replay, on purpose.** A decision that held an erased person cannot be replayed byte for byte, since the
  prompt cannot be rebuilt. The receipt says which.
- **Keys here are derived from the names so the run can be made again.** A real deployment draws them at random and keeps them
  apart from the record.
- Nothing here is legal advice, and nothing here says a deployment meets any law.
