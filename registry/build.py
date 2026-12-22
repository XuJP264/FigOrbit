"""Compile explicit annotations into a versioned, offline DOI/figure lookup.
No captions, images or PDFs are included. Install pymupdf + Pillow only to
regenerate optional visual signatures with --signatures and a local PDF cache.
"""

import argparse
import json
import re
import sqlite3
from hashlib import sha256
from pathlib import Path as P

root = P(__file__).resolve().parents[1]
store = root / "registry"
parser = argparse.ArgumentParser()
parser.add_argument("--signatures", action="store_true")
parser.add_argument("--seed-only", action="store_true")
args = parser.parse_args()
sources = {
    "reader/references": "vision/repro63",
    "vision/targets": "vision/blind",
    "oneclick/targets": "oneclick/pdfs",
    "multimodal/targets": "fresh/pdfs",
    "alphafold/refs": "af",
    "alphafold/fresh": "af",
    "alphafold/final": "af",
    "context/refs": "context",
    "context/confirm": "context",
}
if not args.seed_only and (root / "benchmark/atlas/targets.json").is_file():
    sources["atlas/targets"] = "atlas/pdfs"


def load(p):
    return json.loads(p.read_text(encoding="utf-8"))


def save(p, x):
    p.write_text(
        json.dumps(x, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )


def key_from_evidence(d, t, i):
    if d["file"] == "cas13.pdf":
        return [
            "1c",
            "1c",
            "1d",
            "1d",
            "1g",
            "2",
            "4",
            "5",
            "6",
            "7a",
            "7b",
            "7c",
            "7d",
            "7e",
        ][i]
    if t.get("kind", "whole") not in ("whole", "partial"):
        return ""
    m = re.match(r"^(?:图|Fig(?:ure)?\.?)\s*(\d{1,2})([a-zA-Z]?)", t["evidence"])
    if not m:
        return ""
    # A joint reference establishes figure identity but not an individual letter.
    return (
        m[1]
        if re.match(r"(?:[,、–\-]| and | 与 )", t["evidence"][m.end() :])
        else m[1] + m[2]
    )


def visual(page, box):
    import pymupdf as fitz
    from PIL import Image

    x, y, w, h = box
    region = fitz.Rect(x, y, x + w, y + h) * fitz.Matrix(
        page.rect.width, page.rect.height
    )
    containers = []
    for img in page.get_image_info():
        r = fitz.Rect(img["bbox"]) & page.rect
        if (
            (r & region).get_area() >= 0.86 * region.get_area()
            and r.get_area() < 0.88 * page.rect.get_area()
        ):
            containers.append(r)
    if not containers:
        return
    r = min(containers, key=lambda b: b.get_area())
    pix = page.get_pixmap(clip=r, matrix=fitz.Matrix(1.5, 1.5), colorspace=fitz.csGRAY)
    gray = Image.frombytes("L", (pix.width, pix.height), pix.samples).resize(
        (9, 8), Image.Resampling.BOX
    )
    fingerprint = "".join(
        "1" if gray.getpixel((i, j)) > gray.getpixel((i + 1, j)) + 3 else "0"
        for j in range(8)
        for i in range(8)
    )
    if fingerprint.count("1") < 6:
        return
    clipped = region & r
    return [
        round(r.width / r.height, 4),
        format(int(fingerprint, 2), "016x"),
        *[
            round(z, 6)
            for z in (
                (clipped.x0 - r.x0) / r.width,
                (clipped.y0 - r.y0) / r.height,
                clipped.width / r.width,
                clipped.height / r.height,
            )
        ],
    ]


fingerprints = store / "signatures.json"
sigs = load(fingerprints) if fingerprints.exists() else {}
papers = {}
for source, folder in sources.items():
    records = load(root / "benchmark" / (source + ".json"))
    for d in records:
        doc = None
        doi = d["doi"].strip().lower()
        assert re.fullmatch(r"10\.\d{4,9}/[-._;()/:a-z0-9]+", doi), doi
        assert re.fullmatch("[0-9a-f]{64}", d["sha256"])
        ready = []
        for i, t in enumerate(d.get("targets", d.get("views", d.get("all", [])))):
            ids = t.get("overlay") or ([t["id"]] if t.get("id") else [])
            if not ids:
                continue
            name = key_from_evidence(d, t, i) if "all" in d else t.get("figure", "")
            if not re.match(r"^\d{1,2}(?!\d)", name):
                continue
            assert len(ids) <= 3 and len(set(ids)) == len(ids)
            assert all(
                re.fullmatch(r"[1-9][A-Z0-9]{3}|AF-[A-Z0-9]{6,10}-F1", i) for i in ids
            ), ids
            assert len(ids) == 1 or all(not i.startswith("AF-") for i in ids)
            x, y, w, h = t["rect"]
            assert (
                0 <= x < x + w <= 1.00001
                and 0 <= y < y + h <= 1.00001
                and 1 <= t["page"] <= d["pages"]
            ), (doi, name)
            view = dict(page=t["page"], figure=name, ids=ids, rect=t["rect"], ref=i)
            key = d["sha256"] + "-" + str(i)
            if args.signatures and key not in sigs:
                import pymupdf

                file = (
                    root / ".work" / folder / d.get("file", str(d.get("key")) + ".pdf")
                )
                if not file.exists() and d.get("file") == "cas13.pdf":
                    file = root / ".work/paper/cas13.pdf"
                if file.exists():
                    if doc is None:
                        assert sha256(file.read_bytes()).hexdigest() == d["sha256"], (
                            file
                        )
                        doc = pymupdf.open(file)
                    sig = visual(doc[t["page"] - 1], t["rect"])
                    if sig:
                        sigs[key] = sig
            if key in sigs:
                view["web"] = sigs[key]
            ready.append(view)
        if doc:
            doc.close()
        if ready:
            assert doi not in papers, doi
            papers[doi] = dict(
                doi=doi,
                title=d["title"],
                pmcid=d.get("pmcid", ""),
                sha=d["sha256"],
                pages=d["pages"],
                source=source,
                views=ready,
            )
if args.signatures:
    save(fingerprints, sigs)
rows = sorted(papers.values(), key=lambda x: x["doi"])
views = [v for x in rows for v in x["views"]]
ids = {i for v in views for i in v["ids"]}
counts = dict(
    papers=len(rows),
    views=len(views),
    pdb=sum(not i.startswith("AF-") for i in ids),
    predicted=sum(i.startswith("AF-") for i in ids),
    overlays=sum(len(v["ids"]) > 1 for v in views),
    web=sum("web" in v for v in views),
)
out = root / "dist"
out.mkdir(exist_ok=True)
payload = dict(
    schema=1,
    edition="seed" if args.seed_only else "current",
    counts=counts,
    papers=rows,
)
save(store / "index.json", payload)
db = sqlite3.connect(":memory:")
db.executescript("""
PRAGMA foreign_keys=ON;
CREATE TABLE article(doi TEXT PRIMARY KEY COLLATE NOCASE, title TEXT NOT NULL, pmcid TEXT, pdf_sha256 TEXT UNIQUE, pages INTEGER, source TEXT);
CREATE TABLE view(id INTEGER PRIMARY KEY,doi TEXT REFERENCES article(doi),page INTEGER,figure TEXT COLLATE NOCASE,x REAL,y REAL,w REAL,h REAL,source_index INTEGER, UNIQUE(doi,source_index));
CREATE TABLE model(view_id INTEGER REFERENCES view(id),position INTEGER,accession TEXT COLLATE NOCASE,kind TEXT CHECK(kind IN ('PDB','AlphaFold')),PRIMARY KEY(view_id,position),UNIQUE(view_id,accession));
CREATE INDEX by_accession ON model(accession);
CREATE INDEX by_figure ON view(doi,figure);
CREATE VIEW figure_model AS SELECT doi,title,page,figure,id AS view_id,position,accession,kind,x,y,w,h,source,source_index FROM article JOIN view USING(doi) JOIN model ON view.id=model.view_id;
""")
for r in rows:
    db.execute(
        "insert into article values(?,?,?,?,?,?)",
        (r["doi"], r["title"], r["pmcid"], r["sha"], r["pages"], r["source"]),
    )
    for t in r["views"]:
        j = db.execute(
            "insert into view values(null,?,?,?,?,?,?,?,?)",
            (r["doi"], t["page"], t["figure"], *t["rect"], t["ref"]),
        ).lastrowid
        for k, entry in enumerate(t["ids"]):
            db.execute(
                "insert into model values(?,?,?,?)",
                (j, k, entry, "AlphaFold" if entry.startswith("AF-") else "PDB"),
            )
db.commit()
assert db.execute("pragma integrity_check").fetchone()[0] == "ok"
with sqlite3.connect(str(out / "FigOrbit.sqlite")) as dest:
    db.backup(dest)
print(payload["edition"], counts)
