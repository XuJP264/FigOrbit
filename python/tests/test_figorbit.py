"""Offline end-to-end tests. Run from the source checkout after npm ci."""

import json
import math
import os
from pathlib import Path
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from figorbit import FigOrbitError, match, match_many

ROOT = Path(__file__).resolve().parents[2]


def cli(*args):
    return subprocess.run(
        [sys.executable, "-m", "figorbit", *args],
        env={**os.environ, "PYTHONPATH": str(ROOT / "python")},
        cwd=ROOT,
        capture_output=True,
        encoding="utf-8",
        timeout=60,
    )


class FigOrbitTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = TemporaryDirectory()
        cls.addClassCleanup(cls.folder.cleanup)
        cls.tmp = Path(cls.folder.name)
        cls.input = cls.tmp / "view A.png"
        cls.blank = cls.tmp / "empty.png"
        # Use the installed canvas decoder to cut a real, independently stored panel.
        script = """
          import {createCanvas,loadImage} from '@napi-rs/canvas'
          import {writeFileSync,readFileSync} from 'node:fs'
          const figure = await loadImage('benchmark/sets/b/6g1k.jpg')
          const {views} = JSON.parse(readFileSync('benchmark/sets/b/6g1k.json'))
          const [x,y,w,h] = views[3].rect
          const c = createCanvas(w,h)
          writeFileSync(process.argv[2],c.toBuffer('image/png'))
          c.getContext('2d').drawImage(figure,x,y,w,h,0,0,w,h)
          writeFileSync(process.argv[1],c.toBuffer('image/png'))
        """
        subprocess.run(
            ["node", "--input-type=module", "-e", script, cls.input, cls.blank],
            cwd=ROOT, check=True, timeout=30,
        )

    def test_example_three_views(self):
        example = ROOT / "python" / "example.json"
        result = cli("batch", example)
        self.assertEqual(result.returncode, 0, result.stderr)
        data = json.loads(result.stdout)[0]["result"]
        self.assertEqual(data["pdb"], "6G1K")
        self.assertEqual([p["id"] for p in data["views"]], list("ABC"))
        self.assertEqual([a["target"] for a in data["angles"]], [90, 180])
        for angle in data["angles"]:
            self.assertAlmostEqual(abs(angle["value"] - angle["target"]), angle["error"])
            self.assertLess(angle["error"], 10)
        self.assertTrue(any(g["estimate"]["reliable"] for g in data["groups"]))
        self.assertNotIn("6g1k.jpg", result.stdout)

    def test_local_gzip_and_batch_isolation(self):
        source = ROOT / "data" / "6g1k.cif.gz"
        records = match_many([
            {"panels": [self.input], "cif": source},
            {"panels": [self.blank], "pdb": "6g1k"},
            {"panels": [self.input], "pdb": "6g1k"},
        ])
        self.assertEqual([r["ok"] for r in records], [True, False, True], records)
        self.assertIn("[empty]", records[1]["error"])
        local, public = records[0]["result"], records[2]["result"]
        self.assertEqual(local["pdb"], "LOCAL")
        self.assertEqual(local["views"], public["views"])
        self.assertNotIn(str(source), json.dumps(records))

    def test_two_view_cas13_domains_and_scene(self):
        panels = [
            {"path": ROOT / "data" / "fig1.png", "rect": rect, "style": "cylinder"}
            for rect in ([0, 358, 529, 477], [600, 381, 425, 449])
        ]
        result = match(panels, pdb="6IV9", angles=[90], scene=True)
        self.assertIn("NTD", [g["name"] for g in result["groups"]])
        self.assertTrue(all(g["shown"] == g["estimate"]["color"] for g in result["groups"]))
        self.assertEqual(len(result["views"]), 2)
        self.check_camera(result, result["scene"])

    def check_camera(self, result, scene):
        view = result["views"][0]
        r = view["candidates"][view["selected"]]["r"]
        nodes = {n["kind"]: n["params"] for n in scene["root"]["children"]}
        self.assertEqual(nodes["download"]["url"], f"https://files.rcsb.org/download/{result['pdb']}.cif")
        camera = nodes["camera"]
        self.assertEqual(camera["target"], view["center"])
        d = math.dist(camera["position"], camera["target"])
        for i in range(3):
            self.assertAlmostEqual(camera["up"][i], r[3+i], places=5)
            self.assertAlmostEqual((camera["position"][i] - camera["target"][i]) / d, r[6+i], places=5)

    def test_unavailable_or_invalid_input(self):
        bomb = self.tmp / "oversized.png"
        bomb.write_bytes(b"\x89PNG\r\n\x1a\n" + b"\0" * 8 + struct.pack(">II", 6000, 6000))
        base = {"pdb": "6G1K", "panels": [self.input]}
        cases = [
            ({"pdb": "9ZZZ"}, "offline"),
            ({"pdb": "file://bad"}, "identifier"),
            ({"panels": []}, "panels"),
            ({"panels": [self.input] * 4}, "panels"),
            ({"panels": [self.input] * 2, "angles": [181]}, "angle"),
            ({"panels": [self.input] * 2, "angles": [90]}, "[duplicate]"),
            ({"panels": [{"path": self.input, "rect": [0, 0, 5000, 1]}]}, "Crop"),
            ({"panels": [bomb]}, "megapixels"),
            ({"panels": [self.blank]}, "[empty]"),
            ({"fetch": True}, "fields"),
            ({"style": "unknown"}, "style"),
        ]
        records = match_many([base | patch for patch, _ in cases], allow_schematic=True)
        for record, (_, needle) in zip(records, cases):
            self.assertFalse(record["ok"])
            self.assertIn(needle, record["error"])
        with self.assertRaisesRegex(FigOrbitError, "public PDB"):
            match(self.input, cif=ROOT / "data" / "6g1k.cif.gz", scene=True)
        with self.assertRaises(FigOrbitError):
            match_many([base] * 101)
        with self.assertRaises(FigOrbitError):
            match(self.input, pdb="6G1K", fetch="false")

    def test_cli_scene_and_overwrite_protection(self):
        analysis, scene = self.tmp / "run.json", self.tmp / "run.mvsj"
        args = ("match", self.input, "--pdb", "6g1k", "-o", analysis, "--mvsj", scene)
        result = cli(*args)
        self.assertEqual(result.returncode, 0, result.stderr)
        data = json.loads(analysis.read_text(encoding="utf-8"))
        self.assertNotIn("scene", data)
        self.check_camera(data, json.loads(scene.read_text(encoding="utf-8")))
        self.assertEqual(cli(*args).returncode, 2)

    def test_partial_batch_exit_status(self):
        spec = self.tmp / "jobs.json"
        spec.write_text(json.dumps([
            {"pdb": "6G1K", "panels": [str(self.blank)]},
            {"pdb": "6G1K", "panels": [str(self.input)]},
        ]), encoding="utf-8")
        result = cli("batch", spec)
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertEqual([r["ok"] for r in json.loads(result.stdout)], [False, True])


if __name__ == "__main__":
    unittest.main()
