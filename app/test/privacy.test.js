// Personal data in stored records: find every account ID, erase a closed
// account everywhere it is cached, and refresh a changed name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collectIds, eraseIds, renameIds, toReport, viewReport, isAccountId, PAIRS } from '../src/lib/privacy.js';
import { formatDate } from '../src/lib/dates.js';

const A = '712020:aaaaaaaa-1111-4222-8333-444444444444';
const B = '5b10a2844c20165700ede21g';
const C = '712020:cccccccc-1111-4222-8333-444444444444';

// One of each stored shape, as the app writes them.
const frnState = () => ({
  issueKey: 'EBOOK-12', snap: { frn: '2599040739', ben: '141234' },
  assignee: { accountId: A, displayName: 'Ana Ruiz' },
  extensionPrepared: { at: '2026-12-17T10:00:00.000Z', by: B, byName: 'Ben Okafor' },
  reminderLog: [{ key: 'd30', on: '2026-12-01', at: '2026-12-01T09:00:00.000Z', test: false, to: 'Ana Ruiz', toId: A }],
});
const indexChunk = () => [
  { frn: '2599040739', assignee: 'Ana Ruiz', assigneeId: A, lane: 'askExtension' },
  { frn: '2599013994', assignee: null, assigneeId: null, lane: 'invoiceNow' },
];
const bill = () => ({
  issueKey: 'EBOOK-1195', frn: '2599040739',
  override: { note: 'Vendor confirmed the date', by: B, byName: 'Ben Okafor', at: '2026-12-17T11:00:00.000Z' },
  filed: { by: A, byName: 'Ana Ruiz', at: '2026-12-17T12:00:00.000Z' },
});
const run = () => ({ id: 'r1', reason: 'manual', by: C, state: 'done' });
const config = () => ({ projectKey: 'EBOOK', crn: '16062048', reminders: { on: true, since: '2026-12-01', by: C, at: '2026-12-01T08:00:00.000Z' } });

test('an account ID is one token; reasons, FRN keys and names are not', () => {
  assert.equal(isAccountId(A), true);
  assert.equal(isAccountId(B), true);
  assert.equal(isAccountId('Ana Ruiz'), false);
  assert.equal(isAccountId('manual'), false);
  assert.equal(isAccountId(null), false);
});

test('collectIds finds every stored account ID and nothing else', () => {
  const ids = collectIds([frnState(), indexChunk(), bill(), run(), config()]);
  assert.deepEqual([...ids].sort(), [A, B, C].sort());
  // A scheduled run has no person, and an FRN or a project key is never taken for one.
  assert.equal(collectIds({ id: 'r2', reason: 'scheduled', by: null, frn: '2599040739', projectKey: 'EBOOK' }).size, 0);
});

test('eraseIds removes a closed account and its cached name from every shape', () => {
  const closed = new Set([A]);
  const st = eraseIds(frnState(), closed);
  assert.equal(st.changed, true);
  assert.equal(st.value.assignee, null, 'the owner becomes "no owner"');
  assert.deepEqual(st.value.reminderLog[0].to, null);
  assert.deepEqual(st.value.reminderLog[0].toId, null);
  assert.equal(st.value.extensionPrepared.by, B, 'another person is untouched');
  assert.equal(st.value.extensionPrepared.byName, 'Ben Okafor');
  assert.equal(st.value.snap.frn, '2599040739');

  const idx = eraseIds(indexChunk(), closed);
  assert.deepEqual(idx.value[0], { frn: '2599040739', assignee: null, assigneeId: null, lane: 'askExtension' });

  const b = eraseIds(bill(), closed);
  assert.deepEqual(b.value.filed, { by: null, byName: null, at: '2026-12-17T12:00:00.000Z' });
  assert.equal(b.value.override.byName, 'Ben Okafor');
  assert.equal(b.value.override.note, 'Vendor confirmed the date');

  // Nothing of the closed account is left anywhere.
  const left = JSON.stringify([st.value, idx.value, b.value]);
  assert.equal(left.includes(A), false);
  assert.equal(left.includes('Ana Ruiz'), false);
});

