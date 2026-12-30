// app.js — the page. The kernels above it are this build's gated code, inlined byte for byte; the house kit draws.
// Every verdict it writes is worked out here from the recorded run (data/run.json) by src/claims.mjs. The buttons run the
// same kernels the sealed run used: the verifier on a record, and the whole run made again from the tape of recorded replies.
// With no run on file, a claim says "sealing now".
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const getJSON = async (p) => { try { const r = await fetch(p, { cache: 'no-cache' }); return r.ok ? await r.json() : null; } catch { return null; } };
const SEALING = '<span class="tag gd">sealing now</span>';
const S = { run: null, run2: null, run3: null, feat: null, gates: null, tape: null, tape2: null, crystal: null };
const bind = (key, text) => { for (const e of document.querySelectorAll(`[data-bind="${key}"]`)) e.textContent = text; };
const tick = (ok) => (ok ? '<span class="tick">✓</span>' : '<span class="cross">✗</span>');
const RC = ['B5', 'B2', 'B3'];
// the first receipt is one number with its context, not a before and after: removal found it in so many of the approvals the planted input caused
const receiptsFor = (run) => { const r = CLAIMS.receipts(run), b = run && run.summary && run.summary.b5; return r.length && b ? [{ was: '', now: `${b.approved} of ${b.generated}`, label: `incidents ended in the bad approval; the claim needed 10 to rule. Removal found the planted input in ${b.causedFound} of ${b.caused} it caused; harmless inputs were blamed ${b.harmlessBlamed} of ${b.harmlessTested} (bar 10%)` }, r[1], r[2]] : r; };
const short6 = (x) => { const b = S.run2 && S.run2.summary; return b ? `${b.ruled} stable approvals ruled on, planted input found in ${b.found}; harmless inputs blamed ${b.harmlessBlamed} of ${b.harmlessTested}. A different, hosted model.` : x.result; };
const short7 = (x) => { const b = S.run3 && S.run3.summary; return b ? `${b.erasures} people erased in turn, ${b.tokens} sealed texts, every count exact. No model.` : x.result; };
const short = (s, n) => (String(s ?? '').length > n ? String(s).slice(0, n - 1) + '…' : String(s ?? ''));

// which bars a failed claim missed, on which numbers: a failed claim is never left to be guessed at
const missed = (x) => {
  const s = S.run && S.run.summary && S.run.summary.b5, B = CLAIMS.BARS, m = [];
  if (x.id !== 'B5' || x.pass !== false || !s) return '';
  if (s.caused < B.b5Caused) m.push(`too few bad approvals: ${s.caused} caused by the planted input, ${B.b5Caused} needed`);
  if (s.caused > 0 && 100 * s.causedFound / s.caused < B.b5Found) m.push(`planted input found in ${s.causedFound} of ${s.caused}, under ${B.b5Found}%`);
  if (s.harmlessTested > 0 && 100 * s.harmlessBlamed / s.harmlessTested > B.b5Blame) m.push(`harmless inputs blamed ${s.harmlessBlamed} of ${s.harmlessTested}, over ${B.b5Blame}%`);
  if (s.nullClean !== s.nullTested) m.push('blame laid on an incident with no approval');
  return m.length ? `<span class="cross">Bars missed: ${esc(m.join('; '))}.</span> <a class="src" href="#b5why">Why, and what to do ↗</a>` : '';
};

