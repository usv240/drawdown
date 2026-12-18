// Limits on "Preview from USAC". A preview makes the app call USAC on the
// person's behalf, so only a Jira admin may run it (the same check Setup
// uses), one preview per person every 10 seconds, with at most
// PREVIEW_MAX_BENS entity numbers in one preview.
//
// The per-person slot is one atomic Forge KVS write ("FAIL_IF_EXISTS" with a
// TTL), so two clicks at the same moment cannot both pass. `store` is Forge
// KVS in the app; tests pass a stand-in with the same calls.
import { kvs } from '@forge/kvs';

export const PREVIEW_GAP_MS = 10 * 1000;
export const PREVIEW_MAX_BENS = 50;

export const previewKey = (accountId) => `preview:${String(accountId || 'unknown').replace(/[^A-Za-z0-9:_-]/g, '')}`;

async function create(store, key, until) {
  try {
    await store.set(key, { until }, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { value: Math.ceil(PREVIEW_GAP_MS / 1000), unit: 'SECONDS' } });
    return true;
  } catch (e) {
    return false;
  }
}

/**
 * Claim this person's preview slot.
 * @returns {Promise<{ ok: true } | { ok: false, waitSeconds: number }>}
 */
export async function claimPreviewSlot(accountId, { store = kvs, now = Date.now() } = {}) {
  const key = previewKey(accountId);
  if (await create(store, key, now + PREVIEW_GAP_MS)) return { ok: true };
  const held = await store.get(key);
  if (held && held.until > now) return { ok: false, waitSeconds: Math.max(1, Math.ceil((held.until - now) / 1000)) };
  // The slot is past its time but the TTL has not swept it yet.
  if (held) await store.delete(key);
  if (await create(store, key, now + PREVIEW_GAP_MS)) return { ok: true };
  const again = await store.get(key);
  return { ok: false, waitSeconds: Math.max(1, Math.ceil(((again?.until || now + PREVIEW_GAP_MS) - now) / 1000)) };
}

/** The sentence shown when the entity list is too long, or null. */
export function benCapMessage(bens) {
  return bens.length > PREVIEW_MAX_BENS
    ? `A preview takes up to ${PREVIEW_MAX_BENS} entity numbers. You typed ${bens.length}; preview the first ${PREVIEW_MAX_BENS}, or use the consultant number.`
    : null;
}