test('eraseIds leaves a record alone when no closed account is in it', () => {
  const v = bill();
  const r = eraseIds(v, new Set([C]));
  assert.equal(r.changed, false);
  assert.equal(r.value, v, 'the same object, so nothing is written back');
  const c = eraseIds(config(), new Set([C]));
  assert.equal(c.value.reminders.by, null);
  assert.equal(c.value.reminders.on, true, 'the setting itself stays');
});

test('renameIds refreshes the cached name beside each ID', () => {
  const names = new Map([[A, 'Ana Ruiz-Soto']]);
  const st = renameIds(frnState(), names);
  assert.equal(st.changed, true);
  assert.equal(st.value.assignee.displayName, 'Ana Ruiz-Soto');
  assert.equal(st.value.reminderLog[0].to, 'Ana Ruiz-Soto');
  assert.equal(st.value.extensionPrepared.byName, 'Ben Okafor');
  assert.equal(renameIds(indexChunk(), names).value[0].assignee, 'Ana Ruiz-Soto');
  assert.equal(renameIds(bill(), names).value.filed.byName, 'Ana Ruiz-Soto');
  assert.equal(renameIds(bill(), new Map([[C, 'Someone']])).changed, false);
});

test('toReport keeps the first-stored time for an account already seen', () => {
  const now = '2026-12-18T12:00:00.000Z';
  assert.deepEqual(toReport(new Set([B, A]), { [A]: '2026-12-01T00:00:00.000Z' }, now), [
    { accountId: B, updatedAt: now },
    { accountId: A, updatedAt: '2026-12-01T00:00:00.000Z' },
  ].sort((x, y) => (x.accountId < y.accountId ? -1 : 1)));
});

test('the Health sentence carries counts only', () => {
  assert.match(viewReport(null, formatDate), /has not run on this site yet/);
  const done = viewReport({ at: '2026-12-18T12:00:00.000Z', state: 'done', reported: 1, closed: 0, updated: 2 }, formatDate);
  assert.match(done, /1 account reported to Atlassian, 0 closed and erased here, 2 names refreshed\.$/);
  const failed = viewReport({ at: '2026-12-18T12:00:00.000Z', state: 'failed', status: 401, reported: 3 }, formatDate);
  assert.match(failed, /did not go through; it runs again next week\.$/);
  assert.equal(/401|error/.test(failed), false);
});

test('every stored person field in the code is one the privacy helpers know', () => {
  // The fields the app writes an account ID into. If a new one appears in the
  // code, add it to PAIRS (and to this list) so the weekly report covers it.
  const known = new Set(PAIRS.map(([id]) => id));
  for (const f of ['by', 'accountId', 'assigneeId', 'toId', 'leadAccountId']) assert.equal(known.has(f), true, f);
  const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
  const written = `${src('../src/resolvers/index.js')}\n${src('../src/lib/sync.js')}\n${src('../src/lib/reminders.js')}\n${src('../src/lib/bills.js')}`;
  const idKeys = new Set([...written.matchAll(/\b([A-Za-z]+):\s*(?:context\.accountId|[A-Za-z.?]*\.accountId\b)/g)].map((m) => m[1]));
  for (const k of idKeys) assert.equal(known.has(k), true, `"${k}" holds an account ID but is not in PAIRS`);
});

test('the report is scheduled, scoped and writes no names to the log', () => {
  const manifest = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  assert.match(manifest, /key: drawdown-personal-data\s+function: personal-data\s+interval: week/);
  assert.match(manifest, /- report:personal-data/);
  const job = readFileSync(new URL('../src/lib/privacyReport.js', import.meta.url), 'utf8');
  assert.equal(/console\./.test(job), false, 'the job itself logs nothing; the trigger logs the counts');
});
