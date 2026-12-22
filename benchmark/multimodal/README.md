# Local multimodal reader · paired holdout

The local build opened the exact single reference in **26 of 45 views (57.8%)**, up from **17 of 45 (37.8%)** on the same new papers. It missed the 90% target. The clustered 95% interval was 44.2–72.7% for the local build. The paired change was +20.0 percentage points (95% interval +6.8 to +36.6). One AI reviewer prepared references before any test predictions. This is an internal assessment on a small, selected sample.

| Sample | Previous reader | Local AI | Local missed / wrong / no model |
| --- | ---: | ---: | ---: |
| Crystal structures | 6/12 | 9/12 | 2 / 1 / 0 |
| Cryo-EM | 7/21 | 13/21 | 4 / 4 / 0 |
| All experimental entries | 13/33 | 22/33 | 6 / 5 / 0 |
| AlphaFold reference monomers | 4/12 | 4/12 | 5 / 0 / 3 |
| All unique references | 17/45 | 26/45 | 11 / 5 / 3 |
| Known overlays, scored separately | 0/6 | 1/6 | 1 / 3 / 1 |

Two more views had no complete reference set and are excluded from both denominators. Across all 51 answerable views the local reader opened the exact ID set 27 times (52.9%). All 45 single references, 6 multi-structure references and 2 unresolved views are retained in the records. The two builds each localized 34 of 45 single views. The new build opened 31 models (26 correct, 83.9%). Ten correct calls were direct links and 16 were tentative previews. The previous build opened 21 models (17 correct, 81.0%). The paired change came from nine additional correct clicks with no loss of a previous hit. Both readers produced 245 boxes across 200 pages, including unscored regions. This study does not estimate precision across all those boxes.

The 90% threshold would require 41 of 45 hits. Even perfect assignment to every located box would stop at 34 of 45 (75.6%). Future independent evaluations should focus on recovering missed subpanels and discriminating neighboring ligands, template references and state labels. The AlphaFold group includes small details where a canonical protein ID alone does not recover the paper's geometry.

Median scan times were 3.7 seconds on the previous build and 18.3 seconds locally with AI. Median click-to-open time among successful loads was 1.6 and 0.9 seconds respectively. These measurements include network and cache effects. The two arms shared the same machine and ran concurrently for part of the test. Browser tests used software WebGL, with the local language and vision model on the GPU.

## Integrity and limitations

[Sampling and scoring](protocol.md) · [Search strings](search.json) · [Sample](sample.json) · [Labeled views](targets.json) · [Hashes](lock.sha256) · [Per-view CSV](views.csv) · [Aggregate results](summary.json)

The local service completed 97 of 98 analysis calls. One malformed output triggered basic detection. The service returned no verified metadata records on the six AlphaFold papers. A post-run diagnostic found HTTP 403 on the service's AlphaFold endpoint for test accessions. The browser could still retrieve some canonical models on click. The current checkout now passes verified browser metadata to the service and offers a matched-chain view for suitable overlays. These repairs are outside the blind scores. Do not treat a replay on these papers as new evidence of generalization.

The reference sample was screened for duplicates against the project history. Pretraining exposure is unknown. This evaluation compares accessions and the presence of the rendered viewport. Correct IDs do not imply correct chains, conformations, image orientation, color, atom-level alignment or matching prediction versions. Overlays require the correct loaded ID set. Only selected examples were inspected for layer controls and geometric alignment. A preflight failure on Node's single-buffer limit was repaired using streamed checksums before either arm processed a test PDF.

## Reproduction

Run commands from the repository root. Only Python 3.10+ is required to recompute the statistics from the stored logs. CSV and JSON files can be read without running the app.

    python benchmark/multimodal/score.py

To reproduce the historical source, check out commit `cd21804` in a separate worktree. To rerun the browser test use the pinned weights and runtime in the [setup guide](../../docs/local-ai.md), Node 24, Chromium via Playwright, GNU patch and Linux. Run npm ci, install the Playwright Chromium build and provide the checked llama-server build in .work/ai/runtime/. The following command prepares a separate local build using the pre-repair code and checks every frozen file. Existing files with different hashes are rejected.

    python benchmark/multimodal/replay.py
    cd .work/scored-build
    node scripts/ai-reader.mjs

In a second terminal, run the commands below on a disposable checkout. The replay folder shares its benchmark and working directories with the parent. The collect step replaces the stored observations. Database updates, network availability, GPU behavior and runtime builds can change predictions even with the same seed.

    cd .work/scored-build
    BASELINE=1 node benchmark/multimodal/run.mjs
    node benchmark/multimodal/run.mjs
    python benchmark/multimodal/score.py --collect

The optional local report needs PyMuPDF and the original screenshot files produced during browser evaluation. Do not upload test PDFs, extracted passages or the illustrated review.

    python benchmark/multimodal/report.py
    node benchmark/multimodal/test-report.mjs

## Post-test verification

After the metadata repair, the six previously evaluated AlphaFold papers were used for a connectivity and click regression check. Browser-verified descriptions reached the local model. Six of twelve views opened the correct reference (previously 4), five still missed localization and one gave no model. This run reused known papers and is excluded from the blind estimate. [View its separate table](post-test-af.csv) and [logs with build hashes](post-test-af.json).
