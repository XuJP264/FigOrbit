"""Generate held-out camera pairs using PyMOL, without calling the matcher."""
import argparse
from concurrent.futures import ProcessPoolExecutor
import gzip
import hashlib
import importlib.metadata
import json
from multiprocessing import get_context
from pathlib import Path
import platform
import shutil
from urllib.request import urlopen

import gemmi
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
WORK = HERE.parents[1] / '.work' / 'cameras'
FIXTURES = HERE / 'fixtures'
CIF = WORK / 'cif'
IMAGES = WORK / 'images'
PDBS = '1AO6 1CLL 1CRN 1GFL 1LYZ 1MBN 1TIM 1UBQ 4HHB 4INS'.split()
TURNS = [('x', 90), ('y', 90), ('x', 135), ('y', 135)]
WIDTH = 384
SEED = 314159
PALETTE = ['#117FB8', '#E76720', '#799F23', '#B74199']


def quaternion(q):
    w, x, y, z = q / np.linalg.norm(q)
    return np.array([
        [1-2*y*y-2*z*z, 2*x*y-2*z*w, 2*x*z+2*y*w],
        [2*x*y+2*z*w, 1-2*x*x-2*z*z, 2*y*z-2*x*w],
        [2*x*z-2*y*w, 2*y*z+2*x*w, 1-2*x*x-2*y*y],
    ])


def turn(axis, degrees):
    a = np.deg2rad(degrees / 2)
    v = np.eye(3)['xy'.index(axis)] * np.sin(a)
    return quaternion(np.r_[np.cos(a), v])


def setup():
    from pymol import cmd
    cmd.reinitialize()
    cmd.viewport(WIDTH, WIDTH)
    cmd.bg_color('white')
    for k, v in dict(max_threads=1, antialias=1, ray_shadows=0, depth_cue=0,
                     ray_trace_fog=0, orthoscopic=1, opaque_background=1,
                     ray_opaque_background=1, field_of_view=20).items():
        cmd.set(k, v)
    return cmd


def capture(cmd, filename, r, center, extent, depth):
    # Column-major object-to-camera rotation. Positive final field is orthographic.
    d = extent / np.tan(np.deg2rad(10))
    if d <= depth:
        raise ValueError("near clipping plane would exclude part of the model")
    cmd.set_view((*r.T.flat, 0., 0., -d, *center, d-depth, d+depth, 20.))
    if not cmd.get_setting_boolean('orthoscopic'):
        raise RuntimeError('perspective camera')
    cmd.png(str(filename), width=WIDTH, height=WIDTH, ray=1, quiet=1)
    return np.asarray(Image.open(filename).convert('RGB'))


def calibration():
    """Check both screen axes and depth ordering against known 3D markers."""
    cmd = setup()
    points = np.array([[-2, 1, 0], [1, 2, 2], [0, -2, -2]], dtype=float)
    r = quaternion(np.array([4.1, -.2, 2., 1.]))
    extent = 5.
    # Black sphere behind marker 0, hiding it if the depth order is reversed.
    for color, pos in zip(['red', 'green', 'blue', 'black'], [*points, points[0]-r[2]*2]):
        cmd.pseudoatom('markers', pos=pos.tolist(), color=color, vdw=.20)
    cmd.show_as('spheres', 'markers')
    rgb = capture(cmd, WORK / 'markers.png', r, np.zeros(3), extent, 10.)
    expected = (points @ r.T)[:, :2] * [1, -1] * WIDTH / (2*extent) + (WIDTH-1)/2
    observed = []
    for i in range(3):
        mask = rgb[:, :, i].astype(int) - np.delete(rgb, i, axis=2).max(axis=2) > 50
        if mask.sum() < 100:
            raise RuntimeError('occluded calibration marker')
        y, x = np.nonzero(mask)
        observed.append([x.mean(), y.mean()])
    errors = np.linalg.norm(observed-expected, axis=1)
    if errors.max() >= 1:
        raise RuntimeError(f'Marker calibration failed: {observed} vs {expected}')
    return dict(expected=expected.tolist(), measured=observed, errorPx=errors.tolist())


def load_cartoon(cmd, path):
    cmd.load(str(path), 'model0', zoom=0)
    cmd.frame(1)
    cmd.hide('everything')
    cmd.show('cartoon', 'polymer.protein')
    chains = sorted(cmd.get_chains('polymer.protein'))
    colors = dict(zip(chains, PALETTE))
    if len(colors) != len(chains):
        raise RuntimeError('unexpected chain count')
    for chain, color in colors.items():
        cmd.color('0x' + color[1:], 'chain ' + chain)
    ca = cmd.get_coords('polymer.protein and name CA', state=1)
    return ca, colors


def frame(cmd, ca, r, path):
    coords = ca @ r.T
    half = np.ptp(coords, axis=0) / 2
    center = r.T @ (coords.min(axis=0) + half)
    extent = 1.10 * max(half[:2]) + 3
    rgb = capture(cmd, path, r, center, extent, half[2]+8)
    border = np.concatenate([rgb[[0, -1]].reshape(-1, 3), rgb[:, [0, -1]].reshape(-1, 3)])
    return center, extent, rgb, border


