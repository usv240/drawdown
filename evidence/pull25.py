# Pull every Funded FRN for funding year 2025 from USAC Open Data FRN Status
# (qdmp-ygft) into evidence/data/funded_25.json, for the FY2025 row of
# measure/deadlines.mjs. Same fields as pull.py. Public GET, no key.
import json, urllib.request, urllib.parse, sys, datetime
U="https://opendata.usac.org/resource/qdmp-ygft.json"
sel="funding_year,ben,organization_name,organization_entity_type_name,state,funding_request_number,form_471_service_type_name,service_start_date,service_delivery_deadline,contract_expiration_date,fcdl_letter_date,revised_fcdl_date,last_date_to_invoice,extension_request_for_invoicing,original_form_486_deadline,form_486_no,f486_case_status,invoicing_mode,invoicing_ready,funding_commitment_request,total_authorized_disbursement,crn_data,spin_name,dis_pct,total_pre_discount_costs,has_voluntary_extension,spac_filed,form_471_frn_status_name"
rows=[]; off=0
while True:
  q=urllib.parse.urlencode({"$select":sel,"$where":"form_471_frn_status_name='Funded' AND funding_year='2025'","$order":"funding_request_number","$limit":50000,"$offset":off})
  d=json.load(urllib.request.urlopen(U+"?"+q,timeout=300))
  rows+=d; off+=len(d); print(off,file=sys.stderr)
  if len(d)<50000: break
json.dump(rows,open("data/funded_25.json","w"))
print(len(rows), "pulled", datetime.datetime.utcnow().isoformat()+"Z")
