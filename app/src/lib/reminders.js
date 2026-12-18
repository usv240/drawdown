// Reminders: a comment that @mentions the FRN work item's owner (its Jira
// assignee) before USAC's invoice deadline.
//
// Four steps per deadline:
//   d30      30 days before USAC's invoice deadline
//   d14      14 days before
//   d7        7 days before
//   lastAsk  the last day to ask for the one extension (lastDayToAsk() in
//            deadlines.js: the deadline plus 15 days since 18 Jun 2026, the
//            day before the deadline for earlier deadlines). Only while
//            nothing is paid out and no extension is granted.
//
// Never twice: each step is recorded in the FRN's `remindersSent` list,
// keyed by step and deadline ("d30@2027-01-28"). When USAC moves the deadline
// (an extension is granted), the new deadline gets its own steps.
//
// Off by default: the daily sync posts reminders only when an admin switches
// them on in Setup (config.reminders.on). Steps whose day passed before they
// were switched on are recorded without a comment, so switching on never
// floods the book. A test run (runReminderTest) drives the same code with a
// fixed date on at most three chosen items.
//
// The pure part (steps, dueReminder, reminderText) has no Forge imports so it
// can be unit tested; the posting part takes its Jira calls as arguments.
import { addDays, daysBetween, formatDate } from './dates.js';
import { lastDayToAsk } from './deadlines.js';
import { formatCents } from './money.js';
import { remainingCents } from './snapshot.js';
import { LANES } from './lanes.js';

export const REMINDER_DAYS = [30, 14, 7];
export const STEP_LABEL = {
  d30: '30 days before the deadline',
  d14: '14 days before the deadline',
  d7: '7 days before the deadline',
  lastAsk: 'Last day to ask for the extension',
};
// At most this many items may ever take part in a test run.
export const TEST_ITEM_LIMIT = 3;

export const stepKey = (step, deadline) => `${step}@${deadline}`;