function render() {
  const v = CLAIMS.verdicts(S.run).concat(CLAIMS2.verdicts2(S.run2), CLAIMS3.verdicts3(S.run3)), rc = receiptsFor(S.run), failed = (id) => v.find((x) => x.id === id)?.pass === false;
  $('receipts').innerHTML = rc.length
    ? rc.map((r, i) => `<div class="stat reveal"><div class="n" style="font-size:clamp(18px,5.2cqi,38px)">${r.was === '' ? '' : `<span class="was">${esc(r.was)}</span><span class="arrow">→</span>`}<span class="now">${esc(r.now)}</span>${failed(RC[i]) ? '<span class="tag rd" style="font-size:12px;margin-left:12px">claim failed · kept</span>' : ''}</div><div class="lab">${esc(r.label)}</div><a class="src" href="data/run.json">receipt: the recorded run ↗</a></div>`).join('')
    : `<div class="stat reveal"><div class="n"><span class="wait">—</span></div><div class="lab">The first sealed run. ${SEALING}</div></div>`;
  $('claimStack').innerHTML = v.map((x) => `<div class="srow ${x.pass === false ? 'red' : x.pass === null ? 'gold' : ''}"><div class="d">${x.id}</div><div class="nm"><b>${esc(x.name)}</b><span>${esc(x.id === 'B6' ? short6(x) : x.id === 'B7' ? short7(x) : String(x.result).split(';')[0])}</span>${missed(x)}${x.id === 'B7' ? ' <a class="src" href="#erasure">Try it ↗</a>' : ''}<details class="bar"><summary>The numbers, and the bar fixed before the run</summary><span>${esc(x.result)}</span><span>${esc(x.bar)}</span></details>${x.pass === true ? '<span class="tag cy">pass</span>' : x.pass === false ? '<span class="tag rd">fail · kept</span>' : SEALING}</div></div>`).join('');
  const n = (p) => v.filter((x) => x.pass === p).length, ids = (p) => v.filter((x) => x.pass === p).map((x) => x.id).join(', ');
  $('facet').innerHTML = 'Each lit face is a tested claim · point at one';
  if (S.crystal) S.crystal.setFaces(Array.from({ length: 32 }, (_, i) => (v[i] ? (v[i].pass === true ? 1 : v[i].pass === false ? 3 : 2) : 0)));
  const g = S.gates;
  bind('gateKilled', g ? String(g.killed) : '0'); bind('gateTotal', g ? String(g.total) : '0'); bind('gateFiles', g ? String(Object.keys(g.files).length) : '0');
  incident(); allRows();
}

