"""Assemble a local-only contact sheet from frozen annotations and actual Chromium screenshots."""
import base64
import csv
import json
from pathlib import Path
import pymupdf as fitz

root=Path(__file__).parent
work=Path('.work/fresh')
summary=json.loads((root/'summary.json').read_text())
papers={r['key']:r for r in json.loads((root/'targets.json').read_text())}
with (root/'views.csv').open(encoding='utf-8-sig') as f:
    rows=list(csv.DictReader(f))
def inline(raw,fmt):
    return 'data:image/'+fmt+';base64,'+base64.b64encode(raw).decode('ascii')
for row in rows:
    k,i=row['key'],int(row['idx'])
    ref=papers[k]
    row['title']=ref['title']
    with fitz.open(work/'pdfs'/(k+'.pdf')) as doc:
        page=doc[int(row['page'])-1]
        x,y,w,h=[v*sz for v,sz in zip(ref['targets'][i]['rect'],[page.rect.width,page.rect.height]*2)]
        scale=min(6,620/max(w,h))
        clip=fitz.Rect(x,y,x+w,y+h)
        raster=page.get_pixmap(clip=clip,matrix=fitz.Matrix(scale,scale))
        row['original']=inline(raster.tobytes('jpeg',jpg_quality=91),'jpeg')
    for arm,col in [('results','actual'),('baseline','old_actual')]:
        if row[col]:
            row[arm]=inline((work/arm/(k+'-'+str(i)+'.png')).read_bytes(),'png')
payload=json.dumps(dict(summary=summary,rows=rows),ensure_ascii=False).replace('<',r'\u003c')
html=(root/'review.html').read_text(encoding='utf8').replace('/*DATA*/null',payload)
(work/'FigOrbit-AI-review.html').write_text(html,encoding='utf8')
