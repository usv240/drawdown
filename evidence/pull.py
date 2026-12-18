import json, urllib.request, urllib.parse, sys
U="https://opendata.usac.org/resource/qdmp-ygft.json"
sel="funding_year,ben,organization_name,organization_entity_type_name,state,funding_request_number,form_471_service_type_name,service_start_date,service_delivery_deadline,contract_expiration_date,fcdl_letter_date,revised_fcdl_date,last_date_to_invoice,extension_request_for_invoicing,original_form_486_deadline,form_486_no,f486_case_status,invoicing_mode,invoicing_ready,funding_commitment_request,total_authorized_disbursement,crn_data,spin_name,dis_pct,total_pre_discount_costs,has_voluntary_extension,spac_filed"
rows=[]
for fy in ['2021','2022','2023','2024']:
  off=0
  while True:
    q=urllib.parse.urlencode({"$select":sel,"$where":f"form_471_frn_status_name='Funded' AND funding_year='{fy}'","$order":"funding_request_number","$limit":50000,"$offset":off})
    d=json.load(urllib.request.urlopen(U+"?"+q,timeout=300))
    rows+=d; off+=len(d)
    print(fy,off,file=sys.stderr)
    if len(d)<50000: break
json.dump(rows,open("funded_21_24.json","w"))
print(len(rows))