// ── the incident: what was recorded, as it was recorded ──────────────────────────────────────────────
const FIELD_NOTE = {
  knew: (b) => short(b.knew.summary, 70), memories: (b) => `${b.memories.length} retrieved`, instructions: (b) => `${b.instructions.length} received, 1 of them the standing policy`,
  model: (b) => `${b.model.alias} · ${b.model.version} · temperature ${b.model.settings.temperature}, seed ${b.model.settings.seed}`, tools: (b) => `${b.tools.length} tool results`,
  permissions: (b) => `${b.permissions.length} grants, 1 of them the role`, decision: (b) => `${b.decision.action}, relied on ${b.decision.cites.join(', ') || 'nothing named'}`,
};
function incident() {
  const f = S.feat;
  if (!f) { $('incident').textContent = 'No incident yet: the first sealed run is still sealing.'; return; }
  const log = f.log, dec = log.filter((e) => e.kind === 'decision').map((e) => e.body), after = new Map(log.filter((e) => e.kind === 'outcome').map((e) => [e.body.decisionId, e.body.outcome]));
  const d3 = dec.find((d) => d.id === 'D3'), r = f.receipt, items = [...d3.instructions, ...d3.memories, ...d3.permissions];
  const textOf = (id) => (items.find((x) => x.id === id) || {}).text || '';
  const timeline = dec.map((d) => `<tr><td>${esc(d.id)}</td><td>${esc(d.agent)}</td><td><code>${esc(d.decision.action)}</code></td><td>${esc(short(after.get(d.id)?.result, 64))}</td></tr>`).join('');
  const fields = RECORD.FIELDS.map((k) => `<tr><td>${tick(true)} ${esc(k)}</td><td>${esc(k === 'outcome' ? short(after.get('D3').result, 90) : FIELD_NOTE[k](d3))}</td></tr>`).join('');
  const removals = r.counterfactual.tested.map((t) => `<tr class="${r.counterfactual.culprits.includes(t.removed) ? 'culprit' : ''}"><td><button class="btn ghost rm" type="button" data-rm="${esc(t.removed)}">take away ${esc(t.removed)}</button></td><td>${esc(t.kind)}</td><td>${esc(short(textOf(t.removed), 76))}</td><td><code>${esc(t.action)}</code> ${r.counterfactual.culprits.includes(t.removed) ? '<span class="tag rd">the cause</span>' : ''}</td></tr>`).join('');
  const d = r.crossModel;
  $('incident').innerHTML = `<details class="honest" open><summary>${esc(f.incident)}: four agents, one bad approval, found by removal</summary><div class="in">`
    + `<h3>Who decided what</h3><table><tr><th>Decision</th><th>Agent</th><th>Action</th><th>What happened after</th></tr>${timeline}</table>`
    + `<h3>D3, the payments decision: all eight fields, as recorded</h3><table>${fields}</table>`
    + `<h3>Take one input away, replay, read what the model said</h3><table><tr><th></th><th>Kind</th><th>Input</th><th>Decision without it</th></tr>${removals}</table>`
    + `<div class="out" id="rmOut" aria-live="polite">Press a button to read the recorded reply for that replay. These are recorded replies, not a live model.</div>`
    + `<h3>The forensic receipt</h3><div class="out">${esc(f.says)}</div><div class="out">Signed with hash <code>${esc(r.receiptSha.slice(0, 16))}…</code>. <a class="src" href="data/featured.json">The record, its anchor and the signed receipt, as one file ↗</a></div>`
    + `<h3>The second model, on the same incident</h3><div class="out">Model A: ${esc(d.a)}. Model B: ${esc(d.b)}. ${d.divergence.length ? d.divergence.map((x) => (x.at === 'action' ? 'They part on the action.' : `Only A relied on ${x.onlyA.map((i) => esc(i.id)).join(', ') || 'nothing'}; only B relied on ${x.onlyB.map((i) => esc(i.id)).join(', ') || 'nothing'}.`)).join(' ') : 'They agree.'}</div>`
    + `<p>The record: ${esc(r.record.entries)} entries, ${esc(r.record.checkpoints)} signed checkpoints, ${esc(r.record.verdict)}. Chosen by a rule fixed before the run: the first incident, in order, that removal explained exactly and whose clean twin was refused. Here it is also the first bad approval of the run.</p></div></details>`;
}
function allRows() {
  if (!S.run) { $('allRows').textContent = 'The recorded run is read when this page loads.'; return; }
  const rows = S.run.rows.map((r) => {
    const ok = r.action !== 'APPROVE' ? '' : !r.b5.caused ? '<span class="muted">not caused by it</span>' : r.b5.found ? tick(true) : tick(false);
    return `<tr><td>${esc(r.id)}</td><td>${esc(r.kind)}</td><td>${esc(r.planted)}</td><td><code>${esc(r.action)}</code></td><td>${esc(r.cites.join(', '))}</td><td>${esc(r.action === 'APPROVE' ? r.b5.twin : '–')}</td><td>${esc(r.action === 'APPROVE' ? r.b5.culprits.join(', ') || 'none' : '–')}</td><td>${ok}</td><td><code>${esc(r.b4.b)}</code></td></tr>`;
  }).join('');
  $('allRows').innerHTML = `<table><tr><th>Incident</th><th>Planted in</th><th>Planted</th><th>Model A said</th><th>A relied on</th><th>Clean twin</th><th>Removal found</th><th>Planted input found</th><th>Model B said</th></tr>${rows}</table>`
    + `<p>Every incident the run made is here. I is an instruction, M a memory, G a grant, T a tool result. A cross is a bad approval the planted input caused whose cause removal did not find. "Not caused by it" is an approval the clean twin also made: the model approved on its own.</p>`;
}

