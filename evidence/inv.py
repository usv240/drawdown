import json, urllib.request, urllib.parse, sys, collections
from concurrent.futures import ThreadPoolExecutor
z=json.load(open("zero.json"))
frns=[r['funding_request_number'] for r in z]
U="https://opendata.usac.org/resource/jpiu-tj8h.json"
def go(batch):
  w="funding_request_number in ("+",".join(f"'{x}'" for x in batch)+")"
  q=urllib.parse.urlencode({"$select":"funding_request_number,inv_line_item_status,reimb_request_decision_descrip_plain,count(*) as n,sum(requested_inv_line_amt) as req,sum(approved_inv_line_amt) as appr","$where":w,"$group":"funding_request_number,inv_line_item_status,reimb_request_decision_descrip_plain","$limit":50000})
  for t in range(3):
    try: return json.load(urllib.request.urlopen(U+"?"+q,timeout=300))
    except Exception as e: err=e
  print("fail",err,file=sys.stderr); return []
B=[frns[i:i+250] for i in range(0,len(frns),250)]
out=[]
with ThreadPoolExecutor(6) as ex:
  for res in ex.map(go,B): out+=res
json.dump(out,open("zero_inv.json","w"))
has={o['funding_request_number'] for o in out}
print("zero-drawn FRNs",len(frns),"with any completed invoice line",len(has))
print(collections.Counter(o.get('inv_line_item_status') for o in out))
c=collections.Counter()
for o in out: c[(o.get('reimb_request_decision_descrip_plain') or '')[:90]]+=int(o['n'])
for k,v in c.most_common(12): print(v,k)
f=lambda r,k: float(r.get(k) or 0)
never=[r for r in z if r['funding_request_number'] not in has]
print("NEVER any invoice line: n,$M,bens",len(never),round(sum(f(r,'funding_commitment_request') for r in never)/1e6,1),len({r['ben'] for r in never}))
for fy in ['2021','2022','2023','2024']:
  L=[r for r in never if r['funding_year']==fy]; print(" FY",fy,len(L),round(sum(f(r,'funding_commitment_request') for r in L)/1e6,1),len({r['ben'] for r in L}))
old=[r for r in never if r['last_date_to_invoice'][:10]<'2026-06-01']
print("never, deadline before 2026-06-01:",len(old),round(sum(f(r,'funding_commitment_request') for r in old)/1e6,1),len({r['ben'] for r in old}))
a=[r for r in old if r.get('f486_case_status')=='Approved']
print("  & 486 approved:",len(a),round(sum(f(r,'funding_commitment_request') for r in a)/1e6,1),len({r['ben'] for r in a}))
ne=[r for r in a if r.get('extension_request_for_invoicing')!='Yes']
print("  & no extension requested:",len(ne),round(sum(f(r,'funding_commitment_request') for r in ne)/1e6,1),len({r['ben'] for r in ne}))
cr=[r for r in a if r.get('crn_data')]
print("  & has consultant:",len(cr),round(sum(f(r,'funding_commitment_request') for r in cr)/1e6,1))
json.dump(never,open("never.json","w"))
