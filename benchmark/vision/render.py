"""Render the historical, SHA-256 checked training pages for features.mjs."""

from concurrent.futures import ProcessPoolExecutor
import argparse
import hashlib
import json
from pathlib import Path

import pymupdf


def render(job):
    record, root, destination = job
    source = root / record["file"]
    with source.open("rb") as pdf:
        if hashlib.file_digest(pdf, "sha256").hexdigest() != record["sha256"]:
            raise ValueError(f"Unexpected PDF version for {source.name}")
    out = destination / source.stem
    out.mkdir(parents=True, exist_ok=True)
    targets = record["all"] + record.get("targets", [])
    numbers = {target["page"] for target in targets} | {1, 2}
    with pymupdf.open(source) as doc:
        for number in sorted(numbers):
            page = doc[number - 1]
            scale = min(1300 / page.rect.width, 2200 / page.rect.height)
            page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False).save(
                out / f"{number}.png"
            )
    return len(numbers)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdfs", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--workers", default=6, type=int)
    args = parser.parse_args()
    path = Path(__file__).resolve().parents[1] / "reader" / "references.json"
    records = json.loads(path.read_text(encoding="utf-8"))
    jobs = ((record, args.pdfs, args.output) for record in records)
    with ProcessPoolExecutor(args.workers) as pool:
        print(f"Rendered {sum(pool.map(render, jobs))} pages")
