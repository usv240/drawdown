// The sync: keeps the book in Jira in step with USAC Open Data.
//
// Runs daily from the scheduled trigger and on demand from Setup. It is a
// chain of queue jobs: each job works until about 600 seconds have passed,
// saves its place, and queues the next job with the same run id. That keeps
// every job well inside Forge's 900-second limit however large the book is.
//
// Phases:
//   fetch     pull the book from USAC, compute deadlines and lanes, write the
//             book index (the global page is complete after this phase),
//             adopt existing work items, and plan the Jira work
//   create    create work items for FRNs that have none (50 per call)
//   fields    set Drawdown's fields where a value changed (100 per call)
//   comments  write change comments and reminders
// Every step is idempotent, so a trigger that fires twice, or a job that is
// retried, never creates a duplicate item or comment.
import { route } from '@forge/api';
import { Queue } from '@forge/events';
import { fetchBook } from './usac.js';
import { toSnapshot, watchedHash, diffSnapshots, remainingCents } from './snapshot.js';
import { laneFor, LANES, compareRows } from './lanes.js';
import { nextAction } from './deadlines.js';
import { addDays, formatDate, daysBetween } from './dates.js';
import { formatCents } from './money.js';
import { jira, must, setFieldValues, addComment, adf, counters } from './jira.js';
import { KEYS, getConfig, getMany, setMany, writeIndex, readIndex, saveRun, takeLock, refreshLock, releaseLock } from './store.js';
import { kvs } from '@forge/kvs';
import { dueReminder, postDueReminder, REMINDER_DAYS } from './reminders.js';

export const syncQueue = new Queue({ key: 'drawdown-sync' });
const BUDGET_MS = 600 * 1000;
export { REMINDER_DAYS };

// The funding years worth syncing on a given day: the current one (which
// starts on 1 July), the four before it, and the next one.
export function fundingYearsFor(today) {
  const y = Number(today.slice(0, 4));
  const current = today.slice(5) >= '07-01' ? y : y - 1;
  return [current - 4, current - 3, current - 2, current - 1, current, current + 1].map(String);
}

// An FRN is worth a work item while money is left and its deadline is not
// more than a year past.
export function isLive(s, today) {
  if (s.committedCents - s.paidCents <= 0) return false;
  return !s.usacDeadline || s.usacDeadline >= addDays(today, -365);
}

export function itemSummary(s) {
  return `FRN ${s.frn} · ${s.entity} · ${s.service} · FY${s.fy}`.slice(0, 250);
}

// The reverse of itemSummary: the FRN at the start of a summary, or null.
export function frnFromSummary(summary) {
  const m = /^FRN (\d{10})\b/.exec(summary || '');
  return m ? m[1] : null;
}

function itemDescription(s) {
  return adf.doc(
    adf.p(adf.text('Funding request synced by Drawdown from USAC Open Data (FRN Status). Drawdown updates this item when USAC\'s record changes.')),
    adf.p(
      adf.text("USAC's public record: "),
      { type: 'text', text: `FRN ${s.frn}`, marks: [{ type: 'link', attrs: { href: `https://opendata.usac.org/resource/qdmp-ygft.json?funding_request_number=${s.frn}` } }] },
    ),
    adf.p(adf.text('Drawdown prefills and reminds. A person files in EPC.')),
  );
}

// The values Drawdown keeps in its four Forge fields for one FRN.
export function fieldValues(s, lane, fieldIds) {
  return [
    { field: fieldIds['frn-number'], value: s.frn },
    ...(s.usacDeadline ? [{ field: fieldIds['invoice-deadline'], value: s.usacDeadline }] : []),
    { field: fieldIds['remaining-balance'], value: (s.committedCents - s.paidCents) / 100 },
    { field: fieldIds['drawdown-lane'], value: LANES[lane.lane].label },
  ];
}

