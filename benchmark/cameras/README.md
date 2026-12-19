# Known-camera PyMOL benchmark

**How often do two apparently consistent views face the right way?** The joint method recovered the full relative rotation within 15° for 38 of 40 pairs, up from 32. Both methods recovered 69 of 80 absolute orientations. Joint ranking corrected eight individual errors and introduced eight others. All inputs, failures and warnings are retained.

[Pair-level results](pairs.csv) · [Camera matrices, candidates and colors](results.json) · [Bootstrap intervals and per-entry counts](bootstrap.json) · [Input manifest](fixtures/manifest.json)

![Ten rows of protein cartoons. Each row shows four pairs of views with 90° and 135° turns around the screen x and y axes.](previews.jpg)

## Design

Before scoring, we fixed ten structures outside the article and development sets, the order below, four turns per entry, the pseudorandom seed and the absolute-orientation success threshold (≤15°). No settings were fitted to these images. This is an internal test with a separate graphics engine. The ten structures form a convenience sample. Every image shows a complete protein cartoon on white with saturated chain colors and no labels. This test isolates orientation ranking and color assignment under a known structure ID. It does not evaluate article retrieval, panel extraction, domain discovery, unknown assemblies or heterogeneous journal graphics.

Each table cell gives successes under independent → joint selection. The first column links to the structure DOI. The [archived coordinates](fixtures/cif/) came from RCSB PDB. Original URLs, uncompressed SHA-256 digests and article DOIs where supplied by the entry are in the manifest. See the [RCSB data usage policy](https://www.rcsb.org/pages/usage-policy).

| PDB | Absolute /8 | Both cameras /4 | Relative rotation /4 | Angle residual /4 |
| --- | ---: | ---: | ---: | ---: |
| [1AO6](https://doi.org/10.2210/pdb1AO6/pdb) | 7 → 5 | 3 → 2 | 3 → 3 | 4 → 4 |
| [1CLL](https://doi.org/10.2210/pdb1CLL/pdb) | 8 → 8 | 4 → 4 | 4 → 4 | 4 → 4 |
| [1CRN](https://doi.org/10.2210/pdb1CRN/pdb) | 7 → 7 | 3 → 3 | 4 → 4 | 4 → 4 |
| [1GFL](https://doi.org/10.2210/pdb1GFL/pdb) | 4 → 4 | 1 → 2 | 2 → 4 | 2 → 4 |
| [1LYZ](https://doi.org/10.2210/pdb1LYZ/pdb) | 8 → 8 | 4 → 4 | 4 → 4 | 4 → 4 |
| [1MBN](https://doi.org/10.2210/pdb1MBN/pdb) | 8 → 8 | 4 → 4 | 4 → 4 | 4 → 4 |
| [1TIM](https://doi.org/10.2210/pdb1TIM/pdb) | 8 → 8 | 4 → 4 | 4 → 4 | 4 → 4 |
| [1UBQ](https://doi.org/10.2210/pdb1UBQ/pdb) | 6 → 8 | 2 → 4 | 2 → 4 | 3 → 4 |
| [4HHB](https://doi.org/10.2210/pdb4HHB/pdb) | 7 → 8 | 3 → 4 | 3 → 4 | 3 → 4 |
| [4INS](https://doi.org/10.2210/pdb4INS/pdb) | 6 → 5 | 2 → 2 | 2 → 3 | 3 → 4 |

## Rendering and calibration

[render.py](render.py) uses the deposited asymmetric unit, model 1, PyMOL's polymer.protein cartoon representation and default cartoon geometry. Sorted chains receive #117FB8, #E76720, #799F23 and #B74199 in that order. The images are 384 × 384 px, orthographic, ray traced with antialiasing set to 1, shadows off, fog off and an opaque white background. Per view, the frame is centered on the rotated Cα bounding box. Its half-width in Å is 1.10 times the larger projected half-span plus 3 Å. No image touched the frame boundary.

For each entry, we used the ordered turns (+x, 90°), (+y, 90°), (+x, 135°), (+y, 135°). Each pair starts independently. NumPy PCG64 with seed 314159 draws four standard normal variates per pair, normalized as a unit quaternion in w,x,y,z order to sample a uniform initial rotation A. The second rotation is B = Q A with Q a positive right-handed turn in camera coordinates. Random draws occur before parallel rendering. Rotations in the JSON are row-major matrices mapping coordinates to right, up and toward the viewer. PyMOL receives them in column-major order.

A [calibration image](fixtures/markers.png) tests a nontrivial rotation, two screen axes, pixel scale and occlusion. Three projected markers agreed with their analytical coordinates to within 0.218 px. A black sphere placed directly behind the red one would obscure it if the depth direction were reversed. The script stops if a marker disappears or its error reaches 1 px.

## Scoring

[score.mjs](score.mjs) loads each archived mmCIF with the application's NGL loader. The same frozen single-view registration algorithm processes every image with backbone points, an empty hue list and cartoon mode. There is no camera, chain palette, axis or filename input to registration. The baseline picks each view's first candidate. Joint ranking takes the same candidate lists and only the known angle magnitude as a constraint. Each method pools its two selected projections to infer chain colors. Preflight runs separately and removes no examples.

For rotations U and V, distance d(U,V) is the angle of V Uᵀ in degrees, obtained from the clipped half-trace expression (trace(V Uᵀ) − 1)/2 using arccos. Let A′ and B′ be the two estimated rotations. The absolute errors are d(A,A′) and d(B,B′), with strict chain identity and no symmetry adjustment. The full relative error is d(B Aᵀ,B′ A′ᵀ). The scalar residual is |d(A′,B′) − θ| for the supplied angle θ. This last measure rewards agreement with an input to joint ranking. It cannot establish axis or absolute orientation. A pair passes the “both” criterion only when each absolute error is ≤15°. All angle and hue success counts use this same threshold. Missing values count as misses and are excluded from medians.

| Outcome | Independent | Joint | Difference in percentage points, 95% bootstrap interval |
| --- | ---: | ---: | ---: |
| Absolute orientation | 69/80 | 69/80 | 0.0 [−7.5, 7.5] |
| Both orientations | 30/40 | 33/40 | +7.5 [−2.6, 20.0] |
| Full relative rotation | 32/40 | 38/40 | +15.0 [2.5, 27.5] |
| Angle magnitude | 35/40 | 40/40 | +12.5 [2.5, 22.5] |

Median absolute error changed from 3.62° to 3.55°, median relative error from 5.96° to 4.44° and median magnitude residual from 2.99° to 1.65°. Selecting the closest of up to three candidates using ground truth would reach 78/80. This is an oracle bound. Joint ranking changed 12 pairs and issued 21 warnings. The separate preflight check passed 40 views, flagged 40 for limited shading and rejected none.

Intervals are exploratory. [analyze.py](analyze.py) resamples ten PDB entries with replacement 20,000 times using NumPy PCG64 seed 271828, retaining each entry's four pairs together and using identical draws for both methods. It reports the 2.5th and 97.5th percentiles with linear interpolation of the joint minus independent differences. The small sample limits precision and scope.

The color outcome is circular HSV hue distance from the prescribed chain color, scored once per chain per pair. Only reliable calls count as predictions. Independent selection returned 66/76 calls with 63 correct, joint selection 74/76 with 64 correct. For the 56 chain observations from multichain entries, 43/46 and 44/54 reported colors were correct respectively. The remaining observations were abstentions. Shared chain palettes and single-chain examples make hue recovery easier. This measure ignores brightness and saturation.

## Failure cases and illustrations

In 1AO6_x90 the joint algorithm assigns near-180° errors to both views while the relative rotation error is about 1.3°. In 1AO6_x135 it selects a pair with a 0.8° scalar residual and a 179.4° full relative error. In 1GFL_y90 it corrects both views. These cases were selected after scoring to illustrate mechanisms. The [prediction images](fixtures/predictions/index.json) rerender the selected orientations with the reference chain colors, lighting and framing rule. They isolate orientation, so they do not show the predicted colors or the fitted scale and translation.

## Reproduction

Run the following commands from the repository root on Linux. The reference run used Python 3.13.7, Node 24.19.0, NGL 2.5.0, pngjs 6.0.0 and [open-source PyMOL](https://github.com/schrodinger/pymol-open-source) 3.2.0a0.post5859. Exact packages appear in [requirements.txt](requirements.txt) and the root lockfile. All coordinate and image fixtures are included.

```sh
npm ci
node benchmark/cameras/score.mjs
uv venv --python 3.13.7 .work/cameras/env
uv pip install --python .work/cameras/env/bin/python -r benchmark/cameras/requirements.txt
source .work/cameras/env/bin/activate
export OPENBLAS_NUM_THREADS=1
python benchmark/cameras/analyze.py
```

The Node command regenerates results.json from the archived images and coordinates. With the archived results, the final audit alone needs only Python and NumPy. It verifies source hashes, proper rotations, known axes, angles using a separate atan2 implementation, color errors, pair rows and bootstrap output. To update the pair CSV and bootstrap after an intentional change, use `python benchmark/cameras/analyze.py --write`.

To repeat ray tracing, run the commands below. Reference renders go to .work/cameras/. Any missing coordinate files are copied from the archive or downloaded from RCSB if unavailable. The optional final command regenerates the twelve illustrative PNGs in fixtures/predictions/. Renderer and platform differences can affect individual pixels. Compare the RGB and mmCIF hashes in the two manifests before interpreting any discrepancies.

```sh
python benchmark/cameras/render.py --jobs 4
cmp benchmark/cameras/fixtures/manifest.json .work/cameras/manifest.json
node benchmark/cameras/score.mjs --rendered
python benchmark/cameras/analyze.py
python benchmark/cameras/render.py --predictions
```
