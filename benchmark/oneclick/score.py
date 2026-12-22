"""Recompute the one-click endpoint from locked annotations and the browser log."""
import csv
import json
import math
import random
import statistics
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).parent
work = Path(".work/oneclick/results")
refs = json.loads((ROOT/"targets.json").read_text(encoding='utf8'))
if "--collect" in sys.argv:
    raw = [json.loads((work/(r["key"]+".json")).read_text(encoding='utf8')) for r in refs]
    for ref,r in zip(refs,raw):
        assert r["key"]==ref["key"] and r["pages"]==ref["pages"] and "failure" not in r
        assert not r["errors"] and all(a['target']!=-1 and a['method']=='GET' for a in r['requests'])
        assert sorted(t["i"] for t in r["views"])==list(range(len(ref["targets"])))
    (ROOT/"clicks.json").write_text(json.dumps(raw,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
raw = json.loads((ROOT/"clicks.json").read_text(encoding='utf8'))
rows=[]
for ref,r in zip(refs,raw,strict=True):
    key=r['key']
    assert ref['key']==key
    seen=set()
    for v in r['views']:
        t=ref['targets'][v['i']]
        if 'box' in v:
            b=r['boxes'][v['box']]
            assert b['page']==t['page'] and v['box'] not in seen and v['iou']>=0.5
            seen.add(v['box'])
        else:
            b={}
        model=v.get('id','') if v.get('opened') else ''
        assert not model or (v['state']=='ready' and v['ink']>50 and not v['form'])
        status=('ambiguous' if not t['id'] else 'miss' if not b else
                'correct' if t['id']==model else 'wrong' if model else
                'abstain' if v['state']=='review' else 'error')
        center=v.get('center',{})
        rows.append(dict(key=key,group=key[0],page=t['page'],figure=t['figure'],idx=v['i'],
            expected=t['id'],actual=model,result=status,mode=v['action'],iou=v['iou'],
            evidence=t['evidence'],reason=v.get('error') or b.get('reason',''),ms=v.get('ms',''),
            supplementary=center.get('id','') if center.get('opened') else '',doi=ref['doi']))
def aggregate(groups):
    a=[x for x in rows if x['group'] in groups]
    p=[x for x in a if x['expected']]
    paper=[r['key'] for r in refs if r['key'][0] in groups]
    hits=[x for x in p if x['result']=='correct']
    by=Counter(x['key'] for x in p)
    good=Counter(x['key'] for x in hits)
    rng=random.Random(8199)
    arms=[[k for k in paper if k[0]==g] for g in groups]
    draws=[]
    for i in range(10000):
        sample=[rng.choice(keys) for keys in arms for j in keys]
        denom=sum(by[k] for k in sample)
        if denom:draws.append(sum(good[k] for k in sample)*100/denom)
    cuts=statistics.quantiles(draws,n=40,method='inclusive')
    opened=[x for x in p if x['actual']]
    return dict(papers=len(paper),pages=sum(r['pages'] for r in refs if r['key'] in paper),
        papersScored=len(by),papersHit=len(good),papersAll=sum(by[k]==good[k] for k in by),
        selected=len(a),scored=len(p),found=sum(x['mode']!='miss' for x in p),
        offered=sum(x['mode'] in ('open','preview') for x in p),opened=len(opened),
        correct=len(hits),percent=round(len(hits)*100/len(p),1),CI95=[round(cuts[0],1),round(cuts[-1],1)],
        errors=dict(Counter(x['result'] for x in p if x['result']!='correct')),
        direct=sum(x['mode']=='open' for x in hits),tentative=sum(x['mode']=='preview' for x in hits),
        eachMode={m:dict(targets=len(l),opened=sum(bool(x['actual']) for x in l),correct=sum(x['result']=='correct' for x in l))
          for m in ['open','preview','info','miss'] for l in [[x for x in p if x['mode']==m]]},
        medianMs=statistics.median(x['ms'] for x in opened) if opened else None,
        supplementaryHits=sum(x['expected']==x['supplementary'] for x in p))
summary={g:aggregate(g) for g in ['X','Y','XY','Z','XYZ']}
for g,d in summary.items():
    assert d['correct']+sum(d['errors'].values())==d['scored']
    print(g,d['scored'],d['found'],d['offered'],d['opened'],d['correct'],d['percent'],d['CI95'],d['errors'],d['direct'],d['tentative'],d['supplementaryHits'])
(ROOT/'summary.json').write_text(json.dumps(summary,indent=2)+'\n',encoding='utf8')
with open(ROOT/'views.csv','w',encoding='utf-8-sig',newline='') as f:
    w=csv.DictWriter(f,fieldnames=rows[0].keys(),lineterminator='\n')
    w.writeheader()
    w.writerows(rows)
