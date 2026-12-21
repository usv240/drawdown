// Setup: builds the consultant's book project on any Jira site.
//
// One call creates (or re-checks) everything Drawdown needs:
//   1. a JSM service project for the book, marked with a project property so
//      Drawdown only ever works in projects it created;
//   2. the work type FRN items use;
//   3. a "Paid bills" request type, and the Paid bills form on it;
//   4. the ids of Drawdown's own Forge fields.
// Each step is idempotent: running setup again finds what exists and fills
// gaps. The result is saved as the book config in KVS.
import { route } from '@forge/api';
import { jira, must, findAppFields, FIELD_KEYS } from './jira.js';
import { getConfig, setConfig } from './store.js';
import { assertDigits } from './usac.js';
import { billsFormTemplate } from './billsForm.js';

export const PROJECT_PROPERTY = 'drawdown.book';
export const BILLS_REQUEST_TYPE = 'Paid bills';

// Tried in order. Team-managed general service projects are the plain
// starting point; the external service desk template is the fallback that
// worked in the day-1 spike.
// Company-managed first: its request types can be created through JSM's API.
// (Team-managed projects only make request types from new work types, which
// the public API cannot create inside a project.)
const TEMPLATES = [
  'com.atlassian.servicedesk:company-managed-general-service-project',
  'com.atlassian.servicedesk:company-managed-blank-service-project',
];

export function validateBookInput({ crn, bens = [] }) {
  if (crn) return { crn: assertDigits(crn, 'Consultant number'), bens: [] };
  const list = bens.map((b) => assertDigits(b, 'Entity number'));
  if (!list.length) throw new Error('Type a consultant number or at least one entity number.');
  if (list.length > 200) throw new Error('Up to 200 entity numbers at a time.');
  return { crn: null, bens: list };
}

