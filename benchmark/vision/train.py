"""Fit two small local models, no PDF or font files embedded in the reader.
Usage: OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python train.py tiles.bin dist/weights.json
"""

from pathlib import Path
import sys, json
import numpy as np
from sklearn.neural_network import MLPClassifier
from PIL import Image, ImageDraw, ImageFont


def fit(x, y, hidden, epochs):
    m = MLPClassifier(
        hidden_layer_sizes=hidden,
        batch_size=256,
        learning_rate_init=0.004,
        random_state=3401,
        max_iter=epochs,
        n_iter_no_change=6,
    )
    m.fit(x, y)
    print("Samples", len(y), "fit", round(m.score(x, y), 4), flush=True)
    return [
        dict(w=np.round(w.T, 5).tolist(), b=np.round(b, 5).tolist())
        for w, b in zip(m.coefs_, m.intercepts_)
    ]


def letters():
    rng = np.random.default_rng(24)
    roots = Path("/usr/share/fonts/truetype/dejavu")
    fonts = [
        ImageFont.truetype(roots / ("DejaVu" + family + style + ".ttf"), sz)
        for family in ["Sans", "Serif", "SansMono"]
        for style in ["", "-Bold"]
        for sz in [12, 15, 17, 20, 23, 26, 32, 38]
    ]
    x = []
    y = []
    alphabet = "abcdefghijklmnopqrstuvwxyz0123456789"
    for j, letter in enumerate(alphabet):
        for k in range(330):
            font = fonts[rng.integers(len(fonts))]
            z = Image.new("L", (72, 72))
            ImageDraw.Draw(z).text(
                (9, 9),
                letter.upper() if k % 2 else letter,
                font=font,
                fill=255,
                stroke_width=int(rng.random() < 0.12),
            )
            # Include skew, anti-aliasing, and raster compression variations.
            z = z.transform(
                z.size,
                Image.Transform.AFFINE,
                (1, rng.uniform(-0.16, 0.09), 0, 0, 1, 0),
                resample=Image.Resampling.BILINEAR,
            )
            a = np.array(z) > rng.uniform(68, 188)
            rows, cols = np.where(a)
            if not len(rows):
                continue
            u = Image.fromarray(
                a[rows.min() : rows.max() + 1, cols.min() : cols.max() + 1].astype(
                    "uint8"
                )
                * 255
            )
            x.append(
                [
                    *np.asarray(u.resize((10, 12), Image.Resampling.BOX)).ravel() / 255,
                    min(1.5, u.width / u.height),
                ]
            )
            y.append(j)
    return fit(np.asarray(x), y, (48,), 34)


data = np.fromfile(sys.argv[1], dtype=np.float32).reshape(-1, 41)
texture = fit(data[:, :39], data[:, 39], (20, 10), 36)
Path(sys.argv[2]).write_text(
    json.dumps({"texture": texture, "glyph": letters()}, separators=(",", ":")) + "\n"
)
