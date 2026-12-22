# Can a single click open the right experimental structure?

[Interactive results](https://xujp264.github.io/FigOrbit/orbit/) · [Confirmation CSV](confirm/views.csv) · [Paired and replay CSV](views.csv) · [Protocol](protocol.md) · [Confirmation amendment](confirm/protocol.md)

**The 90% goal was missed.** With the released reader on eight additional papers, four of 30 selected views opened the exact experimental IDs with one click. All eight article DOIs returned experimental entries. The object detection rate of 29/30 and correctness among opens of 4/9 describe different parts of this workflow.

| Build and set | Papers | Correct / eligible | Located | Opened | Wrong | No model after click | Missed box | Correct among saved |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| DOI prototype on first set | 16 | 14/58 (24.1%) | 49 | 18 | 4 | 31 | 9 | — |
| First panel matcher, paired blind test | 16 | 17/58 (29.3%) | 49 | 27 | 10 | 22 | 9 | 6/7 |
| 1.2 replay, same papers after fixes | 16 | 27/58 (46.6%) | 49 | 28 | 1 | 21 | 9 | 7/7 |
| **1.2 confirmation, new articles** | **8** | **4/30 (13.3%)** | **29** | **9** | **5** | **20** | **1** | **3/3** |

## Interpretation

The first blind pair gained four successes and lost one, a net 5.2 percentage points (paired paper bootstrap interval −1.9 to +13.6 points). The increase in wrong opens and a mistaken local write motivated stricter storage rules, caption suffix handling, DOI normalization, cross-page legend recovery and abstention on incomplete searches. The 16-paper replay is a regression check. Keep its results separate from the fresh test.

On the fresh set, correctness among opens was 44.4%. Even two of the six opens without a tentative badge were wrong. Three correct local writes are too few to establish reliability. Five wrong opens came from articles with several primary records. The reader confused the two bound structures and an apo reference in XP12, a metal condition in YP13, and nucleotide states in YP14. In YP12 a comparison in one subcaption suppressed other panels. The six overlays all failed, and single-target results were 4/24. The four cryo-EM-title papers had zero exact hits. See [per-view results](confirm/views.csv) for missed detections, no-model cases and wrong accessions. Always check the cited structure and state before using a match for research.

The fresh 13.3% has a descriptive stratified paper bootstrap interval of 3.3–21.9% (10,000 resamples within title strata). Small non-random samples, repeated views of the same molecules, a single internal AI annotator and uncertain state assignments limit interpretation. There is no independent human adjudication. In YP13, for example, the best-resolved zinc model is inferred from the discussion on page 2. No claim is made about all figures, all PDFs, or an exact camera, biological assembly or color match.

## Design

The two samples contain 24 papers and 308 pages from Europe PMC's open access search, with publicly downloadable coordinates checked via [RCSB](https://search.rcsb.org/). We excluded 269 previously used article DOIs and checked PMCID and PDF hashes. We required a primary experimental entry and verified a coordinate file for at least one entry per paper. We inspected the figure, its legend, text and archive records to label up to four eligible views per article. We excluded one view in the first set whose ligand state we could not distinguish. There were no exclusions for ambiguity on the fresh set.

Each arm ran the actual HTML in Chromium with DOI lookup enabled and no local AI server. The reference-only entry lists stayed outside the page. The runner supplied a PDF under a generic name, paired hotspots to reference boxes one-to-one at IoU ≥ 0.50 and clicked each paired scorable hotspot once. Opening a visible, nonempty canvas with the full correct set of structure IDs in 60 seconds counts, including a labeled preview. The UI must not require a manual selection. We did not count unpaired extra detections as false positives. No article was indexed at the start. Each PDF opened in a new browser context. The reader takes a single snapshot of prior local entries before scanning. Data written during clicks cannot feed subsequent predictions in that paper. No blind labels were added to the shared registry.

A web-extension fixture independently exercises selection, mock DOI search, local persistence, reuse and removal. These checks do not estimate live HTML publisher accuracy.

## Reproduce

Python 3.11+ can rescore the public logs without PDFs or network access. Run from the repository root.

~~~sh
python benchmark/orbit/score.py
python benchmark/orbit/score.py --confirm
python benchmark/orbit/report.py
~~~

To rerun the release on the second set, use the exact HTML from the [release ZIP](https://github.com/XuJP264/FigOrbit/releases/tag/v1.2.0) as dist/FigOrbit.html, install the locked Node dependencies and Playwright Chromium, and place each article from [the manifest](confirm/sample.json) under .work/confirm/pdfs/KEY.pdf. The runner checks all digests before inference and writes private screenshots under .work only. Live archive responses or network failure can change results.

~~~sh
node benchmark/orbit/confirm/run.mjs
python benchmark/orbit/score.py --confirm --collect
~~~

The first builds are identified in [the original lock](lock.sha256). The first panel matcher is in commit 0b2037b. The older local DOI-only HTML was a development snapshot, with no distributed binary. Its logged predictions can be rescored. The original paired runner requires both locked snapshots. The later replay uses [replay.py](replay.py) with dist/FigOrbit.html and the first set of PDFs at .work/orbit/pdfs/KEY.pdf. Run score.py with --collect --release-only to rescore the replay without replacing either blind log. Article links, identifiers, boxes, aggregate counts and per-view outcomes are public. Full PDFs, body text, images, model weights and personal index records are excluded.
