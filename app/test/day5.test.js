// Day 5: the extension batch, reminders and CSV exports.
// Boundary cases are constructed (they say so); the batch format is also
// checked on the real ESC Region 12 FRNs in fixtures/frns.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toSnapshot } from '../src/lib/snapshot.js';
import { laneFor } from '../src/lib/lanes.js';
import { addDays } from '../src/lib/dates.js';
import { buildExtensionBatch, FCC_WAIVER_NOTE } from '../src/lib/extension.js';
import { reminderSteps, dueReminder, postDueReminder, reminderText, reminderBody, stepKey } from '../src/lib/reminders.js';
import { csvCell, toCsv, laneCsv, batchCsv, runsCsv, csvFileName, LANE_COLUMNS } from '../src/lib/csv.js';
import { adf, INTERNAL_COMMENT } from '../src/lib/jira.js';

const FRNS = JSON.parse(readFileSync(new URL('./fixtures/frns.json', import.meta.url), 'utf8'));

// A constructed FRN. Every field is set explicitly.
const frn = (o = {}) => ({
  frn: '2599999999', fy: 2025, ben: '100', entity: 'Test ISD', service: 'Internal Connections', mode: 'BEAR',
  committedCents: 1000000, paidCents: 0, rateBp: 8000, sdd: '2026-09-30', fcdl: '2025-04-26',
  usacDeadline: '2027-01-28', extension: false, f486Status: 'Approved', ...o,
});

// An index row as sync.js writes it.
function row(s, today) {
  const lane = laneFor(s, { today });
  return {
    frn: s.frn, ben: s.ben, entity: s.entity, fy: s.fy, service: s.service, mode: s.mode,
    committedCents: s.committedCents, paidCents: s.paidCents, preparedCents: 0, remainingCents: lane.remainingCents,
    deadline: s.usacDeadline, extension: s.extension, lane: lane.lane, route: lane.route || null, lastAsk: lane.lastAsk || null,
    reason: lane.reason, daysLeft: lane.daysLeft, issueKey: null, assignee: null,
  };
}

// A small RFC 4180 reader, to prove the CSV reads back exactly.
function readCsv(text) {
  const rows = [];
  let rowNow = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rowNow.push(cell); cell = ''; } else if (c === '\r' && text[i + 1] === '\n') { rowNow.push(cell); rows.push(rowNow); rowNow = []; cell = ''; i += 1; } else cell += c;
  }
  return rows;
}

// ---------------------------------------------------------------- the batch
test('batch: one comma-separated FRN list for EPC, grouped per client to check', () => {
  const today = '2026-12-08';
  const rows = [
    row(frn({ frn: '2599000003', ben: '200', entity: 'Beta  ISD' }), today),
    row(frn({ frn: '2599000001', ben: '100', entity: 'Alpha ISD' }), today),
    row(frn({ frn: '2599000002', ben: '100', entity: 'Alpha ISD', fy: 2024 }), today),
    row(frn({ frn: '2599000004', ben: '300', entity: 'Gamma ISD', usacDeadline: '2027-06-30' }), today), // waiting on bills
  ];
  rows.push({ ...rows[1] }); // a duplicate index row never doubles an FRN
  const b = buildExtensionBatch(rows);
  // EPC: "FRNs must be separated by commas; the system ignores spaces."
  assert.equal(b.epc.frnList, '2599000001, 2599000002, 2599000003');
  assert.match(b.epc.frnList, /^\d{10}(, \d{10})*$/);
  assert.deepEqual([b.epc.frnCount, b.epc.clientCount], [3, 2]);
  assert.deepEqual(b.epc.groups.map((g) => [g.ben, g.frnList]), [['100', '2599000001, 2599000002'], ['200', '2599000003']]);
  assert.equal(b.epc.checkText, 'Alpha ISD (BEN 100): 2599000001, 2599000002\nBeta ISD (BEN 200): 2599000003');
  // EPC takes the request only up to the deadline (28 Jan); 12 Feb is the case route's last day.
  assert.equal(b.epc.askBy, '2027-01-28');
  assert.equal(b.customerServiceCase.draft, null);
  assert.equal(b.notice, 'Prefill for EPC. A person files in EPC.');
});

test('batch: on the real ESC Region 12 rows, every EPC FRN is a 10-digit number in the lane', () => {
  const today = '2026-12-08';
  const rows = Object.values(FRNS).flat().map(toSnapshot).map((s) => row(s, today));
  const b = buildExtensionBatch(rows);
  const lane = rows.filter((r) => r.lane === 'askExtension');
  assert.equal(b.epc.frnCount + b.customerServiceCase.frnCount, lane.length);
  if (b.epc.frnCount) assert.match(b.epc.frnList, /^\d{10}(, \d{10})*$/);
  assert.equal(b.epc.groups.reduce((n, g) => n + g.rows.length, 0), b.epc.frnCount);
});

