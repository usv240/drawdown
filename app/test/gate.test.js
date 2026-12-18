// The preview limits and the sync lock, against an in-memory stand-in for
// Forge KVS that honours keyPolicy FAIL_IF_EXISTS the way the service does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimPreviewSlot, benCapMessage, PREVIEW_MAX_BENS, previewKey } from '../src/lib/previewGate.js';
import { takeLock, refreshLock, releaseLock, KEYS } from '../src/lib/store.js';

function memoryStore() {
  const m = new Map();
  return {
    m,
    async get(k) { return m.has(k) ? structuredClone(m.get(k)) : undefined; },
    async set(k, v, opts = {}) {
      // Yield first, so concurrent callers interleave as they would over the network.
      await new Promise((r) => setImmediate(r));
      if (opts.keyPolicy === 'FAIL_IF_EXISTS' && m.has(k)) throw new Error('KEY_ALREADY_EXISTS');
      m.set(k, structuredClone(v));
    },
    async delete(k) { m.delete(k); },
  };
}

test('preview: one per person every 10 seconds', async () => {
  const store = memoryStore();
  const t0 = 1_800_000_000_000;
  assert.deepEqual(await claimPreviewSlot('a1', { store, now: t0 }), { ok: true });
  assert.deepEqual(await claimPreviewSlot('a1', { store, now: t0 + 3000 }), { ok: false, waitSeconds: 7 });
  assert.deepEqual(await claimPreviewSlot('b2', { store, now: t0 + 3000 }), { ok: true }, 'another person is not held up');
  // After 10 s the slot frees, even if the TTL has not swept the key yet.
  assert.deepEqual(await claimPreviewSlot('a1', { store, now: t0 + 10001 }), { ok: true });
});

test('preview: two clicks at the same moment, only one passes', async () => {
  const store = memoryStore();
  const t0 = 1_800_000_000_000;
  const [x, y] = await Promise.all([claimPreviewSlot('a1', { store, now: t0 }), claimPreviewSlot('a1', { store, now: t0 })]);
  assert.equal([x, y].filter((r) => r.ok).length, 1);
});

test('preview: entity number cap and key cleaning', () => {
  assert.equal(benCapMessage(Array(PREVIEW_MAX_BENS).fill('1')), null);
  assert.match(benCapMessage(Array(PREVIEW_MAX_BENS + 1).fill('1')), /up to 50 entity numbers. You typed 51/);
  assert.equal(previewKey('557058:ab-c/../x'), 'preview:557058:ab-cx');
});

test('sync lock: two runs racing, exactly one holds it', async () => {
  const store = memoryStore();
  const results = await Promise.all(['r1', 'r2', 'r3'].map((id) => takeLock(id, undefined, store)));
  assert.equal(results.filter(Boolean).length, 1);
  const holder = store.m.get(KEYS.lock).runId;
  assert.equal(results[['r1', 'r2', 'r3'].indexOf(holder)], true);
});

test('sync lock: the holder can continue, a stale lock is replaced, release frees it', async () => {
  const store = memoryStore();
  assert.equal(await takeLock('r1', undefined, store), true);
  assert.equal(await takeLock('r1', undefined, store), true, 'the next job of the same run');
  assert.equal(await takeLock('r2', undefined, store), false);
  assert.equal(await refreshLock('r2', undefined, store), false, 'only the holder refreshes');
  store.m.set(KEYS.lock, { runId: 'r1', expires: Date.now() - 1 });
  assert.equal(await takeLock('r2', undefined, store), true, 'a crashed run does not block the next');
  await releaseLock('r1', store);
  assert.equal(store.m.get(KEYS.lock).runId, 'r2', 'release by a non-holder changes nothing');
  await releaseLock('r2', store);
  assert.equal(store.m.has(KEYS.lock), false);
});
