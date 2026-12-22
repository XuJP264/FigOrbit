"""Verify provenance and absence of prior matches using only public, frozen files."""

import json
from hashlib import sha256
from pathlib import Path

root = Path(__file__).resolve().parents[2]
base = root / "benchmark/atlas"


def read(name):
    return json.loads(
        (root / "benchmark" / (name + ".json")).read_text(encoding="utf-8")
    )


earlier = [
    record
    for manifest in [
        "reader/references",
        "vision/targets",
        "alphafold/refs",
        "alphafold/fresh",
        "alphafold/final",
        "context/refs",
        "context/confirm",
        "oneclick/targets",
        "multimodal/targets",
    ]
    for record in read(manifest)
]
targets = read("atlas/targets")
sample = read("atlas/sample")
assert len(targets) == len(sample) == 18 and len(earlier) == 251
assert [{k: v for k, v in row.items() if k != "targets"} for row in targets] == sample
for field in ["doi", "pmcid", "sha256"]:
    prior = {r.get(field, "").strip().lower() for r in earlier}
    test = {r[field].strip().lower() for r in sample}
    assert len(test) == 18 and "" not in test and prior.isdisjoint(test), field
for line in (base / "lock.sha256").read_text().splitlines():
    digest, name = line.split()
    if not name.startswith(".work/"):
        assert sha256((root / name).read_bytes()).hexdigest() == digest, name
for arm in ["cold", "ai"]:
    file = base / (arm + ".json")
    if file.exists():
        for doc in json.loads(file.read_text(encoding="utf-8")):
            assert doc["doi"] == "" and doc["indexed"] == 0
            assert not any(b["indexed"] for b in doc["boxes"])
print("18 unique articles, 251 previous records, no DOI, PMCID or file digest overlap")
