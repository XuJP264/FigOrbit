"""Exploratory repeat, clicking the reference centers instead of detected boxes."""
import csv
import json
import sys
from collections import Counter
from pathlib import Path

root = Path(__file__).parent
refs = json.loads((root / "targets.json").read_text(encoding="utf-8"))
if "--collect" in sys.argv:
    runs = [
        json.loads((Path(".work/oneclick/center") / (p["key"] + ".json")).read_text(encoding="utf-8"))
        for p in refs
    ]
    (root / "center.json").write_text(json.dumps(runs, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
runs = json.loads((root / "center.json").read_text(encoding="utf-8"))
with (root / "views.csv").open(encoding="utf-8-sig") as f:
    rows = list(csv.DictReader(f))
records = {(v["key"], int(v["idx"])): v for v in rows}
for p,run in zip(refs, runs, strict=True):
    assert run["key"] == p["key"] and run["pages"] == p["pages"]
    assert not run["errors"] and "failure" not in run
    assert [v["i"] for v in run["views"]] == [i for i,t in enumerate(p["targets"]) if t["id"]]
    for v in run["views"]:
        assert "action" in v and "point" in v and v["state"] != "failed"
        row = records[p["key"], v["i"]]
        model = v.get("id", "") if v.get("opened") else ""
        row["centerActual"] = model
        row["centerResult"] = (
            "correct" if model == row["expected"] else "wrong" if model else
            "abstain" if v["state"] == "review" else "miss" if v["state"] == "no model" else "error"
        )
        if row["centerResult"] != row["result"]:
            print(row["key"], v["i"], row["result"], row["centerResult"], model)
for g in ("XY","Z","XYZ"):
    print(g,Counter(v["centerResult"] for v in rows if v["group"] in g and v["expected"]))
with (root / "both.csv").open("w",encoding="utf-8-sig",newline="") as f:
    writer=csv.DictWriter(f,fieldnames=[*rows[0].keys()],lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)
