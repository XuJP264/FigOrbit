"""Prepare frozen PDFs locally, plus an archived baseline. Fail closed on content changes."""
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen
root = Path(__file__).parent
dest = Path('.work/fresh')
(dest/'pdfs').mkdir(parents=True,exist_ok=True)
digests={s.split()[1]:s.split()[0] for s in (root/'lock.sha256').read_text().splitlines()}
def verify(path,content,sha):
    if hashlib.sha256(content).hexdigest()!=sha:
        raise ValueError('Different content for '+str(path))
    if not path.exists():
        path.parent.mkdir(exist_ok=True,parents=True)
        with path.open('xb') as f:
            f.write(content)
    elif path.read_bytes()!=content:
        raise ValueError('Existing file differs '+str(path))
def retrieve(path,url,sha):
    if path.exists():
        content=path.read_bytes()
    else:
        with urlopen(url,timeout=90) as r:
            content=r.read()
    verify(path,content,sha)
old=Path('.work/oneclick/locked.html')
retrieve(old,'https://raw.githubusercontent.com/XuJP264/FigOrbit/ca57aab79ec00d73e2fc1b5799096b3cea01b65f/index.html',digests[str(old)])
html=Path('dist/FigOrbit.html').read_bytes().replace(b'<head>',b'<head><meta name="figorbit-local" content="1">',1)
verify(dest/'locked.html',html,digests[str(dest/'locked.html')])
for ref in json.loads((root/'targets.json').read_text(encoding='utf-8')):
    retrieve(dest/'pdfs'/(ref['key']+'.pdf'),ref['url'],ref['sha256'])
print('Verified both readers and all source documents.')
