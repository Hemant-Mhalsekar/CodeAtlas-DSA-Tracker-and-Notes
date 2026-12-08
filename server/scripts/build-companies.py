"""Builds server/src/data/companies.json from github.com/hxu296/leetcode-company-wise-problems-2022 (MIT).
Usage: git clone https://github.com/hxu296/leetcode-company-wise-problems-2022 /tmp/hx
       python3 server/scripts/build-companies.py /tmp/hx server/src/data/companies.json
"""
import csv,glob,json,re,os,sys
src=sys.argv[1]; out=sys.argv[2]
meta={}
for r in csv.DictReader(open(f'{src}/data/leetcode_problems.csv')):
    m=re.search(r'/problems/([a-z0-9-]+)/?',r['link'])
    if not m: continue
    fid=re.search(r'_(\d+)\.\w+\)',r['solution'] or '')
    meta[m.group(1)]=(r['name'].strip(), r['difficulty'].strip().upper(), fid.group(1) if fid else None)
nc={p['slug']:p for p in json.load(open(os.path.join(os.path.dirname(__file__),'../src/data/neetcode.json')))}
# Missing from the source data.
FIX={'find-the-smallest-divisor-given-a-threshold':'MEDIUM','find-the-difference':'EASY','binary-tree-paths':'EASY','find-peak-element':'MEDIUM','closest-binary-search-tree-value':'EASY','group-shifted-strings':'MEDIUM','missing-ranges':'EASY','one-edit-distance':'MEDIUM'}
NAMES={'Facebook':'Meta (Facebook)','tiktok':'TikTok','Paypal':'PayPal'}
companies=[];problems={}
for f in sorted(glob.glob(f'{src}/companies/*.csv')):
    name=os.path.basename(f)[:-4]
    items={}
    for r in csv.DictReader(open(f)):
        m=re.search(r'/problems/([a-z0-9-]+)/?',r.get('problem_link') or '')
        try: n=int(r.get('num_occur') or 0)
        except ValueError: n=1
        if not m: continue
        s=m.group(1)
        items[s]=max(items.get(s,0),n)
        if s not in problems:
            t,d,i=meta.get(s,(r['problem_name'].strip(),None,None))
            if s in nc:
                d=d or nc[s]['difficulty']; t=t or nc[s]['title']
            d=FIX.get(s,d)
            if d not in ('EASY','MEDIUM','HARD'): d=None
            problems[s]=[t,d,i]
    if len(items)<10: continue
    ranked=sorted(items.items(), key=lambda x:(-x[1],x[0]))
    companies.append({'name':NAMES.get(name,name),'problems':[[s,n] for s,n in ranked]})
used={s for c in companies for s,_ in c['problems']}
problems={s:v for s,v in problems.items() if s in used}
data={'source':'https://github.com/hxu296/leetcode-company-wise-problems-2022','license':'MIT (c) 2022 Huan Xu','updated':'2022-05','companies':companies,'problems':problems}
json.dump(data,open(out,'w'),separators=(',',':'))
print(len(companies),'companies',len(problems),'problems', sum(1 for v in problems.values() if v[1] is None),'no difficulty', sum(1 for v in problems.values() if v[2] is None),'no id', os.path.getsize(out)//1024,'KB')
