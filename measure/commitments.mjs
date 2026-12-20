// Re-measures "about $2.7 billion committed a year": the sum of
// funding_commitment_request over Funded FRNs in USAC Open Data FRN Status
// (qdmp-ygft), by funding year. Public Socrata API, no key.
//
// Usage: node measure/commitments.mjs
// Result on 20 Dec 2026 (saved in measure/commitments-20dec2026.txt):
//   FY2023 $2,542,718,532.59 over 50,723 Funded FRNs
//   FY2024 $2,770,157,608.87 over 52,084
//   FY2025 $2,741,770,585.08 over 52,699
// The figures move a little as USAC funds or cancels requests.

const url = 'https://opendata.usac.org/resource/qdmp-ygft.json?' + new URLSearchParams({
  $select: 'funding_year, sum(funding_commitment_request) as c, count(*) as n',
  $where: "form_471_frn_status_name = 'Funded' AND funding_year in ('2023','2024','2025')",
  $group: 'funding_year',
  $order: 'funding_year',
});

const res = await fetch(url);
if (!res.ok) throw new Error(`USAC answered ${res.status}`);
const rows = await res.json();
const usd = (v) => `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
for (const r of rows) console.log(`FY${r.funding_year} ${usd(r.c)} over ${Number(r.n).toLocaleString('en-US')} Funded FRNs`);
const recent = rows.filter((r) => ['2024', '2025'].includes(r.funding_year)).map((r) => Number(r.c));
if (recent.length !== 2 || recent.some((c) => c < 2.6e9 || c > 2.85e9)) {
  console.error('A recent year is no longer about $2.7 billion: update the published figure.');
  process.exit(1);
}
