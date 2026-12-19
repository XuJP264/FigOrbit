"""Command-line entry point for the FigOrbit source checkout."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

from . import FigOrbitError, __version__, match, match_many


def parser() -> argparse.ArgumentParser:
    root = argparse.ArgumentParser(prog="figorbit", description="Align existing molecular models to paper figures.")
    root.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    commands = root.add_subparsers(dest="command", required=True)
    single = commands.add_parser("match", help="Fit one to three panel images.")
    source = single.add_mutually_exclusive_group(required=True)
    source.add_argument("--pdb", help="A PDB identifier, e.g. 6G1K.")
    source.add_argument("--cif", type=Path, help="Local mmCIF file, optionally gzipped.")
    single.add_argument("panels", nargs="+", help="PNG or JPEG paths in view order.")
    single.add_argument("--angle", action="append", type=float, default=[], help="Degrees between adjacent views, repeat in order.")
    single.add_argument("--style", choices=("cartoon", "surface", "cylinder", "backbone"), default="cartoon")
    single.add_argument("--mvsj", type=Path, help="Save the first view as a MolViewSpec scene (public PDB only).")
    batch = commands.add_parser("batch", help="Process a JSON job array in order.")
    batch.add_argument("jobs", type=Path, help="JSON file. Paths inside are relative to the current directory.")
    for sub in (single, batch):
        sub.add_argument("--fetch", action="store_true", help="Allow fetching missing public PDB entries from RCSB.")
        sub.add_argument("--allow-schematic", action="store_true", help="Override a schematic warning for known 3D panels.")
        sub.add_argument("-o", "--output", type=Path, help="Write JSON to a new file. Defaults to stdout.")
    return root


def save(path: Path | None, value: object) -> None:
    text = json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + "\n"
    if path is None:
        sys.stdout.buffer.write(text.encode("utf-8"))
    else:
        with path.open("x", encoding="utf-8") as out:
            out.write(text)


def main() -> int:
    args = parser().parse_args()
    options = {"fetch": args.fetch, "allow_schematic": args.allow_schematic}
    try:
        scene = getattr(args, "mvsj", None)
        if scene and args.output and scene.resolve() == args.output.resolve():
            raise FigOrbitError("Choose different paths for the scene and analysis.")
        for path in (scene, args.output):
            if path and (path.exists() or not path.parent.is_dir()):
                raise FigOrbitError(f"Choose a new output path in an existing directory: {path}")
        if args.command == "batch":
            with args.jobs.open("rb") as stream:
                payload = stream.read(1024 * 1024 + 1)
            if len(payload) > 1024 * 1024:
                raise FigOrbitError("Jobs file exceeds 1 MiB.")
            records = match_many(json.loads(payload), **options)
            save(args.output, records)
            return 1 if any(not r["ok"] for r in records) else 0
        result = match(
            args.panels, pdb=args.pdb, cif=args.cif, angles=args.angle, style=args.style,
            scene=bool(scene), **options,
        )
        if scene:
            save(scene, result.pop("scene"))
        save(args.output, result)
        return 0
    except (FigOrbitError, OSError, ValueError) as exc:
        print(f"figorbit: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