test('batch: the Customer Service case route opens for deadlines from 18 Jun 2026', () => {
  // Constructed: deadline 18 Jun 2026, the first day the 15-day window applies.
  const onRule = frn({ frn: '2599000010', usacDeadline: '2026-06-18' });
  const r1 = row(onRule, '2026-06-25');
  assert.equal(r1.lane, 'askExtension');
  assert.equal(r1.route, 'customerServiceCase');
  assert.equal(r1.lastAsk, '2026-07-03');
  const b = buildExtensionBatch([r1], { consultantName: 'Example Consulting', crn: '16000000' });
  assert.equal(b.customerServiceCase.frnCount, 1);
  assert.equal(b.epc.frnCount, 0);
  assert.match(b.customerServiceCase.draft, /^Subject: Request for a one-time invoice deadline extension \(47 CFR 54\.514\(b\)\)/);
  assert.match(b.customerServiceCase.draft, /FRN 2599000010 \(FY2025, Test ISD, BEN 100\): invoice deadline 18 Jun 2026; request filed by 3 Jul 2026 at the latest\./);
  assert.match(b.customerServiceCase.draft, /Filed by Example Consulting \(CRN 16000000\)/);
  // Day 15 after is the last day; day 16 is waiver only.
  assert.equal(row(onRule, '2026-07-03').route, 'customerServiceCase');
  assert.equal(row(onRule, '2026-07-04').lane, 'waiverOnly');

  // Constructed: deadline 17 Jun 2026, under the old rule (ask in advance).
  const before = frn({ frn: '2599000011', usacDeadline: '2026-06-17' });
  assert.equal(row(before, '2026-06-16').route, 'epcExtensionRequest');
  assert.equal(row(before, '2026-06-16').lastAsk, '2026-06-16');
  // On the deadline day it can still be invoiced, but no longer extended.
  assert.equal(row(before, '2026-06-17').lane, 'waitingOnBills');
  assert.equal(row(before, '2026-06-18').lane, 'waiverOnly');
  assert.equal(row(before, '2026-06-20').lane, 'waiverOnly');
  // Even a row wrongly routed to a case is not drafted for an old deadline.
  const forced = { ...row(before, '2026-06-16'), route: 'customerServiceCase' };
  assert.equal(buildExtensionBatch([forced]).customerServiceCase.draft, null);
});

test('batch: waiver-only FRNs are left out and counted with the FCC note', () => {
  const today = '2026-12-08';
  const rows = [
    row(frn({ frn: '2599000020', usacDeadline: '2027-01-28' }), today),
    row(frn({ frn: '2599000021', usacDeadline: '2026-11-01' }), today), // 37 days past
    row(frn({ frn: '2599000022', usacDeadline: '2026-11-20', extension: true }), today), // past the extended deadline
  ];
  assert.deepEqual(rows.map((r) => r.lane), ['askExtension', 'waiverOnly', 'waiverOnly']);
  const b = buildExtensionBatch(rows);
  assert.equal(b.epc.frnList, '2599000020');
  assert.equal(b.customerServiceCase.frnCount, 0);
  assert.equal(b.waiverOnly.frnCount, 2);
  assert.ok(b.waiverOnly.note.includes(FCC_WAIVER_NOTE));
  assert.ok(!batchCsv(b).includes('2599000021'));
});

test('batch: prepared records are counted per client', () => {
  const today = '2026-12-08';
  const rows = [row(frn({ frn: '2599000030' }), today), row(frn({ frn: '2599000031', ben: '200', entity: 'Beta ISD' }), today)];
  const prepared = new Map([['2599000030', { at: '2026-12-08T10:00:00.000Z', byName: 'A Person' }]]);
  const b = buildExtensionBatch(rows, { prepared });
  assert.equal(b.prepared.count, 1);
  assert.equal(b.prepared.last.byName, 'A Person');
  // Groups sort by client name: Beta ISD, then Test ISD.
  assert.deepEqual(b.epc.groups.map((g) => [g.ben, g.preparedCount]), [['200', 0], ['100', 1]]);
});

// ---------------------------------------------------------------- reminders
const D = '2027-01-28';
const at = (s, today, sent = [], o) => dueReminder(s, laneFor(s, { today }), sent, today, o);

