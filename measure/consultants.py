# Counts consultant firms in funding year 2025 exactly, by distinct entity
# (BEN) per consultant number (CRN). Input: evidence/data/funded_25.json, every
# Funded FY2025 FRN from USAC FRN Status (qdmp-ygft), pulled 18 Dec 2026 by
# evidence/pull25.py. Usage: python measure/consultants.py
import json, collections, os
here = os.path.dirname(os.path.abspath(__file__))
R = json.load(open(os.path.join(here, '..', 'evidence', 'data', 'funded_25.json'), encoding='utf-8'))
cents = lambda r: round(float(r.get('funding_commitment_request') or 0) * 100)
withc = [r for r in R if r.get('crn_data')]
print(f"Funded FY2025 FRNs: {len(R):,}; naming a consultant: {len(withc):,} ({len(withc)/len(R):.1%})")
print(f"Committed: ${sum(map(cents, withc))/1e11:.2f}B of ${sum(map(cents, R))/1e11:.2f}B")
firm = collections.defaultdict(set)
for r in withc:
    for part in r['crn_data'].strip('{}').split('},{'):
        bits = part.split('|')
        firm[bits[1] if len(bits) > 1 and bits[1] else bits[0]].add(r['ben'])
print(f"Consultant numbers (CRNs): {len(firm)}")
for t in (50, 100, 200):
    print(f"  with {t} or more entities: {sum(1 for v in firm.values() if len(v) >= t)}")
print(f"  largest: {max(len(v) for v in firm.values())} entities; CRN 16062048: {len(firm.get('16062048', ()))}")
