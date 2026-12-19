"""Package a built checkout. Excludes local PDFs, saved projects and tooling."""
from pathlib import Path
from hashlib import sha256
import json
import subprocess
import zipfile

root=Path(__file__).resolve().parents[1]
dist=root/'dist'
tag='FigOrbit-'+json.loads((root/'package.json').read_text(encoding='utf-8'))['version']
# Never sweep up local drafts, PDFs or arbitrary files from a working directory.
tracked = subprocess.check_output(['git','ls-files','-z'],cwd=root).decode('utf-8').split('\0')
roots = {'benchmark','data','docs','extension','python','scripts','src','tests'}
top = {'README.md','README.zh-CN.md','LICENSE','CONTRIBUTING.md','START.html','.gitignore','.gitattributes','.prettierrc','package.json','package-lock.json'}
sources = []
for path in filter(None,tracked):
    rel = Path(path)
    if path not in top and rel.parts[0] not in roots:
        continue
    if rel.parts[:2] == ('benchmark','cache') or rel.suffix.lower() in {'.pdf','.figorbit','.mvsj'}:
        continue
    if '..' in rel.parts or rel.is_absolute() or (root/rel).is_symlink():
        raise ValueError('Unexpected archive path')
    sources.append(path)
if not top.issubset(sources) or 'data/SHA256SUMS' not in sources:
    raise ValueError('Run from the complete FigOrbit git checkout.')
for p in ('FigOrbit.html','FigOrbit-extension.zip','FigOrbit-Benchmark.html','FigOrbit-Cameras.html'):
    sources.append('dist/'+p)
with zipfile.ZipFile(dist/'FigOrbit-extension.zip') as ext:
    assert ext.testzip() is None and ext.read('sandbox.html')==(dist/'FigOrbit.html').read_bytes()
    for n in ext.namelist():
        assert Path(n).name==n
        assert (dist/'extension'/n).read_bytes()==ext.read(n)
        sources.append('dist/extension/'+n)
assert len(set(sources))==len(sources)
dest=dist/(tag+'.zip')
checks=[]
with zipfile.ZipFile(dest,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as archive:
    for path in sorted(sources):
        f=root/path
        body=f.read_bytes()
        checks.append(sha256(body).hexdigest()+'  '+path)
        archive.writestr(tag+'/'+path,body)
    archive.writestr(tag+'/SHA256SUMS.txt','\n'.join(checks)+'\n')
with zipfile.ZipFile(dest) as archive:
    assert archive.testzip() is None
    assert all(name.startswith(tag+'/') and '..' not in Path(name).parts for name in archive.namelist())
    for line in checks:
        digest,n=line.split('  ',1)
        assert sha256(archive.read(tag+'/'+n)).hexdigest()==digest
print(dest.name,len(sources),'verified files',round(dest.stat().st_size/2**20,1),'MiB')
