"""Offline-first Python interface for the FigOrbit source checkout."""

from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import subprocess
from typing import Any, Mapping, Sequence

__version__ = "1.0.0"
__all__ = ["FigOrbitError", "match", "match_many"]

_DRIVER = Path(__file__).resolve().parents[2] / "scripts" / "cli.mjs"
PathLike = str | os.PathLike[str]
Panel = PathLike | Mapping[str, Any]


class FigOrbitError(Exception):
    """The local FigOrbit engine failed, or rejected the requested input."""


def match_many(
    jobs: Sequence[Mapping[str, Any]],
    *,
    fetch: bool = False,
    allow_schematic: bool = False,
    scene: bool = False,
    timeout: float = 600,
) -> list[dict[str, Any]]:
    """Process 1–100 jobs sequentially, returning ordered success/error records.

    Each job uses the same fields as match() except that network access,
    quality overrides, export and the overall timeout are batch-wide options.
    Paths are relative to the caller's current directory.
    """
    if not isinstance(jobs, (list, tuple)) or not 1 <= len(jobs) <= 100:
        raise FigOrbitError("Expected an array of 1–100 jobs.")
    if not _DRIVER.is_file():
        raise FigOrbitError("Use the source checkout with PYTHONPATH=python or pip install -e ./python.")
    node = shutil.which("node")
    if node is None:
        raise FigOrbitError("Install Node.js 22.14+ and run npm ci at the repository root.")
    args = [node, str(_DRIVER)]
    for name, enabled in (("--fetch", fetch), ("--allow-schematic", allow_schematic), ("--scene", scene)):
        if not isinstance(enabled, bool):
            raise FigOrbitError(f"{name} must be a boolean.")
        if enabled:
            args.append(name)
    try:
        payload = json.dumps(jobs, default=os.fspath, allow_nan=False, ensure_ascii=False).encode()
    except (TypeError, ValueError) as exc:
        raise FigOrbitError(f"Invalid jobs JSON: {exc}") from exc
    if len(payload) > 1024 * 1024:
        raise FigOrbitError("Jobs JSON exceeds 1 MiB.")
    try:
        proc = subprocess.run(args, input=payload, capture_output=True, timeout=timeout, check=False)
    except subprocess.TimeoutExpired as exc:
        raise FigOrbitError(f"FigOrbit exceeded the {timeout} second timeout.") from exc
    except OSError as exc:
        raise FigOrbitError(f"Could not run Node.js: {exc}") from exc
    if proc.returncode:
        message = proc.stderr.decode("utf-8", errors="replace").strip()
        if "ERR_MODULE_NOT_FOUND" in message or "Cannot find module" in message:
            raise FigOrbitError("Run npm ci at the repository root, including dev dependencies.")
        raise FigOrbitError(message[-1200:] or f"Node exited with status {proc.returncode}.")
    try:
        records = json.loads(proc.stdout)
    except ValueError as exc:
        raise FigOrbitError("FigOrbit returned invalid JSON.") from exc
    if not isinstance(records, list) or len(records) != len(jobs):
        raise FigOrbitError("FigOrbit returned an incomplete batch.")
    return records


def match(
    panels: Panel | Sequence[Panel],
    *,
    pdb: str | None = None,
    cif: PathLike | None = None,
    angles: Sequence[float] = (),
    style: str = "cartoon",
    fetch: bool = False,
    allow_schematic: bool = False,
    scene: bool = False,
    timeout: float = 120,
) -> dict[str, Any]:
    """Fit one to three images to one PDB entry or local mmCIF file.

    A panel is a path, or a mapping with path and optional rect (left, top,
    width, height) and style. Supply one relative angle in degrees per edge.
    With scene=True the returned dictionary includes the first view as MVSJ.
    Raises FigOrbitError on invalid input or a failed fit.
    """
    if isinstance(panels, (str, os.PathLike, Mapping)):
        panels = [panels]
    job = {"panels": panels, "angles": angles, "style": style}
    if pdb is not None:
        job["pdb"] = pdb
    if cif is not None:
        job["cif"] = cif
    record = match_many(
        [job], fetch=fetch, allow_schematic=allow_schematic, scene=scene, timeout=timeout
    )[0]
    if not record["ok"]:
        raise FigOrbitError(record["error"])
    return record["result"]