test('reminders: four steps per deadline, keyed by step and deadline', () => {
  assert.deepEqual(reminderSteps(frn()).map((x) => [x.key, x.date]), [
    ['d30@2027-01-28', '2026-12-29'], ['d14@2027-01-28', '2027-01-14'], ['d7@2027-01-28', '2027-01-21'], ['lastAsk@2027-01-28', '2027-02-12'],
  ]);
  // Extension granted: no last-day step.
  assert.deepEqual(reminderSteps(frn({ extension: true })).map((x) => x.step), ['d30', 'd14', 'd7']);
  // Old rule: the last day is the day before the deadline.
  assert.equal(reminderSteps(frn({ usacDeadline: '2026-06-10' })).find((x) => x.step === 'lastAsk').date, '2026-06-09');
});

test('reminders: each step fires on its boundary day, not the day before', () => {
  const s = frn();
  assert.equal(at(s, addDays(D, -31)), null);
  assert.equal(at(s, addDays(D, -30)).post.key, 'd30@2027-01-28');
  const s30 = ['d30@2027-01-28'];
  assert.equal(at(s, addDays(D, -15), s30), null);
  assert.equal(at(s, addDays(D, -14), s30).post.key, 'd14@2027-01-28');
  const s14 = [...s30, 'd14@2027-01-28'];
  assert.equal(at(s, addDays(D, -8), s14), null);
  assert.equal(at(s, addDays(D, -7), s14).post.key, 'd7@2027-01-28');
  const s7 = [...s14, 'd7@2027-01-28'];
  assert.equal(at(s, D, s7), null);
  assert.equal(at(s, addDays(D, 14), s7), null);
  const last = at(s, addDays(D, 15), s7);
  assert.equal(last.post.key, 'lastAsk@2027-01-28');
  assert.equal(at(s, addDays(D, 16), s7), null); // waiver only: no reminder
  // Paid out or extended: no last-day step.
  assert.equal(at(frn({ paidCents: 100 }), addDays(D, 15), s7), null);
  // Old rule: the last day (day before the deadline) covers the 7-day step.
  const old = at(frn({ usacDeadline: '2026-06-10' }), '2026-06-09', ['d30@2026-06-10', 'd14@2026-06-10']);
  assert.deepEqual([old.post.key, old.markSent], ['lastAsk@2026-06-10', ['d7@2026-06-10', 'lastAsk@2026-06-10']]);
});

test('reminders: a missed day posts only the latest step and records the others', () => {
  const r = at(frn(), addDays(D, -6));
  assert.deepEqual([r.post.key, r.markSent], ['d7@2027-01-28', ['d30@2027-01-28', 'd14@2027-01-28', 'd7@2027-01-28']]);
});

test('reminders: switched on late, passed steps are recorded without a comment', () => {
  const r = at(frn(), addDays(D, -10), [], { since: addDays(D, -10) });
  assert.equal(r.post, null);
  assert.deepEqual(r.skipped, ['d30@2027-01-28', 'd14@2027-01-28']);
});

// Drive the posting code day by day, as the daily sync would, with a fake Jira.
async function simulate(s, days, state) {
  const posted = [];
  for (const today of days) {
    const lane = laneFor(s, { today });
    const due = dueReminder(s, lane, state.remindersSent || [], today);
    if (!due) continue;
    await postDueReminder({ ...state, snap: s, issueId: '1', assignee: { accountId: 'acc-1', displayName: 'Owner' } }, due, lane, {
      adf, today, test: false,
      addComment: async (id, body) => { posted.push({ today, body }); return { ok: true, status: 201 }; },
      saveState: async (next) => { state.remindersSent = next.remindersSent; state.reminderLog = next.reminderLog; },
    });
  }
  return posted;
}

test('reminders: over every day of a deadline each step posts once, and a second run posts nothing', async () => {
  const s = frn();
  const days = Array.from({ length: 70 }, (_, i) => addDays(D, i - 45));
  const state = { remindersSent: [] };
  const first = await simulate(s, days, state);
  assert.deepEqual(first.map((p) => p.today), ['2026-12-29', '2027-01-14', '2027-01-21', '2027-02-12']);
  const again = await simulate(s, days, state);
  assert.equal(again.length, 0);
  assert.equal(state.reminderLog.length, 4);
  // A failed comment is not recorded, so it is tried again the next day.
  const failing = { remindersSent: [] };
  const lane = laneFor(s, { today: '2026-12-29' });
  const r = await postDueReminder({ snap: s, issueId: '1' }, dueReminder(s, lane, [], '2026-12-29'), lane, {
    adf, today: '2026-12-29', addComment: async () => ({ ok: false, status: 500 }), saveState: async (n) => { failing.remindersSent = n.remindersSent; },
  });
  assert.deepEqual([r.posted, failing.remindersSent], [null, []]);
});