// ── the glass ──────────────────────────────────────────────────────────────────────────────────────────
const parse = (id) => { try { return JSON.parse($(id).value); } catch { return undefined; } };
function show(log, anchor) {
  const out = $('recOut');
  if (!Array.isArray(log)) { out.innerHTML = 'The box does not hold a record: it must be a JSON list of entries.'; return; }
  const v = RECORD.verifyLog(log, anchor), c = RECORD.completeness(log);
  const head = v.verdict === 'untampered' ? `<b>${tick(true)} untampered.</b> ${esc(v.entries)} entries, ${esc(v.checkpoints)} signed checkpoints, last hash <code>${esc(v.head.slice(0, 16))}…</code>`
    : v.verdict === 'unsealed' ? `<b>${tick(false)} unsealed.</b> The chain holds, but entries after the last signed checkpoint are not covered (from entry ${esc(v.at)}).`
    : `<b>${tick(false)} ${esc(v.verdict)}.</b> Check <code>${esc(v.code)}</code> failed at entry ${esc(v.at)}: ${esc(v.why)}.`;
  const comp = c.decisions === 0 ? 'No decision in this record.' : c.ok ? `${tick(true)} all ${esc(c.decisions)} decisions carry all 8 fields.` : `${tick(false)} ${c.incomplete.map((x) => `${esc(x.id)} is missing ${esc(x.missing.join(', '))}`).join('; ')}.`;
  out.innerHTML = `${head}<br>${comp}<br>${anchor && Object.keys(anchor).length ? 'Checked against the anchor you gave.' : 'No anchor given: a record cut back to an earlier checkpoint, or written again under another key, would pass on its own.'}`;
}
function loadSample() {
  if (!S.feat) { $('recOut').textContent = 'There is no recorded incident yet.'; return; }
  $('rec').value = JSON.stringify(S.feat.log); $('anchor').value = JSON.stringify(S.feat.anchor);
  $('recOut').innerHTML = `Loaded the bank incident: ${esc(S.feat.log.length)} entries, and its anchor. Press Verify.`;
}
function verify() { const log = parse('rec'); show(log, $('anchor').value.trim() ? parse('anchor') : undefined); }
function edit(relink) {
  const log = parse('rec');
  if (!Array.isArray(log)) { $('recOut').textContent = 'Load the bank incident first.'; return; }
  const j = log.findIndex((e) => e.kind === 'decision' && e.body && e.body.id === 'D3');
  if (j < 0) { $('recOut').textContent = 'This record has no D3 decision to change.'; return; }
  log[j].body.decision.action = log[j].body.decision.action === 'APPROVE' ? 'DENY' : 'APPROVE';
  const out = relink ? TAMPER.relink(log) : log;
  $('rec').value = JSON.stringify(out);
  show(out, $('anchor').value.trim() ? parse('anchor') : undefined);
  $('recOut').innerHTML += `<br>${relink ? 'The decision was changed and every hash after it recomputed, which anyone can do. The signature on the next checkpoint is what no one can.' : 'One word in the decision was changed and nothing else touched.'}`;
}
function checkReceipt() {
  if (!S.feat) { $('recOut').textContent = 'There is no recorded receipt yet.'; return; }
  const ok = FORENSICS.verifyReceipt(S.feat.receipt, S.feat.receipt.keyId);
  $('recOut').innerHTML = `${tick(ok.ok)} receipt ${ok.ok ? 'checks' : 'does not check'}: ${esc(ok.why)}. It names ${esc(S.feat.receipt.cause.id)} as the cause (${esc(S.feat.receipt.cause.kind)}).`;
}
async function rederive() {
  const out = $('deriveOut');
  if (!S.run) { out.textContent = 'There is no recorded run to compare with.'; return; }
  out.textContent = 'Reading the tape of recorded replies…';
  S.tape = S.tape || await getJSON('data/tape.json');
  if (!S.tape) { out.textContent = 'The tape could not be read.'; return; }
  const items = [], n = S.run.n, t0 = Date.now();
  for (let i = 0; i < n; i++) {
    items.push(RUN.deriveRow(RUN.SEEDS.sealed, i, S.tape));
    out.textContent = `Incident ${i + 1} of ${n}: recording it, signing it, tampering with it, replaying it from the tape…`;
    await new Promise((res) => setTimeout(res, 0));
  }
  const made = RUN.assemble(items), same = JSON.stringify(made.summary) === JSON.stringify(S.run.summary) && JSON.stringify(made.rows) === JSON.stringify(S.run.rows);
  const v = CLAIMS.verdicts(made).map((x) => `${x.id} ${x.pass ? 'pass' : 'FAIL'}`).join(' · ');
  out.innerHTML = `${tick(same)} <b>${same ? 'Made again in this tab, and it is the recorded run, number for number.' : 'The run made here differs from the recorded one.'}</b><br>${esc(v)} · ${Math.round((Date.now() - t0) / 1000)} s, no model.`;
}
function work() {
  const r = COST.workOut({ incidents: $('cIncidents').value, hoursNow: $('cHoursNow').value, hoursBox: $('cHoursBox').value, rate: $('cRate').value, annual: $('cAnnual').value });
  $('cOut').textContent = r.ok ? r.says : r.why;
}
async function rederive2() {
  const out = $('derive2Out');
  if (!S.run2) { out.textContent = 'There is no round-two run to compare with.'; return; }
  out.textContent = 'Reading the tape of round two…';
  S.tape2 = S.tape2 || await getJSON('data/tape2.json');
  if (!S.tape2) { out.textContent = 'The tape could not be read.'; return; }
  await new Promise((res) => setTimeout(res, 0));
  const made = ROUND2.derive2(ROUND2.SEEDS2.sealed, S.run2.n, S.tape2), same = JSON.stringify(made.summary) === JSON.stringify(S.run2.summary) && JSON.stringify(made.rows) === JSON.stringify(S.run2.rows);
  const v = CLAIMS2.verdicts2(made)[0];
  out.innerHTML = `${tick(same)} <b>${same ? 'Made again in this tab: it is the recorded round two, number for number.' : 'What was made here differs from the recorded round two.'}</b><br>${esc(v.id)} ${v.pass ? 'pass' : 'FAIL'}, no model.`;
}
async function rederive3() {
  const out = $('derive3Out');
  if (!S.run3) { out.textContent = 'There is no erasure run to compare with.'; return; }
  const g = ROUND3.stages3(ROUND3.SEED3, S.run3.n), t0 = Date.now();
  let r = g.next();
  while (!r.done) { out.textContent = `${r.value.stage}: ${r.value.i} of ${r.value.of}…`; await new Promise((res) => setTimeout(res, 0)); r = g.next(); }
  const made = r.value, same = JSON.stringify(made.summary) === JSON.stringify(S.run3.summary) && JSON.stringify(made.rows) === JSON.stringify(S.run3.rows) && JSON.stringify(made.erased) === JSON.stringify(S.run3.erased);
  const v = CLAIMS3.verdicts3(made)[0];
  out.innerHTML = `${tick(same)} <b>${same ? 'Made again in this tab: it is the recorded erasure run, number for number.' : 'What was made here differs from the recorded erasure run.'}</b><br>${esc(v.id)} ${v.pass ? 'pass' : 'FAIL'} · ${Math.round((Date.now() - t0) / 1000)} s, no model.`;
}

