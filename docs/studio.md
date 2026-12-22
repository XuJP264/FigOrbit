# Structure and figure studios

[Open the Cas13d example](https://xujp264.github.io/FigOrbit/#cas13) · [Open a PDF example](https://xujp264.github.io/FigOrbit/#paper) · [Get the editable four-panel example](https://github.com/XuJP264/FigOrbit/releases/tag/v1.3.0)

## Try the workflow

1. In Reader, click a 3D hotspot. Check the accession, molecular composition and experimental state against the caption. The layers button in the model toolbar sends the displayed ID to Structure and keeps the PDF available under **Return to PDF**. This opens the entry at a fresh orientation. A proposed match may be wrong.
2. In Structure, drag one PDB or mmCIF file into the workspace or enter a PDB identifier. A canonical UniProt accession requests an available AlphaFold DB monomer, labeled predicted. File inputs stay local. You can paste a single sequence or FASTA fragment of four or more letters to mark a unique exact match among observed residues of the selected chain. Missing segments can interrupt a match. This tool does not infer coordinates from an arbitrary sequence.
3. With one complex, choose two chains and set the distance cutoff. Click a row for a close-up with the nearest atoms marked. Use **Fit** to return to the full view. Drag to rotate, scroll to zoom or focus the canvas and use the arrow keys, +, − and Home. Click a residue or enter its author number and optional label. Adjust visibility, color and opacity by chain.
4. To compare structures, load two files together or enter two identifiers. The second upload button pairs a local file with the first input. Select one protein chain per model. The plot follows sequence alignment order. Click a bar or table row to inspect a corresponding Cα pair. CSV exports the current contacts or alignment. The two modes measure different things.
5. **Capture view** adds the current projection to Figures. Return to Structure, rotate by 90° and capture again for an orthogonal view. Edit titles and captions, reorder up to six panels, choose one or two columns, adjust type size, and toggle legends, scale bars and background. Save before closing. The figure JSON includes embedded raster views, labels, camera metadata, layer names and colors. Reopening it restores the layout for editing. To rotate a model again, reopen the coordinates in Structure.
6. For the ready-made example, click **Build Cas13d figure**. It replaces the live structure view and asks before replacing existing figure panels. Choose **PDF** for a print-size proof or **SVG** to edit vector text. Molecular views are rendered rasters. PDF uses vector text for supported Helvetica characters and embedded high-resolution text images for other scripts. PNG is capped at 300 dpi and at the resolution of the captured views. Check the displayed resolution, fonts and final annotations against the journal's requirements.

## What the demo measures

- **A** shows [6IV9](https://www.rcsb.org/structure/6IV9), a binary UrCas13d–crRNA complex. At 4 Å, the first model has 154 distinct A–B residue pairs meeting the distance cutoff.
- **B** shows [6E9F](https://www.rcsb.org/structure/6E9F), a ternary EsCas13d complex containing crRNA and target RNA. It has 116 such A–B pairs.
- **C** shows one of those 6E9F pairs. The example uses the middle row of the distance-sorted table. The dashed line joins the closest heavy atoms in this pair, 3.31 Å apart. It marks a distance and carries no claim about bonding or function.
- **D** compares the two A chains, with 844 paired Cα atoms, 42.1% identity among aligned pairs and a global Cα RMSD of 6.75 Å. The deposited constructs are different homologs. The difference cannot be ascribed to target binding. See [coordinate and paper credits](../data/README.md).

Only observed protein and nucleic acid residues from model 1 are included. Water, ions, ligands, symmetry mates and additional biological assembly copies are omitted. Each residue keeps common atoms and one alternate conformer chosen by highest atom occupancy, breaking ties alphabetically. A pair counts once if its minimum non-hydrogen atom distance is at or below the threshold. Hydrogen isotopes and zero-occupancy atoms are excluded. Scale bars use the orthographic camera's Å per pixel at capture.

For comparisons, the longest protein chain by observed residue count is selected initially in each model. The fit uses a Mol* sequence alignment of residues with Cα coordinates, BLOSUM62, gap penalties −11 and −1, then an unweighted rigid least-squares fit of every non-gap Cα pair. No outliers are removed. Check alignment coverage and sequence correspondence before interpretation, especially for distant proteins. Independent models cannot establish intermolecular contacts.

## Reproduction and privacy

Run `npm ci --ignore-scripts`, `npm test`, `npx playwright install chromium` and `npm run test:studio`. The browser test checks the round trip to a PDF, local structure imports, cutoff, camera-bound labels, projected distance against the scale, figure editing, PNG transparency, PDF width and restoration. The release example uses a 1440 × 900 browser viewport. Framing can vary with viewport and graphics driver.

The bundled examples work offline. Other identifiers go to RCSB PDB or AlphaFold DB for coordinate retrieval. Local structures and pasted sequences stay in the browser. Figure projects can reveal file names, structure views and custom text. Review exports before sharing.

## Software and acknowledgments

FigOrbit uses NGL for structure parsing and rendering, Mol* for alignment and superposition, and pdf-lib for PDF export. See the bundled licenses. The figure preparation and quality review used the scientific-visualization skill from Kassis et al., [Scientific Agent Skills](https://doi.org/10.48550/arXiv.2609.00065) (2026).
