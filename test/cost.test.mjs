import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workOut } from '../src/cost.mjs';

const base = { incidents: 12, hoursNow: 60, hoursBox: 12, rate: 80, annual: 20000 };

test('the arithmetic: today, with the box, saved, net, per incident, break-even', () => {
  const r = workOut(base);
  assert.deepEqual([r.ok, r.today, r.withBox, r.saved, r.net, r.perIncident, r.breakEven], [true, 57600, 11520, 46080, 26080, 3840, 20000 / 3840]);
  assert.equal(r.says, 'Today, reconstructing 12 incidents a year costs you 57,600; with a record and receipt, on your estimate, 11,520: a difference of 46,080 a year. After the 20,000 a year you would pay to run it, you are 26,080 ahead. One incident saves 3,840, so it pays for itself at 5.2 incidents a year.');
});

test('behind, level and no saving each say so', () => {
  const behind = workOut({ ...base, annual: 100000 });
  assert.equal(behind.net, -53920); assert.match(behind.says, /you are 53,920 behind\. One incident saves 3,840, so it pays for itself at 26 incidents a year\./);
  assert.match(workOut({ ...base, annual: 46080 }).says, /you are 0 ahead/);
  const none = workOut({ ...base, hoursBox: 60 });
  assert.equal(none.perIncident, 0); assert.equal(none.breakEven, null); assert.equal(none.saved, 0); assert.match(none.says, /one incident saves nothing, so there is no break-even\.$/);
  const worse = workOut({ ...base, hoursBox: 70 });
  assert.equal(worse.perIncident, -800); assert.equal(worse.breakEven, null); assert.equal(worse.saved, -9600); assert.match(worse.says, /a difference of -9,600 a year/);
  assert.equal(workOut({ ...base, annual: 0 }).breakEven, 0);
});

test('numbers typed into a box arrive as text and still count; blanks and negatives and words do not', () => {
  assert.equal(workOut({ incidents: '12', hoursNow: ' 60 ', hoursBox: '12', rate: '80', annual: '20000' }).net, 26080);
  const LABEL = { incidents: 'incidents per year', hoursNow: 'hours to reconstruct one today', hoursBox: 'hours with a record and receipt', rate: 'cost of one staff hour', annual: 'yearly cost to run it' };
  for (const k of Object.keys(base)) {
    for (const bad of ['', '  ', 'abc', -1, NaN, Infinity, null, undefined, {}, [], true]) {
      const r = workOut({ ...base, [k]: bad });
      assert.equal(r.ok, false, `${k}=${String(bad)}`); assert.equal(r.why, `Give a number, zero or more, for: ${LABEL[k]}.`);
    }
    assert.equal(workOut({ ...base, [k]: 0 }).ok, true, `${k}=0`);
  }
  assert.equal(workOut({ incidents: 'x', hoursNow: -2, hoursBox: 1, rate: 1, annual: 1 }).why, 'Give a number, zero or more, for: incidents per year; hours to reconstruct one today.');
});

test('fuzz: whatever it is given, it never throws and never answers a number it was not given', () => {
  const junk = [undefined, null, 0, -0, 1, -1, 1e308, 1e309, NaN, '', 'x', '1e3', [], [1], {}, { valueOf: () => 3 }, Symbol.iterator.toString(), true, 12n.toString()];
  for (const a of junk) for (const b of junk) {
    assert.doesNotThrow(() => workOut({ incidents: a, hoursNow: b, hoursBox: a, rate: b, annual: a }));
    assert.doesNotThrow(() => workOut(a)); assert.doesNotThrow(() => workOut({ incidents: a }));
  }
  assert.equal(workOut(undefined).ok, false); assert.equal(workOut(null).ok, false); assert.equal(workOut('x').ok, false);
  assert.equal(workOut({ incidents: '1e3', hoursNow: 1, hoursBox: 0, rate: 1, annual: 0 }).today, 1000);
});