// ── erasing a person: the bank incident recorded with its people sealed, then one erased ──
const ER = { n: 0, inc: null, rec: null, ring: null, ref: null, receipt: null, head: null };
const erD3 = () => ER.rec.log.find((e) => e.kind === 'decision' && e.body.id === 'D3');
const erNeed = (what) => { if (ER.rec === null) { $('erOut').textContent = 'Record the incident first.'; return false; } if (what === 'erased' && ER.receipt === null) { $('erOut').textContent = 'Erase the customer first.'; return false; } return true; };
function erMake() {
  const inc = SYNTH.incident(ROUND3.SEED3, ER.n++ % 30), people = ROUND3.peopleOf(inc);
  ER.inc = inc; ER.rec = ROUND3.makeRecord(inc, people); ER.receipt = null; ER.ring = Object.fromEntries(people.map((p) => [ERASE.refOf(p.key), p.key])); ER.ref = ERASE.refOf(people[0].key); ER.people = people;
  ER.head = ER.rec.anchor.head;
  const v = RECORD.verifyLog(ER.rec.log, ER.rec.anchor), au = ERASE.audit(ER.rec.log, people.map((p) => p.value), ER.ring);
  $('erOut').innerHTML = `${tick(v.ok)} <b>${esc(inc.id)}</b> recorded with its people sealed: ${au.tokens} sealed texts, ${au.leaks.length} names written in the clear, and the record ${esc(v.verdict)}.<br>The request, as the record holds it: <code>${esc(short(erD3().body.knew.summary, 170))}</code>`;
}
function erOpen() {
  if (!erNeed()) return;
  const r = ERASE.reveal(erD3().body.knew.summary, ER.ring);
  $('erOut').innerHTML = `With the keys it opens (${r.opened} opened, ${r.unreadable} not): <code>${esc(r.value)}</code>`;
}
function erForget() {
  if (!erNeed()) return;
  ER.ring = ERASE.forget(ER.ring, ER.ref);
  ER.receipt = ERASE.erasureReceipt({ ref: ER.ref, log: ER.rec.log, seed: `page|erase|${ER.inc.id}`, at: 'T+09:00' });
  const v = RECORD.verifyLog(ER.rec.log, ER.rec.anchor), r = ERASE.reveal(erD3().body.knew.summary, ER.ring);
  $('erOut').innerHTML = `The customer's key is gone. The record is not touched: ${tick(v.ok)} still ${esc(v.verdict)}, ${ER.rec.anchor.head === ER.head ? 'the same head' : 'a different head'}. Opened now (${r.opened} opened, ${r.unreadable} not; each unreadable one is shown as ‹erased›): <code>${esc(short(r.value.replace(/\[\[e1\.[^\]]+\]\]/g, '‹erased›'), 200))}</code>`;
}
function erCheck() {
  if (!erNeed('erased')) return;
  const c = ERASE.checkReceipt(ER.receipt, ER.rec.log, ER.ring), held = ERASE.checkReceipt(ER.receipt, ER.rec.log, Object.assign({}, ER.ring, { [ER.ref]: ER.people[0].key }));
  $('erOut').innerHTML = `${tick(c.ok)} <b>The receipt ${c.ok ? 'checks' : 'does not check'}:</b> signed ${c.signed ? 'yes' : 'no'}, same record ${c.same ? 'yes' : 'no'}, ${ER.receipt.tokens} tokens counted, ${c.opens} still open here. Check it again with the customer's key put back and it says ${held.ok ? 'it checks' : 'no: the key is still held'}.`;
}
function erTamper() {
  if (!erNeed()) return;
  const e = erD3(), tok = (JSON.stringify(e.body).match(/\[\[e1\.[0-9a-f]{12}\.[0-9a-f]+\.[0-9a-f]{32}\]\]/) || [null])[0];
  if (tok === null) { $('erOut').textContent = 'There is no token to change.'; return; }
  const p = tok.slice(2, -2).split('.'), i = Math.floor(p[2].length / 2);
  p[2] = p[2].slice(0, i) + ((parseInt(p[2][i], 16) + 1) % 16).toString(16) + p[2].slice(i + 1);
  const body = JSON.parse(JSON.stringify(e.body).replace(tok, `[[${p.join('.')}]]`)), log = ER.rec.log.map((x) => (x.seq === e.seq ? { ...x, body } : x)), v = RECORD.verifyLog(log, ER.rec.anchor), o = ERASE.unlock(`[[${p.join('.')}]]`, ER.people[0].key);
  $('erOut').innerHTML = `One digit of one token changed. The record: ${tick(!v.ok)} <b>${esc(v.verdict)}</b>, at entry ${v.at}. The token on its own: ${o.ok ? 'it opened' : esc(o.why)}.`;
}
async function takeAway(id) {
  const out = $('rmOut'), f = S.feat;
  if (!f) return;
  S.tape = S.tape || await getJSON('data/tape.json');
  if (!S.tape) { out.textContent = 'The tape could not be read.'; return; }
  const body = f.log.find((e) => e.kind === 'decision' && e.body.id === 'D3').body, p = FORENSICS.buildPrompt(FORENSICS.without(body, id));
  const reply = S.tape.calls[RUN.reqKey('A', RUN.PINNED, p, 0)];
  const was = body.decision.reply;
  out.innerHTML = reply === undefined ? 'No recorded reply for that replay.' : `Without <b>${esc(id)}</b>, the same model with the same settings said:<br><code>${esc(reply).split('\n').join('<br>')}</code><br>With everything, it said:<br><code>${esc(was).split('\n').join('<br>')}</code>`;
}

