// Forge KVS layout for Drawdown. One place for every key, so the data model
// and the code cannot drift apart.
import { kvs } from '@forge/kvs';
import { withFreshDays } from './bookView.js';

export const KEYS = {
  config: 'config',
  frn: (frn) => `frn:${frn}`,
  idxMeta: 'idx:meta',
  idxChunk: (n) => `idx:${n}`,
  bill: (issueKey) => `bill:${issueKey}`,
  run: (id) => `run:${id}`,
  runs: 'runs',
  lock: 'lock:sync',
  work: (id) => `work:${id}`,
};

// KVS values are limited in size, so the book index is stored in chunks.
const CHUNK = 200; // about 600 bytes a row keeps each chunk near 120 KB, under the 240 KB value limit
const BATCH = 25;

export const getConfig = () => kvs.get(KEYS.config);
export const setConfig = (c) => kvs.set(KEYS.config, c);

// Write many keys, 25 per call. Returns the keys that failed.
export async function setMany(items) {
  const failed = [];
  for (let i = 0; i < items.length; i += BATCH) {
    const res = await kvs.batchSet(items.slice(i, i + BATCH));
    failed.push(...(res.failedKeys || []));
  }
  return failed;
}

export async function getMany(keys) {
  const out = new Map();
  for (let i = 0; i < keys.length; i += BATCH) {
    const res = await kvs.batchGet(keys.slice(i, i + BATCH).map((key) => ({ key })));
    for (const item of res.successfulKeys || []) out.set(item.key, item.value);
  }
  return out;
}

// The book index: compact rows for the global page and the Rovo actions.
export async function writeIndex(rows, meta) {
  const chunks = [];
  for (let i = 0; i < rows.length; i += CHUNK) chunks.push(rows.slice(i, i + CHUNK));
  const old = (await kvs.get(KEYS.idxMeta))?.chunks || 0;
  await setMany(chunks.map((value, n) => ({ key: KEYS.idxChunk(n), value })));
  for (let n = chunks.length; n < old; n += 1) await kvs.delete(KEYS.idxChunk(n));
  await kvs.set(KEYS.idxMeta, { ...meta, chunks: chunks.length, rows: rows.length });
}

export async function readIndex() {
  const meta = await kvs.get(KEYS.idxMeta);
  if (!meta) return { meta: null, rows: [] };
  const got = await getMany(Array.from({ length: meta.chunks }, (_, n) => KEYS.idxChunk(n)));
  const rows = [];
  for (let n = 0; n < meta.chunks; n += 1) rows.push(...(got.get(KEYS.idxChunk(n)) || []));
  // Day counts are recounted from today (UTC, like every other date in the
  // app), so the book and the issue panel always agree.
  return { meta, rows: withFreshDays(rows, new Date().toISOString().slice(0, 10)) };
}

// Change some rows of the book index in place (for example a new owner),
// so the book screen shows the change before the next sync.
// patches: Map of FRN -> fields to set on that row.
export async function patchIndex(patches) {
  const { meta, rows } = await readIndex();
  if (!meta) return 0;
  let n = 0;
  for (const r of rows) {
    const p = patches.get(r.frn);
    if (p) { Object.assign(r, p); n += 1; }
  }
  if (n) {
    const { chunks, rows: _count, ...rest } = meta;
    await writeIndex(rows, rest);
  }
  return n;
}

// Sync runs: a record per run, and the last 30 ids.
export async function saveRun(run) {
  await kvs.set(KEYS.run(run.id), run);
  const ids = (await kvs.get(KEYS.runs)) || [];
  if (!ids.includes(run.id)) await kvs.set(KEYS.runs, [run.id, ...ids].slice(0, 30));
}

// A lock so two syncs never run at once (a scheduled trigger can fire twice).
// The claim is one atomic write: Forge KVS "FAIL_IF_EXISTS" creates the key
// only if no one holds it, so of two runs that start at the same moment
// exactly one gets it. The key carries a TTL, and `expires` is checked too,
// so a crashed run cannot block the next day's sync.
// `store` is Forge KVS in the app; tests pass a stand-in with the same calls.
const LOCK_TTL_MS = 20 * 60 * 1000;
const ttlFor = (ms) => ({ value: Math.max(1, Math.ceil(ms / 60000)), unit: 'MINUTES' });

async function createLock(store, runId, ttlMs) {
  try {
    await store.set(KEYS.lock, { runId, expires: Date.now() + ttlMs }, { keyPolicy: 'FAIL_IF_EXISTS', ttl: ttlFor(ttlMs) });
    return true;
  } catch (e) {
    return false;
  }
}

export async function takeLock(runId, ttlMs = LOCK_TTL_MS, store = kvs) {
  if (await createLock(store, runId, ttlMs)) return true;
  const held = await store.get(KEYS.lock);
  if (held?.runId === runId) return true;
  // Someone else holds it and it has not expired: this run stops.
  if (held && held.expires > Date.now()) return false;
  // A stale lock left by a crashed run (its TTL not yet swept): clear it and
  // claim again atomically. If two runs both see it stale, only one create wins.
  if (held) await store.delete(KEYS.lock);
  return createLock(store, runId, ttlMs);
}

export async function refreshLock(runId, ttlMs = LOCK_TTL_MS, store = kvs) {
  const held = await store.get(KEYS.lock);
  if (held && held.runId !== runId) return false;
  await store.set(KEYS.lock, { runId, expires: Date.now() + ttlMs }, { ttl: ttlFor(ttlMs) });
  return true;
}

export async function releaseLock(runId, store = kvs) {
  const held = await store.get(KEYS.lock);
  if (held?.runId === runId) await store.delete(KEYS.lock);
}
