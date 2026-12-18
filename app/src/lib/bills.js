// Paid bills: one portal request becomes one prepared invoice line.
//
// Flow:
//   1. A district sends a Paid bills request on the portal. Jira's "issue
//      created" event fires; the trigger queues the request key.
//   2. The queue job reads the form answers. Forms can attach a moment after
//      the request exists, so an empty form is retried for about 20 seconds.
//   3. It reads USAC's published BEAR lines for the FRN, runs the BEAR line
//      engine (lib/bear.js), and stores the result as bill:<request key>.
//   4. It links the request to the FRN's work item, adds an internal comment,
//      marks the request for the bill panel, and updates the FRN's prepared
//      money, lane and Drawdown fields.
// A person reads the panel, copies the line into EPC and files it. Drawdown
// never files anything.
import { route } from '@forge/api';
import { Queue } from '@forge/events';
import { kvs } from '@forge/kvs';
import { INVOICE_LINES, assertDigits, getJson } from './usac.js';
import { computeBearLine } from './bear.js';
import { laneFor, compareRows } from './lanes.js';
import { fieldValues } from './sync.js';
import { jira, setFieldValues } from './jira.js';
import { KEYS, getConfig, readIndex, writeIndex } from './store.js';
import { parseFormAnswers, publishedFromRows, countsAsPrepared, frnBillTotals, findDuplicate, billCommentText } from './billView.js';

export const billQueue = new Queue({ key: 'drawdown-bills' });
export const BILL_PROPERTY = 'drawdown.bill';
const RETRY_SECONDS = 5;
const MAX_ATTEMPTS = 5; // about 20 seconds of waiting for the form

const today = () => new Date().toISOString().slice(0, 10);

// USAC's published applicant (BEAR) lines for one FRN.
export async function fetchPublishedLines(frn) {
  const params = new URLSearchParams({
    $select: 'invoice_id,inv_line_num,customer_billed_dt,inv_tot_undiscounted_amt,requested_inv_line_amt,approved_inv_line_amt,inv_line_item_status',
    $where: `funding_request_number='${assertDigits(frn, 'FRN')}' AND invoice_type='Applicant'`,
    $order: 'invoice_id,inv_line_num',
    $limit: '1000',
  });
  return publishedFromRows(await getJson(`${INVOICE_LINES}?${params.toString()}`));
}

// Is this request a Paid bills request in the book's service project?
async function isBillRequest(issueKey, config) {
  const r = await jira(route`/rest/servicedeskapi/request/${issueKey}`);
  if (!r.ok) return { ok: false, issueId: null };
  return { ok: String(r.json?.requestTypeId) === String(config.billsRequestTypeId), issueId: String(r.json?.issueId || '') };
}

// The Paid bills form on the request, with its answers.
async function readBillForm(issueKey, config) {
  const list = await jira(route`/forms/issue/${issueKey}/form`);
  if (!list.ok) return { form: null, why: `Forms returned HTTP ${list.status}` };
  const forms = Array.isArray(list.json) ? list.json : [];
  const index = forms.find((f) => String(f.formTemplate?.id) === String(config.formTemplateId)) || forms.find((f) => /Paid bills/.test(f.name || ''));
  if (!index) return { form: null, why: 'No Paid bills form on the request yet' };
  const full = await jira(route`/forms/issue/${issueKey}/form/${index.id}`);
  if (!full.ok) return { form: null, why: `Forms returned HTTP ${full.status}` };
  return { form: full.json, submitted: index.submitted !== false };
}

// Keep the book index row for one FRN in step after its bills change.
async function patchIndexRow(frn, patch) {
  const { meta, rows } = await readIndex();
  const row = rows.find((r) => r.frn === frn);
  if (!meta || !row) return;
  Object.assign(row, patch);
  rows.sort(compareRows);
  const laneCounts = {};
  for (const r of rows) laneCounts[r.lane] = (laneCounts[r.lane] || 0) + 1;
  const { chunks, rows: _n, ...rest } = meta;
  await writeIndex(rows, { ...rest, laneCounts });
}

// Recompute an FRN's prepared money, lane and fields from its bills.
async function refreshFrn(st, config) {
  const totals = frnBillTotals(st.bills);
  st.preparedCents = totals.preparedCents;
  st.readyLineCents = totals.readyLineCents;
  const t = today();
  const lane = laneFor(st.snap, { today: t, windowDays: config.windowDays, ...totals });
  if (st.issueId) {
    const vals = fieldValues(st.snap, lane, config.fieldIds);
    const hash = JSON.stringify(vals);
    if (hash !== st.fieldsHash) {
      await setFieldValues(vals.map((v) => ({ ...v, issueId: st.issueId })));
      st.fieldsHash = hash;
    }
  }
  await kvs.set(KEYS.frn(st.snap.frn), st);
  await patchIndexRow(st.snap.frn, {
    preparedCents: st.preparedCents, remainingCents: lane.remainingCents, lane: lane.lane, route: lane.route || null,
    lastAsk: lane.lastAsk || null, reason: lane.reason, tags: lane.tags, daysLeft: lane.daysLeft,
  });
  return lane;
}

/**
 * Read one Paid bills request and prepare its line.
 * Returns { done } or { retry } (form not there yet) or { skipped }.
 */
