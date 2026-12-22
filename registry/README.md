# FigOrbit figure index

[Search the index](https://xujp264.github.io/FigOrbit/#atlas) · [SQLite](https://xujp264.github.io/FigOrbit/FigOrbit.sqlite) · [JSON](https://xujp264.github.io/FigOrbit/registry.json) · [Blind evaluation](../benchmark/atlas/)

An article can have several figures, a figure can have several views, and an overlay can show several coordinate entries. These are selected, project-annotated views. The index covers only a subset of figures even in indexed papers. No complete article text, PDF or illustration is stored in the database.

## Look up a view

Open FigOrbit.sqlite in SQLite and run this query. A row describes one layer of one selected view. Coordinates run from zero to one, starting at the top left. Pages start at one. A repeated figure label can indicate multiple orientations. Labels retain panel and position qualifiers from the annotations.

~~~sql
SELECT doi, page, figure, view_id, position, accession, kind, x, y, w, h
FROM figure_model
WHERE doi='10.1038/s41467-019-10507-3' AND figure='1c'
ORDER BY view_id, position;
~~~

Use the article, view and model tables for joins. The zero-based source_index points to a target within the corresponding DOI record of benchmark/{source}.json. Find its targets, views or all array. The id of a view is local to the edition. Use the DOI, PDF digest and annotation reference when comparing editions. Search for an accession with a WHERE accession='6IV9' clause. Check the original paper when assigning a biological state.

## What can trigger a match

- A byte-identical PDF uses its SHA-256 digest to look up normalized page rectangles. The digest is computed locally. The reader can still propose unindexed regions with its normal detectors. Corrections during reading are local.
- For a different edition, a first-page DOI and matching title prefix can identify the article. Reuse requires a unique lettered subcaption, no conflicting caption identifier and no stronger match. No page positions transfer between editions.
- The extension reads the DOI and figure number, checks aspect ratio and a 64-bit horizontal image fingerprint, then looks up an image-relative rectangle. A direct click can choose a single view inside a composite figure. Unknown images and encoding or crop differences can lead to the ordinary image editor. A missing web signature does not affect the exact-PDF path.
- PDB accessions are archived structures. AF identifiers link to a canonical AlphaFold DB prediction. A prediction need not match the authors' sequence, truncation, isoform or conformation. An indexed accession does not assert that the paper deposited it. See [PDB](https://www.rcsb.org/) and [AlphaFold DB](https://alphafold.ebi.ac.uk/) for provenance.
- A successful lookup does not guarantee coordinate availability, author coloring, chain choice or a valid superposition. Figures with conflicting sources and no unique answer are omitted from the index.

## Build or extend

Run from the repository root with Python 3.11+ and Node.js 22.14+. The normal build uses the checked-in JSON.

~~~sh
npm ci
python registry/build.py
npm run extension
npm test
~~~

The compiler produces registry/index.json and dist/FigOrbit.sqlite. It validates DOI and ID formats, bounds, provenance and uniqueness. Use --seed-only to omit the current atlas holdout. The checked-in signatures.json is keyed by PDF digest and target index. Each entry contains width/height ratio, hexadecimal fingerprint and image-relative x, y, width and height. It contains no image bytes.

To add references, use the schema of [the target list](../benchmark/atlas/targets.json). Record a stable public article URL, DOI, exact PDF digest, page count and a short reason for each assignment. Supply a single id, an overlay list of two or three PDB IDs, or an empty id if unresolved. Keep repeated views distinct. Add the new source and local cache path to build.py. Use --signatures with PyMuPDF, Pillow and the corresponding local PDFs to fill missing web signatures from embedded image boundaries. Review image-relative boxes before release. Delete stale signature keys if reordering or replacing annotations. A small set of Cas13 reference signatures comes from the corresponding bundled illustrations.

The app and extension ship a static snapshot. Rebuild both when adding records. Users' PDFs and edits never update the public index automatically. Please share independently verified identifiers and original annotations only. Cite the source article and the relevant archive entries.

To regenerate the four reviewed PMC web layouts, place the verified JPEGs in the local illustration cache as described in the [evaluation guide](../benchmark/atlas/README.md), run `python registry/web.py` and rebuild the registry. A single web image can contain several elements that were embedded separately in the PDF.
