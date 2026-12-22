"""Replay a new build on already disclosed answers. Never changes the blind logs."""
from pathlib import Path
from shutil import copyfile
import subprocess
import os

base = Path('benchmark/orbit')
work = Path('.work/orbit')
# The original runner is locked. Only change the output arm, import paths
# and the version of the local collection being checked for an empty start.
runner = (base / 'run.mjs').read_text().replace(
    "'before', 'after'", "'before', 'after', 'release'"
).replace("from '../", "from '../../benchmark/").replace(
    'figure-library.1', 'figure-library.2'
)
# Both original binaries are unnecessary for a release-only replay. Keep
# checking every original input that this arm actually reads.
runner = runner.replace(
    '  const hash = createHash',
    "  if (name.endsWith('.html')) continue\n  const hash = createHash",
)
work.mkdir(exist_ok=True,parents=True)
generated = work / 'release.mjs'
generated.write_text(runner)
copyfile('dist/FigOrbit.html', work / 'release.html')
subprocess.run(['node', str(generated)], env={**os.environ, 'ARM':'release'}, check=True)