test('reminders: a new deadline after an extension gets its own steps', () => {
  const sent = ['d30@2027-01-28', 'd14@2027-01-28', 'd7@2027-01-28'];
  const moved = frn({ extension: true, usacDeadline: '2027-05-28' });
  assert.equal(at(moved, '2027-04-28', sent).post.key, stepKey('d30', '2027-05-28'));
});

test('reminders: plain text with the mention first, and a test run says so', () => {
  const s = frn();
  const lane = laneFor(s, { today: '2026-12-29' });
  const step = reminderSteps(s)[0];
  const text = reminderText(s, lane, step, { today: '2026-12-29' }).join(' ');
  assert.match(text, /FRN 2599999999 \(Test ISD\): USAC's invoice deadline is 28 Jan 2027, in 30 days\. \$10,000\.00 is not invoiced yet\./);
  assert.match(text, /by 12 Feb 2027/);
  assert.match(text, /A person files in EPC\./);
  assert.ok(!/[—]/.test(text));
  const body = reminderBody(s, lane, step, { assigneeId: 'acc-1', today: '2026-12-29', test: true, adf });
  assert.match(body.content[0].content[0].text, /^Test run of Drawdown's reminders, with the date set to 29 Dec 2026/);
  assert.deepEqual(body.content[1].content[0], { type: 'mention', attrs: { id: 'acc-1' } });
  const noOwner = reminderText(s, lane, step, { today: '2026-12-29', hasOwner: false }).join(' ');
  assert.match(noOwner, /No owner is assigned/);
  const lastLane = laneFor(s, { today: '2027-02-12' });
  const lastText = reminderText(s, lastLane, reminderSteps(s)[3], { today: '2027-02-12' }).join(' ');
  assert.match(lastText, /last day to ask/);
  assert.match(lastText, /Customer Service case/);
});

test('reminders and change comments are internal notes in the service project', () => {
  assert.deepEqual(INTERNAL_COMMENT, [{ key: 'sd.public.comment', value: { internal: true } }]);
});

// ---------------------------------------------------------------- CSV
test('csv: quotes, doubled quotes, commas and line breaks read back exactly', () => {
  const values = ['plain', 'a, b', 'say "hi"', 'two\nlines', '', 0, 1166163.48];
  const csv = toCsv(values.map((v, i) => ({ head: `c${i}`, get: () => v })), [{}]);
  assert.ok(csv.endsWith('\r\n'));
  const back = readCsv(csv);
  assert.equal(back.length, 2);
  assert.deepEqual(back[1], ['plain', 'a, b', 'say "hi"', 'two\nlines', '', '0', '1166163.48']);
  assert.equal(csvCell(null), '""');
});

test('csv: cells that start like a formula are made text', () => {
  for (const bad of ['=HYPERLINK("http://x","y")', '+1', '-1+2', '@SUM(A1)', '\tx', '\rx']) {
    const cell = csvCell(bad);
    assert.ok(cell.startsWith('"\''), `${JSON.stringify(bad)} -> ${cell}`);
  }
  assert.equal(csvCell('Copperas Cove ISD'), '"Copperas Cove ISD"');
  assert.equal(csvCell('2599013994'), '"2599013994"');
  assert.equal(csvCell(-46), '"-46"'); // days since a deadline stays a number
  assert.equal(csvCell('-46.5'), '"-46.5"');
});

test('csv: lane, batch and runs exports have one row per item and a fixed column count', () => {
  const today = '2026-12-08';
  const rows = Object.values(FRNS).flat().map(toSnapshot).map((s) => row(s, today));
  rows[0].entity = '=cmd|calc';
  const lane = readCsv(laneCsv(rows));
  assert.equal(lane.length, rows.length + 1);
  assert.ok(lane.every((r) => r.length === LANE_COLUMNS.length));
  assert.equal(lane[1][2], "'=cmd|calc");
  assert.match(lane[1][12], /^\d+\.\d\d$/); // money as a plain decimal
  const b = buildExtensionBatch(rows);
  assert.equal(readCsv(batchCsv(b)).length, b.epc.frnCount + b.customerServiceCase.frnCount + 1);
  const runs = readCsv(runsCsv([{ id: 'r1', startedAt: '2026-12-08T06:00:00Z', reason: 'scheduled', state: 'done', seconds: 17, usacRows: 3725, created: 0, updated: 0, comments: 0, jiraCalls: 12, errors: [] }]));
  assert.deepEqual(runs[1].slice(0, 6), ['r1', '2026-12-08T06:00:00Z', 'scheduled', 'done', '17', '3725']);
  assert.equal(csvFileName('Ask for extension', today), 'drawdown-ask-for-extension-2026-12-08.csv');
});
