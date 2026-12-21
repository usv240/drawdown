// Book view: turns the synced book index into what the screens show.
//
// Pure functions only (no Forge imports), so every figure on the book screen
// is computed here, in one place, and tested. The screens never do money or
// date maths themselves: they print the strings this module returns.
import { LANES, LANE_ORDER, laneFor } from './lanes.js';
import { formatCents, formatRate } from './money.js';
import { formatDate, daysBetween } from './dates.js';
import { deadlineLadder, nextAction, WINDOW_RULE_EFFECTIVE } from './deadlines.js';
import { remainingCents } from './snapshot.js';

// The lanes the book screen offers, in order, plus "closed" at the end.
export const VIEW_LANES = [...LANE_ORDER, 'closed'];

// One question per lane, shown under the lane buttons.
export const LANE_QUESTIONS = {
  invoiceNow: 'Which bills are ready to become invoice lines in EPC?',
  askExtension: 'Which funding requests need an invoice deadline extension asked for, and by when?',
  waitingOnBills: 'Which funding requests still have money left, waiting for bills?',
  waiverOnly: 'Which funding requests are past every window, so only an FCC waiver can help?',
  closed: 'Which funding requests ended with some money paid out? Normal underspend, for the record.',
};

/**
 * Recount each row's days left from today. The index keeps the counts from
 * the last daily sync, so without this the book would read one day more than
 * the issue panel (which counts from today) until the next sync ran.
 * Lanes stay as the sync set them; only the day counts move.
 */
export function withFreshDays(rows, today) {
  if (!today) return rows;
  return rows.map((r) => ({
    ...r,
    daysLeft: r.deadline ? daysBetween(today, r.deadline) : (r.daysLeft ?? null),
    next: r.next && r.next.date ? { ...r.next, daysLeft: daysBetween(today, r.next.date) } : r.next,
  }));
}

/** "in 51 days", "today", "tomorrow", "3 days ago". */
export function daysText(daysLeft) {
  if (daysLeft === null || daysLeft === undefined) return 'no date';
  if (daysLeft === 0) return 'today';
  if (daysLeft === 1) return 'tomorrow';
  if (daysLeft === -1) return 'yesterday';
  return daysLeft > 0 ? `in ${daysLeft} days` : `${-daysLeft} days ago`;
}

/** How urgent a deadline is, as a UI Kit lozenge appearance. */
export function urgency(daysLeft) {
  if (daysLeft === null || daysLeft === undefined) return 'default';
  if (daysLeft < 0) return 'removed';
  if (daysLeft <= 14) return 'removed';
  if (daysLeft <= 30) return 'moved';
  return 'default';
}

/** Count and money left per lane. */
export function laneTotals(rows) {
  const out = {};
  for (const key of VIEW_LANES) out[key] = { key, label: LANES[key].label, count: 0, remainingCents: 0 };
  for (const r of rows) {
    const t = out[r.lane];
    if (!t) continue;
    t.count += 1;
    t.remainingCents += r.remainingCents || 0;
  }
  for (const t of Object.values(out)) t.remaining = formatCents(t.remainingCents);
  return out;
}

/**
 * The screen's one finding: the money with nothing paid out and no extension
 * asked whose deadline is close or just passed (the "Ask for extension" lane).
 * Returns null when the lane is empty.
 */
export function bookFinding(rows, { windowDays = 60, today = null } = {}) {
  const hit = rows.filter((r) => r.lane === 'askExtension');
  if (!hit.length) return null;
  const entities = new Set(hit.map((r) => r.ben)).size;
  const remainingCents = hit.reduce((s, r) => s + (r.remainingCents || 0), 0);
  const dated = hit.filter((r) => r.deadline).map((r) => r.deadline).sort();
  const pastCount = hit.filter((r) => r.daysLeft !== null && r.daysLeft < 0).length;
  // The first date still ahead to ask: an EPC extension request closes on the
  // deadline; after it, a USAC Customer Service case runs to deadline + 15 days
  // (47 CFR 54.514(b)). Same rule as the extension batch.
  const askDate = (r) => (r.route === 'customerServiceCase' ? r.lastAsk : r.deadline || r.lastAsk);
  const asks = hit.map(askDate).filter((d) => d && (!today || d >= today)).sort();
  const n = hit.length;
  return {
    count: n,
    entities,
    remainingCents,
    remaining: formatCents(remainingCents),
    earliest: dated.length ? formatDate(dated[0]) : null,
    askBy: asks.length ? formatDate(asks[0]) : null,
    pastCount,
    windowDays,
    title: asks.length
      ? `Ask for extensions on ${formatCents(remainingCents)} by ${formatDate(asks[0])}`
      : `Ask for extensions on ${formatCents(remainingCents)}`,
    sentence: `${n} funding request${n === 1 ? '' : 's'} for ${entities} client${entities === 1 ? '' : 's'} ${n === 1 ? 'has' : 'have'} nothing paid out, no extension asked, and an invoice deadline within ${windowDays} days or just passed.${dated.length ? ` The first deadline is ${formatDate(dated[0])}.` : ''}`,
  };
}