/** The reminder steps for one FRN's current USAC deadline, in date order. */
export function reminderSteps(s) {
  const d = s.usacDeadline;
  if (!d) return [];
  const steps = REMINDER_DAYS.map((n) => ({ step: `d${n}`, key: stepKey(`d${n}`, d), date: addDays(d, -n), until: d }));
  if (!s.extension) {
    const ask = lastDayToAsk(d);
    steps.push({ step: 'lastAsk', key: stepKey('lastAsk', d), date: ask.date, until: ask.date, windowAfter: ask.windowAfter });
  }
  return steps.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * Which reminder, if any, to post today.
 *
 * A "dN" step is due from its day until the deadline itself, so a sync that
 * missed a day still posts it. The last-day step is due on that day only,
 * because a reminder after it would come too late. Of the due steps not yet
 * sent, only the latest is posted (it covers the earlier ones), and all of
 * them are recorded. Steps whose day is before `since` (the day reminders
 * were switched on) are recorded without a comment.
 *
 * @param {object} s       FRN snapshot
 * @param {object} lane    laneFor() result for today
 * @param {string[]} sent  the FRN's remindersSent keys
 * @param {string} today   ISO date
 * @param {object} o       { since }  ISO date reminders were switched on, or null
 * @returns {null | { post: step|null, markSent: string[], skipped: string[], daysLeft }}
 */
export function dueReminder(s, lane, sent, today, { since = null } = {}) {
  if (!s.usacDeadline || lane.lane === 'closed' || lane.lane === 'waiverOnly') return null;
  const done = new Set(sent || []);
  const due = reminderSteps(s).filter((x) => {
    if (done.has(x.key)) return false;
    if (x.step === 'lastAsk') return today === x.date && s.paidCents === 0 && !s.extension;
    return x.date <= today && today <= x.until;
  });
  if (!due.length) return null;
  const skipped = since ? due.filter((x) => x.date < since) : [];
  const postable = due.filter((x) => !skipped.includes(x));
  const post = postable.length ? postable[postable.length - 1] : null;
  return {
    post,
    markSent: due.map((x) => x.key),
    skipped: skipped.map((x) => x.key),
    daysLeft: daysBetween(today, s.usacDeadline),
  };
}

/**
 * The reminder's words, as plain paragraphs (the first one follows the
 * @mention). Every figure comes from USAC's record at the last sync.
 */
export function reminderText(s, lane, step, { today, hasOwner = true, test = false } = {}) {
  const d = s.usacDeadline;
  const left = formatCents(remainingCents(s));
  const days = daysBetween(today, d);
  const paras = [];
  if (step.step === 'lastAsk') {
    const lead = step.windowAfter
      ? `today is the last day to ask for the one invoice deadline extension for FRN ${s.frn}. USAC's deadline was ${formatDate(d)}; 47 CFR 54.514(b) allows the request within 15 days after it.`
      : `today is the last day to ask for the one invoice deadline extension for FRN ${s.frn}. USAC's deadline is ${formatDate(d)}, and for a deadline before 18 Jun 2026 the request had to come before the deadline (47 CFR 54.514(b)).`;
    paras.push(lead);
    paras.push(lane.route === 'customerServiceCase'
      ? `The deadline has passed, so ask through a Customer Service case in EPC. Drawdown's extension batch drafts the case text. After today only an FCC waiver can help. ${left} is not invoiced yet.`
      : `Ask in EPC (Actions, Invoice Deadline Date Extension Request). After today only an FCC waiver can help. ${left} is not invoiced yet.`);
  } else {
    paras.push(`FRN ${s.frn} (${(s.entity || '').trim()}): USAC's invoice deadline is ${formatDate(d)}, in ${days} day${days === 1 ? '' : 's'}. ${left} is not invoiced yet.`);
    if (lane.lane === 'askExtension') {
      paras.push(`Nothing is paid out and no extension is on record. Ask for the one 120-day extension in EPC by ${formatDate(lane.lastAsk)}, or collect the paid bills and invoice before the deadline.`);
    } else {
      paras.push(`Lane: ${LANES[lane.lane].label}. ${lane.reason}`);
    }
  }
  if (!hasOwner) paras.push('No owner is assigned. Assign this work item so the next reminder reaches a person.');
  paras.push('Reminder from Drawdown. A person files in EPC.');
  if (test) paras.unshift(`Test run of Drawdown's reminders, with the date set to ${formatDate(today)} to check the "${STEP_LABEL[step.step]}" step. No action needed.`);
  return paras;
}

/** The comment body in Atlassian Document Format, with the @mention first. */
export function reminderBody(s, lane, step, { assigneeId = null, today, test = false, adf }) {
  const paras = reminderText(s, lane, step, { today, hasOwner: Boolean(assigneeId), test });
  const firstIdx = test ? 1 : 0;
  return adf.doc(...paras.map((t, i) => {
    if (i !== firstIdx) return adf.p(adf.text(t));
    const text = t.charAt(0).toUpperCase() + t.slice(1);
    return assigneeId ? adf.p(adf.mention(assigneeId), adf.text(`: ${t}`)) : adf.p(adf.text(text));
  }));
}

/**
 * Post one due reminder on an FRN's item and record it. Shared by the daily
 * sync and the test run, so the test proves the code the sync runs.
 *
 * @param {object} st    the FRN's saved state (snap, issueId, assignee, remindersSent)
 * @param {object} due   dueReminder() result
 * @param {object} deps  { addComment, adf, saveState, laneFor, today, test }
 * @returns {{ posted: string|null, recorded: string[], status?: number }}
 */
export async function postDueReminder(st, due, lane, { addComment, adf, saveState, today, test = false }) {
  let posted = null;
  if (due.post) {
    const body = reminderBody(st.snap, lane, due.post, { assigneeId: st.assignee?.accountId || null, today, test, adf });
    const r = await addComment(st.issueId, body);
    if (!r.ok) return { posted: null, recorded: [], status: r.status };
    posted = due.post.key;
  }
  const log = [...(st.reminderLog || [])];
  if (posted) log.push({ key: posted, on: today, at: new Date().toISOString(), test, to: st.assignee?.displayName || null, toId: st.assignee?.accountId || null });
  const next = { ...st, remindersSent: [...new Set([...(st.remindersSent || []), ...due.markSent])], reminderLog: log.slice(-20) };
  await saveState(next);
  return { posted, recorded: due.markSent };
}
