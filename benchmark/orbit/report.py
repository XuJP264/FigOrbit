"""Write the self-contained report from the scored CSVs. No paper uploads."""
import csv
import json
from pathlib import Path

base = Path(__file__).parent
out = Path("dist/orbit")
out.mkdir(parents=True, exist_ok=True)
data = {}
for arm in ["confirm", "before", "after", "release"]:
    src = base / "confirm" if arm == "confirm" else base
    with (src / "views.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    summary = json.loads((src / "summary.json").read_text())[arm]
    sample = json.loads((src / "sample.json").read_text())
    data[arm] = {
        "stats": summary,
        "papers": [
            {
                "title": x["title"], "doi": x["doi"], "ids": x["entries"],
                "views": [
                    [r["page"],r["figure"], r["expected"],r[arm + "_actual"],
                     r[arm + "_result"],r[arm + "_preview"]=="True", r[arm+"_saved"]=="True"]
                    for r in rows if r["key"] == x["key"]
                ]
            } for x in sample
        ]
    }
template = (base / "report.html").read_text(encoding="utf8")
(out / "index.html").write_text(
    template.replace("/*RESULTS*/ null",json.dumps(data,ensure_ascii=False).replace("<","\\u003c")),
    encoding="utf8"
)
