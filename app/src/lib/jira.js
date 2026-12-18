// Small wrappers over Jira and JSM REST, called as the app.
//
// Every call returns { ok, status, json } instead of throwing, so callers can
// record exactly what Jira said. Rate limits (429) and brief server errors
// (503) are retried with the delay Jira asks for, up to four times.
// Each call is counted, so a sync run can report how many it made.
import api, { route } from '@forge/api';

export const counters = { jiraCalls: 0, retries: 0 };

export async function jira(path, method = 'GET', body, { headers = {} } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    counters.jiraCalls += 1;
    const res = await api.asApp().requestJira(path, {
      method,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...headers },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if ((res.status === 429 || res.status === 503) && attempt < 4) {
      counters.retries += 1;
      const retryAfter = Number(res.headers.get('Retry-After'));
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt;
      await new Promise((r) => setTimeout(r, Math.min(waitMs, 20000)));
      continue;
    }
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (e) { json = { raw: text.slice(0, 500) }; }
    return { ok: res.ok, status: res.status, json };
  }
}

// Throw with Jira's own message when a call that must succeed does not.
export function must(result, what) {
  if (result.ok) return result.json;
  const detail = JSON.stringify(result.json || {}).slice(0, 400);
  const err = new Error(`${what} failed (HTTP ${result.status}): ${detail}`);
  err.status = result.status;
  throw err;
}

// Find this app's Forge custom fields. A Forge field's schema.custom ends in
// "/static/<module key>" from manifest.yml.
export const FIELD_KEYS = ['frn-number', 'invoice-deadline', 'remaining-balance', 'drawdown-lane'];
export async function findAppFields() {
  const all = must(await jira(route`/rest/api/3/field`), 'List fields');
  const out = {};
  for (const f of all) {
    const custom = f.schema?.custom || '';
    for (const key of FIELD_KEYS) {
      if (custom.endsWith(`/static/${key}`)) out[key] = f.id;
    }
  }
  return out;
}

// Set Forge field values in bulk (POST /rest/api/3/app/field/value).
// updates: [{ issueId, field, value }]. Sent 100 at a time without changelog
// entries, so a daily sync does not flood each item's history.
export async function setFieldValues(updates) {
  const results = [];
  for (let i = 0; i < updates.length; i += 100) {
    const chunk = updates.slice(i, i + 100).map((u) => ({ customField: u.field, issueIds: [Number(u.issueId)], value: u.value }));
    results.push(await jira(route`/rest/api/3/app/field/value?generateChangelog=false`, 'POST', { updates: chunk }));
  }
  return results;
}

// Atlassian Document Format helpers for comments.
export const adf = {
  doc: (...content) => ({ type: 'doc', version: 1, content }),
  p: (...content) => ({ type: 'paragraph', content }),
  text: (text, marks) => ({ type: 'text', text, ...(marks ? { marks } : {}) }),
  strong: (text) => ({ type: 'text', text, marks: [{ type: 'strong' }] }),
  mention: (accountId) => ({ type: 'mention', attrs: { id: accountId } }),
  bullets: (items) => ({ type: 'bulletList', content: items.map((t) => ({ type: 'listItem', content: [{ type: 'paragraph', content: Array.isArray(t) ? t : [{ type: 'text', text: t }] }] })) }),
};

// Comments on book items are internal notes. The book project is a Jira
// Service Management project, where a plain REST comment is public (shared
// with the request's customers); the sd.public.comment property keeps it to
// the team.
export const INTERNAL_COMMENT = [{ key: 'sd.public.comment', value: { internal: true } }];
export async function addComment(issueIdOrKey, body) {
  return jira(route`/rest/api/3/issue/${issueIdOrKey}/comment`, 'POST', { body, properties: INTERNAL_COMMENT });
}