export async function processBill(issueKey, { reason = 'created' } = {}) {
  const config = await getConfig();
  if (!config?.projectKey || !String(issueKey).startsWith(`${config.projectKey}-`)) return { skipped: 'not in the book project' };
  const req = await isBillRequest(issueKey, config);
  if (!req.ok) return { skipped: 'not a Paid bills request' };

  const { form, why } = await readBillForm(issueKey, config);
  const parsed = form ? parseFormAnswers(form) : null;
  if (!parsed || parsed.answered === 0) return { retry: why || 'The form has no answers yet' };

  const prior = (await kvs.get(KEYS.bill(issueKey))) || null;
  const now = new Date().toISOString();
  const record = {
    issueKey,
    issueId: req.issueId,
    bill: parsed.bill,
    readAt: now,
    override: prior?.override || null,
    filed: prior?.filed || null,
    linked: prior?.linked || false,
    commented: prior?.commented || null,
  };

  if (parsed.problems.length) {
    Object.assign(record, { status: 'unreadable', problems: parsed.problems, result: null, counted: false, lineCents: 0 });
  } else {
    const frn = parsed.bill.frn;
    const st = await kvs.get(KEYS.frn(frn));
    const bills = { ...(st?.bills || {}) };
    delete bills[issueKey];
    // If this request was counted against another FRN before, take it off.
    if (prior?.bill?.frn && prior.bill.frn !== frn) await dropFromFrn(prior.bill.frn, issueKey, config);
    const preparedOtherCents = Object.values(bills).filter((b) => b.counted).reduce((s, b) => s + b.lineCents, 0);
    const publishedLines = await fetchPublishedLines(frn);
    const result = computeBearLine({ frn: st?.snap || null, bill: parsed.bill, preparedOtherCents, publishedLines, today: today(), override: record.override });
    const status = record.filed && result.status !== 'blocked' ? 'filed' : result.status;
    Object.assign(record, {
      status,
      result,
      problems: [],
      duplicateOf: findDuplicate(issueKey, parsed.bill, bills),
      published: { count: publishedLines.length, readOn: today() },
      frnIssueKey: st?.issueKey || null,
      entity: st?.snap?.entity || '',
      lineCents: result.lineCents,
    });
    record.counted = countsAsPrepared(record);
    if (st?.snap) {
      bills[issueKey] = { billedDate: parsed.bill.billedDate, undiscountedCents: parsed.bill.undiscountedCents, lineCents: result.lineCents, status, counted: record.counted };
      st.bills = bills;
      await refreshFrn(st, config);
    }
    // Link the request to the FRN's work item once.
    if (st?.issueKey && !record.linked) {
      const l = await jira(route`/rest/api/3/issueLink`, 'POST', { type: { name: 'Relates' }, inwardIssue: { key: issueKey }, outwardIssue: { key: st.issueKey } });
      record.linked = l.ok;
    }
  }

  // Mark the request so the bill panel shows on it.
  await jira(route`/rest/api/3/issue/${issueKey}/properties/${BILL_PROPERTY}`, 'PUT', { frn: record.bill.frn, status: record.status });
  // An internal comment when the line is first prepared, and when its status changes.
  if (record.commented !== record.status) {
    const c = await jira(route`/rest/servicedeskapi/request/${issueKey}/comment`, 'POST', { body: billCommentText(record), public: false });
    if (c.ok) record.commented = record.status;
  }
  await kvs.set(KEYS.bill(issueKey), record);
  console.log('Drawdown bill', issueKey, reason, record.status, record.lineCents);
  return { done: true, status: record.status };
}

async function dropFromFrn(frn, issueKey, config) {
  const st = await kvs.get(KEYS.frn(frn));
  if (!st?.bills?.[issueKey]) return;
  delete st.bills[issueKey];
  await refreshFrn(st, config);
}

// A person's decisions on a line. Each one re-runs the checks, so the stored
// line always matches the current answers and USAC's current record.
export async function setOverride(issueKey, override) {
  const b = await kvs.get(KEYS.bill(issueKey));
  if (!b) throw new Error('Drawdown has not read this bill yet.');
  await kvs.set(KEYS.bill(issueKey), { ...b, override });
  return processBill(issueKey, { reason: 'override' });
}

export async function setFiled(issueKey, filed) {
  const b = await kvs.get(KEYS.bill(issueKey));
  if (!b) throw new Error('Drawdown has not read this bill yet.');
  await kvs.set(KEYS.bill(issueKey), { ...b, filed });
  return processBill(issueKey, { reason: filed ? 'filed' : 'unfiled' });
}

// Product trigger: a work item was created. Only queue Paid bills candidates
// in the book project; the queue job does the rest.
export async function onIssueCreated(event) {
  const key = event?.issue?.key;
  const config = await getConfig();
  if (!key || !config?.projectKey || !key.startsWith(`${config.projectKey}-`)) return;
  await billQueue.push({ body: { issueKey: key, attempt: 1 }, delayInSeconds: 2 });
}

// Queue job: process one request, retrying while the form is still empty.
export async function runBillJob(body) {
  const r = await processBill(body.issueKey, { reason: 'created' });
  if (r.retry && body.attempt < MAX_ATTEMPTS) {
    await billQueue.push({ body: { ...body, attempt: body.attempt + 1 }, delayInSeconds: RETRY_SECONDS });
  } else if (r.retry) {
    console.warn('Drawdown bill: gave up waiting for the form', body.issueKey, r.retry);
  }
}