def predictions():
    # Post hoc illustrations of orientation only. Hold colors at the known
    # settings so apparent agreement cannot result from changing chain colors.
    chosen = ['1AO6_x90', '1AO6_x135', '1GFL_y90']
    target = FIXTURES / 'predictions'
    target.mkdir(exist_ok=True, parents=True)
    records = json.loads((HERE / 'results.json').read_text())['records']
    outputs = []
    for record in records:
        pairs = [p for p in record['pairs'] if p['id'] in chosen]
        if not pairs:
            continue
        cmd = setup()
        path = FIXTURES / 'cif' / (record['pdb'] + '.cif.gz')
        if hashlib.sha256(gzip.decompress(path.read_bytes())).hexdigest() != record['cifSha256']:
            raise RuntimeError('Coordinate hash mismatch')
        ca, colors = load_cartoon(cmd, path)
        if colors != record['colors']:
            raise RuntimeError('Palette mismatch')
        for pair in pairs:
            for i, view in enumerate(pair['views']):
                for method in ['independent', 'joint']:
                    index = pair[method]['indices'][i]
                    pose = view['candidates'][index]
                    r = np.array(pose['r']).reshape(3, 3)
                    name = f"{pair['id']}_{i}_{method}.png"
                    center, extent, rgb, border = frame(cmd, ca, r, target / name)
                    if border.min() < 245:
                        raise RuntimeError(f'{name} touches the edge')
                    outputs.append(dict(filename=name, reference=view['filename'], method=method,
                                        index=index, errorDeg=pose['errorDeg'], center=center.tolist(),
                                        halfWidth=extent, rgbSha256=hashlib.sha256(rgb.tobytes()).hexdigest()))
    (target / 'index.json').write_text(json.dumps(outputs, indent=2) + '\n')
    print('Rendered', len(outputs), 'candidate orientations.')


def render(job):
    pdb, pairs = job
    cmd = setup()
    path = CIF / f'{pdb}.cif.gz'
    url = 'https://files.rcsb.org/download/' + path.name
    if not path.exists() and (FIXTURES / 'cif' / path.name).exists():
        shutil.copyfile(FIXTURES / 'cif' / path.name, path)
    if not path.exists():
        with urlopen(url, timeout=90) as response:
            data = response.read()
        gzip.decompress(data)
        path.write_bytes(data)
    block = gemmi.cif.read(str(path)).sole_block()
    primary = next(iter(block.find_values('_citation.pdbx_database_id_DOI')), '?')
    record = dict(pdb=pdb, url=url, dataDoi=f'10.2210/pdb{pdb}/pdb',
                  title=gemmi.cif.as_string(block.find_value('_struct.title')),
                  articleDoi=gemmi.cif.as_string(primary) or None,
                  cifSha256=hashlib.sha256(gzip.decompress(path.read_bytes())).hexdigest())
    ca, colors = load_cartoon(cmd, path)
    record.update(colors=colors, pairs=[], renderedCA=len(ca))
    for axis, deg, start in pairs:
        key = f'{pdb}_{axis}{deg}'
        views = []
        for i, r in enumerate([start, turn(axis, deg) @ start]):
            filename = f'{key}_{i}.png'
            center, extent, rgb, border = frame(cmd, ca, r, IMAGES / filename)
            views.append(dict(filename=filename, r=r.ravel().tolist(), center=center.tolist(),
                              halfWidth=extent, rgbSha256=hashlib.sha256(rgb.tobytes()).hexdigest(),
                              touchesEdge=bool(border.min() < 245)))
        record['pairs'].append(dict(id=key, axis=axis, degrees=deg, views=views))
    print('rendered', pdb, flush=True)
    return record


def sheet(records):
    size, left, top = 125, 74, 32
    out = Image.new('RGB', (left + size*8, top + size*len(records)), '#ffffff')
    draw = ImageDraw.Draw(out)
    font = ImageFont.load_default(size=16)
    for col, (axis, deg) in enumerate(TURNS):
        draw.text((left+size*(col*2+1), 15), f'{axis.upper()}  +{deg}°',
                  '#213747', font=font, anchor='mm')
    for row, record in enumerate(records):
        y = top + row*size
        draw.text((left/2, y+size/2), record['pdb'], '#213747', font=font, anchor='mm')
        for i, pair in enumerate(record['pairs']):
            for j, v in enumerate(pair['views']):
                tile = Image.open(IMAGES / v['filename']).convert('RGB')
                out.paste(tile.resize((size, size), Image.Resampling.LANCZOS),
                          (left+size*(i*2+j), y))
        draw.line((0, y, out.width, y), '#d2dbe1')
    for x in range(left, out.width, 2*size):
        draw.line((x, 0, x, out.height), '#d2dbe1')
    out.save(WORK / 'previews.jpg', quality=92, subsampling=0)


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--jobs', type=int, default=4)
    p.add_argument('--calibrate-only', action='store_true')
    p.add_argument('--predictions', action='store_true', help='render post hoc examples from results.json')
    args = p.parse_args()
    for directory in [CIF, IMAGES]:
        directory.mkdir(exist_ok=True, parents=True)
    check = calibration()
    print('marker errors (px)', check['errorPx'], flush=True)
    if args.calibrate_only:
        return
    if args.predictions:
        predictions()
        return
    rng = np.random.Generator(np.random.PCG64(SEED))
    jobs = [(pdb, [(axis, deg, quaternion(rng.normal(size=4))) for axis, deg in TURNS])
            for pdb in PDBS]
    with ProcessPoolExecutor(max_workers=args.jobs, mp_context=get_context('spawn')) as pool:
        records = list(pool.map(render, jobs))
    versions = {k: importlib.metadata.version(k) for k in ['pymol-open-source', 'numpy', 'gemmi', 'pillow']}
    manifest = dict(seed=SEED, width=WIDTH, versions=dict(python=platform.python_version(), **versions),
                    calibration=check, records=records)
    (WORK / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
    sheet(records)


if __name__ == '__main__':
    main()
