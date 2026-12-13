// cost.mjs — the arithmetic behind "your numbers": what reconstructing an agent incident costs you today, against what it would cost
// with a record and a receipt. Every input is the buyer's own: this file has no figure of its own and guesses none.
//
//   workOut({ incidents, hoursNow, hoursBox, rate, annual })
//     → { ok: false, why }                      when an input is missing, not a number, or negative
//     → { ok: true, today, withBox, saved, net, perIncident, breakEven, says }
//        today        = incidents × hoursNow × rate          (what reconstruction costs you each year now)
//        withBox      = incidents × hoursBox × rate
//        saved        = today − withBox
//        net          = saved − annual                        (after what you would pay to run and support it)
//        perIncident  = (hoursNow − hoursBox) × rate          (what one incident saves)
//        breakEven    = incidents per year at which saved = annual, or null when one incident saves nothing
// Pure and total: it never throws, whatever it is given.
const num = (x) => (typeof x === 'number' ? x : typeof x === 'string' && x.trim() !== '' ? Number(x) : NaN);
const LABEL = { incidents: 'incidents per year', hoursNow: 'hours to reconstruct one today', hoursBox: 'hours with a record and receipt', rate: 'cost of one staff hour', annual: 'yearly cost to run it' };
const money = (n) => `${n < 0 ? '-' : ''}${Math.round(Math.abs(n)).toLocaleString('en-GB')}`;

export function workOut(i) {
  const v = { incidents: num(i?.incidents), hoursNow: num(i?.hoursNow), hoursBox: num(i?.hoursBox), rate: num(i?.rate), annual: num(i?.annual) };
  const bad = Object.keys(v).filter((k) => !(Number.isFinite(v[k]) && v[k] >= 0));
  if (bad.length > 0) return { ok: false, why: `Give a number, zero or more, for: ${bad.map((x) => LABEL[x]).join('; ')}.` };
  const today = v.incidents * v.hoursNow * v.rate, withBox = v.incidents * v.hoursBox * v.rate, saved = today - withBox, net = saved - v.annual, perIncident = (v.hoursNow - v.hoursBox) * v.rate;
  const breakEven = perIncident > 0 ? v.annual / perIncident : null;
  const says = `Today, reconstructing ${v.incidents} incidents a year costs you ${money(today)}; with a record and receipt, on your estimate, ${money(withBox)}: a difference of ${money(saved)} a year. After the ${money(v.annual)} a year you would pay to run it, ${net >= 0 ? `you are ${money(net)} ahead` : `you are ${money(-net)} behind`}. `
    + (breakEven === null ? 'On your hours, one incident saves nothing, so there is no break-even.' : `One incident saves ${money(perIncident)}, so it pays for itself at ${Math.round(breakEven * 10) / 10} incidents a year.`);
  return { ok: true, today, withBox, saved, net, perIncident, breakEven, says };
}

export default { workOut };
