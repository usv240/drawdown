// Money as whole cents.
//
// Floating-point dollars drift (0.1 + 0.2 !== 0.3), and Drawdown's numbers go
// into a federal reimbursement claim, so every amount is held as an integer
// number of cents and parsed from USAC's decimal strings digit by digit.

// "30464.96" -> 3046496. Missing or blank -> 0. Throws on anything that is
// not a plain decimal, so a bad value can never become a silent zero.
export function toCents(value) {
  if (value === null || value === undefined || value === '') return 0;
  const s = String(value).trim();
  const m = /^(-?)(\d+)(?:\.(\d*))?$/.exec(s);
  if (!m) throw new Error(`Not a money amount: "${s}"`);
  const [, sign, whole, frac = ''] = m;
  // Anything beyond two decimals must be zeros; USAC never sends fractions of
  // a cent in amounts, and we would rather fail than round silently.
  if (/[1-9]/.test(frac.slice(2))) throw new Error(`More than two decimals: "${s}"`);
  const cents = Number(whole) * 100 + Number((frac + '00').slice(0, 2));
  return sign ? -cents : cents;
}

// A discount rate as basis points: USAC's FRN data says "0.9", its invoice
// data says "90"; both become 9000.
export function toBasisPoints(rate) {
  const n = Number(rate);
  if (!Number.isFinite(n) || n < 0) throw new Error(`Not a discount rate: "${rate}"`);
  return Math.round((n <= 1 ? n * 100 : n) * 100);
}

// cents x rate, exactly, rounded to a whole cent.
//
// USAC's published BEAR lines (FY2024, 41,565 lines) match exact rounding on
// every line that is not an exact half cent. On exact half cents USAC's own
// figures go both ways (961 up, 850 down), so the engine rounds half to even
// (which matches 1,617 of 1,811) and reports isHalfCent so a person can check
// the amount EPC shows. See measure/bear.mjs.
export function applyRate(cents, basisPoints) {
  const product = BigInt(cents) * BigInt(basisPoints); // in 1/10,000 of a cent
  let whole = product / 10000n;
  const rest = product % 10000n;
  const isHalfCent = rest === 5000n;
  if (rest > 5000n || (isHalfCent && whole % 2n === 1n)) whole += 1n;
  return { cents: Number(whole), isHalfCent };
}

// 117900248 -> "$1,179,002.48". Every money figure shown or returned to an
// agent goes through here, so the model only ever copies a finished string.
export function formatCents(cents) {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}$${dollars}.${String(abs % 100).padStart(2, '0')}`;
}

// 9000 -> "90%".
export function formatRate(basisPoints) {
  const pct = basisPoints / 100;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(2)}%`;
}

// "2538.75" style string for pasting into EPC, which takes plain decimals.
export function centsToDecimal(cents) {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}
