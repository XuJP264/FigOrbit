"""Build a static, bilingual report. Only aggregate statistics and per-view metadata."""

import csv
import json
from pathlib import Path

root = Path(__file__).parent
out = Path("dist/atlas")
out.mkdir(exist_ok=True, parents=True)
data = json.loads((root / "summary.json").read_text())
with (root / "views.csv").open(encoding="utf-8-sig") as file:
    data["rows"] = [
        {
            k: v
            for k, v in row.items()
            if k in ("figure", "page", "doi", "key", "kind", "expected")
            or k.endswith(("_result", "_actual"))
        }
        for row in csv.DictReader(file)
    ]
template = (root / "report.html").read_text(encoding="utf-8")
payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace(
    "<", r"\u003c"
)
(out / "index.html").write_text(
    template.replace("<!--data-->", payload), encoding="utf-8"
)
