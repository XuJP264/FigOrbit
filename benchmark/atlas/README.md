# One-click structure retrieval on 18 new papers

[Explore all 57 views](https://xujp264.github.io/FigOrbit/atlas/) · [Per-view CSV](views.csv) · [Summary with intervals](summary.json) · [Index](../../registry/)

**The 90% target was missed on new papers.** After importing the references, the indexed reader passed 90% on the same files. This is a retrieval check. It cannot estimate accuracy on arbitrary papers.

| One click, exact ID set | Website, unseen | Local AI, unseen | Website, indexed replay |
| --- | ---: | ---: | ---: |
| Crystal structure | 3/14 | 4/14 | 14/14 |
| Cryo-EM | 8/23 | 10/23 | 23/23 |
| PDB subtotal | 11/37 | 14/37 | 37/37 |
| Predicted protein | 3/9 | 4/9 | 6/9 |
| Single reference | 14/46 (30.4%) | 18/46 (39.1%) | 43/46 (93.5%) |
| Correct among opened singles | 14/19 (73.7%) | 18/26 (69.2%) | 43/43 |
| Complete overlay | 0/7 | 0/7 | 5/7 |
| All answerable | 14/53 (26.4%) | 18/53 (34.0%) | 48/53 (90.6%) |

For single references the website missed 11 rectangles, withheld 16 openings and returned 5 wrong structures. Local AI missed the same 11, withheld 9 and returned 8 wrong structures. It gained four correct openings (+8.7 percentage points) while increasing wrong openings by three. The loopback service completed 95 of 96 page analyses. The rest fell back to basic detection. The estimated 95% intervals for the primary rates were 12.2–52.3% and 19.6–61.7%.

In [the IRG1 article](https://doi.org/10.1371/journal.pone.0242383), the unindexed reader chose comparison entry 6R6T for the three views in Figure 2. The indexed reader opened the authors' 7BR9. On indexed replay all 37 single PDB targets opened. The AlphaFold endpoint for P35555 returned HTTP 404 on the FBN1 case, affecting three views. For two POLDIP2 overlays the renderer kept only the primary structure. Both count as failures. The index records canonical predicted protein references even when there is no downloadable matching model.

## Separate extension check

Using PMC illustration files and original DOI and figure labels on local HTML fixtures, we activated the real Chromium toolbar and clicked the center of the first indexed single view. This checks a known location, identification and model loading. It does not measure live publisher compatibility, novel-paper inference, pose or all subpanels. The [initial pass](extension-first.json) matched 18 of 23. One figure lacked a signature, three fell back to the editor and FBN1 failed to load. After reviewing four whole-image layouts and adding [web-specific fingerprints](../../registry/web.py), [22 of 23](extension.json) opened the expected ID on the same fixtures. These figures were used for development. We repeated the PDF replay after adding the web signatures.

## Protocol and limitations

The primary measure is exact single-reference hits per eligible view. An independent hotspot must overlap the reference box by at least 50% IoU on the correct PDF page. Matching is one-to-one without using IDs. A Chromium click has to open a ready, nonblank 3D viewport with the correct ID, no extra layers and no form within 60 seconds. Preview clicks count. Multi-entry overlays require the full set of IDs. Other panels on the same page are outside the denominator, so this does not measure the false positive rate across a whole paper. A loaded record can still show a different assembly, region, view or style.

The [protocol and search queries](protocol.md), [sample](sample.json), [reference boxes](targets.json) and [checksums](lock.sha256) were fixed before predicting on the test PDFs. The 18 open-access articles have 219 pages. We compared DOIs, PMC identifiers and file digests with 251 earlier project records. We also screened available local files. The sample was deliberately selected from three searches. One AI reviewer inspected PDF renders, captions and accession evidence before scoring. There was no independent adjudication or external preregistration. We cannot exclude pretraining exposure. Intervals in summary.json use 10,000 stratified bootstrap resamples of papers.

Two albumin overlays incorporate an EMDB-only reference and two TUBGCP2 panels have an accession conflict with GRIA4. These four panels remain visible and unscored. XN08 uses the unliganded Lyn SH3 NMR entry [1W1F](https://www.rcsb.org/structure/1W1F) from the related study. The literal [1WIF](https://www.rcsb.org/structure/1WIF) in the paper is an unrelated PDZ domain. The predicted-model group counts the canonical protein even when the paper shows a fragment.

## Reproduce

Rescore the public metadata with Python 3.11+ from the repository root. Neither the original files nor the model are required for this step.

~~~sh
python benchmark/atlas/check.py
python benchmark/atlas/score.py
python benchmark/atlas/report.py
~~~

For a full browser replay use a clean Linux worktree and Node 24 with the locked dependencies. Install Playwright Chromium with its OS libraries. Prepare the optional [local AI runtime](../../docs/local-ai.md). The earlier frozen build is commit b9923399. The seed and final indexes are different by design. A title case normalization fix in the release affects only recognition of different editions of known papers. The tested PDFs were either absent from the index or matched by exact hash.

~~~sh
npm ci
npx playwright install chromium
git show b9923399:src/atlas.js > src/atlas.js
python registry/build.py --seed-only
npm run build
python benchmark/atlas/fetch.py --illustrations
sha256sum -c benchmark/atlas/lock.sha256
ARM=cold node benchmark/atlas/run.mjs
# Start the local reader in a separate terminal as described in the setup guide.
ARM=ai node benchmark/atlas/run.mjs
git restore --source=HEAD -- src/atlas.js
python registry/build.py
npm run extension
sha256sum -c benchmark/atlas/replay.sha256
ARM=warm node benchmark/atlas/run.mjs
python benchmark/atlas/score.py --collect
python benchmark/atlas/report.py
node benchmark/atlas/extension.mjs
~~~

Use the v1.1.0 tag for these commands. The fetch step verifies each PDF and optional JPEG by SHA-256. The AI runner substitutes the pinned HTML at the loopback origin. The model and archive responses can vary. PDFs, extracted text, screenshots and weights stay outside version control. Only derived measurements and reference metadata are published.
