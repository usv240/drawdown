// UI resolvers for the book screen (global page) and the FRN panel.
//
// Who may do what:
//  - reading the book needs "Browse projects" on the book project, checked
//    as the signed-in person (asUser), because the page itself is global;
//  - setup and "Sync now" need the Jira admin permission, checked the same way,
//    because they create a project and many work items as the app.
// Data then comes from Drawdown's own storage (the synced book) or USAC's
// public API. Money and dates are formatted here by the engines; the screens
// only print them.
import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { getConfig, setConfig, readIndex, getMany, setMany, patchIndex, KEYS } from '../lib/store.js';
import { kvs } from '@forge/kvs';
import { runSetup, validateBookInput, validateProjectKey, checkBillsPortalGroup, PORTAL_GROUP_STEPS, NEEDS_JSM_CODE } from '../lib/setup.js';
import { startSync, fundingYearsFor, isLive, frnFromSummary } from '../lib/sync.js';
import { fetchBook } from '../lib/usac.js';
import { toSnapshot, consultantNameFor } from '../lib/snapshot.js';
import { laneFor, compareRows } from '../lib/lanes.js';
import { formatCents } from '../lib/money.js';
import { formatDate } from '../lib/dates.js';
import { jira } from '../lib/jira.js';
import { laneTotals, bookFinding, viewRow, filterOptions, viewRun, frnView, applyFilters, VIEW_LANES } from '../lib/bookView.js';
import { processBill, setOverride, setFiled } from '../lib/bills.js';
import { billView, clientBillView, ageBill } from '../lib/billView.js';
import { buildExtensionBatch } from '../lib/extension.js';
import { laneCsv, batchCsv, runsCsv, csvFileName } from '../lib/csv.js';
import { LANES } from '../lib/lanes.js';
import { STEP_LABEL } from '../lib/reminders.js';
import { bookDeadlineCheck, rate, REASONS, MEASURED } from '../lib/evidence.js';
import { viewReport } from '../lib/privacy.js';
import { atRiskAction, frnDeadlinesAction, bearLinesAction, extensionBatchAction, newestBillKey } from '../rovo/actions.js';
import { claimPreviewSlot, benCapMessage } from '../lib/previewGate.js';

const resolver = new Resolver();
const today = () => new Date().toISOString().slice(0, 10);

