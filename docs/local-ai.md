# FigOrbit with local vision and language analysis

The optional loopback reader runs one multimodal model for both image interpretation and caption reasoning. It can suggest structures for difficult panels, compare candidate titles, and align up to three experimental entries in the inline viewer. The downloadable standalone HTML, browser extension and GitHub Pages site use the basic reader without loading a model.

## Setup

Use a local Linux or WSL checkout, Node 22.14 or newer and an appropriate llama.cpp build with vision support. This build was tested using [llama.cpp b11622](https://github.com/ggml-org/llama.cpp/releases/tag/b11622) on a CUDA 12.8 machine with 8 GB of VRAM. Place the server and its runtime libraries in .work/ai/runtime/ or set FIGORBIT_LLAMA to the absolute path of llama-server.

    npm ci
    node scripts/ai-download.mjs
    npm run ai

The explicit download step verifies SHA-256 hashes of the Q4_K_M model and Q8_0 vision projector from the [Qwen3-VL-4B-Instruct GGUF release](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF/tree/1cd86afb9a95c410a6038ab3b40d8b578c892266). The two files total about 2.95 GB. To use already installed files, set FIGORBIT_MODEL and FIGORBIT_PROJECTOR to absolute paths and skip the download. Substituting weights or changing the runtime can change predictions.

1. Open [the local reader](http://127.0.0.1:4383/) after the server reports ready. You should see the checked local AI option. Clear it before importing to skip the AI analysis and automatic metadata lookups.
2. Drop an article PDF onto the page. Text is indexed first. As each page finishes you can click its 3D badges. Amber previews open without a selection dialog and can be wrong.
3. Drag the structure to rotate it. Select the ID above the viewer to see the available legend, model explanation and database titles. The model explanation can contain errors. Always check the original paper for scientific use.
4. When an overlay loads, click the colored ID buttons to hide or show individual layers. The last visible layer stays on screen. Extra chains, different orientations and unmatched assemblies are possible. A failed alignment shows the unavailable ID.
5. Use Ctrl+C in the service terminal to stop the model and release memory. The reader listens on 127.0.0.1, by default ports 4383 and 4384. PORT changes the first port and reserves its successor for the private inference process. Do not expose the service on a network.

## What runs where

The PDF is parsed by PDF.js in the browser. A heuristic prefilter sends likely illustrated pages to the local service. Each request carries a reduced JPEG with up to 16 numbered proposals, captions, retrieved passages from throughout the article and at most 12 structure IDs. The model can also return an unmarked region. Image coordinates and IDs are checked, and printed evidence takes priority where possible. The model does not read every page at full resolution. Labels, equations, insets, scans, unrelated charts, multi-column captions and synonymous ligand names remain difficult.

The browser checks candidate predictions with AlphaFold DB and passes verified descriptions to the local service. That service queries RCSB Data API by PDB ID and can check remaining prediction IDs with AlphaFold DB. It caches up to 300 public database records in memory and gives the model the available titles and experimental information. It does not send page images or extracted paragraphs to those services. Looking up IDs can still reveal the topic of a paper. Coordinate requests on click and optional user-initiated UniProt searches use the existing reader network paths. The browser falls back to its built-in matcher when a request fails. AI suggestions are provisional and local to the open document.

For an explicit overlay, FigOrbit chooses protein chains with shared peptide fragments and uses NGL sequence alignment and alpha-carbon superposition. It skips incompatible pairs. Colors identify entries. These overlays do not reproduce the exact chain selection, author transformation or original colors. For some single-protein overlays the viewer focuses on a pair of matched chains. Use the chain button to show all copies from the asymmetric unit. AlphaFold DB entries remain marked predictions and may differ from the paper's specific construct.

## Testing

Run npm test, then npm run build. While the local service is active set FIGORBIT_PDF to a structural paper with at least one detectable figure and run node tests/ai-browser.mjs to check opt-out and failure handling. See the [paired holdout](../benchmark/multimodal/README.md) for results and the evaluation protocol.
