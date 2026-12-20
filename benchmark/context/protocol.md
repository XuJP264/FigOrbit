# Frozen reader and sampling rule

Before inspecting the new PDFs or their extracted text for annotation, freeze the two reader builds and ordered list of 30 papers. One AI reviewer (also the developer) labels the new references before running either reader on these papers. Internal holdout, no external preregistration or expert adjudication.

- Reader SHA-256 3ba7f442f17062afa6e09270b46956102b06e64f1ecd4f52a706334f78fdeb3c
- Old reader from 04a077a, SHA-256 629d5131cf7ee19fad5a43daa9dfbc1b928fdd98ce37f31da651f5635d2908c3
- Previous 80 AlphaFold papers are development data, including the 11 previously missed views.
- Use up to three eligible views per paper in page and panel order. Include visible whole or partial native/reference protein models with independently checkable canonical UniProt identity and a link to AlphaFold in the paper. A highlighted substitution on a reference structure is eligible. Include the wild-type side of comparisons. Exclude mutant-only panels, overlays without an isolated reference, trajectory plots, cartoons without a 3D rendering, unrelated homology templates, multimer-only views and uncertain identities. Keep every paper, including those without a reference. No post-hoc relabeling.
- Fixed page and one-to-one IoU ≥ 0.50 followed by exact AF accession and a successful click to the ready 3D viewer in Chromium. A missed crop, abstention, wrong link or failed load is a failure. No manual corrections. Enable optional gene lookup on both readers when offered. Report detections and extra links separately. Camera, color and precise conformation are outside the endpoint.

## Second holdout

The first run was inspected and used for revised layout and availability rules. Keep its original results in the first commit d54e67a. No change to fitted weights. The next 20 articles in the same ordered search are held out from both development stages. Apply the same annotation and evaluation protocol as above, including the three-view limit. Freeze the revised reader before checking their figures. Do not pool development and holdout results.

- Revised SHA-256 b51d6437e2b3a85b4fc41bc02c2126c5065bb2d39df089f1d236812991bf7a11
- Ordered second inputs (before adding references) d3a06e44909f5fbe28831b511d6c515ef3a19305b22169573e8a4026babacd46