export function validateProjectKey(key) {
  const k = String(key || '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9]{1,9}$/.test(k)) throw new Error('Project key: 2 to 10 capital letters or digits, starting with a letter.');
  return k;
}

// Step 0: can this site host a service project at all? The book lives in a
// Jira Service Management project, so a Jira site without JSM cannot have
// one. Without this check, the project create call fails with Jira's raw
// HTTP text, which says nothing useful to the person running setup.
//
// GET /rest/api/3/project/type/accessible lists the project types the site
// holds a valid licence for (read:jira-work). It does not depend on who
// asks, so the app's own account gets the same answer an admin would.
export const NEEDS_JSM_CODE = 'NEEDS_JSM';
export const NEEDS_JSM_MESSAGE = 'Drawdown keeps the book in a Jira Service Management project, so this site needs Jira Service Management first. The Free plan works. A site admin can add it in Atlassian Administration, under Apps. Then run setup here again.';

/**
 * Decide from Jira's answer whether the site can host service projects.
 * Pure, so it is unit tested. Returns:
 *   true  - the licensed list includes "service_desk";
 *   false - Jira answered with a list and "service_desk" is not on it;
 *   null  - Jira did not answer clearly (any non-200 or an odd body). Setup
 *           then carries on as before, so a brief Jira hiccup never blocks
 *           a site that does have JSM.
 * @param {{ ok: boolean, json: any }} result what jira() returned
 */
export function serviceProjectsAvailable(result) {
  if (!result?.ok || !Array.isArray(result.json)) return null;
  return result.json.some((t) => t?.key === 'service_desk');
}

async function assertServiceProjectsAvailable() {
  const available = serviceProjectsAvailable(await jira(route`/rest/api/3/project/type/accessible`));
  if (available === false) {
    const err = new Error(NEEDS_JSM_MESSAGE);
    err.code = NEEDS_JSM_CODE;
    throw err;
  }
}

async function readMark(key) {
  const r = await jira(route`/rest/api/3/project/${key}/properties/${PROJECT_PROPERTY}`);
  return r.ok ? r.json.value : null;
}

// Step 1: the project. Adopts an existing project only if Drawdown marked it.
async function ensureProject({ key, name, leadAccountId }, log) {
  const existing = await jira(route`/rest/api/3/project/${key}`);
  if (existing.ok) {
    const mark = await readMark(key);
    if (!mark) {
      throw new Error(`Project ${key} already exists and was not created by Drawdown. Choose another key; Drawdown never changes projects it did not create.`);
    }
    log.push(`Project ${key} found (created by Drawdown on ${mark.createdAt}).`);
    return { id: String(existing.json.id), key, template: mark.template, reused: true };
  }
  const tries = [];
  for (const template of TEMPLATES) {
    const r = await jira(route`/rest/api/3/project`, 'POST', {
      key, name, projectTypeKey: 'service_desk', projectTemplateKey: template, leadAccountId, assigneeType: 'UNASSIGNED',
      description: 'E-Rate book managed by Drawdown from public USAC Open Data. Drawdown prefills; a person files in EPC.',
    });
    if (r.ok) {
      must(await jira(route`/rest/api/3/project/${key}/properties/${PROJECT_PROPERTY}`, 'PUT', { createdAt: new Date().toISOString(), template }), 'Mark project');
      log.push(`Project ${key} created from ${template.split(':')[1]}.`);
      return { id: String(r.json.id), key, template, reused: false };
    }
    tries.push(`${template.split(':')[1]}: HTTP ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`);
  }
  throw new Error(`Could not create project ${key}. ${tries.join(' | ')}`);
}

// Step 2: the work type for FRN items. Team-managed projects cannot get a new
// work type through the public API, so Drawdown uses a plain one the template
// provides, in this order of preference.
const FRN_TYPE_PREFERENCE = ['Task', '[System] Service request', 'Service request', 'Support', 'Question'];
async function chooseFrnIssueType(projectKey, log) {
  const p = must(await jira(route`/rest/api/3/project/${projectKey}`), 'Read project');
  const types = (p.issueTypes || []).filter((t) => !t.subtask);
  const pick = FRN_TYPE_PREFERENCE.map((n) => types.find((t) => t.name === n)).find(Boolean) || types[0];
  if (!pick) throw new Error(`Project ${projectKey} has no work types.`);
  log.push(`FRN items use the "${pick.name}" work type.`);
  return { id: String(pick.id), name: pick.name, all: types.map((t) => ({ id: String(t.id), name: t.name })) };
}

// Step 3: the service desk and the Paid bills request type.
async function ensureBillsRequestType(projectKey, issueTypeId, log) {
  const sd = must(await jira(route`/rest/servicedeskapi/servicedesk/projectKey:${projectKey}`), 'Read service desk');
  const serviceDeskId = String(sd.id);
  const list = must(await jira(route`/rest/servicedeskapi/servicedesk/${serviceDeskId}/requesttype?limit=100`), 'List request types');
  let rt = (list.values || []).find((v) => v.name === BILLS_REQUEST_TYPE);
  if (rt) {
    log.push(`Request type "${BILLS_REQUEST_TYPE}" found.`);
  } else {
    // Creating request types is an experimental JSM API; it needs the opt-in header.
    const r = await jira(route`/rest/servicedeskapi/servicedesk/${serviceDeskId}/requesttype`, 'POST', {
      issueTypeId,
      name: BILLS_REQUEST_TYPE,
      description: 'Send one paid bill so your E-Rate consultant can prepare the invoice line.',
      helpText: 'One bill per request. Attach the bill and proof of payment.',
    }, { headers: { 'X-ExperimentalApi': 'opt-in' } });
    rt = must(r, 'Create Paid bills request type');
    log.push(`Request type "${BILLS_REQUEST_TYPE}" created.`);
  }
  const groups = rt.groupIds || [];
  return { serviceDeskId, portalId: String(sd.id), requestTypeId: String(rt.id), inPortalGroup: groups.length > 0 };
}

// Jira creates the request type "Hidden from portal", and its public API has
// no way to add a request type to a portal group (the create body takes only
// name, description, helpText and issueTypeId; groupIds is read-only). So a
// Jira admin does this one step by hand. These are the clicks that worked on
// a fresh site on 18 Dec 2026; a new company-managed project has one group,
// "General".
export const PORTAL_GROUP_STEPS = 'In the book space: Space settings, Request management, Request types, the "..." menu on Paid bills, Portal group, Edit, tick General (or any group), Save.';

// Read the Paid bills request type again and record whether it is now in a
// portal group, so the book screen can drop its warning once the admin has
// done the step above. Returns { inPortalGroup } (null when there is no book).
export async function checkBillsPortalGroup() {
  const config = await getConfig();
  if (!config?.serviceDeskId || !config?.billsRequestTypeId) return { inPortalGroup: null };
  const r = await jira(route`/rest/servicedeskapi/servicedesk/${config.serviceDeskId}/requesttype/${config.billsRequestTypeId}`);
  if (!r.ok) return { inPortalGroup: config.billsInPortalGroup ?? null, error: `Jira did not return the Paid bills request type (HTTP ${r.status}).` };
  const inPortalGroup = (r.json?.groupIds || []).length > 0;
  if (inPortalGroup !== config.billsInPortalGroup) await setConfig({ ...config, billsInPortalGroup: inPortalGroup });
  return { inPortalGroup };
}

// Step 4: the Paid bills form, published on the request type in the portal.
async function ensureBillsForm(projectKey, requestTypeId, existingFormId, log) {
  const body = billsFormTemplate({ requestTypeIds: [Number(requestTypeId)] });
  if (existingFormId) {
    const r = await jira(route`/forms/project/${projectKey}/form/${existingFormId}`, 'PUT', body);
    if (r.ok) { log.push('Paid bills form updated.'); return existingFormId; }
  }
  const forms = must(await jira(route`/forms/project/${projectKey}/form`), 'List forms');
  const found = (forms || []).find((f) => f.name === body.design.settings.name);
  if (found) {
    must(await jira(route`/forms/project/${projectKey}/form/${found.id}`, 'PUT', body), 'Update Paid bills form');
    log.push('Paid bills form found and updated.');
    return found.id;
  }
  const created = must(await jira(route`/forms/project/${projectKey}/form`, 'POST', body), 'Create Paid bills form');
  log.push('Paid bills form created.');
  return created.id;
}

// Step 5: put Drawdown's fields on the book project's screens. In a
// company-managed project, Jira leaves a field off the issue view (and out of
// REST reads) until it is on one of the project's screens. Drawdown only
// changes screens that belong to the book project alone: the screen scheme
// must be used only by this project, and the screen name must start with the
// project key (JSM names each new project's screens "KEY: ...").
async function ensureFieldsOnScreens(projectKey, projectId, fieldIds, log) {
  const itss = must(await jira(route`/rest/api/3/issuetypescreenscheme/project?projectId=${projectId}`), 'Read screen scheme');
  const scheme = itss.values?.[0]?.issueTypeScreenScheme;
  if (!scheme) { log.push('No screen scheme found; fields not added to screens.'); return { added: 0, skipped: 'no scheme' }; }
  const users = must(await jira(route`/rest/api/3/issuetypescreenscheme/${scheme.id}/project?maxResults=50`), 'Read scheme projects');
  const others = (users.values || []).filter((p) => String(p.id) !== String(projectId));
  if (others.length) {
    log.push(`The screen scheme "${scheme.name}" is shared with other projects, so Drawdown left it alone. Add the Drawdown fields to the screens by hand if you want them on the issue view.`);
    return { added: 0, skipped: 'shared scheme' };
  }
  const mapping = must(await jira(route`/rest/api/3/issuetypescreenscheme/mapping?issueTypeScreenSchemeId=${scheme.id}&maxResults=100`), 'Read scheme mapping');
  const screenSchemeIds = [...new Set((mapping.values || []).map((m) => String(m.screenSchemeId)))];
  const screenIds = new Set();
  for (const id of screenSchemeIds) {
    const ss = must(await jira(route`/rest/api/3/screenscheme?id=${id}`), 'Read screen scheme');
    for (const s of ss.values || []) {
      // View and default screens show the fields; create and edit stay as they are
      // (the fields are read-only, Drawdown writes them).
      for (const k of ['default', 'view']) if (s.screens?.[k]) screenIds.add(String(s.screens[k]));
    }
  }
  let added = 0;
  for (const screenId of screenIds) {
    const screens = must(await jira(route`/rest/api/3/screens?id=${screenId}`), 'Read screen');
    const screen = screens.values?.[0];
    if (!screen || !screen.name.startsWith(`${projectKey}:`)) continue;
    const tabs = must(await jira(route`/rest/api/3/screens/${screenId}/tabs`), 'Read screen tabs');
    const tab = tabs[0];
    if (!tab) continue;
    const onTab = new Set();
    for (const t of tabs) {
      const fields = must(await jira(route`/rest/api/3/screens/${screenId}/tabs/${t.id}/fields`), 'Read tab fields');
      fields.forEach((f) => onTab.add(f.id));
    }
    for (const key of FIELD_KEYS) {
      const id = fieldIds[key];
      if (onTab.has(id)) continue;
      must(await jira(route`/rest/api/3/screens/${screenId}/tabs/${tab.id}/fields`, 'POST', { fieldId: id }), `Add ${key} to screen`);
      added += 1;
    }
  }
  log.push(added ? `Drawdown's fields added to ${screenIds.size} book screens (${added} placements).` : "Drawdown's fields are on the book screens.");
  return { added, screens: screenIds.size };
}

/**
 * Run setup. Safe to run again at any time.
 * @param {object} input { crn | bens[], projectKey, projectName, leadAccountId, consultantName, windowDays }
 */
export async function runSetup(input) {
  const book = validateBookInput(input);
  const key = validateProjectKey(input.projectKey);
  const log = [];
  const prior = (await getConfig()) || {};
  if (prior.projectKey && prior.projectKey !== key) {
    throw new Error(`This site's book already uses project ${prior.projectKey}. One book per site.`);
  }
  // Before anything is created: stop with a plain message on a site without JSM.
  await assertServiceProjectsAvailable();

  const project = await ensureProject({ key, name: input.projectName || `E-Rate book (${book.crn ? `CRN ${book.crn}` : `${book.bens.length} entities`})`, leadAccountId: input.leadAccountId }, log);
  const frnType = await chooseFrnIssueType(key, log);
  const bills = await ensureBillsRequestType(key, frnType.id, log);
  const formTemplateId = await ensureBillsForm(key, bills.requestTypeId, prior.formTemplateId, log);
  const fieldIds = await findAppFields();
  const missing = FIELD_KEYS.filter((k) => !fieldIds[k]);
  if (missing.length) throw new Error(`Drawdown's fields are not registered yet: ${missing.join(', ')}. Wait a minute after install and run setup again.`);
  const screens = await ensureFieldsOnScreens(key, project.id, fieldIds, log);

  const config = {
    ...prior,
    crn: book.crn,
    bens: book.bens,
    consultantName: input.consultantName || prior.consultantName || '',
    windowDays: input.windowDays || prior.windowDays || 60,
    projectKey: key,
    projectId: project.id,
    template: project.template,
    frnIssueTypeId: frnType.id,
    frnIssueTypeName: frnType.name,
    serviceDeskId: bills.serviceDeskId,
    billsRequestTypeId: bills.requestTypeId,
    billsInPortalGroup: bills.inPortalGroup,
    formTemplateId,
    fieldIds,
    fieldsOnScreens: screens.screens || 0,
    setupAt: new Date().toISOString(),
    createdAt: prior.createdAt || new Date().toISOString(),
  };
  await setConfig(config);
  if (!bills.inPortalGroup) {
    log.push(`Paid bills is hidden from the portal until it is in a portal group, and Jira has no API for that step. ${PORTAL_GROUP_STEPS}`);
  }
  return { config, log };
}

// Move an empty project that Drawdown created to Jira's trash (recoverable
// for 60 days). Refuses any project without Drawdown's mark or with items.
export async function trashEmptyBookProject(key) {
  const k = validateProjectKey(key);
  const mark = await readMark(k);
  if (!mark) throw new Error(`Project ${k} was not created by Drawdown; not touching it.`);
  const count = must(await jira(route`/rest/api/3/search/approximate-count`, 'POST', { jql: `project = ${k}` }), 'Count items');
  if (count.count > 0) throw new Error(`Project ${k} has ${count.count} items; not trashing it.`);
  const r = await jira(route`/rest/api/3/project/${k}?enableUndo=true`, 'DELETE');
  return { key: k, status: r.status, ok: r.ok };
}