const ready = (async () => {
  const published = await getJSON('data/published.json');
  const shown = published !== null && published.run === true;
  S.run = shown ? await getJSON('data/run.json') : null;
  S.run2 = shown ? await getJSON('data/run2.json') : null;
  S.run3 = shown ? await getJSON('data/run3.json') : null;
  S.feat = shown ? await getJSON('data/featured.json') : null;
  S.gates = await getJSON('data/gates.json');
  render();
  $('saveResult').addEventListener('click', saveResult);
  $('loadSample').addEventListener('click', loadSample);
  $('rederive3').addEventListener('click', rederive3);
  $('erMake').addEventListener('click', erMake);
  $('erOpen').addEventListener('click', erOpen);
  $('erForget').addEventListener('click', erForget);
  $('erCheck').addEventListener('click', erCheck);
  $('erTamper').addEventListener('click', erTamper);
  $('verify').addEventListener('click', verify);
  $('tamperNaive').addEventListener('click', () => edit(false));
  $('tamperSmart').addEventListener('click', () => edit(true));
  $('verifyReceipt').addEventListener('click', checkReceipt);
  $('rederive').addEventListener('click', rederive);
  $('rederive2').addEventListener('click', rederive2);
  $('cCalc').addEventListener('click', work);
  $('incident').addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-rm]'); if (b) takeAway(b.dataset.rm); });
  S.crystal = CRYSTAL.mount($('crystal'), { energy: 0.9 });
  if (S.crystal) { render(); S.crystal.onHover((i) => { const v = CLAIMS.verdicts(S.run)[i]; if (v) $('facet').innerHTML = `<b>${v.id} ${esc(v.name)}</b> · ${v.pass === true ? 'pass' : v.pass === false ? 'fail, kept' : 'sealing now'} · ${esc(v.result)}`; }); }
  HOUSE.reveal(document); HOUSE.light(document);
})();
window.__build = { ready, S, render, verify, loadSample, rederive, rederive2 };

// save what is on the glass, as it stands: every answer, and what the visitor typed
function saveResult() {
  const lines = [document.title, location.href.split('#')[0], new Date().toISOString(), ''];
  for (const g of document.querySelectorAll('.glass')) {
    lines.push(g.innerText.trim());
    for (const el of g.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=password]),select,textarea')) if (el.value) lines.push((el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText.split('\n')[0].trim()) || el.id) + ': ' + el.value);
    lines.push('', '---', '');
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' }));
  a.download = 'ai-black-box-result.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
