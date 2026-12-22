# FigOrbit

**[Open Structure](https://xujp264.github.io/FigOrbit/#cas13) · [Open Figures](https://xujp264.github.io/FigOrbit/#figure) · [Download the example PDF](https://xujp264.github.io/FigOrbit/studio/Cas13d.pdf)**

**[Open the PDF reader](https://xujp264.github.io/FigOrbit/#reader)** · Version 1.4 locates molecular views and reads their captions and deposition evidence directly from the PDF. Figure-index reuse and DOI search are off by default. Try [this PDF](https://pmc-oa-opendata.s3.amazonaws.com/PMC8216464.1/PMC8216464.1.pdf) on page 5. Click 1C, 1D and 1E to rotate 7AX1, 4B8C and their alignment. Choose **Export panel coordinates and IDs** to inspect the pixel boxes and actual results.

**Experimental matching.** On ten new papers 25/27 views had a matching box. One click opened 7/27 exact ID sets, five wrong and 13 for review. DOI search raised exact matches to 8/27. Verify previews before use. [Results and limitations](benchmark/panels/).

Version 1.3 added two workspaces. Inspect a contact in a deposited complex, overlay two protein chains or turn a view into a labeled figure. Select **Build Cas13d figure** for a four-panel example using 6IV9 and 6E9F. See the [workflow, methods and limits](docs/studio.md).

[**Search the figure index**](https://xujp264.github.io/FigOrbit/#atlas) · [Chromium extension](https://xujp264.github.io/FigOrbit/FigOrbit-extension.zip) · [Install](extension/README.md) · [Database and provenance](registry/) · [Interactive evaluation](https://xujp264.github.io/FigOrbit/atlas/)

**[Version 1.2 · One-click evaluation](https://xujp264.github.io/FigOrbit/orbit/)** · The release opened the correct experimental structure for **4/30 views (13.3%)** in eight new articles. It located 29 views, opened nine and got five wrong. In particular, check conformations and ligands. [Study and limitations](benchmark/orbit/).

To try it, enable **Find experimental entries by DOI at RCSB**, open the [mouse Ces2c PDF](https://pmc-oa-opendata.s3.amazonaws.com/PMC9655854.1/PMC9655854.1.pdf) in FigOrbit, and click the left 3D box in Figure 2 on page 5. Drag to rotate [8AXC](https://www.rcsb.org/structure/8AXC). This is a tested example from the replay set.

The reader combines panel labels, legend fragments, article references and deposited names. For competing models it compares up to five registered projections with the image at three scales. A high silhouette score does not establish identity. With index reuse enabled, eligible strong matches can enter a private index bound to the exact file. Search, export or clear them in **Figure index**. Browser storage holds up to 750 records per origin with DOI, SHA-256 fingerprint, page, figure, normalized rectangle, PDB ID, evidence category, fit score and time. A manual correction removes a previous automatic entry. Clearing the browser's site data also removes these entries. Exports can reveal reading history. The extension has its own opt-in switch and store in extension options. No automatic writes go to GitHub or the public index.

Version 1.1 links 532 selected views from 196 papers to 172 PDB accessions and 102 predicted protein references. Enable **Use the figure index and saved matches** to try [the IRG1 paper](https://doi.org/10.1371/journal.pone.0242383) in the reader and click Figure 2a on page 6 of the indexed PDF. It opens 7BR9. The extension can also recognize supported article illustrations after you activate the toolbar button. Access to a matching public coordinate file is required for most structures.

In the [18-paper holdout](benchmark/atlas/), a single click on a novel PDF opened the right model for **14/46 views (30.4%)** on the website and **18/46 (39.1%)** with optional local AI. After indexing the same files it reached **43/46 (93.5%)**. Including multi-structure overlays, the respective totals were 14/53, 18/53 and 48/53. The last score measures retrieval on known files only.

**Rotate a protein directly on a PDF page.** Drop in a paper, click a **3D** box and drag. Purple opens a PDB structure. Teal opens an AlphaFold DB prediction. Amber **Preview 3D** automatically tries the best supported candidate and labels the result as tentative. Click the identifier to see the caption, check the evidence or switch models.

[Run the optional local AI reader](docs/local-ai.md) to analyze illustrated pages, check database titles and show aligned structures. [Review the paired 18-paper test](benchmark/multimodal/README.md).

[**Try a two-page PDF**](https://xujp264.github.io/FigOrbit/#paper) · [**Open your own PDF**](https://xujp264.github.io/FigOrbit/) · [31-second full-paper demo](https://xujp264.github.io/FigOrbit/demo/FigOrbit-PDF.mp4) · [Offline reader](https://xujp264.github.io/FigOrbit/FigOrbit-reader.zip) · [中文指南](README.zh-CN.md)

Use **Copy demo link** to share the built-in example in [English](https://xujp264.github.io/FigOrbit/?lang=en#paper) or [Chinese](https://xujp264.github.io/FigOrbit/?lang=zh#paper). The link contains no file, project, or annotations. The browser remembers your language choice when storage is available.

The sample uses two adapted pages made from the existing [Zhang et al. (2019) figures](data/README.md). The PDF video uses the original paper. Both run through the same scanner.

For a real example, open the [TLDc paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC8329711/) as a PDF and try Figure 2b on page 5. The caption gives the left, middle and right structures separately. Each opens in place. For repeated copies of the same protein, the reader can show one representative chain when the caption and shape support that view. Use the chain button to switch back to all chains.

The [one-click regression test](benchmark/vision/click-replay.json) revisits 14 papers used during development. All 30 preselected views with a unique reference opened the expected ID, including 15 tentative previews. The test excludes ambiguous views and extra detections. It cannot estimate accuracy on new papers.

**Earlier study · local paper and caption matching** · [Two blind runs](https://xujp264.github.io/FigOrbit/context-study/) · [Protocol and per-view records](benchmark/context/README.md)

The PDF reader ranks protein identities using body passages, caption evidence, figure references, a [local UniProt mapping](UNIPROT.md) and visual features. Click the identifier to inspect the evidence. For a reproducible example try [page 6, Figure 5A](https://pmc.ncbi.nlm.nih.gov/articles/PMC12411211/). Teal links open canonical predicted references. Always check the protein, organism and state, particularly in mutation or multi-chain comparisons.

Across 20 held-out papers, 16 of 25 preselected reference views were localized, 11 had the correct candidate and 2 opened the correct prediction automatically (8%, previous build 0/25). Both came from one paper. Seven additional links did not match a reference box. The earlier 30-paper run reached 3/41 on first use, then 13/41 after development. The old 11-view set now scores 11/11 in development. None of the retests estimates general accuracy.

**Earlier version · PDFs without PDB accessions** · [AlphaFold evaluation](https://xujp264.github.io/FigOrbit/alphafold-study/) · [Methods and records](benchmark/alphafold/README.md)

The PDF reader recognizes canonical UniProt accessions and AlphaFold DB identifiers. When one gene symbol and species can be inferred, the optional Search UniProt button lists the outgoing query. A prediction is a reference monomer. Verify the organism, isoform, version and biological state. On 16 then-untouched papers the earlier release localized 8 of 11 selected views, offered the right candidate for 3 and automatically identified 0. The preceding 64 development and retest papers yielded 15/41. These results do not establish a general improvement.

**Earlier PDB study** · [Inspect 14 new papers](https://xujp264.github.io/FigOrbit/vision-study/) · [Protocol, labels and reproducible results](benchmark/vision/README.md) · [Earlier study](https://xujp264.github.io/FigOrbit/reader-study/)

On the same 30 preselected views with unique PDB references, the previous reader linked 2 correctly, local detection and label reading linked 4, and optional projection comparison linked 6 (20.0% end to end). That version localized 21 of the 30. Across all 204 pages, 16 of 37 automatic links were confirmed, 7 were wrong and 14 had no unique supporting reference. A single AI reviewer labeled the figures without seeing the predictions. Expert validation is still needed.

The current reader can compare candidates automatically when you click a figure. **Compare PDBs online** is an optional batch operation. Open the ID menu to inspect the source and projected outlines. Similarity scores only rank candidates. Check assignments before scientific use.

[![Cas13d in FigOrbit. The model rotates, returns to the paper view and highlights HEPN-1.](docs/demo/FigOrbit-demo.gif)](https://xujp264.github.io/FigOrbit/demo/)

*Recorded in the working reader with playback timing adjusted. The figure in the GIF and video is cropped, scaled and highlighted from [Zhang et al., Nature Communications (2019), Fig. 1](https://doi.org/10.1038/s41467-019-10507-3), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The molecular view uses [PDB 6IV9](https://www.rcsb.org/structure/6IV9).*

## Try it in 30 seconds

1. [Open the reader](https://xujp264.github.io/FigOrbit/) on a WebGL-capable desktop browser. Cas13d loads with its source panel alongside it. English is the default. Use **中文** or **EN** at the top right to switch without reloading.
2. Drag the model to rotate. Scroll to zoom. Select **HEPN-1** to isolate that domain. Click the same label again to clear it, or click the original image to return to the proposed paper view.
3. To reproduce the video, download [Figure 1](https://raw.githubusercontent.com/XuJP264/FigOrbit/main/data/fig1.png), click **Import image**, select the left view in panel **1c**, enter **6IV9** and click **Match 3D structure**.
4. **Projects** saves a local project with the image crops and current camera. **Export** exports PNG, JSON or a MolViewSpec scene that can be opened in [Mol*](https://molstar.org/viewer/).

**中文快速上手**　[点开两页示例](https://xujp264.github.io/FigOrbit/?lang=zh#paper)，点紫框，直接拖动原文中的模型。点编号可核对证据，点 × 恢复插图。可把自己的 PDF 拖进窗口，或点「换一篇」。

## Pick an entry point

| Task | Where to start |
| --- | --- |
| Use a local PDF or screenshot | [Standalone HTML (ZIP)](https://xujp264.github.io/FigOrbit/FigOrbit-reader.zip) · [Reader guide](docs/reader.md) |
| Pick figures on a paper's web page | [Chromium extension ZIP](https://xujp264.github.io/FigOrbit/FigOrbit-extension.zip) · [Install locally](extension/README.md) |
| Use the archived 1.0 offline bundle | [Download the ZIP](https://github.com/XuJP264/FigOrbit/releases/download/v1.0.0-rc.1/FigOrbit-1.0.0.zip), extract it, then open `START.html` |
| Process local images in batches | [Python client and CLI](python/README.md) · [Example jobs](python/example.json) |
| Examine published figures | [13-paper benchmark](https://xujp264.github.io/FigOrbit/benchmark/) · [Panel sources and licenses](benchmark/README.md) |
| Compare estimates with known cameras | [40-pair viewer](https://xujp264.github.io/FigOrbit/cameras/) · [Methods and raw data](benchmark/cameras/README.md) |

The extension is distributed as an unpacked developer build. Unzip it, enable developer mode on the browser's extensions page, choose **Load unpacked** and select the directory containing `manifest.json`. Activate FigOrbit on an article page and choose a figure or a visible region. Use the standalone reader for PDFs.

## What is estimated?

FigOrbit projects backbone coordinates of a known structure across 15,360 candidate orientations and refines promising poses. Optional angle constraints can rerank two or three views of the same model. Visible pixels provide evidence for group colors. Labels attach to modeled coordinates. The two Cas13d examples have curated domains. Other entries normally use chains.

Check the entry, assembly and orientation. Symmetry, occlusion and the wrong conformation can produce plausible but incorrect views. Local OCR handles isolated panel letters and short labels. Reading body text and captions still requires a PDF text layer or a supplied caption. The reader cannot infer missing atomic coordinates or interpret arbitrary residue arrows. It works best on complete, colored molecular views on white backgrounds.

| Within 15° on 80 independently rendered PyMOL images | Independent selection | Joint selection |
| --- | ---: | ---: |
| Individual camera orientation | 69/80 | 69/80 |
| Both cameras in a pair | 30/40 | 33/40 |
| Full relative rotation | 32/40 | 38/40 |

Ten structures, four pairs each. Joint selection receives the magnitude of the inter-view turn. It corrected eight individual estimates and lost eight others. These results measure pose selection on controlled renders. The [published panels](docs/benchmark.md) provide angle labels only, so they cannot establish absolute camera accuracy.

## Run from source

Use Node.js 22.14+ with npm. No API key is required.

~~~sh
npm ci --ignore-scripts
npm test
npm start
~~~

Open [localhost](http://127.0.0.1:4173). To build the reader, unpacked extension, extension ZIP and interactive reports into `dist/`, run `npm run release`. For the complete offline ZIP, run `python scripts/archive.py` from a Git checkout after building. See [verification notes](docs/release.md) and [contributing](CONTRIBUTING.md).

## Privacy and licensing

PDFs, screenshots and captions are processed locally. Opening a structure requests coordinates by identifier from RCSB PDB or AlphaFold DB unless bundled. Clicking a tentative preview can request up to five candidate PDB identifiers for comparison. The optional gene lookup sends gene symbols and taxonomy IDs to UniProt and accessions to AlphaFold DB. The default scan runs offline. To try DOI lookup, check **Find experimental entries by DOI at RCSB** before opening a PDF. This sends the detected first-page DOI to the [RCSB search API](https://search.rcsb.org/). The sidebar lists primary-citation records for the article. A matching subject or named construct in the caption can enable a tentative preview. This setting is off by default. A saved `.figorbit` project contains image crops. Check redistribution rights before sharing.

Original code is [MIT licensed](LICENSE). Article images remain under their respective [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) terms. See [example credits](data/README.md), [article credits](benchmark/README.md) and the [RCSB coordinate data policy](https://www.rcsb.org/pages/usage-policy). The bundled reader includes third-party notices under **Data & licenses**.
