// Personal data in Drawdown's stored records.
//
// Drawdown stores Atlassian account IDs, each with a cached display name:
//   by / byName              who marked a line overridden or filed, who marked
//                            the extension batch prepared, who started a sync,
//                            who switched reminders on or off
//   accountId / displayName  the owner (Jira assignee) on an FRN's saved state
//   assigneeId / assignee    the same owner on a row of the book index
//   toId / to                who a reminder comment mentioned
// These pure helpers find those IDs in any stored value, erase them for a
// closed account and refresh the cached name for an updated one. No I/O here,
// so they are tested directly.

/** [ID field, the name cached beside it or null]. */
export const PAIRS = [
  ['by', 'byName'],
  ['accountId', 'displayName'],
  ['assigneeId', 'assignee'],
  ['toId', 'to'],
  ['leadAccountId', null],
];
const ID_FIELDS = new Set(PAIRS.map(([id]) => id));

// An Atlassian account ID: one token, no spaces (for example "712020:3f1c...").
export const isAccountId = (v) => typeof v === 'string' && /^[A-Za-z0-9:_-]{10,128}$/.test(v);

/** Every account ID found in a stored value. */
export function collectIds(value, out = new Set()) {
  if (Array.isArray(value)) {
    for (const v of value) collectIds(v, out);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (ID_FIELDS.has(k)) {
        if (isAccountId(v)) out.add(v);
      } else collectIds(v, out);
    }
  }
  return out;
}

/**
 * Returns { value, changed } with every closed account's ID set to null and
 * the name cached beside it removed. An owner object for a closed account
 * becomes null, the same as "no owner".
 */
export function eraseIds(value, closed) {
  let changed = false;
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (k === 'assignee' && x && typeof x === 'object' && closed.has(x.accountId)) {
        out[k] = null;
        changed = true;
      } else out[k] = walk(x);
    }
    for (const [idField, nameField] of PAIRS) {
      if (!closed.has(v[idField])) continue;
      out[idField] = null;
      if (nameField && out[nameField] != null) out[nameField] = null;
      changed = true;
    }
    return out;
  };
  const next = walk(value);
  return { value: changed ? next : value, changed };
}

/** Returns { value, changed } with the cached name for each updated account replaced. */
export function renameIds(value, names) {
  let changed = false;
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = walk(x);
    for (const [idField, nameField] of PAIRS) {
      const id = v[idField];
      if (nameField && names.has(id) && typeof v[nameField] === 'string' && v[nameField] !== names.get(id)) {
        out[nameField] = names.get(id);
        changed = true;
      }
    }
    return out;
  };
  const next = walk(value);
  return { value: changed ? next : value, changed };
}

/** Accounts to report: every ID now stored, with the time it was first stored. */
export function toReport(ids, seen, nowIso) {
  return [...ids].sort().map((accountId) => ({ accountId, updatedAt: seen[accountId] ?? nowIso }));
}

/** The last report as one sentence for the Health tab. Counts only, never IDs or names. */
export function viewReport(last, formatDate) {
  if (!last) return 'Personal data report: weekly. It has not run on this site yet.';
  const on = formatDate(String(last.at).slice(0, 10));
  if (last.state !== 'done') return `Personal data report: weekly. The run on ${on} did not go through; it runs again next week.`;
  const n = (x, one, many) => `${x} ${x === 1 ? one : many}`;
  return `Personal data report: weekly. Last run ${on}: ${n(last.reported, 'account', 'accounts')} reported to Atlassian, ${last.closed} closed and erased here, ${n(last.updated, 'name', 'names')} refreshed.`;
}
