"""Apply reviewed PMC illustration boundaries, preserving PDF coordinates."""

from hashlib import sha256
import json
from pathlib import Path

from PIL import Image

registry = Path(__file__).resolve().parent
base = registry.parent
atlas = base / "benchmark/atlas"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


# Each rectangle is tied to one specific image version and one source view.
# Coordinates refer to the review thumbnail dimensions declared here.
reviews = {
    "XN02-1": ((448, 262), {0: (11, 96, 103, 262), 1: (121, 4, 265, 261)}),
    "YN21-3": ((274, 356), {3: (90, 10, 171, 118)}),
    "YN25-1": (
        (415, 356),
        {
            0: (184, 29, 280, 168),
            1: (316, 54, 406, 149),
            2: (96, 238, 149, 341),
            3: (166, 206, 200, 347),
        },
    ),
    "ZN32-1": ((448, 112), {0: (302, 5, 445, 110)}),
}
sigs = read(registry / "signatures.json")
papers = {x["key"]: x for x in read(atlas / "targets.json")}
for item in read(atlas / "illustrations.json"):
    key = item["key"]
    if key not in reviews:
        continue
    image = base / ".work/atlas/article" / (key + ".jpg")
    assert sha256(image.read_bytes()).hexdigest() == item["sha256"]
    paper = papers[key.split("-")[0]]
    with Image.open(image) as source:
        w, h = source.size
        thumb = source.convert("L").resize((9, 8), Image.Resampling.BOX)
    bits = "".join(
        "1" if thumb.getpixel((x, y)) > thumb.getpixel((x + 1, y)) + 3 else "0"
        for y in range(8)
        for x in range(8)
    )
    assert bits.count("1") >= 6
    (width, height), rects = reviews[key]
    for i, (left, top, right, bottom) in rects.items():
        assert 0 <= left < right <= width and 0 <= top < bottom <= height
        assert paper["targets"][i]["figure"].startswith(item["fig"])
        sigs[paper["sha256"] + "-" + str(i)] = [
            round(w / h, 4),
            format(int(bits, 2), "016x"),
            *[
                round(n, 6)
                for n in (
                    left / width,
                    top / height,
                    (right - left) / width,
                    (bottom - top) / height,
                )
            ],
        ]
(registry / "signatures.json").write_text(
    json.dumps(sigs, separators=(",", ":")) + "\n", encoding="utf-8"
)
