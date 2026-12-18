// Lanes: which of four kinds of work each FRN needs today.
//
// "The book" answers one question per lane:
//   Invoice now        bills are in and their lines are ready to file
//   Ask for extension  nothing paid out and the deadline is close or just passed
//   Waiting on bills   money left, nothing to file yet
//   Waiver only        past every window; only an FCC waiver can help
// FRNs past their deadline with some money paid out are "closed": a normal
// underspend, counted but not shown as work.
import { daysBetween } from './dates.js';
import { lastDayToAsk } from './deadlines.js';
import { remainingCents } from './snapshot.js';

export const LANES = {
  invoiceNow: { key: 'invoiceNow', label: 'Invoice now' },
  askExtension: { key: 'askExtension', label: 'Ask for extension' },
  waitingOnBills: { key: 'waitingOnBills', label: 'Waiting on bills' },
  waiverOnly: { key: 'waiverOnly', label: 'Waiver only' },
  closed: { key: 'closed', label: 'Closed' },
};
export const LANE_ORDER = ['invoiceNow', 'askExtension', 'waitingOnBills', 'waiverOnly'];
export const DEFAULT_WINDOW_DAYS = 60;

/**
 * @param {object} s  FRN snapshot
 * @param {object} o  { today, windowDays, preparedCents, readyLineCents }
 *   preparedCents: discount on prepared bills not yet paid out by USAC
 *   readyLineCents: the part of that on lines ready to file (not blocked, not marked filed)
 */
export function laneFor(s, { today, windowDays = DEFAULT_WINDOW_DAYS, preparedCents = 0, readyLineCents = 0 }) {
  const remaining = remainingCents(s, preparedCents);
  const deadline = s.usacDeadline;
  const nothingPaid = s.paidCents === 0;
  const tags = [];
  if (s.mode === 'SPI') tags.push('provider invoices');
  if (!nothingPaid && s.committedCents > 0) {
    tags.push(`${Math.floor((100 * s.paidCents) / s.committedCents)}% paid out`);
  }

  const base = { tags, remainingCents: remaining, deadline, daysLeft: deadline ? daysBetween(today, deadline) : null };

  if (s.committedCents - s.paidCents <= 0) return { ...base, lane: 'closed', reason: 'Fully paid out.' };
  if (readyLineCents > 0) return { ...base, lane: 'invoiceNow', reason: 'Bills are in and lines are ready to file in EPC.' };
  if (!deadline) return { ...base, lane: 'waitingOnBills', reason: 'USAC has not published an invoice deadline yet.' };

  const ask = lastDayToAsk(deadline);
  const lastAsk = ask.date;
  const past = today > deadline;
  if (past && (s.extension || today > lastAsk)) {
    return nothingPaid
      ? { ...base, lane: 'waiverOnly', reason: s.extension ? 'Past the extended deadline.' : (ask.windowAfter ? 'Past the 15-day window to ask for the extension.' : 'Past the deadline; the extension had to be asked for before it.') }
      : { ...base, lane: 'closed', reason: 'Deadline passed after some money was paid out.' };
  }
  if (nothingPaid && !s.extension && today <= lastAsk && (past || daysBetween(today, deadline) <= windowDays)) {
    return {
      ...base,
      lane: 'askExtension',
      reason: past ? 'Deadline passed less than 15 days ago: a Customer Service case can still ask for the extension.' : `Nothing paid out and the deadline is within ${windowDays} days.`,
      route: past ? 'customerServiceCase' : 'epcExtensionRequest',
      lastAsk,
    };
  }
  return { ...base, lane: 'waitingOnBills', reason: 'Money left; no bills ready yet.' };
}

// Sort for the book: soonest deadline first, then the most money.
export function compareRows(a, b) {
  const da = a.deadline || '9999-12-31';
  const db = b.deadline || '9999-12-31';
  if (da !== db) return da < db ? -1 : 1;
  return b.remainingCents - a.remainingCents;
}

// The header figure: money with nothing paid out and no extension asked, due
// on or before a date (from today). Counts entities by entity number.
export function atRisk(rows, { today, before }) {
  const hit = rows.filter((r) => r.paidCents === 0 && !r.extension && r.deadline && r.deadline >= today && r.deadline <= before && r.committedCents > 0);
  return {
    frnCount: hit.length,
    entityCount: new Set(hit.map((r) => r.ben)).size,
    committedCents: hit.reduce((sum, r) => sum + r.committedCents, 0),
    rows: hit,
  };
}