/** One table row, with every figure already formatted. */
export function viewRow(r) {
  const paidPct = r.committedCents > 0 ? Math.floor((100 * r.paidCents) / r.committedCents) : 0;
  return {
    frn: r.frn,
    issueKey: r.issueKey || null,
    entity: (r.entity || '').replace(/\s+/g, ' ').trim(),
    ben: r.ben,
    fy: r.fy,
    service: r.service || '',
    mode: r.mode || 'Not set',
    provider: r.provider || '',
    deadlineIso: r.deadline || null,
    deadline: r.deadline ? formatDate(r.deadline) : 'Not published',
    daysLeft: r.daysLeft,
    daysText: daysText(r.daysLeft),
    urgency: urgency(r.daysLeft),
    extension: Boolean(r.extension),
    remainingCents: r.remainingCents || 0,
    remaining: formatCents(r.remainingCents || 0),
    paidPct,
    paid: formatCents(r.paidCents || 0),
    committed: formatCents(r.committedCents || 0),
    owner: r.assignee || null,
    reason: r.reason || '',
    route: r.route || null,
    lastAsk: r.lastAsk ? formatDate(r.lastAsk) : null,
    next: r.next ? { label: r.next.label, date: formatDate(r.next.date), daysText: daysText(r.next.daysLeft), cite: r.next.cite } : null,
    step: nextStepText(r),
  };
}

/** The one action a row needs, in words. */
export function nextStepText(r) {
  if (r.lane === 'askExtension') {
    if (r.route === 'customerServiceCase') return r.lastAsk ? `Open a USAC Customer Service case by ${formatDate(r.lastAsk)}` : 'Open a USAC Customer Service case';
    // EPC takes it up to the deadline; the 15 days after are the case route.
    const by = r.deadline || r.lastAsk;
    return by ? `Ask in EPC by ${formatDate(by)}` : 'Ask for the extension in EPC';
  }
  if (r.lane === 'invoiceNow') return 'File the ready invoice lines in EPC';
  if (r.lane === 'waiverOnly') return 'Only an FCC waiver can help';
  if (r.lane === 'closed') return r.reason || 'No work needed';
  if (r.next) return `${r.next.label}: ${formatDate(r.next.date)}`;
  return 'Collect paid bills';
}

/** Options for the client, funding year and owner filters, from the rows given. */
export function filterOptions(rows) {
  const clients = new Map();
  const years = new Set();
  const owners = new Set();
  for (const r of rows) {
    const name = (r.entity || '').replace(/\s+/g, ' ').trim();
    const c = clients.get(r.ben) || { value: r.ben, name, count: 0 };
    c.count += 1;
    clients.set(r.ben, c);
    years.add(r.fy);
    owners.add(r.assignee || '');
  }
  return {
    clients: [...clients.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => ({ value: c.value, label: `${c.name} (${c.count})` })),
    years: [...years].sort((a, b) => b - a).map((y) => ({ value: String(y), label: `FY${y}` })),
    owners: [...owners].sort().map((o) => ({ value: o || 'unassigned', label: o || 'Unassigned' })),
  };
}

/** Apply the screen's filters. FRN search matches the start of the FRN or the entity name. */
export function applyFilters(rows, { ben, fy, owner, text } = {}) {
  const q = String(text || '').trim().toLowerCase();
  return rows.filter((r) => {
    if (ben && r.ben !== ben) return false;
    if (fy && String(r.fy) !== String(fy)) return false;
    if (owner && (r.owner || 'unassigned') !== owner && (r.assignee || 'unassigned') !== owner) return false;
    if (q && !String(r.frn).startsWith(q) && !String(r.entity || '').toLowerCase().includes(q)) return false;
    return true;
  });
}

