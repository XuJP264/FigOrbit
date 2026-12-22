"""Prepare a separate checkout of the scored reader without changing the working tree."""
import shutil
import subprocess
import sys
from pathlib import Path

root=Path.cwd()
dest=root/'.work'/'scored-build'
dest.mkdir(parents=True,exist_ok=False)
for name in ['src','scripts']:
    shutil.copytree(root/name,dest/name)
for name in ['LICENSE','UNIPROT.md','package.json','package-lock.json']:
    shutil.copy2(root/name,dest/name)
for name in ['node_modules','data','benchmark']:
    (dest/name).symlink_to(root/name,target_is_directory=True)
(dest/'.work').mkdir()
for name in ['ai','oneclick','fresh']:
    (root/'.work'/name).mkdir(exist_ok=True)
    (dest/'.work'/name).symlink_to(root/'.work'/name,target_is_directory=True)
with (root/'benchmark/multimodal/scored-build.patch').open('rb') as patch:
    subprocess.run(['patch','--batch','-p1'],stdin=patch,cwd=dest,check=True)
subprocess.run(['node','scripts/build.mjs'],cwd=dest,check=True)
subprocess.run([sys.executable,'benchmark/multimodal/fetch.py'],cwd=dest,check=True)
subprocess.run(['sha256sum','-c','benchmark/multimodal/lock.sha256'],cwd=dest,check=True)
print('Scored build ready in',dest)
