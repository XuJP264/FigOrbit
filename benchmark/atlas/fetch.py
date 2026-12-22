"""Prepare frozen PDFs locally, and verify the historical index build. Fail closed on content changes."""

import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

root = Path(__file__).parent
dest = Path(".work/atlas")
(dest / "pdfs").mkdir(parents=True, exist_ok=True)
digests = {
    s.split()[1]: s.split()[0] for s in (root / "lock.sha256").read_text().splitlines()
}


def verify(path, content, sha):
    if hashlib.sha256(content).hexdigest() != sha:
        raise ValueError("Different content for " + str(path))
    if not path.exists():
        path.parent.mkdir(exist_ok=True, parents=True)
        with path.open("xb") as f:
            f.write(content)
    elif path.read_bytes() != content:
        raise ValueError("Existing file differs " + str(path))


def retrieve(path, url, sha):
    if path.exists():
        content = path.read_bytes()
    else:
        with urlopen(url, timeout=90) as r:
            content = r.read()
    verify(path, content, sha)


for dst, src in [
    ("seed.json", "registry/index.json"),
    ("seed.html", "dist/FigOrbit.html"),
]:
    verify(dest / dst, Path(src).read_bytes(), digests[str(dest / dst)])
html = (
    Path("dist/FigOrbit.html")
    .read_bytes()
    .replace(b"<head>", b'<head><meta name="figorbit-local" content="1">', 1)
)
verify(dest / "ai.html", html, digests[str(dest / "ai.html")])
for ref in json.loads((root / "targets.json").read_text(encoding="utf-8")):
    retrieve(dest / "pdfs" / (ref["key"] + ".pdf"), ref["url"], ref["sha256"])
print("Verified both readers and all source documents.")

# Optional PMC web figures for an indexed browser extension smoke test.
if "--illustrations" in __import__("sys").argv:
    for row in json.loads((root / "illustrations.json").read_text(encoding="utf-8")):
        retrieve(dest / "article" / (row["key"] + ".jpg"), row["url"], row["sha256"])
