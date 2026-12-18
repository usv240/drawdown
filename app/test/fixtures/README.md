# Test fixtures

All rows are real public records from USAC Open Data, pulled 8 Dec 2026. Contact email addresses inside `crn_data` were removed.

- `frns.json`, FRN Status dataset (`qdmp-ygft`):
  - `esc12_fy2025`: 14 funded FY2025 FRNs filed by ESC Region 12 E-Rate Consulting (CRN 16062048), chosen to cover SPI, BEAR and not-set invoicing modes, partial payments, the 28 Jan 2027 deadline, extensions, and rows without a paid-out amount.
  - `camden`: Camden City Public Schools (NJ, BEN 123321), the three FY2023 internal-connections FRNs named in `../../../BRIEF.md`.
  - `everett`: Everett School District 2 (WA, BEN 145200), FRN 2399051704 and the related 2399051480.
  - `revised`: three FY2024 FRNs with a revised decision letter.
  - `holiday`: one FY2024 FRN (not used by the tests; holiday rolling is tested on constructed dates).
- `bear_lines.json`, invoice lines dataset (`jpiu-tj8h`), FY2024 applicant BEAR lines:
  - `plain`: every 800th line that is not an exact half cent (50 lines).
  - `halfCent`: the first 12 lines whose discount is exactly half a cent.
- `replay.json`: the day-4 replay invoice BEAR202612354 (Hubbard ISD, FRN 2599004987) with its FRN Status row.
- `esc12_fy2025_bear_lines.json`, invoice lines dataset (`jpiu-tj8h`): every FY2025 applicant (BEAR) line for consultant CRN 16062048, 122 lines on 85 invoices, columns trimmed.

Tests that need an exact boundary (a deadline 60 days out, day 15 after a deadline) use a constructed FRN built by `frn()` in `engines.test.js`. Those cases are marked "constructed".