// One plain-language line per watched field that changed.
export function describeChange(d) {
  const money = (c) => (c === null ? 'none' : formatCents(c));
  const date = (x) => (x ? formatDate(x) : 'none');
  switch (d.field) {
    case 'usacDeadline': return `Invoice deadline: ${date(d.from)} to ${date(d.to)}`;
    case 'extension': return d.to ? 'Invoice deadline extension: granted' : 'Invoice deadline extension: no longer shown';
    case 'paidCents': return `Paid out by USAC: ${money(d.from)} to ${money(d.to)}`;
    case 'committedCents': return `Commitment: ${money(d.from)} to ${money(d.to)}`;
    case 'revisedFcdl': return `Revised decision letter: ${date(d.to)}`;
    case 'sdd': return `Service delivery deadline: ${date(d.from)} to ${date(d.to)}`;
    case 'mode': return `Invoicing mode: ${d.from} to ${d.to}`;
    case 'f486Status': return `Form 486: ${d.from || 'none'} to ${d.to || 'none'}`;
    case 'status': return `FRN status: ${d.from} to ${d.to}`;
    default: return `${d.field} changed`;
  }
}

// Reminders live in reminders.js. The sync asks it which step is due for each
// FRN and posts it in the comments phase, only while an admin has switched
// reminders on in Setup (config.reminders.on; off by default).
export { dueReminder };

// ---------------------------------------------------------------------------
// Phase: fetch
// ---------------------------------------------------------------------------
async function phaseFetch(run, config) {
  const today = run.today;
  const years = fundingYearsFor(today);
  const book = await fetchBook({ crn: config.crn, bens: config.bens, fundingYears: years });
  run.usac = { rows: book.rows.length, pages: book.pages, ms: book.ms, years };

  // Previous state for every FRN USAC returned.
  const snaps = book.rows.map(toSnapshot);
  const prev = await getMany(snaps.map((s) => KEYS.frn(s.frn)));

  // Adopt items that already exist in the project, keyed by the FRN field,
  // so lost KVS data or a second setup never duplicates an item.
  const adopted = await findExistingItems(config);
  run.adoptedItems = adopted.size;

  const work = { create: [], fields: [], comments: [] };
  const remindersOn = Boolean(config.reminders?.on);
  run.remindersOn = remindersOn;
  const index = [];
  const stateWrites = [];
  const laneCounts = {};
  for (const s of snaps) {
    const before = prev.get(KEYS.frn(s.frn));
    const found = adopted.get(s.frn);
    const tracked = Boolean(before?.issueId || found);
    if (!isLive(s, today) && !tracked) continue;

    const state = {
      ...(before || {}),
      snap: s,
      hash: watchedHash(s),
      issueId: before?.issueId || found?.id || null,
      issueKey: before?.issueKey || found?.key || null,
      // The JQL search reads every item's assignee each run, so it is the
      // truth (an item unassigned in Jira becomes unassigned here too).
      assignee: found ? found.assignee : (before?.assignee || null),
      remindersSent: before?.remindersSent || [],
      preparedCents: before?.preparedCents || 0,
      readyLineCents: before?.readyLineCents || 0,
    };
    const lane = laneFor(s, { today, windowDays: config.windowDays, preparedCents: state.preparedCents, readyLineCents: state.readyLineCents });
    lane.today = today;
    laneCounts[lane.lane] = (laneCounts[lane.lane] || 0) + 1;

    // Plan Jira work.
    if (!state.issueId) work.create.push(s.frn);
    const values = fieldValues(s, lane, config.fieldIds);
    const valuesHash = JSON.stringify(values);
    if (state.issueId && state.fieldsHash !== valuesHash) work.fields.push(s.frn);

    const changes = before?.snap ? diffSnapshots(before.snap, s) : [];
    if (changes.length && state.issueId) work.comments.push({ frn: s.frn, kind: 'change', lines: changes.map(describeChange) });

    // Reminders, only when an admin has switched them on. A step already due
    // the first time an FRN is seen is recorded without a comment, so
    // connecting a book never floods it.
    if (remindersOn) {
      const firstSeen = !before?.snap;
      const due = dueReminder(s, lane, state.remindersSent, today, { since: config.reminders.since || null });
      if (due) {
        if (firstSeen || !due.post || !state.issueId) state.remindersSent = [...new Set([...state.remindersSent, ...due.markSent])];
        else work.comments.push({ frn: s.frn, kind: 'reminder', step: due.post.key });
      }
    }

    stateWrites.push({ key: KEYS.frn(s.frn), value: state });
    const next = nextAction(s, today);
    index.push({
      frn: s.frn, ben: s.ben, entity: s.entity, fy: s.fy, service: s.service, mode: s.mode, provider: s.provider,
      committedCents: s.committedCents, paidCents: s.paidCents, preparedCents: state.preparedCents,
      remainingCents: lane.remainingCents, deadline: s.usacDeadline, extension: s.extension,
      lane: lane.lane, route: lane.route || null, lastAsk: lane.lastAsk || null, reason: lane.reason, tags: lane.tags,
      daysLeft: lane.daysLeft, next: next ? { label: next.label, date: next.date, daysLeft: next.daysLeft, cite: next.rule.cite } : null,
      issueKey: state.issueKey, assignee: state.assignee ? state.assignee.displayName : null, assigneeId: state.assignee ? state.assignee.accountId : null,
    });
  }
  index.sort(compareRows);

  const failed = await setMany(stateWrites);
  if (failed.length) run.errors.push(`${failed.length} FRN states not saved`);
  await writeIndex(index, {
    syncedAt: new Date().toISOString(), today, runId: run.id, crn: config.crn, bens: config.bens,
    source: 'USAC Open Data, FRN Status (qdmp-ygft)', laneCounts, projectKey: config.projectKey,
  });
  run.counts = { usacRows: book.rows.length, tracked: index.length, laneCounts, toCreate: work.create.length, toUpdate: work.fields.length, comments: work.comments.length };
  await kvs.set(KEYS.work(run.id), { ...work, cursor: 0 });
  run.phase = 'create';
}

