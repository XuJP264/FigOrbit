"""Audit the stored estimates independently, then bootstrap matched PDB entries."""
import argparse
import colorsys
import csv
import hashlib
import io
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
BOOTSTRAPS = 20000
SEED = 271828
METHODS = ['independent', 'joint']
PDBS = '1AO6 1CLL 1CRN 1GFL 1LYZ 1MBN 1TIM 1UBQ 4HHB 4INS'.split()
TURNS = [('x', 90), ('y', 90), ('x', 135), ('y', 135)]


def check(value, expected):
    np.testing.assert_allclose(value, expected, rtol=0, atol=1e-7)


def rotation(v):
    r = np.reshape(v['r'], (3, 3))
    check(r.T @ r, np.eye(3))
    check(np.linalg.det(r), 1.)
    return r


def angle(a, b=np.eye(3)):
    # Use a separate implementation of SO(3) distance, stable near pi.
    m = a @ b.T
    return np.rad2deg(np.arctan2(np.linalg.norm(m-m.T) / np.sqrt(2), np.trace(m)-1))


def hue(hex_color):
    return colorsys.rgb_to_hsv(*(v/255 for v in bytes.fromhex(hex_color[1:])))[0]*360


def inspect(pair, record):
    views = pair['views']
    a, b = [rotation(v) for v in views]
    theta = np.deg2rad(pair['degrees'])
    c, s = np.cos(theta), np.sin(theta)
    if pair['axis'] == 'x':
        check(b @ a.T, [[1, 0, 0], [0, c, -s], [0, s, c]])
    else:
        check(b @ a.T, [[c, 0, s], [0, 1, 0], [-s, 0, c]])
    row = dict(pdb=record['pdb'], axis=pair['axis'], degrees=pair['degrees'],
               warning=int(bool(pair['warning'])))
    for i, v in enumerate(views):
        for candidate in v['candidates']:
            check(angle(rotation(candidate), rotation(v)), candidate['errorDeg'])
        row[f'preflight_{i}'] = v['preflight']['code']
        if v['candidates']:
            check(min(c['errorDeg'] for c in v['candidates']), v['bestOfThreeDeg'])
        row[f'best_of_three_deg_{i}'] = v['bestOfThreeDeg']

    for name in METHODS:
        result = pair[name]
        predicted = []
        for i, (v, index) in enumerate(zip(views, result['indices'], strict=True)):
            if index is not None:
                p = rotation(v['candidates'][index])
                check(angle(p, rotation(v)), result['absoluteDeg'][i])
                predicted.append(p)
            row[f'{name}_index_{i}'] = index
            row[f'{name}_absolute_deg_{i}'] = result['absoluteDeg'][i]
        if len(predicted) == 2:
            u, v = predicted
            check(angle(v, u), result['angleDeg'])
            check(abs(angle(v, u) - pair['degrees']), result['residualDeg'])
            check(angle(v @ u.T, b @ a.T), result['relativeSO3Deg'])
        row[name+'_residual_deg'] = result['residualDeg']
        row[name+'_relative_so3_deg'] = result['relativeSO3Deg']
        colors = result['colors']
        assert sorted(g['chain'] for g in colors) == sorted(record['colors'])
        for group in colors:
            if group.get('reliable'):
                d = abs(hue(group['color']) - hue(record['colors'][group['chain']]))
                check(min(d, 360-d), group['hueDeg'])
            else:
                assert group['hueDeg'] is None
        row[name+'_hues_correct'] = sum(g['hueDeg'] is not None and g['hueDeg'] <= 15 for g in colors)
        row[name+'_hues_reported'] = sum(g['hueDeg'] is not None for g in colors)
    row['chains'] = len(record['colors'])
    return row


def audit(data):
    records = data['records']
    assert [r['pdb'] for r in records] == PDBS
    assert max(data['calibration']['errorPx']) < 1
    for record in records:
        assert [(p['axis'], p['degrees']) for p in record['pairs']] == TURNS
    for rel, digest in data['hashes'].items():
        if hashlib.sha256((HERE/rel).read_bytes()).hexdigest() != digest:
            raise RuntimeError(f'Source changed since reference run: {rel}')
    rows = [inspect(p, r) for r in records for p in r['pairs']]
    out = io.StringIO()
    csv_out = csv.DictWriter(out, fieldnames=rows[0], lineterminator='\n')
    csv_out.writeheader()
    csv_out.writerows(rows)
    return out.getvalue()


def measurements(records, name):
    def collect(record, key):
        return [p[name][key] for p in record['pairs']]

    def array(key):
        return np.array([collect(r, key) for r in records], dtype=float)
    absolute = array('absoluteDeg')
    return dict(absolute=absolute.reshape(len(records), -1),
                both=np.max(absolute, axis=2), relativeSO3=array('relativeSO3Deg'),
                residual=array('residualDeg'))


def paired_bootstrap(data):
    records = data['records']
    rng = np.random.Generator(np.random.PCG64(SEED))
    samples = rng.integers(0, len(records), (BOOTSTRAPS, len(records)))
    estimates = [measurements(records, name) for name in METHODS]

    def interval(value, replicates):
        lo, hi = np.percentile(replicates, [2.5, 97.5], method='linear')
        return dict(estimate=float(value), low=float(lo), high=float(hi))

    def contrasts(values, replicates):
        a, b = values
        u, v = replicates
        return dict(independent=interval(a, u), joint=interval(b, v), delta=interval(b-a, v-u))

    out = dict(replicates=BOOTSTRAPS, seed=SEED, cluster='PDB', intervals={})
    for key in estimates[0]:
        x = np.stack([m[key] for m in estimates])
        # Draw the same entry indices for both methods and include all its observations.
        valid = x <= 15
        success = 100 * valid.mean(axis=(1, 2))
        success_samples = 100 * valid[:, samples, :].mean(axis=(2, 3))
        rates = contrasts(success, success_samples)
        rates['rescued'] = int((valid[1] & ~valid[0]).sum())
        rates['lost'] = int((valid[0] & ~valid[1]).sum())
        out['intervals'][key+'Percent'] = rates
        for i, name in enumerate(METHODS):
            report = data['summary'][name]
            if key == 'both':
                check(valid[i].sum(), report['bothWithin15'])
            else:
                check(valid[i].sum(), report[key]['within15'])
                check(np.nanmedian(x[i]), report[key]['medianDeg'])
        if key != 'both':
            medians = np.nanmedian(x, axis=(1, 2))
            resamples = np.nanmedian(x[:, samples, :], axis=(2, 3))
            out['intervals'][key+'MedianDeg'] = contrasts(medians, resamples)
    out['byPDB'] = {
        r['pdb']: {name: {key: int((m[key][i] <= 15).sum()) for key in m}
                   for name, m in zip(METHODS, estimates)}
        for i, r in enumerate(records)}
    return json.dumps(out, indent=2) + '\n'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--write', action='store_true', help='regenerate pairs.csv and bootstrap.json')
    args = parser.parse_args()
    data = json.loads((HERE/'results.json').read_bytes())
    for filename, content in [('pairs.csv', audit(data)), ('bootstrap.json', paired_bootstrap(data))]:
        path = HERE/filename
        if args.write:
            path.write_bytes(content.encode('utf-8'))
        elif path.read_text() != content:
            raise RuntimeError(f'Mismatch in {path}')
    print('Checked 10 entries, 40 pairs, 80 views, source hashes and paired bootstrap.')


if __name__ == '__main__':
    main()
