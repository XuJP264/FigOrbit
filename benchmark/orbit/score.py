"""Score the frozen pair, the disclosed replay and the separate confirmation set. No PDF, network or model is needed for rescoring."""

import csv
import hashlib
import json
import random
import sys
from collections import Counter
from pathlib import Path
from statistics import median, quantiles

root = Path(__file__).parent
confirm="--confirm" in sys.argv
if confirm:
    root = root / "confirm"
work = Path(".work/confirm" if confirm else ".work/orbit")
collect = "--collect" in sys.argv
refs = json.loads((root / "targets.json").read_text(encoding="utf-8"))
for line in (root / "lock.sha256").read_text().splitlines():
    expected, name = line.split()
    if name.startswith("benchmark/"):
        assert (
            hashlib.sha256((root / Path(name).name).read_bytes()).hexdigest()
            == expected
        ), name


def data(arm):
    file = root / (arm + ".json")
    if collect and ("--release-only" not in sys.argv or arm=="release"):
        records = [
            json.loads((work / arm / (p["key"] + ".json")).read_text()) for p in refs
        ]
        for rec in records:
            rec.pop("scan",None)
            for q in rec["requests"]:
                assert q["url"].startswith(("https://search.rcsb.org/rcsbsearch/v2/query","https://files.rcsb.org/download/","https://alphafold.ebi.ac.uk/"))
        file.write_text(
            json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
    return json.loads(file.read_text(encoding="utf-8"))


def classify(t, v, r, seen):
    group = "single" if t["id"] else "multi" if t.get("overlay") else "unclear"
    truth = [t["id"]] if t["id"] else t.get("overlay", [])
    b = {}
    if "box" in v:
        i = v["box"]
        b = r["boxes"][i]
        assert b["page"] == t["page"] and i not in seen and v["iou"] >= 0.5
        seen.add(i)
    actual = []
    if v.get("opened"):
        assert v["state"] == "ready" and v["ink"] > 50 and not v["form"]
        assert v["origin"] == ("af" if v["id"].startswith("AF-") else "pdb")
        if v["ms"] <= 60000:
            actual = [v["id"], *v["layers"]]
    if not truth:
        result = "ambiguous"
    elif not b:
        result = "miss"
    elif actual:
        result = "correct" if sorted(truth) == sorted(actual) else "wrong"
    else:
        result = "abstain" if v.get("state") == "review" else "error"
    return dict(
        kind=group,
        expected="+".join(truth),
        actual="+".join(actual),
        result=result,
        mode=v["action"],
        preview=v.get("preview",False),
        saved=v.get("saved",False),
        compared=v.get("compared",0),
        fit=v.get("fit",""),
        iou=v["iou"],
        ms=v.get("ms", ""),
        reason=v.get("error") or b.get("reason", ""),
    )


def evaluate(arm):
    raw = data(arm)
    rows = {}
    for ref, r in zip(refs, raw, strict=True):
        key = ref["key"]
        assert r["key"] == key and ref["pages"] == r["pages"] and "failure" not in r
        assert not r["errors"], (key, r["errors"])
        assert all(q["method"] == "GET" for q in r["requests"]), key
        assert r["indexed"] == 0 and not r["doi"] and not any(b["indexed"] for b in r["boxes"])
        assert all(q["url"]=="https://search.rcsb.org/rcsbsearch/v2/query" for q in r["requests"] if q["target"]==-1)
        assert r["saved"]==sum(v.get("saved",False) for v in r["views"])
        assert sorted(v["i"] for v in r["views"]) == list(range(len(ref["targets"])))
        seen = set()
        for v in sorted(r["views"], key=lambda z: z["i"]):
            i = v["i"]
            t = ref["targets"][i]
            rows[key, i] = dict(
                key=key,
                idx=i,
                page=t["page"],
                figure=t["figure"],
                doi=ref["doi"],
                evidence=t["evidence"],
                **classify(t, v, r, seen),
            )
    return raw, rows


def interval(group, obs, field):
    rng = random.Random(8199)
    strata = [[p["key"] for p in refs if p["key"][0] == g] for g in group]
    total = Counter(o["key"] for o in obs)
    scores = Counter()
    for o in obs:
        scores[o["key"]] += field(o)
    strata=[[k for k in keys if k in total] for keys in strata]
    draws = []
    for _ in range(10000):
        sample = [rng.choice(keys) for keys in strata for _ in keys]
        size = sum(total[k] for k in sample)
        if size:
            draws.append(100 * sum(scores[k] for k in sample) / size)
    if not draws:
        return None
    cuts = quantiles(draws, n=40, method="inclusive")
    return [round(cuts[i], 1) for i in (0, -1)]


def aggregate(group, rows, raw, kind="single"):
    p = [
        r
        for r in rows.values()
        if r["key"][0] in group
        and (r["kind"] == kind or kind == "resolved" and r["kind"] != "unclear")
    ]
    docs = [d for d in raw if d["key"][0] in group]
    hits = [r for r in p if r["result"] == "correct"]
    opened = [r for r in p if r["actual"]]
    outcomes = Counter(r["result"] for r in p)

    return dict(
        n=len(p),
        papers=len(docs),
        pages=sum(d["pages"] for d in docs),
        located=len(p) - outcomes["miss"],
        opened=len(opened),
        correct=len(hits),
        percent=round(100 * len(hits) / len(p), 1) if p else None,
        precision=round(100 * len(hits) / len(opened), 1) if opened else None,
        interval=interval(group, p, lambda r: int(r["result"] == "correct")),
        outcomes=dict(outcomes),
        actions={
            m: dict(Counter(r["result"] for r in p if r["mode"] == m))
            for m in ["open", "preview", "info", "miss"]
        },
        papersHit=len(set(r["key"] for r in hits)),
        papersAll=sum(
            all(r["result"] == "correct" for r in p if r["key"] == k)
            for k in {r["key"] for r in p}
        ),
        medianScanSec=round(median(r["scanMs"] for r in docs) / 1000, 1),
        medianOpenSec=round(median(r["ms"] for r in opened) / 1000, 1)
        if opened
        else None,
        saved=sum(r["saved"] for r in p),
        savedCorrect=sum(r["saved"] for r in hits),
        direct=sum(not r["preview"] for r in hits),
        compared=sum(r["compared"]>=2 for r in p),
        comparedCorrect=sum(r["compared"]>=2 for r in hits),
        doiHits=sum(bool(d["entries"]) for d in docs)
    )

summary = {}
joined = {}
for arm in (["confirm"] if confirm else ["before","after","release"]):
    raw, rows = evaluate(arm)
    stats = summary[arm] = {
        g: aggregate(g, rows, raw, "resolved") for g in ("X","Y","XY")
    }
    for kind in ("single","multi"):
        stats[kind]=aggregate("XY",rows,raw,kind)
    for multiple in (False,True):
        keys={r["key"] for r in refs if (len(r["entries"])>1)==multiple}
        stats["manyEntries" if multiple else "oneEntry"]=aggregate("XY",{k:v for k,v in rows.items() if k[0] in keys},[r for r in raw if r["key"] in keys],"resolved")
    for group, a in stats.items():
        print(
            arm, group, a["correct"], a["n"], a["percent"], a["outcomes"], a["interval"]
        )
    for k, row in rows.items():
        base = joined.setdefault(
            k,
            {
                name: row[name]
                for name in [
                    "key",
                    "idx",
                    "doi",
                    "page",
                    "figure",
                    "kind",
                    "expected",
                    "evidence",
                ]
            },
        )
        base.update(
            {
                arm + "_" + name: row[name]
                for name in ["actual", "result", "mode", "iou", "ms", "reason","preview","fit","compared","saved"]
            }
        )
p = [r for r in joined.values() if r["kind"] != "unclear"]
for arm in ([] if confirm else ["after"]):
    delta = lambda r: (
        int(r[arm + "_result"] == "correct") - int(r["before_result"] == "correct")
    )
    summary[arm]["vsBefore"] = dict(
        gained=sum(delta(r) == 1 for r in p),
        lost=sum(delta(r) == -1 for r in p),
        points=round(sum(map(delta, p)) * 100 / len(p), 1),
        interval=interval("XY", p, delta),
    )
    print(arm, summary[arm]["vsBefore"])
(root / "summary.json").write_text(
    json.dumps(summary, indent=2) + "\n", encoding="utf-8"
)
with (root / "views.csv").open("w", encoding="utf-8-sig", newline="") as f:
    writer = csv.DictWriter(
        f, fieldnames=next(iter(joined.values())).keys(), lineterminator="\n"
    )
    writer.writeheader()
    writer.writerows(joined.values())
