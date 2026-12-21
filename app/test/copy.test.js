// The copy check: every sentence a person reads in Drawdown follows the
// writing rules. No emojis, no em or en dashes, sentence case on headings,
// tabs and buttons, and customer copy never says "wrong", "error",
// "mistake", "lost" or "missed" (money is "not invoiced yet").
//
// It reads the "i" registry, the screens' text and the strings the view
// helpers and Rovo answers return.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { INFO } from '../src/lib/info.js';
import { MEASURED, REASONS } from '../src/lib/evidence.js';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const FRONTEND = readdirSync(new URL('../src/frontend/', import.meta.url)).map((f) => [`frontend/${f}`, src(`../src/frontend/${f}`)]);
const LIBS = ['bookView', 'billView', 'agentView', 'extension', 'evidence', 'reminders', 'bills', 'csv', 'deadlines', 'lanes', 'privacy']
  .map((f) => [`lib/${f}.js`, src(`../src/lib/${f}.js`)]);

// Prose a person reads: JSX text between tags, and quoted strings that hold
// a sentence (at least three words). Code identifiers never have spaces.
function prose(text) {
  const out = [];
  const noComments = text.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of noComments.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</g)) out.push(m[1].trim());
  for (const m of noComments.matchAll(/(['"`])((?:(?!\1)[^\\\n]|\\.){12,}?)\1/g)) {
    if (m[2].trim().split(/\s+/).length >= 3) out.push(m[2]);
  }
  // Drop anything that is code, not a sentence (a match that ran across code).
  const code = /=>|\(\{|\);|\n|\.then\(|\|\||\?\.|\[\d\]|\.length/;
  return out.filter((p) => p && !code.test(p));
}

const ALL = [
  ...Object.entries(INFO).map(([k, v]) => [`INFO.${k}`, v]),
  ...MEASURED.flatMap((m) => Object.values(m).map((v) => ['MEASURED', v])),
  ...Object.values(REASONS).flatMap((r) => [['REASONS', r.label], ['REASONS', r.text]]),
  ...[...FRONTEND, ...LIBS].flatMap(([f, t]) => prose(t).map((p) => [f, p])),
];

test('the copy check reads enough text to mean something', () => {
  assert.ok(ALL.length > 300, `only ${ALL.length} strings found`);
});

test('no em dashes, en dashes or emojis anywhere a person reads', () => {
  for (const [where, s] of ALL) {
    assert.ok(!/[–—]/.test(s), `${where} has a dash: ${s}`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(s), `${where} has an emoji: ${s}`);
  }
});

test('customer copy never says wrong, error, mistake, lost or missed', () => {
  const banned = /\b(wrong|errors?|mistakes?|lost|missed)\b/i;
  const hits = [];
  for (const [where, s] of ALL) {
    // Code that reads an `error` field is not copy: skip interpolations.
    const text = s.replace(/\$\{[^}]*\}/g, '');
    if (banned.test(text)) hits.push(`${where}: ${text}`);
  }
  assert.deepEqual(hits, []);
});

// Words that keep their capital inside a sentence-case label.
const PROPER = new Set(['USAC', 'EPC', 'FRN', 'FRNs', 'Jira', 'MCP', 'Rovo', 'ESC', 'Region', 'CRN', 'BEN', 'BENs', 'BEAR', 'Form', 'CSV', 'FCC', 'Drawdown', 'E-Rate', 'Customer', 'Service', 'Paid', 'I', 'Camden', 'City', 'School', 'District', 'New', 'York', 'Public', 'Library', 'JSON', 'Open', 'Data', 'Atlassian', 'Administration', 'Forge', 'Invoice', 'Deadline', 'Date', 'Extension', 'Request', 'SPI']);

test('headings, tabs and buttons are in sentence case', () => {
  const labels = [];
  for (const [f, t] of FRONTEND) {
    for (const m of t.matchAll(/<(Heading|Tab|Button|LoadingButton|SectionMessageAction|ModalTitle)\b[^>]*>([^<{]+)/g)) labels.push([f, m[2].trim()]);
  }
  assert.ok(labels.length > 20, 'labels found');
  for (const [f, label] of labels) {
    const words = label.split(/\s+/).slice(1).filter((w) => /^[A-Z][a-z]/.test(w));
    const odd = words.filter((w) => !PROPER.has(w.replace(/[^\w-]/g, '')));
    assert.deepEqual(odd, [], `${f}: "${label}" is not sentence case`);
  }
});