// --- permission checks, as the signed-in person -----------------------------
async function myPermissions(query) {
  const res = await api.asUser().requestJira(route`/rest/api/3/mypermissions?${query}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) return {};
  return (await res.json()).permissions || {};
}
async function isJiraAdmin() {
  const p = await myPermissions(new URLSearchParams({ permissions: 'ADMINISTER' }));
  return Boolean(p.ADMINISTER?.havePermission);
}
async function canEditIssue(issueId) {
  const p = await myPermissions(new URLSearchParams({ issueId: String(issueId), permissions: 'EDIT_ISSUES' }));
  return Boolean(p.EDIT_ISSUES?.havePermission);
}
async function myName() {
  const res = await api.asUser().requestJira(route`/rest/api/3/myself`, { headers: { Accept: 'application/json' } });
  return res.ok ? (await res.json()).displayName : null;
}
async function canEditProject(projectKey) {
  const p = await myPermissions(new URLSearchParams({ projectKey, permissions: 'EDIT_ISSUES' }));
  return Boolean(p.EDIT_ISSUES?.havePermission);
}
async function canBrowse(projectKey) {
  const p = await myPermissions(new URLSearchParams({ projectKey, permissions: 'BROWSE_PROJECTS' }));
  return Boolean(p.BROWSE_PROJECTS?.havePermission);
}
function refuse(message) {
  return { error: message };
}

// --- the book screen ----------------------------------------------------------

// Everything the first screen needs, in one call.
resolver.define('getBook', async () => {
  const [config, admin] = await Promise.all([getConfig(), isJiraAdmin()]);
  if (!config?.projectKey) return { state: 'setup', canAdmin: admin };
  if (!admin && !(await canBrowse(config.projectKey))) {
    return refuse(`You need access to the ${config.projectKey} project to see this book.`);
  }
  const [{ meta, rows }, lastRun] = await Promise.all([readIndex(), latestRun()]);
  return {
    state: meta ? 'book' : 'first-sync',
    canAdmin: admin,
    book: {
      projectKey: config.projectKey,
      consultantName: config.consultantName || '',
      crn: config.crn || null,
      benCount: (config.bens || []).length,
      windowDays: config.windowDays || 60,
      syncedAt: meta?.syncedAt || null,
      syncedOn: meta?.today ? formatDate(meta.today) : null,
      tracked: rows.length,
      entities: new Set(rows.map((r) => r.ben)).size,
      source: meta?.source || 'USAC Open Data, FRN Status (qdmp-ygft)',
      billsRequestTypeId: config.billsRequestTypeId,
      serviceDeskId: config.serviceDeskId,
      // false only when setup (or the last check) saw Paid bills outside every
      // portal group; older configs without the flag count as fine.
      billsHidden: config.billsInPortalGroup === false,
      portalGroupSteps: PORTAL_GROUP_STEPS,
      reminders: { on: Boolean(config.reminders?.on), since: config.reminders?.since ? formatDate(config.reminders.since) : null },
    },
    lanes: laneTotals(rows),
    finding: bookFinding(rows, { windowDays: config.windowDays || 60, today: today() }),
    run: viewRun(lastRun),
  };
});

// The rows of one lane, formatted, with the options for its filters.
resolver.define('getLane', async ({ payload }) => {
  const lane = String(payload?.lane || '');
  if (!VIEW_LANES.includes(lane)) return refuse('Unknown lane.');
  const config = await getConfig();
  if (!config?.projectKey) return refuse('Drawdown is not set up on this site yet.');
  if (!(await canBrowse(config.projectKey))) return refuse(`You need access to the ${config.projectKey} project to see this book.`);
  const { rows } = await readIndex();
  const mine = rows.filter((r) => r.lane === lane).sort(compareRows);
  return { lane, rows: mine.map(viewRow), filters: filterOptions(mine) };
});

// Re-read whether Paid bills is in a portal group (after the admin's manual
// step), so the book screen can drop its warning. Admins only, like setup.
resolver.define('checkBillsPortal', async () => {
  if (!(await isJiraAdmin())) return refuse('Only a Jira admin can check setup.');
  return checkBillsPortalGroup();
});

// The latest sync run, for the progress bar (polled while a sync runs).
resolver.define('getRun', async () => {
  const config = await getConfig();
  if (!config?.projectKey) return { run: null };
  if (!(await canBrowse(config.projectKey))) return refuse(`You need access to the ${config.projectKey} project.`);
  return { run: viewRun(await latestRun()) };
});

// The last runs, for the Health tab.
resolver.define('getRuns', async () => {
  const config = await getConfig();
  if (!config?.projectKey) return { runs: [] };
  if (!(await canBrowse(config.projectKey))) return refuse(`You need access to the ${config.projectKey} project.`);
  const ids = ((await kvs.get(KEYS.runs)) || []).slice(0, 15);
  const got = await getMany(ids.map(KEYS.run));
  const privacyLast = await kvs.get('privacy:last');
  return { runs: ids.map((id) => viewRun(got.get(KEYS.run(id)))).filter(Boolean), schedule: 'Daily (Forge scheduled trigger)', personalData: viewReport(privacyLast, formatDate) };
});

resolver.define('syncNow', async ({ context }) => {
  if (!(await isJiraAdmin())) return refuse('Only a Jira admin can start a sync.');
  const r = await startSync({ reason: 'manual', by: context.accountId });
  return r.started ? { runId: r.runId } : refuse(r.reason);
});

// Read a book from USAC and say what Drawdown would track. Creates nothing.
// Jira admins only (it makes the app call USAC), one preview per person every
// 10 seconds, and up to 50 entity numbers at a time (lib/previewGate.js).
resolver.define('previewBook', async ({ payload, context }) => {
  if (!(await isJiraAdmin())) return refuse('Only a Jira admin can preview a book from USAC, because Setup uses it to create the book.');
  let book;
  try {
    book = validateBookInput({ crn: String(payload?.crn || '').trim() || null, bens: parseBens(payload?.bens) });
  } catch (e) {
    return refuse(e.message);
  }
  const cap = benCapMessage(book.bens);
  if (cap) return refuse(cap);
  const slot = await claimPreviewSlot(context?.accountId);
  if (!slot.ok) return refuse(`One preview every 10 seconds. Try again in ${slot.waitSeconds} s.`);
  const day = today();
  const config = await getConfig();
  const windowDays = config?.windowDays || 60;
  const started = Date.now();
  let fetched;
  try {
    fetched = await fetchBook({ crn: book.crn, bens: book.bens, fundingYears: fundingYearsFor(day) });
  } catch (e) {
    return refuse('USAC Open Data did not answer. Try again in a minute.');
  }
  const rows = [];
  for (const raw of fetched.rows) {
    const s = toSnapshot(raw);
    if (!isLive(s, day)) continue;
    const lane = laneFor(s, { today: day, windowDays });
    rows.push({ ben: s.ben, entity: s.entity, lane: lane.lane, remainingCents: lane.remainingCents, deadline: s.usacDeadline, daysLeft: lane.daysLeft, lastAsk: lane.lastAsk || null });
  }
  const entities = new Set(rows.map((r) => r.ben)).size;
  return {
    usacRows: fetched.rows.length,
    tracked: rows.length,
    entities,
    seconds: Math.round((Date.now() - started) / 100) / 10,
    lanes: laneTotals(rows),
    finding: bookFinding(rows, { windowDays, today: day }),
    remaining: formatCents(rows.reduce((s, r) => s + (r.remainingCents || 0), 0)),
    minutes: Math.max(1, Math.round(rows.length / 2.3 / 60)),
    // The firm's name as USAC records it, so Setup can fill "Your firm's
    // name" without typing (consultant books only).
    consultantName: consultantNameFor(fetched.rows, book.crn),
  };
});

resolver.define('setupBook', async ({ payload, context }) => {
  if (!(await isJiraAdmin())) return refuse('Only a Jira admin can create the book. Ask your Jira admin to open Drawdown.');
  try {
    const key = validateProjectKey(payload?.projectKey);
    const input = {
      crn: String(payload?.crn || '').trim() || null,
      bens: parseBens(payload?.bens),
      projectKey: key,
      projectName: payload?.projectName || null,
      leadAccountId: context.accountId,
      consultantName: String(payload?.consultantName || '').slice(0, 120),
    };
    const { log } = await runSetup(input);
    const sync = await startSync({ reason: 'setup', by: context.accountId });
    return { log, runId: sync.runId || null };
  } catch (e) {
    // A site without Jira Service Management gets its own code, so the
    // screen can show a calm "add JSM first" note instead of a failure.
    if (e?.code === NEEDS_JSM_CODE) return { error: e.message, code: NEEDS_JSM_CODE };
    return refuse(String(e.message || e).slice(0, 600));
  }
});

function parseBens(value) {
  if (Array.isArray(value)) return value.map(String);
  return String(value || '').split(/[\s,;]+/).filter(Boolean);
}

async function latestRun() {
  const ids = (await kvs.get(KEYS.runs)) || [];
  return ids.length ? kvs.get(KEYS.run(ids[0])) : null;
}


// --- the extension batch ------------------------------------------------------

// Every FRN whose extension window is open, grouped per client, with the FRN
// list for EPC and, for deadlines passed less than 15 days ago (since 18 Jun
// 2026), a drafted Customer Service case. Drawdown prepares; a person files.
async function batchFor(config) {
  const { meta, rows } = await readIndex();
  const lane = rows.filter((r) => r.lane === 'askExtension');
  const states = await getMany(lane.map((r) => KEYS.frn(r.frn)));
  const prepared = new Map();
  for (const r of lane) {
    const st = states.get(KEYS.frn(r.frn));
    if (st?.extensionPrepared) prepared.set(r.frn, st.extensionPrepared);
  }
  const batch = buildExtensionBatch(rows, { consultantName: config.consultantName || '', crn: config.crn || '', prepared });
  return { batch, meta, prepared };
}

resolver.define('getExtensionBatch', async () => {
  const config = await getConfig();
  if (!config?.projectKey) return refuse('Drawdown is not set up on this site yet.');
  if (!(await canBrowse(config.projectKey))) return refuse(`You need access to the ${config.projectKey} project to see this book.`);
  const { batch, meta } = await batchFor(config);
  const view = (g) => ({
    ben: g.ben, entity: g.entity.replace(/\s+/g, ' ').trim(), frnList: g.frnList, count: g.rows.length,
    committed: g.committed, lastAsk: g.lastAsk ? formatDate(g.lastAsk) : null, preparedCount: g.preparedCount,
  });
  return {
    syncedOn: meta?.today ? formatDate(meta.today) : null,
    canAct: await canEditProject(config.projectKey),
    epc: {
      frnCount: batch.epc.frnCount, clientCount: batch.epc.clientCount, committed: batch.epc.committed,
      frnList: batch.epc.frnList, checkText: batch.epc.checkText, where: batch.epc.where,
      askBy: batch.epc.askBy ? formatDate(batch.epc.askBy) : null, groups: batch.epc.groups.map(view),
    },
    customerServiceCase: {
      frnCount: batch.customerServiceCase.frnCount, draft: batch.customerServiceCase.draft,
      where: batch.customerServiceCase.where, groups: batch.customerServiceCase.groups.map(view),
    },
    waiverOnly: batch.waiverOnly,
    prepared: {
      count: batch.prepared.count,
      last: batch.prepared.last ? { byName: batch.prepared.last.byName, on: formatDate(batch.prepared.last.at.slice(0, 10)) } : null,
    },
    source: batch.source,
    notice: batch.notice,
  };
});

// Record that the batch was prepared for EPC: who and when, on every FRN in
// it. This writes Drawdown's own record only; nothing is sent to USAC.
resolver.define('markExtensionPrepared', async ({ context }) => {
  const config = await getConfig();
  if (!config?.projectKey) return refuse('Drawdown is not set up on this site yet.');
  if (!(await canEditProject(config.projectKey))) return refuse(`You need permission to edit work items in ${config.projectKey} to mark the request prepared.`);
  const { batch } = await batchFor(config);
  const frns = [...batch.epc.groups, ...batch.customerServiceCase.groups].flatMap((g) => g.rows.map((r) => r.frn));
  if (!frns.length) return refuse('No funding request is in the extension batch today.');
  const record = { at: new Date().toISOString(), by: context.accountId, byName: await myName() };
  const states = await getMany(frns.map(KEYS.frn));
  const writes = frns.filter((f) => states.get(KEYS.frn(f))).map((f) => ({ key: KEYS.frn(f), value: { ...states.get(KEYS.frn(f)), extensionPrepared: record } }));
  const failed = await setMany(writes);
  return { marked: writes.length - failed.length, failed: failed.length };
});

// --- CSV exports ----------------------------------------------------------------

// UI Kit cannot save a file, so the screen shows the CSV text to copy into a
// .csv file. Every field is quoted and formula-guarded (lib/csv.js).
resolver.define('exportCsv', async ({ payload }) => {
  const config = await getConfig();
  if (!config?.projectKey) return refuse('Drawdown is not set up on this site yet.');
  if (!(await canBrowse(config.projectKey))) return refuse(`You need access to the ${config.projectKey} project.`);
  const kind = String(payload?.kind || '');
  const day = today();
  if (kind === 'lane') {
    const lane = String(payload?.lane || '');
    if (!VIEW_LANES.includes(lane)) return refuse('Unknown lane.');
    const { rows } = await readIndex();
    let mine = rows.filter((r) => r.lane === lane).sort(compareRows);
    const f = payload?.filters || {};
    if (f.ben || f.fy || f.owner || f.text) {
      const keep = new Set(applyFilters(mine.map(viewRow), f).map((r) => r.frn));
      mine = mine.filter((r) => keep.has(r.frn));
    }
    return { csv: laneCsv(mine), rows: mine.length, fileName: csvFileName(LANES[lane].label, day) };
  }
  if (kind === 'batch') {
    const { batch } = await batchFor(config);
    return { csv: batchCsv(batch), rows: batch.epc.frnCount + batch.customerServiceCase.frnCount, fileName: csvFileName('extension batch', day) };
  }
  if (kind === 'runs') {
    const ids = ((await kvs.get(KEYS.runs)) || []).slice(0, 30);
    const got = await getMany(ids.map(KEYS.run));
    const runs = ids.map((id) => viewRun(got.get(KEYS.run(id)))).filter(Boolean);
    return { csv: runsCsv(runs), rows: runs.length, fileName: csvFileName('sync runs', day) };
  }
  return refuse('Unknown export.');
});

// --- owners (Jira assignees) -------------------------------------------------------

// Assign FRN work items to a person, as the signed-in person (asUser), so
// Jira's own "Assign issues" permission decides. Up to 100 items per call.
resolver.define('assignOwner', async ({ payload, context }) => {
  const config = await getConfig();
  if (!config?.projectKey) return refuse('Drawdown is not set up on this site yet.');
  const frns = [...new Set((payload?.frns || []).map(String))].filter((f) => /^\d{10}$/.test(f));
  if (!frns.length) return refuse('Choose at least one funding request.');
  if (frns.length > 100) return refuse('Assign at most 100 funding requests at a time. Filter the lane by client first.');
  const accountId = payload?.me ? context.accountId : (payload?.accountId ? String(payload.accountId) : null);
  if (!accountId && !payload?.unassign) return refuse('Choose a person.');
  const states = await getMany(frns.map(KEYS.frn));
  let name = null;
  if (accountId) {
    const u = await api.asUser().requestJira(route`/rest/api/3/user?accountId=${accountId}`, { headers: { Accept: 'application/json' } });
    name = u.ok ? (await u.json()).displayName : null;
  }
  const done = [];
  const errors = [];
  for (const f of frns) {
    const st = states.get(KEYS.frn(f));
    if (!st?.issueKey) { errors.push(`FRN ${f} has no work item yet`); continue; }
    const r = await api.asUser().requestJira(route`/rest/api/3/issue/${st.issueKey}/assignee`, {
      method: 'PUT', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ accountId }),
    });
    if (r.ok) done.push(f);
    else errors.push(`${st.issueKey}: ${r.status === 403 ? 'you cannot assign this work item' : `Jira said HTTP ${r.status}`}`);
  }
  const owner = accountId ? { accountId, displayName: name || 'Assigned' } : null;
  await setMany(done.map((f) => ({ key: KEYS.frn(f), value: { ...states.get(KEYS.frn(f)), assignee: owner } })));
  await patchIndex(new Map(done.map((f) => [f, { assignee: owner?.displayName || null, assigneeId: owner?.accountId || null }])));
  return { assigned: done.length, owner: owner?.displayName || null, errors: errors.slice(0, 5) };
});

// --- reminders switch ------------------------------------------------------------

resolver.define('setReminders', async ({ payload, context }) => {
  if (!(await isJiraAdmin())) return refuse('Only a Jira admin can switch reminders on or off.');
  const config = await getConfig();
  if (!config?.projectKey) return refuse('Drawdown is not set up on this site yet.');
  const on = Boolean(payload?.on);
  // "since" is the day reminders were switched on: steps whose day passed
  // before it are recorded without a comment, so switching on never floods.
  config.reminders = on ? { on: true, since: today(), by: context.accountId, at: new Date().toISOString() } : { on: false, by: context.accountId, at: new Date().toISOString() };
  await setConfig(config);
  return { on, since: on ? formatDate(config.reminders.since) : null };
});

// --- the FRN panel -------------------------------------------------------------

resolver.define('getFrnPanel', async ({ context }) => {
  const issueId = context?.extension?.issue?.id;
  const issueKey = context?.extension?.issue?.key;
  const config = await getConfig();
  if (!config?.projectKey || !issueId) return { kind: 'none' };
  // The panel shows what the person can already see: check they can browse the issue.
  const check = await api.asUser().requestJira(route`/rest/api/3/issue/${issueId}?fields=summary,issuetype,labels`, { headers: { Accept: 'application/json' } });
  if (!check.ok) return refuse('You cannot see this work item.');
  const issue = await check.json();
  if (String(issue.fields?.issuetype?.id) !== String(config.frnIssueTypeId)) return { kind: 'other', issueKey };
  // A Paid bills request shares the work type; Drawdown's own items carry its label.
  if (!(issue.fields?.labels || []).includes('drawdown')) {
    const req = await jira(route`/rest/servicedeskapi/request/${issueKey}`);
    const isBill = req.ok && String(req.json?.requestTypeId) === String(config.billsRequestTypeId);
    return isBill ? { kind: 'unreadBill', issueKey, canAct: await canEditIssue(issueId) } : { kind: 'other', issueKey };
  }
  // The FRN: Drawdown's FRN field, or the "FRN nnnnnnnnnn" summary Drawdown writes.
  const fieldId = config.fieldIds?.['frn-number'];
  let frn = null;
  if (fieldId) {
    const r = await jira(route`/rest/api/3/issue/${issueId}?fields=${fieldId}`);
    frn = r.json?.fields?.[fieldId] || null;
  }
  frn = frn || frnFromSummary(issue.fields?.summary);
  if (!frn) return { kind: 'other', issueKey };
  const [st, meta] = await Promise.all([kvs.get(KEYS.frn(frn)), kvs.get(KEYS.idxMeta)]);
  if (!st?.snap) return { kind: 'unsynced', frn };
  return {
    kind: 'frn',
    ...frnView(st, { today: today(), windowDays: config.windowDays || 60, syncedOn: meta?.today || null }),
    owner: st.assignee ? st.assignee.displayName : null,
    ownerIsMe: Boolean(st.assignee && st.assignee.accountId === context.accountId),
    canAssign: await canEditIssue(issueId),
    remindersOn: Boolean(config.reminders?.on),
    reminders: (st.reminderLog || []).map((x) => ({
      key: x.key, label: STEP_LABEL[x.key.split('@')[0]] || x.key, on: formatDate(x.on), test: Boolean(x.test),
    })),
    extensionPrepared: st.extensionPrepared ? { byName: st.extensionPrepared.byName, on: formatDate(st.extensionPrepared.at.slice(0, 10)) } : null,
  };
});

// --- the bill panel ------------------------------------------------------------

// The prepared line for a Paid bills request. Reading needs browse access to
// the request; acting on it needs edit access, both checked as the person.
async function billContext(context, { act = false } = {}) {
  const issueId = context?.extension?.issue?.id;
  const issueKey = context?.extension?.issue?.key;
  if (!issueId) return { error: 'No work item.' };
  const check = await api.asUser().requestJira(route`/rest/api/3/issue/${issueId}?fields=summary`, { headers: { Accept: 'application/json' } });
  if (!check.ok) return { error: 'You cannot see this work item.' };
  const canAct = await canEditIssue(issueId);
  if (act && !canAct) return { error: 'You need permission to edit this request to change its line.' };
  return { issueId, issueKey, canAct };
}

// The client's view of its own Paid bills request, in the customer portal.
// The request key comes from Forge's signed context (the portal page the
// person is on), never from the payload, so a customer only ever sees the
// request Jira already shows them. Nothing here changes data.
resolver.define('getPortalBill', async ({ context }) => {
  const key = String(context?.extension?.request?.key || '');
  const config = await getConfig();
  if (!config?.projectKey || !key.startsWith(`${config.projectKey}-`)) return { show: false };
  const b = await kvs.get(KEYS.bill(key));
  if (!b) {
    // Only Paid bills requests get the panel; other request types show nothing.
    const req = await jira(route`/rest/servicedeskapi/request/${key}`);
    const isBill = req.ok && String(req.json?.requestTypeId) === String(config.billsRequestTypeId);
    return isBill ? { show: true, ...clientBillView(null) } : { show: false };
  }
  return { show: true, ...clientBillView(await aged(b)) };
});

// A stored bill as it stands today: a line read before USAC's deadline and
// looked at after it gets the red "past-deadline" check (billView.ageBill).
async function aged(b) {
  const st = b?.bill?.frn ? await kvs.get(KEYS.frn(b.bill.frn)) : null;
  return ageBill(b, st?.snap?.usacDeadline, today());
}

async function billPanel(issueKey, canAct) {
  const b = await kvs.get(KEYS.bill(issueKey));
  if (!b) return { kind: 'pending', issueKey, canAct };
  return { ...billView(await aged(b), { frnKey: b.frnIssueKey, entity: b.entity }), canAct };
}

resolver.define('getBillPanel', async ({ context }) => {
  const c = await billContext(context);
  if (c.error) return refuse(c.error);
  return billPanel(c.issueKey, c.canAct);
});

resolver.define('recheckBill', async ({ context }) => {
  const c = await billContext(context, { act: true });
  if (c.error) return refuse(c.error);
  const r = await processBill(c.issueKey, { reason: 'recheck' });
  if (r.skipped) return refuse(`Drawdown did not read this request: ${r.skipped}.`);
  if (r.retry) return refuse(`The Paid bills form has no answers yet (${r.retry}). Submit the form, then try again.`);
  return billPanel(c.issueKey, c.canAct);
});

resolver.define('overrideBill', async ({ payload, context }) => {
  const c = await billContext(context, { act: true });
  if (c.error) return refuse(c.error);
  const note = String(payload?.note || '').trim().slice(0, 1000);
  if (note.length < 10) return refuse('Write the reason in a sentence (at least 10 characters). It is kept with the line.');
  await setOverride(c.issueKey, { note, by: context.accountId, byName: await myName(), at: new Date().toISOString() });
  return billPanel(c.issueKey, c.canAct);
});

resolver.define('markBillFiled', async ({ payload, context }) => {
  const c = await billContext(context, { act: true });
  if (c.error) return refuse(c.error);
  const filed = payload?.filed === false ? null : { by: context.accountId, byName: await myName(), at: new Date().toISOString() };
  await setFiled(c.issueKey, filed);
  return billPanel(c.issueKey, c.canAct);
});

// --- the Evidence tab -------------------------------------------------------------

// Our deadline calculation against USAC's published date on every FRN in this
// site's book, read from the snapshots the last sync stored. Read only.
resolver.define('getEvidence', async () => {
  const config = await getConfig();
  if (!config?.projectKey) return refuse('Drawdown is not set up on this site yet.');
  if (!(await canBrowse(config.projectKey))) return refuse(`You need access to the ${config.projectKey} project to see this book.`);
  const { meta, rows } = await readIndex();
  const states = await getMany(rows.map((r) => KEYS.frn(r.frn)));
  const check = bookDeadlineCheck(rows.map((r) => states.get(KEYS.frn(r.frn))?.snap));
  return {
    syncedOn: meta?.today ? formatDate(meta.today) : null,
    invoice: { ...check.invoice, rate: rate(check.invoice.matched, check.invoice.checked) },
    form486: { ...check.form486, rate: rate(check.form486.matched, check.form486.checked) },
    reasons: Object.entries(REASONS).map(([key, r]) => ({ key, label: r.label, text: r.text, count: check.byReason[key] })),
    differences: check.differences.slice(0, 200).map((d) => ({
      ...d, entity: d.entity.replace(/\s+/g, ' ').trim(), usac: formatDate(d.usac), ours: formatDate(d.ours), reasonLabel: REASONS[d.reason].label,
    })),
    differenceCount: check.differences.length,
    measured: MEASURED,
  };
});

// --- the Developers tab -----------------------------------------------------------

// The four Rovo actions are also the MCP server's tools. A live call runs the
// same handler an MCP client or the Rovo agent calls, as the signed-in person,
// with the same access check. All four only read the last sync.
const TOOLS = {
  'at-risk': atRiskAction,
  'frn-deadlines': frnDeadlinesAction,
  'bear-lines': bearLinesAction,
  'extension-batch': extensionBatchAction,
};
// The Developers tab's example inputs that depend on this site: the newest
// Paid bills request, so the bear-lines call has a real key to run on.
resolver.define('getDevDefaults', async () => {
  const newest = await newestBillKey();
  return { billKey: newest.key || null };
});

resolver.define('liveCall', async ({ payload }) => {
  const tool = String(payload?.tool || '');
  const fn = TOOLS[tool];
  if (!fn) return refuse('Unknown tool.');
  const inputs = {};
  for (const [k, v] of Object.entries(payload?.inputs || {})) {
    const t = String(v ?? '').trim().slice(0, 40);
    if (t) inputs[k] = t;
  }
  const started = Date.now();
  const result = await fn(inputs);
  return { request: { tool, inputs }, ok: !result?.error, result, ms: Date.now() - started };
});

export const handler = resolver.getDefinitions();
