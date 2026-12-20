"""Render development crops only, in a private scratch directory."""
from pathlib import Path
import json
import sys
import pymupdf

pdfs, scratch = map(Path, sys.argv[1:])
scratch.mkdir(parents=True, exist_ok=True)
root = Path("benchmark/alphafold")
for name, run in [("refs", "current"), ("fresh", "fresh-current"), ("final", "final-current")]:
    refs = json.loads((root / (name + ".json")).read_text())
    scans = json.loads((root / (run + ".json")).read_text())["papers"]
    for ref in refs:
        key = ref["key"]
        with pymupdf.open(pdfs / (key + ".pdf")) as doc:
            boxes = next(p["boxes"] for p in scans if p["key"] == key)
            for i, view in enumerate(boxes + ref["views"]):
                pg = doc[view["page"] - 1]
                w, h = pg.rect.width, pg.rect.height
                l, t, a, b = view["rect"]
                clip = pymupdf.Rect(l*w, t*h, (l+a)*w, (t+b)*h)
                scale = 108/max(clip.width, clip.height)
                pg.get_pixmap(clip=clip, matrix=pymupdf.Matrix(scale, scale)).save(
                    scratch / f"{key}-{i}.png")