// Page through the book project and map FRN -> existing item.
async function findExistingItems(config) {
  const fieldId = config.fieldIds['frn-number'];
  const out = new Map();
  let nextPageToken;
  do {
    const r = must(await jira(route`/rest/api/3/search/jql`, 'POST', {
      // Only items Drawdown created carry the label, so a Paid bills request
      // whose summary starts with "FRN ..." is never taken for an FRN item.
      jql: `project = ${config.projectKey} AND issuetype = ${config.frnIssueTypeId} AND labels = drawdown`,
      fields: [fieldId, 'summary', 'assignee'],
      maxResults: 1000,
      ...(nextPageToken ? { nextPageToken } : {}),
    }), 'Search book items');
    for (const iss of r.issues || []) {
      // The FRN field comes back only when it is on the project's screens, so
      // fall back to the summary Drawdown wrote ("FRN 2499019555 · ...").
      const frn = iss.fields?.[fieldId] || frnFromSummary(iss.fields?.summary);
      if (frn && !out.has(frn)) {
        const a = iss.fields.assignee;
        out.set(frn, { id: String(iss.id), key: iss.key, assignee: a ? { accountId: a.accountId, displayName: a.displayName } : null });
      }
    }
    nextPageToken = r.nextPageToken;
  } while (nextPageToken);
  return out;
}

// ---------------------------------------------------------------------------
// Phase: create
// ---------------------------------------------------------------------------
async function phaseCreate(run, config, work, outOfTime) {
  while (work.cursor < work.create.length) {
    if (outOfTime()) return false;
    const frns = work.create.slice(work.cursor, work.cursor + 50);
    const states = await getMany(frns.map(KEYS.frn));
    const batch = frns.map((f) => states.get(KEYS.frn(f))).filter((st) => st && !st.issueId);
    if (batch.length) {
      const r = await jira(route`/rest/api/3/issue/bulk`, 'POST', {
        issueUpdates: batch.map((st) => ({
          fields: {
            project: { id: config.projectId },
            issuetype: { id: config.frnIssueTypeId },
            summary: itemSummary(st.snap),
            description: itemDescription(st.snap),
            labels: ['drawdown', `fy${st.snap.fy}`, `ben-${st.snap.ben}`],
          },
        })),
      });
      const created = r.json?.issues || [];
      (r.json?.errors || []).slice(0, 3).forEach((e) => run.errors.push(`create: ${JSON.stringify(e).slice(0, 200)}`));
      // Bulk create returns items in request order, skipping failed ones;
      // errors carry the index of the failed element.
      const failedIdx = new Set((r.json?.errors || []).map((e) => e.failedElementNumber));
      const writes = [];
      const values = [];
      let k = 0;
      batch.forEach((st, i) => {
        if (failedIdx.has(i)) return;
        const iss = created[k++];
        if (!iss) return;
        const lane = laneFor(st.snap, { today: run.today, windowDays: config.windowDays, preparedCents: st.preparedCents, readyLineCents: st.readyLineCents });
        const vals = fieldValues(st.snap, lane, config.fieldIds);
        values.push(...vals.map((v) => ({ ...v, issueId: iss.id })));
        writes.push({ key: KEYS.frn(st.snap.frn), value: { ...st, issueId: String(iss.id), issueKey: iss.key, fieldsHash: JSON.stringify(vals) } });
      });
      const results = await setFieldValues(values);
      results.filter((x) => !x.ok).forEach((x) => run.errors.push(`fields after create: HTTP ${x.status}`));
      await setMany(writes);
      run.created = (run.created || 0) + writes.length;
    }
    work.cursor += frns.length;
    await kvs.set(KEYS.work(run.id), work);
    // "Creating work items: n of N" moves every batch of 50.
    await saveProgress(run);
  }
  work.cursor = 0;
  await kvs.set(KEYS.work(run.id), work);
  // The index was written in the fetch phase, before these items existed.
  // Copy the new issue keys in, so the book screen links them straight away.
  if (work.create.length) await fillIndexKeys();
  run.phase = 'fields';
  return true;
}

