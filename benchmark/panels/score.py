"""Run from the project root with Python 3.10+. Use --collect-final after running Chromium."""
import csv
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

root = Path("benchmark/panels")
work = Path(".work/ground")
collect = "--collect" in sys.argv
final_only = "--collect-final" in sys.argv
for lock in (root / "lock.sha256", root / "final/lock.sha256"):
    for line in lock.read_text().splitlines():
        expected, path = line.split()
        if path.startswith("benchmark/") or ((collect or final_only) and lock.parent.name == "final"):
            assert hashlib.sha256(Path(path).read_bytes()).hexdigest() == expected, path


def iou(a, b):
    shared = 1
    for axis in range(2):
        end = min(z[axis] + z[axis + 2] for z in (a, b))
        shared *= max(0, end - max(a[axis], b[axis]))
    return shared / (a[2]*a[3] + b[2]*b[3] - shared)


def score(papers, data, arm, collect=False):
    records = []
    for p in papers:
        key = p["key"]
        r = json.loads((data / (key + ".json")).read_text()) if collect else None
        path = root / arm / (key + ".json")
        if collect:
            # Publish only geometry and minimal click telemetry. No extracted text.
            path.parent.mkdir(exist_ok=True)
            assert r["key"] == key and not r.get("failure") and not r["errors"]
            assert not r["doi"] and not r["indexed"] and not r["saved"]
            search = [q for q in r["requests"] if q["target"] < 0]
            if arm == "final/doi":
                assert len(search) <= 1
                assert all(q["url"] == "https://search.rcsb.org/rcsbsearch/v2/query" for q in search)
            else:
                assert not search and not r["entries"]
            assert all(q["target"] >= 0 and q["url"].startswith("https://files.rcsb.org/download/") for q in r["requests"] if q not in search)
            obs = {"key":key, "browser":r["version"], "networkRequests":len(r["requests"]), "views":[]}
            if arm == "final/doi":
                obs.update(searches=len(search),primaryEntries=r["entries"])
            for v in r["views"]:
                row = {k:v[k] for k in ("i","box","state","id","layers","origin","ms","ink","form","preview","opened") if k in v}
                if "box" in v:
                    b = r["boxes"][v["box"]]
                    assert not b["indexed"]
                    row.update(page=b["page"],rect=b["rect"])
                obs["views"].append(row)
            path.write_text(json.dumps(obs, indent=2)+"\n")
        obs = json.loads(path.read_text())
        assert obs["key"] == key and len(obs["views"]) == len(p["targets"])
        used = set()
        for i, target in enumerate(p["targets"]):
            v = next(v for v in obs["views"] if v["i"] == i)
            ids = target.get("overlay") or [target["id"]]
            assert all(ids)
            overlap = 0
            shown = []
            result = "miss"
            if "box" in v:
                assert v["box"] not in used and v["page"] == target["page"]
                used.add(v["box"])
                overlap = iou(target["rect"],v["rect"])
                assert overlap >= 0.5
                result = "review" if v["state"]=="review" else "failed"
                if v.get("opened") and v["ms"]<=60000:
                    assert not v["form"] and v["ink"]>50 and v["state"]=="ready"
                    shown = [v["id"],*v["layers"]]
                    result = "correct" if v["origin"]=="pdb" and sorted(ids)==sorted(shown) else "wrong"
            records.append(dict(run=arm,paper=key,doi=p["doi"],page=target["page"],figure=target["figure"],
                                view=i+1,expected=" ".join(ids),displayed=" ".join(shown),
                                iou=round(overlap,4),preview=int(v.get("preview",False)),outcome=result))
    c=Counter(o["outcome"] for o in records)
    print(arm,len(records),dict(c))
    return records


def load(group):
    papers=json.loads((group/"targets.json").read_text())
    sample=json.loads((group/"sample.json").read_text())
    assert [p["sha256"] for p in papers]==[p["sha256"] for p in sample]
    return papers

papers=load(root)
final=load(root/"final")
dev=json.loads(Path("benchmark/orbit/confirm/targets.json").read_text())
for field in ("doi","pmcid","sha256"):
    assert len({r[field] for r in papers+dev+final})==len(papers+dev+final)

# First candidate runs are immutable. Its --collect recipe lives at bbaa978.
rows=[]
for arm,refs in [("before",papers),("after",papers),("development13",dev),("development14",dev)]:
    rows.extend(score(refs,None,arm))
for arm,source,refs in [("replay",work/"replay",papers),("regression",work/"old",dev),
                        ("final/before",Path(".work/novel/before"),final),
                        ("final/after",Path(".work/novel/after"),final),("final/doi",Path(".work/novel/doi"),final)]:
    rows.extend(score(refs,source,arm,collect or (final_only and arm.startswith("final/"))))
with (root/"views.csv").open("w", newline="") as f:
    writer=csv.DictWriter(f,fieldnames=rows[0],lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
