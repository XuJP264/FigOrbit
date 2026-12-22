# Can a PDF alone identify the structure in a panel?

The released reader found **25 of 27** annotated views in ten unseen papers. A single click opened the correct complete model set for **7 of 27**. With DOI search enabled the count rose to **8 of 27**. The target of 90% remains unmet.

| Reader on the same 27 views | Exact | Wrong | Review | No matching box | Exact among opens |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.3 default | 5 (18.5%) | 4 | 16 | 2 | 5/9 |
| 1.4 default | 7 (25.9%) | 5 | 13 | 2 | 7/12 |
| 1.4 with DOI lookup | 8 (29.6%) | 4 | 13 | 2 | 8/12 |

The last row is an exploratory rerun after the default comparison. Seven papers returned primary entries in the interface. Lookup fixed one single-entry view. None of these runs reused indexed or saved panels.

**Try the result.** Drop the [CCR4–CAF1 PDF](https://pmc-oa-opendata.s3.amazonaws.com/PMC8216464.1/PMC8216464.1.pdf) into the [reader](https://xujp264.github.io/FigOrbit/#reader). Leave both lookup options off. On page 5, click 1C for the human complex (7AX1), 1D for the yeast structure (4B8C), and 1E for a two-layer alignment. Drag to rotate. Use **Export panel coordinates and IDs**. The [three clicked rows](example.json) show the actual export, filtered to opened views. This is a development example.

## How the reader works

1. PDF.js extracts upright page pixels and positioned text. Existing connected components and a small local vision model propose regions. Colour projections can split adjoining views or recover a shaded surface.
2. The reader keeps text streams separate when print and OCR layers duplicate a caption. It associates captions below or beside the image, expands letter ranges and binds panel letters by geometry. A letter may describe several orientations. Some letters occur after the subject.
3. Article-level evidence includes deposition statements, named states, caption entries and sentences referencing a specific panel. The reader distinguishes entries for the paper from those used as comparisons. Local evidence can request several layers. Ambiguous cases may go to review. Visual similarity alone is fallible.
4. On click the viewer loads public coordinates and fits the view. Inferred primary deposits with conflicting citation metadata can be blocked. Predictions, manual choices and previews remain distinct. Index reuse and DOI lookup each require explicit opt-in. No PDF or figure needs to be submitted to a hosted matching service.
5. The CSV records the actual displayed layers. The JSON export has a top-left origin. Its pixel boxes refer to the rendered page at the reported resolution. Multiply normalized x and width by the width of your own render, and y and height by its height. Keep page rotation consistent.

## Evidence and limits

- [Confirmation set](final/targets.json) and [locked protocol](final/protocol.md) cover five crystal and five cryo-EM papers. We used the first eligible figure and up to three views per paper. Each PDF has a new browser context, an anonymous filename and no click history. The test requires a one-to-one box match with IoU ≥ 0.50, visible rendered pixels within 60 seconds, no form, and exact experimental IDs including all overlays. This includes previews. A partial overlay is wrong.
- Annotations were made in one pass from the papers before running both browsers. They lack independent human adjudication. The set is small and clustered by paper. It excludes figures with no identifiable structure, so the figures above do not describe arbitrary biology papers. The test does not score all extra boxes on each page, exact camera pose, colours, biological assembly or atomic accuracy.
- Failures include a cited comparison assigned to the main panel (XT02), similar conformers (XT03), ambiguous article-level deposit lists, and adjacent views missed as separate boxes (XT01). The default identified all three views of YT01 and the two-entry comparison in YT05. An ID preview needs verification before scientific reuse.
- [Per-click CSV](views.csv) includes all runs. Only **final/before**, **final/after** and **final/doi** refer to the 27 views. See [locked hashes](final/lock.sha256), [sample](final/sample.json) and [queries](queries.json). Source PDFs, full text, images and browser state are excluded.

## Development history

The earlier eight papers from [the previous study](../orbit/confirm/) were used for debugging. Exact opens rose from 4/30 to 30/30 on this replay. These are the development13, development14 and regression runs.

For the [first ten papers](targets.json), version 1.3 scored 6/25 and the [first candidate](https://github.com/XuJP264/FigOrbit/commit/bbaa978) scored 8/25 with nine wrong opens. Those cases then informed development. The release replay scored 21/25 with one review and three citation conflicts. These runs are named before, after and replay. They are separate from the final confirmation set.

Two details matter when interpreting the first replay. The printed YH04 accession [7XSO](https://www.rcsb.org/structure/7XSO) belongs to another paper. The reader blocked it on three clicks. A separate diagnostic with DOI lookup found [7SXO](https://www.rcsb.org/structure/7SXO) on all three. For YH02, the frozen reference lists only [7QVE](https://www.rcsb.org/structure/7QVE), the 20S component. The article also describes a 19S component. That reference is incomplete. No version opened the target, so this does not change the count of successes. Neither paper is in the final 27.

## Reproduce

Run from the repository root with Python 3.10 or newer. Recomputing scores only uses the committed annotations and minimal click logs.

```sh
python3 benchmark/panels/score.py
```

To replay the final browser comparison, install package dependencies and Chromium, build the reader, then store each authorized PDF from final/sample.json under .work/novel/pdfs/ with its key and .pdf extension. Extract the v1.3.0 standalone HTML into .work/ground/v13.html. The runner checks file hashes. Network access is needed for coordinate downloads. The optional last command also sends a DOI to RCSB. Browser captures stay in the ignored work directory.

```sh
npm ci
npx playwright install chromium
npm run extension
HTML=.work/ground/v13.html node benchmark/panels/final/run.mjs
node benchmark/panels/final/run.mjs
node benchmark/panels/final/doi.mjs
python3 benchmark/panels/score.py --collect-final
```

The original candidate's runner and build are pinned at bbaa978. Keep the release HTML and baseline hashes consistent with final/lock.sha256 for collection.
