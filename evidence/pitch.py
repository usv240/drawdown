# The pitch figure, re-pulled: Funded FRNs in ESC Region 12's book (consultant
# number 16062048 in crn_data), USAC invoice deadline from today to 28 Jan 2027,
# nothing paid out on USAC's record, and no invoice deadline extension asked.
# Public GET to USAC Open Data FRN Status (qdmp-ygft). Usage: python pitch.py [today]
import json, urllib.request, urllib.parse, sys, datetime
U="https://opendata.usac.org/resource/qdmp-ygft.json"
today=sys.argv[1] if len(sys.argv)>1 else datetime.date.today().isoformat()
w=("form_471_frn_status_name='Funded' AND crn_data like '%16062048%' "
   f"AND last_date_to_invoice >= '{today}T00:00:00' AND last_date_to_invoice <= '2027-01-28T23:59:59'")
q=urllib.parse.urlencode({"$select":"funding_year,ben,organization_name,funding_request_number,last_date_to_invoice,extension_request_for_invoicing,funding_commitment_request,total_authorized_disbursement","$where":w,"$limit":50000})
rows=json.load(urllib.request.urlopen(U+"?"+q,timeout=120))
def cents(v):
  try: return round(float(v)*100)
  except: return 0
keep=[r for r in rows if cents(r.get('total_authorized_disbursement'))==0 and r.get('extension_request_for_invoicing')!='Yes' and cents(r.get('funding_commitment_request'))>0]
tot=sum(cents(r['funding_commitment_request']) for r in keep)
ents={r['ben'] for r in keep}
dl=sorted({r['last_date_to_invoice'][:10] for r in keep})
out={"pulled":datetime.datetime.now(datetime.timezone.utc).isoformat(),"from":today,"to":"2027-01-28","frns":len(keep),"entities":len(ents),"committed":f"${tot/100:,.2f}","deadlines":dl,"all_rows_in_window":len(rows)}
json.dump(out,open("data/pitch_"+today+".json","w"),indent=1)
print(json.dumps(out,indent=1))
