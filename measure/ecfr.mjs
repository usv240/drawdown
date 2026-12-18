// eCFR clause check: is the rule Drawdown's deadline engine encodes still the
// rule in force?
//
// Reads 47 CFR 54.514 from the official eCFR API (ecfr.gov) and checks:
//   1. the section has not been amended since the version the engine was
//      written against (published 19 May 2026 at 91 FR 29070, in force from
//      18 Jun 2026; eCFR lists both dates);
//   2. every phrase the engine depends on is still in the text;
//   3. every clause the engine cites (RULES in app/src/lib/deadlines.js) exists.
// Exit code 0 means the engine matches the current rule; 1 means a person must
// re-read the rule before the next release.
//
// Run: node measure/ecfr.mjs            (from the drawdown folder)
import { RULES } from '../app/src/lib/deadlines.js';

const SECTION = '54.514';
const KNOWN_AMENDMENT = '2026-06-18'; // 91 FR 29070, in force 18 Jun 2026
const API = 'https://www.ecfr.gov/api/versioner/v1';

// The phrases the engine's arithmetic relies on, with what depends on each.
const PHRASES = [
  ['by the latest of', 'invoice deadline is the latest of (a)(1) to (a)(4)'],
  ['(1) 120 days after the last day to receive service', 'computeInvoiceDeadline: sdd + 120'],
  ['(2) 120 days after the date of the Funding Commitment Decision Letter', 'computeInvoiceDeadline: fcdl + 120'],
  ['(3) 120 days after the date of the Revised Funding Commitment Decision Letter', 'explainDifference: revised letter'],
  ['(4) 60 days after the date of the first notification of a denial or reduction', 'explainDifference: (a)(4) note'],
  ['one-time extension', 'one extension only; then the waiver lane'],
  ['within 15 days after, the deadline', 'last day to ask = deadline + 15'],
  ['shall grant a 120-day extension', 'extended deadline = deadline + 120'],
  ['The Commission may find good cause for a waiver', 'Waiver only lane'],
];

async function get(url) {
  // eCFR requires a compressed response; Node's fetch sends Accept-Encoding by default.
  const res = await fetch(url, { headers: { Accept: '*/*' } });
  if (!res.ok) throw new Error(`eCFR returned HTTP ${res.status} for ${url}`);
  return res;
}

const versions = await (await get(`${API}/versions/title-47.json?part=54&section=${SECTION}`)).json();
const dates = versions.content_versions.filter((v) => v.identifier === SECTION && v.substantive).map((v) => v.amendment_date).sort();
const latest = dates[dates.length - 1];

// eCFR serves the text up to its "up to date as of" day for the title.
const title = (await (await get(`${API}/titles.json`)).json()).titles.find((t) => t.number === 47);
const asOf = title.up_to_date_as_of;
const xml = await (await get(`${API}/full/${asOf}/title-47.xml?part=54&section=${SECTION}`)).text();
const text = xml.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

let failed = 0;
const line = (ok, what, detail) => {
  if (!ok) failed += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${detail ? `  (${detail})` : ''}`);
};

console.log(`47 CFR ${SECTION}, eCFR up to date as of ${asOf}; amendments on record: ${dates.join(', ')}\n`);
line(latest === KNOWN_AMENDMENT, `last amendment is ${KNOWN_AMENDMENT}`, latest === KNOWN_AMENDMENT ? null : `found ${latest}: re-read the rule`);
for (const [phrase, use] of PHRASES) line(text.includes(phrase), `"${phrase}"`, use);
for (const [key, rule] of Object.entries(RULES)) {
  const m = /54\.514\(([a-z])\)(?:\((\d)\))?/.exec(rule.cite);
  if (!m) continue; // the Form 486 rule lives elsewhere (54.520)
  const marker = m[2] ? `(${m[2]})` : `(${m[1]})`;
  line(text.includes(`${marker} `), `RULES.${key} cites ${rule.cite}`, 'clause present');
}
console.log(`\n${failed ? `${failed} check(s) failed` : 'The engine matches the rule in force.'}`);
process.exitCode = failed ? 1 : 0;
