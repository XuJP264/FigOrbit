# Preregistered continuation of the whole-PDF study

This is a single-reviewer, prediction-blind assessment, with the historic [sampling protocol](../reader/sampling.md) and its two saved Europe PMC result lists. The code and models are to be frozen before looking at new panel images or reference labels. No further tuning using this test. All earlier articles (development and A–F) may be used for fitting or tuning.

* G starts at rank 57 of the C/D/E search, stops after eight more eligible papers or the end of the list.
* H starts at rank 19 of the F search, stops after six more eligible papers or the end of the list.
* Apply the corresponding preceding group's inclusion and exclusion rules. Exclude duplicate DOIs and previously tested articles. Keep eligible papers even with zero target views or zero detections. Save exclusions and reasons.
* Select the first four complete structural views per paper, or all if fewer, reading numbered main figures in figure, subpanel, then reading order. Include resolved constructs, assemblies, and comparisons. Exclude magnifications, simulations alone, isolated active sites, schematics, crystal packing, galleries in supplements, and graphical abstracts. Distinct orientations count separately. An overlay at one position counts as one view. Flag references lacking a unique supported PDB accession, including overlays requiring multiple entries. Draw normalized tight rectangles around the molecular rendering rather than panel letters or captions.
* Freeze references and hashes before comparing outputs. Use the same page-wise one-to-one maximum matching at IoU >= 0.50 as before. Primary endpoint = exactly correct PDB links divided by all uniquely identifiable preselected views, counting abstention and localization failure as misses. Show old, local and coordinate-assisted results with counts and per-paper resampling. No manual clicks to resolve individual PDBs. Also review assignments beyond the preselected views with predicted IDs hidden. Only compare like denominators.

## Locked sample

Using the archived result snapshots for [C–E and F](../reader/sampling.md), ranked by first publication date descending and PMCID ascending. The HTML reader SHA-256 was fixed as `c64ccb0bde67ba1f01232fb69a18f49e8b645d36141d784e460ead4cb700e2aa` before visual reference annotation. The comparator is the published b885306 reader. The reader does not receive paper IDs from filenames.

| Group | Included ranks | Excluded ranks before the stop |
| --- | --- | --- |
| G | 58, 63, 65, 66, 67, 68, 69, 70 | 57, 59, 61, 62 pathogen sources, 60 corrigendum, 64 phage |
| H | 19, 20, 23, 25, 28, 29 | 21 BMRB and simulations, 22 proteomics and simulations, 24 no new PDB, 26 motor cortex, 27 motor dynamics without a new PDB |

The decision to include a paper uses publication and availability metadata, including data availability text for the eLife group. Inclusion does not depend on how many models are detected or their predicted identifiers. Main text and supplementary data can identify a reference even when an accession is not printed on the target page.
