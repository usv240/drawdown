// Rovo action handlers. The same four actions are the tools of Drawdown's
// MCP server (rovo:mcp in manifest.yml), so Claude, Cursor or any MCP client
// gets exactly what the Rovo agent gets.
//
// Every handler:
//   1. checks the person asking can browse the book project (asUser), because
//      the data is read from the app's own storage;
//   2. reads only what the last sync stored (no USAC call, no Jira write);
//   3. returns finished strings from lib/agentView.js, so the model copies
//      figures instead of computing them.
import api, { route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { getConfig, readIndex, getMany, KEYS } from '../lib/store.js';
import { buildExtensionBatch } from '../lib/extension.js';
import { atRiskAnswer, frnDeadlinesAnswer, billAnswer, extensionBatchAnswer, parseDateInput, parseFrnInput, parseKeyInput, defaultBefore, checkBefore, sourceLine } from '../lib/agentView.js';
import { ageBill } from '../lib/billView.js';

const today = () => new Date().toISOString().slice(0, 10);

// Rovo passes the action's inputs on the payload; MCP clients do the same.
function input(payload, name) {
  return payload?.[name] ?? payload?.inputs?.[name] ?? null;
}

// Can the person behind this call see the book project?
async function access() {
  const config = await getConfig();
  if (!config?.projectKey) return { error: 'Drawdown is not set up on this Jira site yet. A Jira admin opens Apps, Drawdown, and loads a book.' };
  try {
    const params = new URLSearchParams({ projectKey: config.projectKey, permissions: 'BROWSE_PROJECTS' });
    const res = await api.asUser().requestJira(route`/rest/api/3/mypermissions?${params}`, { headers: { Accept: 'application/json' } });
    const ok = res.ok && (await res.json()).permissions?.BROWSE_PROJECTS?.havePermission;
    if (!ok) return { error: `You need access to the ${config.projectKey} project to read this book.` };
  } catch (e) {
    return { error: 'Drawdown could not check your access to the book. Try again signed in to Jira.' };
  }
  return { config };
}

/** at-risk: money with nothing paid out and no extension, due by a date. */
export async function atRiskAction(payload) {
  const a = await access();
  if (a.error) return a;
  const day = today();
  const before = parseDateInput(input(payload, 'before'), defaultBefore(day));
  if (before.error) return before;
  const tooEarly = checkBefore(before.date, day);
  if (tooEarly) return tooEarly;
  const { meta, rows } = await readIndex();
  return atRiskAnswer(rows, { today: day, before: before.date, meta });
}

/** frn-deadlines: every date for one FRN, with USAC's date beside ours. */
export async function frnDeadlinesAction(payload) {
  const a = await access();
  if (a.error) return a;
  const f = parseFrnInput(input(payload, 'frn'));
  if (f.error) return f;
  const [st, meta] = await Promise.all([kvs.get(KEYS.frn(f.frn)), kvs.get(KEYS.idxMeta)]);
  if (!st?.snap) return { error: `FRN ${f.frn} is not in this book. The book holds funded FRNs with money left for the consultant or entities set up in Drawdown.`, source: sourceLine(meta) };
  return frnDeadlinesAnswer(st, { today: today(), windowDays: a.config.windowDays || 60, meta });
}

/** bear-lines: the invoice line prepared from a Paid bills request, or every line for an FRN. */
export async function bearLinesAction(payload) {
  const a = await access();
  if (a.error) return a;
  const meta = await kvs.get(KEYS.idxMeta);
  const keyIn = input(payload, 'request');
  const frnIn = input(payload, 'frn');
  if (keyIn) {
    const k = parseKeyInput(keyIn);
    if (k.error) return k;
    const b = await kvs.get(KEYS.bill(k.key));
    if (!b) return { error: `Drawdown has no invoice line for ${k.key}. It prepares one for each Paid bills request in the ${a.config.projectKey} project.` };
    const st = b.bill?.frn ? await kvs.get(KEYS.frn(b.bill.frn)) : null;
    return billAnswer(ageBill(b, st?.snap?.usacDeadline, today()), { meta });
  }
  if (frnIn) {
    const f = parseFrnInput(frnIn);
    if (f.error) return f;
    const st = await kvs.get(KEYS.frn(f.frn));
    const keys = Object.keys(st?.bills || {});
    if (!keys.length) return { frn: f.frn, lines: [], answer: `No Paid bills requests for FRN ${f.frn} yet.`, source: sourceLine(meta) };
    const bills = await getMany(keys.map(KEYS.bill));
    const day = today();
    return { frn: f.frn, lines: keys.map((k) => bills.get(KEYS.bill(k))).filter(Boolean).map((b) => billAnswer(ageBill(b, st?.snap?.usacDeadline, day), { meta })), source: sourceLine(meta) };
  }
  return { error: 'Give a Paid bills request key (for example EBOOK-1186) or a 10-digit FRN.' };
}

/** extension-batch: FRNs whose extension window is open, as EPC's list, per client. */
export async function extensionBatchAction() {
  const a = await access();
  if (a.error) return a;
  const { meta, rows } = await readIndex();
  const lane = rows.filter((r) => r.lane === 'askExtension');
  const states = await getMany(lane.map((r) => KEYS.frn(r.frn)));
  const prepared = new Map();
  for (const r of lane) {
    const st = states.get(KEYS.frn(r.frn));
    if (st?.extensionPrepared) prepared.set(r.frn, st.extensionPrepared);
  }
  const batch = buildExtensionBatch(rows, { consultantName: a.config.consultantName || '', crn: a.config.crn || '', prepared });
  return extensionBatchAnswer(batch, { meta });
}

/**
 * The newest Paid bills request on this site, for the Developers tab's
 * bear-lines example, so the live call works on any install, not only the
 * demo site. Same access check as the tools; returns { key } or {}.
 */
export async function newestBillKey() {
  const a = await access();
  if (a.error) return {};
  let newest = null;
  let cursor;
  let pages = 0;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith('bill:')).limit(50);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    for (const { value } of page.results) {
      if (value?.issueKey && value.readAt && (!newest || value.readAt > newest.readAt)) newest = value;
    }
    cursor = page.nextCursor;
    pages += 1;
  } while (cursor && pages < 10);
  return newest ? { key: newest.issueKey } : {};
}
