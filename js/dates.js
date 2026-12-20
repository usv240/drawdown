// Date maths copied from app/src/lib/dates.js (exports removed) so the page runs the app's own rules.
// Calendar maths on plain ISO dates ("2027-01-28").
//
// E-Rate deadlines are calendar dates, not moments in time, so every function
// here works on "YYYY-MM-DD" strings and uses UTC internally. That way the
// result never shifts by a day because of the server's time zone.

const DAY_MS = 24 * 60 * 60 * 1000;

// "2025-07-01T00:00:00.000" (USAC's format) or "2025-07-01" -> "2025-07-01".
// Anything else (empty, null, malformed) -> null.
function isoDate(value) {
  if (!value) return null;
  const s = String(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function toUtc(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function addDays(iso, days) {
  return fromUtc(toUtc(iso) + days * DAY_MS);
}

// Whole days from a to b (positive when b is later).
function daysBetween(a, b) {
  return Math.round((toUtc(b) - toUtc(a)) / DAY_MS);
}

// 0 = Sunday ... 6 = Saturday.
function weekday(iso) {
  return new Date(toUtc(iso)).getUTCDay();
}

function maxDate(...dates) {
  const list = dates.filter(Boolean);
  if (!list.length) return null;
  return list.reduce((a, b) => (a > b ? a : b));
}

// The nth given weekday of a month, e.g. the 3rd Monday of January.
function nthWeekday(year, month, dow, n) {
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const offset = (dow - weekday(first) + 7) % 7;
  return addDays(first, offset + 7 * (n - 1));
}

// The last given weekday of a month, e.g. the last Monday of May.
function lastWeekday(year, month, dow) {
  const nextMonthFirst = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const last = addDays(nextMonthFirst, -1);
  const back = (weekday(last) - dow + 7) % 7;
  return addDays(last, -back);
}

// US federal holidays as observed: a Saturday holiday is observed on the
// Friday before, a Sunday holiday on the Monday after (5 U.S.C. 6103).
const holidayCache = new Map();
function federalHolidays(year) {
  if (holidayCache.has(year)) return holidayCache.get(year);
  const y = String(year);
  const actual = [
    `${y}-01-01`, // New Year's Day
    nthWeekday(year, 1, 1, 3), // Birthday of Martin Luther King, Jr.
    nthWeekday(year, 2, 1, 3), // Washington's Birthday
    lastWeekday(year, 5, 1), // Memorial Day
    `${y}-06-19`, // Juneteenth
    `${y}-07-04`, // Independence Day
    nthWeekday(year, 9, 1, 1), // Labor Day
    nthWeekday(year, 10, 1, 2), // Columbus Day
    `${y}-11-11`, // Veterans Day
    nthWeekday(year, 11, 4, 4), // Thanksgiving Day
    `${y}-12-25`, // Christmas Day
  ];
  const observed = new Set(
    actual.map((d) => {
      const w = weekday(d);
      if (w === 6) return addDays(d, -1);
      if (w === 0) return addDays(d, 1);
      return d;
    })
  );
  holidayCache.set(year, observed);
  return observed;
}

function isBusinessDay(iso) {
  const w = weekday(iso);
  if (w === 0 || w === 6) return false;
  return !federalHolidays(Number(iso.slice(0, 4))).has(iso);
}

// Move a date forward to the next business day if it falls on a weekend or a
// federal holiday. USAC's published deadlines follow this rule (measured on
// 208,557 FRNs; see measure/deadlines.mjs).
function rollForward(iso) {
  let d = iso;
  while (!isBusinessDay(d)) d = addDays(d, 1);
  return d;
}

// "2027-01-28" -> "28 Jan 2027", the format every screen and action uses.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function formatDate(iso) {
  if (!iso) return 'to come';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

// The E-Rate funding year runs 1 July of the year to 30 June of the next.
function fundingYearStart(fy) {
  return `${fy}-07-01`;
}
