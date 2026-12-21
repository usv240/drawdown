// Tests for the pure parts of the sync and setup (no Jira calls).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fundingYearsFor, isLive, dueReminder, describeChange, fieldValues, itemSummary, frnFromSummary } from '../src/lib/sync.js';
import { validateBookInput, validateProjectKey, PORTAL_GROUP_STEPS, serviceProjectsAvailable, NEEDS_JSM_MESSAGE } from '../src/lib/setup.js';

test('setup stops on a site without Jira Service Management, and only then', () => {
  const types = (...keys) => ({ ok: true, status: 200, json: keys.map((key) => ({ key })) });
  assert.equal(serviceProjectsAvailable(types('software', 'business', 'service_desk')), true);
  assert.equal(serviceProjectsAvailable(types('software', 'business')), false);
  assert.equal(serviceProjectsAvailable(types()), false);
  // Jira did not answer clearly: setup carries on rather than block a JSM site.
  assert.equal(serviceProjectsAvailable({ ok: false, status: 503, json: null }), null);
  assert.equal(serviceProjectsAvailable({ ok: true, status: 200, json: { raw: 'odd' } }), null);
  assert.equal(serviceProjectsAvailable(undefined), null);
  // The note a person reads: plain, no HTTP text, no dashes, none of the banned words.
  assert.ok(NEEDS_JSM_MESSAGE.includes('Jira Service Management'));
  assert.ok(NEEDS_JSM_MESSAGE.includes('Free plan'));
  assert.ok(!/HTTP|[\u2013\u2014]|\b(wrong|error|mistake|lost|missed|gone)\b/i.test(NEEDS_JSM_MESSAGE));
});

test('portal group steps name the clicks a Jira admin makes, with no em dash and no "drag"', () => {
  for (const step of ['Space settings', 'Request types', 'Paid bills', 'Portal group', 'Save']) {
    assert.ok(PORTAL_GROUP_STEPS.includes(step), `missing "${step}"`);
  }
  assert.ok(!PORTAL_GROUP_STEPS.includes('\u2014'));
  assert.ok(!/drag/i.test(PORTAL_GROUP_STEPS));
});
import { bookWhere } from '../src/lib/usac.js';
import { laneFor } from '../src/lib/lanes.js';

const frn = (o = {}) => ({
  frn: '2599999999', fy: 2025, ben: '100', entity: 'Test ISD', service: 'Internal Connections', mode: 'BEAR',
  committedCents: 1000000, paidCents: 0, rateBp: 8000, sdd: '2026-09-30', fcdl: '2025-04-26',
  usacDeadline: '2027-01-28', extension: false, f486Status: 'Approved', ...o,
});

test('funding years: the current year starts on 1 July', () => {
  assert.deepEqual(fundingYearsFor('2026-12-08'), ['2022', '2023', '2024', '2025', '2026', '2027']);
  assert.deepEqual(fundingYearsFor('2026-06-30'), ['2021', '2022', '2023', '2024', '2025', '2026']);
});

test('live FRNs: money left and deadline within the last year', () => {
  assert.equal(isLive(frn(), '2026-12-08'), true);
  assert.equal(isLive(frn({ paidCents: 1000000 }), '2026-12-08'), false);
  assert.equal(isLive(frn({ usacDeadline: '2025-12-07' }), '2026-12-08'), false);
  assert.equal(isLive(frn({ usacDeadline: '2025-12-08' }), '2026-12-08'), true);
  assert.equal(isLive(frn({ usacDeadline: null }), '2026-12-08'), true);
});

// Reminder steps, the switch and "never twice" are tested in day5.test.js.
test('reminders: the sync uses the reminders module', () => {
  const s = frn();
  const at30 = dueReminder(s, laneFor(s, { today: '2026-12-29' }), [], '2026-12-29');
  assert.equal(at30.post.key, 'd30@2027-01-28');
});

test('change lines are plain language', () => {
  assert.equal(describeChange({ field: 'usacDeadline', from: '2027-01-28', to: '2027-05-28' }), 'Invoice deadline: 28 Jan 2027 to 28 May 2027');
  assert.equal(describeChange({ field: 'paidCents', from: 0, to: 435931 }), 'Paid out by USAC: $0.00 to $4,359.31');
  assert.equal(describeChange({ field: 'extension', from: false, to: true }), 'Invoice deadline extension: granted');
});

test('field values: FRN, USAC deadline, balance in dollars, lane label', () => {
  const ids = { 'frn-number': 'cf1', 'invoice-deadline': 'cf2', 'remaining-balance': 'cf3', 'drawdown-lane': 'cf4' };
  const v = fieldValues(frn({ paidCents: 123456 }), laneFor(frn(), { today: '2026-12-08' }), ids);
  assert.deepEqual(v, [
    { field: 'cf1', value: '2599999999' },
    { field: 'cf2', value: '2027-01-28' },
    { field: 'cf3', value: 8765.44 },
    { field: 'cf4', value: 'Ask for extension' },
  ]);
  assert.match(itemSummary(frn()), /^FRN 2599999999 · Test ISD/);
  assert.equal(frnFromSummary(itemSummary(frn())), '2599999999');
  assert.equal(frnFromSummary('Paid bill for FRN 2599999999'), null);
  assert.equal(frnFromSummary(undefined), null);
});

test('setup input: digits only, a sensible project key', () => {
  assert.deepEqual(validateBookInput({ crn: ' 16062048 ' }), { crn: '16062048', bens: [] });
  assert.deepEqual(validateBookInput({ bens: ['123321', '145200'] }).bens, ['123321', '145200']);
  assert.throws(() => validateBookInput({ crn: "1606' OR 1=1" }));
  assert.throws(() => validateBookInput({}));
  assert.equal(validateProjectKey('erate'), 'ERATE');
  assert.throws(() => validateProjectKey('1BAD'));
});

test('USAC query: a typed number cannot change the query', () => {
  assert.equal(
    bookWhere({ crn: '16062048', fundingYears: ['2025'] }),
    "crn_data like '%16062048%' AND funding_year in ('2025') AND form_471_frn_status_name='Funded'",
  );
  assert.throws(() => bookWhere({ crn: "16062048%' OR '1'='1" }));
});