/** A sync run as the Health tab and the progress bar show it. */
export function viewRun(run) {
  if (!run) return null;
  const toCreate = run.counts?.toCreate || 0;
  const toUpdate = run.counts?.toUpdate || 0;
  const created = run.created || 0;
  const updated = run.updated || 0;
  const active = ['queued', 'running', 'continuing'].includes(run.state);
  const work = toCreate + toUpdate;
  const done = created + updated;
  const phaseText = {
    fetch: 'Reading the book from USAC Open Data',
    create: `Creating work items: ${created.toLocaleString('en-US')} of ${toCreate.toLocaleString('en-US')}`,
    fields: `Updating fields: ${updated.toLocaleString('en-US')} of ${toUpdate.toLocaleString('en-US')}`,
    comments: 'Posting change comments and reminders',
    done: 'Done',
  }[run.phase] || run.phase;
  return {
    id: run.id,
    state: run.state,
    active,
    phase: run.phase,
    phaseText,
    progress: active ? (run.phase === 'fetch' ? 0.02 : work ? Math.min(0.98, 0.05 + 0.93 * (done / work)) : 0.5) : 1,
    reason: run.reason,
    startedAt: run.startedAt,
    seconds: run.seconds ?? null,
    usacRows: run.usac?.rows ?? null,
    usacMs: run.usac?.ms ?? null,
    tracked: run.counts?.tracked ?? null,
    created,
    updated,
    comments: (run.changeComments || 0) + (run.reminders || 0),
    jiraCalls: run.jiraCalls || 0,
    retries: run.retries || 0,
    errors: run.errors || [],
  };
}

/** The FRN panel: lane, next step, the deadline ladder and the amounts, formatted. */
export function frnView(st, { today: day, windowDays = 60, syncedOn = null }) {
  const s = st.snap;
  const lane = laneFor(s, { today: day, windowDays, preparedCents: st.preparedCents || 0, readyLineCents: st.readyLineCents || 0 });
  const steps = deadlineLadder(s, day);
  // Once the last day to ask has passed, "if the extension is granted" can no longer happen.
  const askPassed = steps.some((x) => x.step === 'askExtension' && x.status === 'passed');
  const ladder = steps.filter((x) => !(x.step === 'extended' && askPassed)).map((step) => {
    const date = step.usacDate || step.ourDate;
    const d = date ? daysBetween(day, date) : null;
    const passed = step.status === 'passed';
    const parts = [step.usacDate ? "USAC's date" : 'Worked out by Drawdown'];
    if (step.usacDate && step.ourDate) parts.push(step.usacDate === step.ourDate ? 'our calculation agrees' : `our calculation gives ${formatDate(step.ourDate)}; USAC's date counts`);
    if (step.rule?.cite) parts.push(step.rule.cite);
    return {
      step: step.step,
      label: step.label,
      date: date ? formatDate(date) : 'Not published',
      // Colour only on dates still ahead; passed and finished steps stay quiet.
      daysText: step.status === 'done' ? 'done' : step.status === 'possible' ? 'if granted' : passed ? 'passed' : daysText(d),
      urgency: step.status === 'done' ? 'success' : step.status === 'open' ? urgency(d) : 'default',
      status: step.status,
      who: step.usacDate ? 'USAC' : 'Drawdown',
      line: parts.join(' · '),
      cite: step.rule?.cite || null,
      plain: step.rule?.plain || null,
      note: step.note || null,
    };
  });
  const next = nextAction(s, day);
  return {
    frn: s.frn,
    entity: (s.entity || '').replace(/\s+/g, ' ').trim(),
    ben: s.ben,
    fy: s.fy,
    service: s.service,
    mode: s.mode || 'Not set',
    provider: s.provider || '',
    rate: s.rateBp ? formatRate(s.rateBp) : null,
    lane: { key: lane.lane, reason: lane.reason, tags: lane.tags || [], route: lane.route || null },
    next: next ? { label: next.label, date: formatDate(next.date), daysText: daysText(next.daysLeft), urgency: urgency(next.daysLeft) } : null,
    ladder,
    // The 15-day window after the deadline only exists since 18 Jun 2026.
    oldRule: s.usacDeadline && s.usacDeadline < WINDOW_RULE_EFFECTIVE && !s.extension
      ? 'Deadline before 18 Jun 2026: extensions had to be asked in advance.'
      : null,
    amounts: [
      { label: 'Committed', value: formatCents(s.committedCents) },
      { label: 'Paid out by USAC', value: formatCents(s.paidCents) },
      { label: 'Prepared, not yet paid', value: formatCents(st.preparedCents || 0) },
      { label: 'Remaining', value: formatCents(remainingCents(s, st.preparedCents || 0)), strong: true },
    ],
    source: syncedOn ? `USAC Open Data FRN Status, read ${formatDate(syncedOn)}` : 'USAC Open Data FRN Status',
    usacUrl: `https://opendata.usac.org/resource/qdmp-ygft.json?funding_request_number=${s.frn}`,
  };
}
