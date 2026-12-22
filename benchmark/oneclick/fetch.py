"""Download public test files only if absent. Never replace an existing local PDF."""
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

root = Path(__file__).parent
dest = Path(".work/oneclick")
(dest / "pdfs").mkdir(parents=True, exist_ok=True)
reader = "ca57aab79ec00d73e2fc1b5799096b3cea01b65f"
expected = (root / "lock.sha256").read_text().splitlines()[-1].split()[0]
files = [(dest / "locked.html", f"https://raw.githubusercontent.com/XuJP264/FigOrbit/{reader}/index.html", expected)]
for paper in json.loads((root / "targets.json").read_text(encoding="utf-8")):
    files.append((dest / "pdfs" / (paper["key"] + ".pdf"), paper["url"], paper["sha256"]))
for target, url, sha in files:
    if target.exists():
        data = target.read_bytes()
    else:
        with urlopen(url, timeout=90) as response:
            data = response.read()
    if hashlib.sha256(data).hexdigest() != sha:
        raise ValueError(f"Content of {target.name} differs from the frozen file.")
    if not target.exists():
        target.write_bytes(data)
print(len(files), "verified files")