// Fill missing issue keys in the book index from the saved FRN states.
async function fillIndexKeys() {
  const { meta, rows } = await readIndex();
  const missing = rows.filter((r) => !r.issueKey);
  if (!meta || !missing.length) return;
  const states = await getMany(missing.map((r) => KEYS.frn(r.frn)));
  for (const r of missing) r.issueKey = states.get(KEYS.frn(r.frn))?.issueKey || null;
  const { chunks, rows: _count, ...rest } = meta;
  await writeIndex(rows, rest);
}

// ---------------------------------------------------------------------------
// Phase: fields
// ---------------------------------------------------------------------------
async function phaseFields(run, config, work, outOfTime) {
  while (work.cursor < work.fields.length) {
    if (outOfTime()) return false;
    const frns = work.fields.slice(work.cursor, work.cursor + 100);
    const states = await getMany(frns.map(KEYS.frn));
    const values = [];
    const writes = [];
    for (const f of frns) {
      const st = states.get(KEYS.frn(f));
      if (!st?.issueId) continue;
      const lane = laneFor(st.snap, { today: run.today, windowDays: config.windowDays, preparedCents: st.preparedCents, readyLineCents: st.readyLineCents });
      const vals = fieldValues(st.snap, lane, config.fieldIds);
      values.push(...vals.map((v) => ({ ...v, issueId: st.issueId })));
      writes.push({ key: KEYS.frn(f), value: { ...st, fieldsHash: JSON.stringify(vals) } });
    }
    const results = await setFieldValues(values);
    results.filter((x) => !x.ok).forEach((x) => run.errors.push(`fields: HTTP ${x.status}`));
    await setMany(writes);
    run.updated = (run.updated || 0) + writes.length;
    work.cursor += frns.length;
    await kvs.set(KEYS.work(run.id), work);
    await saveProgress(run);
  }
  work.cursor = 0;
  await kvs.set(KEYS.work(run.id), work);
  run.phase = 'comments';
  return true;
}

// ---------------------------------------------------------------------------
// Phase: comments
// ---------------------------------------------------------------------------
async function phaseComments(run, config, work, outOfTime) {
  while (work.cursor < work.comments.length) {
    if (outOfTime()) return false;
    const c = work.comments[work.cursor];
    const st = await kvs.get(KEYS.frn(c.frn));
    if (st?.issueId) {
      if (c.kind === 'change') {
        const body = adf.doc(
          adf.p(adf.strong("USAC's record changed")),
          adf.bullets(c.lines),
          adf.p(adf.text(`Source: USAC Open Data FRN Status, read ${formatDate(run.today)}.`)),
        );
        const r = await addComment(st.issueId, body);
        if (r.ok) run.changeComments = (run.changeComments || 0) + 1;
        else run.errors.push(`comment ${st.issueKey}: HTTP ${r.status}`);
      } else if (c.kind === 'reminder' && config.reminders?.on) {
        // Work out the step again from the saved state, so a retried job or a
        // second run never posts a step that is already recorded.
        const lane = laneFor(st.snap, { today: run.today, windowDays: config.windowDays, preparedCents: st.preparedCents, readyLineCents: st.readyLineCents });
        const due = dueReminder(st.snap, lane, st.remindersSent || [], run.today, { since: config.reminders.since || null });
        if (due) {
          const r = await postDueReminder(st, due, lane, {
            addComment, adf, today: run.today, saveState: (next) => kvs.set(KEYS.frn(c.frn), next),
          });
          if (r.posted) run.reminders = (run.reminders || 0) + 1;
          else if (r.status) run.errors.push(`reminder ${st.issueKey}: HTTP ${r.status}`);
        }
      }
    }
    work.cursor += 1;
    if (work.cursor % 20 === 0) {
      await kvs.set(KEYS.work(run.id), work);
      await saveProgress(run);
    }
  }
  run.phase = 'done';
  return true;
}

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

