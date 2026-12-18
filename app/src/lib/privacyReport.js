// Weekly personal data report (Atlassian personal data reporting API).
//
//   privacy:seen   { accountId: first stored or last refreshed, ISO }
//   privacy:last   the last run: counts only, never IDs or names
//
// 1. Walk every KVS record and collect the account IDs stored in it.
// 2. Report them. Atlassian answers with the accounts that are closed or updated.
// 3. Closed: erase the ID and its cached name from every record.
//    Updated: refresh the cached display name.
// Jira keeps its own record of who is assigned to a work item and who wrote a
// comment; Atlassian handles closed accounts there.
import api, { privacy, route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { collectIds, eraseIds, renameIds, toReport } from './privacy.js';
import { KEYS } from './store.js';

export const PRIVACY_SEEN = 'privacy:seen';
export const PRIVACY_LAST = 'privacy:last';
const SKIP = new Set([PRIVACY_SEEN, PRIVACY_LAST, KEYS.lock]);
const PAGE = 50; // an index chunk is near 120 KB, so pages stay small

async function* records() {
  let cursor;
  do {
    let q = kvs.query().limit(PAGE);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    for (const it of page.results) if (!SKIP.has(it.key)) yield it;
    cursor = page.nextCursor;
  } while (cursor);
}

async function rewrite(fn) {
  let n = 0;
  for await (const { key, value } of records()) {
    const r = fn(value);
    if (r.changed) {
      await kvs.set(key, r.value);
      n += 1;
    }
  }
  return n;
}

async function displayName(accountId) {
  const res = await api.asApp().requestJira(route`/rest/api/3/user?accountId=${accountId}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) return null;
  return (await res.json())?.displayName ?? null;
}

export async function runPersonalDataReport() {
  const started = Date.now();
  const now = new Date().toISOString();
  const ids = new Set();
  let scanned = 0;
  for await (const { value } of records()) {
    collectIds(value, ids);
    scanned += 1;
  }

  const seen = (await kvs.get(PRIVACY_SEEN)) ?? {};
  const next = {};
  for (const id of ids) next[id] = seen[id] ?? now;

  let updates = [];
  try {
    updates = await privacy.reportPersonalData(toReport(ids, next, now));
  } catch (e) {
    const result = { at: now, state: 'failed', status: e?.status ?? null, reported: ids.size, scanned };
    await kvs.set(PRIVACY_LAST, result);
    return result;
  }

  const closed = new Set(updates.filter((u) => u.status === 'closed').map((u) => u.accountId));
  const updated = updates.filter((u) => u.status === 'updated').map((u) => u.accountId);

  let erasedRecords = 0;
  if (closed.size) {
    erasedRecords = await rewrite((v) => eraseIds(v, closed));
    for (const id of closed) delete next[id];
  }

  let renamedRecords = 0;
  if (updated.length) {
    const names = new Map();
    for (const id of updated) {
      const name = await displayName(id);
      if (name) names.set(id, name);
      next[id] = now;
    }
    if (names.size) renamedRecords = await rewrite((v) => renameIds(v, names));
  }

  await kvs.set(PRIVACY_SEEN, next);
  const result = {
    at: now, state: 'done', reported: ids.size, closed: closed.size, updated: updated.length,
    erasedRecords, renamedRecords, scanned, ms: Date.now() - started,
  };
  await kvs.set(PRIVACY_LAST, result);
  return result;
}