// Write the run record mid-job, so the screens can follow a long job.
// One job can last up to BUDGET_MS, and a first sync of about 1,200 FRNs
// fits in one job, so saving only at the end would leave the progress bar
// on "queued" for the whole run. The run id list is already set by
// startSync, so a plain write of the record is enough here.
async function saveProgress(run) {
  try {
    await kvs.set(KEYS.run(run.id), run);
  } catch (e) {
    // Progress is a nicety: a failed write must never stop the sync.
    console.warn('Drawdown could not save sync progress', run.id, e?.message || e);
  }
}

// Start a sync (from the scheduled trigger or the Setup screen).
export async function startSync({ reason = 'scheduled', by = null } = {}) {
  const config = await getConfig();
  if (!config?.projectKey) return { started: false, reason: 'Drawdown is not set up on this site yet.' };
  const id = `${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 6)}`;
  const run = { id, reason, by, today: new Date().toISOString().slice(0, 10), phase: 'fetch', startedAt: new Date().toISOString(), jobs: 0, errors: [], state: 'queued' };
  await saveRun(run);
  await syncQueue.push({ body: { runId: id } });
  return { started: true, runId: id };
}

// One job of a run. Called by the queue consumer.
export async function runSyncJob(runId) {
  const started = Date.now();
  const outOfTime = () => Date.now() - started > BUDGET_MS;
  const run = await kvs.get(KEYS.run(runId));
  if (!run || run.state === 'done' || run.state === 'failed') return;
  if (!(await takeLock(runId))) {
    run.state = 'skipped';
    run.errors.push('Another sync was running; this one stopped.');
    await saveRun(run);
    return;
  }
  counters.jiraCalls = 0; counters.retries = 0;
  run.state = 'running';
  run.jobs += 1;
  // Save straight away, so the progress bar and the Health tab show
  // "running" rather than "queued" while this job works.
  await saveProgress(run);
  try {
    const config = await getConfig();
    if (run.phase === 'fetch') {
      await phaseFetch(run, config);
      // The book index exists from here on: save, so the book screen
      // (which reloads when the phase changes) shows the lanes now rather
      // than after every work item has been created.
      await saveProgress(run);
    }
    const work = await kvs.get(KEYS.work(runId));
    let finished = true;
    if (run.phase === 'create') {
      finished = await phaseCreate(run, config, work, outOfTime);
      if (finished) await saveProgress(run);
    }
    if (finished && run.phase === 'fields') {
      finished = await phaseFields(run, config, work, outOfTime);
      if (finished) await saveProgress(run);
    }
    if (finished && run.phase === 'comments') finished = await phaseComments(run, config, work, outOfTime);
    run.jiraCalls = (run.jiraCalls || 0) + counters.jiraCalls;
    run.retries = (run.retries || 0) + counters.retries;
    if (run.phase === 'done') {
      run.state = 'done';
      run.finishedAt = new Date().toISOString();
      run.seconds = Math.round((Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000);
      await kvs.delete(KEYS.work(runId));
      await saveRun(run);
      await releaseLock(runId);
    } else {
      // Out of time: hand on to the next job with the same run id.
      // The lock stays with this run id, so the next job can take it.
      run.state = 'continuing';
      await saveRun(run);
      await refreshLock(runId);
      await syncQueue.push({ body: { runId } });
    }
  } catch (e) {
    run.state = 'failed';
    run.errors.push(String(e.message || e).slice(0, 500));
    run.finishedAt = new Date().toISOString();
    await saveRun(run);
    await releaseLock(runId);
    console.error('Drawdown sync failed', runId, e);
  }
}
