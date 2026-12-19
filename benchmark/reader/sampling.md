# Whole-PDF sampling log

The repository manifest in [references.json](references.json) fixes the selected articles, panels, checksums and evidence. A and B became calibration sets. C and D are retained as historical runs, then used in development. E and F evaluate the published build. The labels are AI reviews without expert adjudication. Search results and PDF bytes can change.

## Group A

Held-out eLife arm, chosen before running inference. Convenience sample of about eight open eLife original research papers from 2021-2026 with assigned PDB coordinates and public final article PDF. Search by topic (transporters, channels, motors, metabolic enzymes), aim at least two topic groups and include single- and multi-entry papers. Exclude existing benchmark articles, Cas, pathogen targets and viruses. Keep a record of rejected papers. For each selected article, take the first numbered main figure with at least one overview of a complete protein, protomer or complex as an atomic model, molecular surface or density map. Include all such views in that figure irrespective of figure numbering, color, number or uniqueness of deposits. Exclude details/isolated domains, magnified inserts, schematics and supplementary figures. Report superpositions, other unresolved views and genuinely ambiguous assignments with empty ID. Determine links from PDF captions, results, data availability or title of the corresponding PDB entry. Coordinates are fraction of PDF page width/height, origin top left. No prediction access during selection and labeling.

## Group B

These are 9 purposively selected, previously untested open-access PDFs. The ordered candidate selection was fixed before running any image detector or PDB matcher. Labels were assigned by a separate AI agent that read rendered figures, article text and captions and checked every assigned PDB identifier against the title returned by the PDBe entry summary API. The labeler never consulted any predictions. The labels have not received independent human expert adjudication.

Four papers were the first four distinct human transporter research articles in a Nature Communications web search for "site:nature.com/articles/s41467 cryo-EM human glucose transporter PDB structures open access glucose 2024". The search was run alongside a query on plant structures. Five more were the first Photosystem I paper and first four Arabidopsis crystal structure papers in the 27 results of this Europe PMC query, using the returned order and deduplicating by DOI. The manifest fixes the sample, since online search order can change.

```
(TITLE:"Crystal structure" OR TITLE:"cryo-EM structure") AND (TITLE:"Arabidopsis" OR TITLE:"rice" OR TITLE:"plant" OR TITLE:"Starch" OR TITLE:"photosystem" OR TITLE:"yeast") AND OPEN_ACCESS:Y AND HAS_PDF:Y AND FIRST_PDATE:[2021-01-01 TO 2025-12-31] NOT JOURNAL:"eLife"
```

The articles have 105 pages in total. For each PDF, select up to the first five complete crystallographic or cryo-EM protein model views by figure, panel, then reading order. Include ribbon and surface views, model cutaways, full protomers or solved constructs and superpositions. Exclude details of isolated interfaces or subdomains, density maps lacking atomic models, schematics, predictions and simulations. A construct can be a domain when the deposited model is the domain itself. Coordinates are normalized full-page rectangles measured manually on a 1000-pixel-wide raster and checked by visually inspecting all 41 crops after extraction.

There are 27 unambiguous targets across eight articles corresponding to 11 distinct entries. The remaining 14 instances have empty IDs. Eight are overlays, four show a structure without identifying which of two preparation conditions was used, and two depict comparison structures with inadequate evidence for the specific accession. Candidate IDs in alternatives are explanatory and do not count as unique answers. The lack of a unique target is not in itself evidence that any guessed PDB is incorrect.

Use the paper, not each repeated view, as the independent sampling unit when estimating uncertainty. Measure missed views, automatic associations and exact matches separately. Report assignments to the ambiguous subset independently. The unselected remainder of each paper is unannotated and cannot be counted as false detections. No full PDF may be included with any release.

## Group C

Prespecified before reading the candidate titles or any reader outputs. Search all Europe PMC metadata with the query below. Sort locally by first publication date descending and PMCID ascending to resolve ties. Include the first ten eligible articles. Use original research articles on nonpathogenic proteins that report a new X-ray crystallographic protein structure. Exclude Cas systems, viruses, pathogenic organisms, toxins, clinical isolates, pathogens' virulence factors and studies of uncertain suitability, corrections, methods-only research, nonprotein-only experiments, and papers lacking an available unencrypted PDF from PMC, Europe PMC, or the publisher. Exclude earlier benchmark or new A/B DOIs by script. No eligibility check depends on number of deposits, text extraction, visible PDB numbers or the model output.

Query: (JOURNAL:"Acta Crystallogr F Struct Biol Commun" OR JOURNAL:"Acta Crystallogr D Struct Biol") AND FIRST_PDATE:[2021-01-01 TO 2026-12-19] AND OPEN_ACCESS:Y AND HAS_PDF:Y AND TITLE:"crystal structure"

View selection. Select up to four complete structural overview panels per paper in PDF order, using figure number, letter, then reading order. Include complete molecular ribbon and surface views of an entire protein or crystallized construct or assembly, including comparisons and overlays, even if ambiguous. Exclude close-ups of specific contacts, active sites or isolated parts of a larger solved protein, schematics, graphs, electrophoresis, unit-cell packings and diffraction images. One physically separate overview view is one target. Superpositions at one location are one target, with no unique ID if multiple PDBs are needed. Keep papers with no qualifying views. Coordinates are normalized [x,y,width,height] from top left. Assign a PDB only when evidence in the article (or direct external confirmation) supports it uniquely. The reviewer inspected the original figures, captions, and text before predictions. These are single-reviewer labels, not independent adjudications.

### Extraction log

The [Europe PMC REST search](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=%28JOURNAL%3A%22Acta+Crystallogr+F+Struct+Biol+Commun%22+OR+JOURNAL%3A%22Acta+Crystallogr+D+Struct+Biol%22%29+AND+FIRST_PDATE%3A%5B2021-01-01+TO+2026-12-19%5D+AND+OPEN_ACCESS%3AY+AND+HAS_PDF%3AY+AND+TITLE%3A%22crystal+structure%22&format=json&pageSize=90) returned 72 records on 19 December 2026. The date and PMCID sort was applied locally. No previously evaluated DOI matched. The first 21 records yielded ten eligible papers (six Acta Crystallographica F and four D). The numbered figure panels were reviewed in the original PDF; miniature graphical abstracts duplicating those panels were not counted separately. Full 3D ribbons with topology labels were retained. Separate labels were assigned to distinct orientations; contiguous chains shown as one asymmetric-unit view were treated as a single target.

| Rank | PMCID | Decision |
| ---: | --- | --- |
| 1 | PMC13817648 | Include, human mARC1 |
| 2 | PMC13717830 | Exclude, pathogen |
| 3 | PMC13717835 | Exclude, pathogen |
| 4 | PMC13532692 | Include, environmental formate dehydrogenase |
| 5 | PMC13431644 | Include, galactanase |
| 6 | PMC13224792 | Exclude, pathogen |
| 7 | PMC13133998 | Exclude, venom |
| 8 | PMC13224807 | Include, plant aminotransferase |
| 9 | PMC13044924 | Include, human TANGO2 |
| 10 | PMC13041627 | Exclude, synthetic modified lipopeptide rather than a protein |
| 11 | PMC12961652 | Exclude, unspecified source species in [oral metagenome](https://www.rcsb.org/structure/9X1I) |
| 12 | PMC12961655 | Exclude, pathogen |
| 13 | PMC12865779 | Exclude, RNA-only structure |
| 14 | PMC12865886 | Exclude, pathogenic parasite |
| 15 | PMC12809426 | Include, archaeal dihydroorotase |
| 16 | PMC12810213 | Exclude, pathogen |
| 17 | PMC12400193 | Include, plant lyase |
| 18 | PMC12400196 | Exclude, pathogenic parasite |
| 19 | PMC12400192 | Include, yeast Xrs2 |
| 20 | PMC12216678 | Include, coagulation factor domains |
| 21 | PMC12210189 | Include, marine sucrose phosphorylase |

The ten versioned [PMC Open Data](https://registry.opendata.aws/pmc-oa/) PDFs comprise 94 pages. PyMuPDF was used to extract captions, inspect page layout and render individual candidate crops for a second visual check. Among 27 selected views, 19 have a reference ID. Eight superpositions were retained without a single ID. The first two papers contain only superpositions among eligible views. DOIs, versioned PDF URLs and SHA-256 digests are in the manifest. None of these labels depends on running the matching system. The top-level PDFs are for local evaluation only.

## Group D

Continuation of the fixed New C search, eligibility and view selection protocol. The stopping rule of eight further eligible papers was set before collecting D labels or testing the reader on D. Search all Europe PMC metadata with the query below. Sort locally by first publication date descending and PMCID ascending to resolve ties. Start immediately after the end of C at rank 21. Include the next eight eligible articles. Use original research articles on nonpathogenic proteins that report a new X-ray crystallographic protein structure. Exclude Cas systems, viruses, pathogenic organisms, toxins, clinical isolates, pathogens' virulence factors and studies of uncertain suitability, corrections, methods-only research, nonprotein-only experiments, and papers lacking an available unencrypted PDF from PMC, Europe PMC, or the publisher. Exclude earlier benchmark or new A/B DOIs by script. No eligibility check depends on number of deposits, text extraction, visible PDB numbers or the model output.

Query: (JOURNAL:"Acta Crystallogr F Struct Biol Commun" OR JOURNAL:"Acta Crystallogr D Struct Biol") AND FIRST_PDATE:[2021-01-01 TO 2026-12-19] AND OPEN_ACCESS:Y AND HAS_PDF:Y AND TITLE:"crystal structure"

View selection. Select up to four complete structural overview panels per paper in PDF order, using figure number, letter, then reading order. Include complete molecular ribbon and surface views of an entire protein or crystallized construct or assembly, including comparisons and overlays, even if ambiguous. Exclude close-ups of specific contacts, active sites or isolated parts of a larger solved protein, schematics, graphs, electrophoresis, unit-cell packings and diffraction images. One physically separate overview view is one target. Superpositions at one location are one target, with no unique ID if multiple PDBs are needed. Keep papers with no qualifying views. Coordinates are normalized [x,y,width,height] from top left. Assign a PDB only when evidence in the article (or direct external confirmation) supports it uniquely. The reviewer inspected the original figures, captions, and text before predictions. These are single-reviewer labels, not independent adjudications.

### Extraction log

The [Europe PMC REST search](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=%28JOURNAL%3A%22Acta+Crystallogr+F+Struct+Biol+Commun%22+OR+JOURNAL%3A%22Acta+Crystallogr+D+Struct+Biol%22%29+AND+FIRST_PDATE%3A%5B2021-01-01+TO+2026-12-19%5D+AND+OPEN_ACCESS%3AY+AND+HAS_PDF%3AY+AND+TITLE%3A%22crystal+structure%22&format=json&pageSize=90) returned 72 records on 19 December 2026. The date and PMCID sort was applied locally. No previously evaluated DOI matched. D uses the identical ordered.json snapshot, starting at rank 22. The next 18 records yielded eight further eligible papers (six Acta Crystallographica F and two D). As in C, numbered figure panels were reviewed in the PDFs. Duplicated graphical-abstract thumbnails do not count. Every distinct physical view counts separately, including the two halves of stereo pairs, with the same four-view cap per paper. Eligibility of a paper depends on the proteins studied experimentally. Mixed views, including composite protein and nucleic acid models, and predicted proteins remain in the denominator without a unique reference ID. An ID refers to the source structure, which can require applying crystal symmetries to reproduce the figure.

| Rank | PMCID | Decision |
| ---: | --- | --- |
| 22 | PMC12128885 | Exclude, virus |
| 23 | PMC12121391 | Exclude, bacteriophage |
| 24 | PMC11866414 | Exclude, corrigendum |
| 25 | PMC11866408 | Include, mammalian TRIM21 |
| 26 | PMC11701928 | Exclude, pathogen |
| 27 | PMC11614106 | Exclude, pathogen |
| 28 | PMC11614107 | Exclude, pathogenic parasite |
| 29 | PMC11614110 | Exclude, pathogen |
| 30 | PMC11533367 | Include, archaeal PCNA |
| 31 | PMC11448926 | Exclude, virulence factor |
| 32 | PMC11448925 | Include, thermophile GMP synthetase |
| 33 | PMC11301756 | Include, FeSII |
| 34 | PMC11134730 | Include, designed imaging scaffold |
| 35 | PMC10910545 | Include, Mtr from model organisms R. erythropolis PR4 and M. smegmatis MC2 155 (pp. 3–4) |
| 36 | PMC10836426 | Include, fly TRMT2A |
| 37 | PMC10833120 | Exclude, virus |
| 38 | PMC10478764 | Exclude, conotoxin |
| 39 | PMC10416765 | Include, LcGNAT |

The eight versioned [PMC Open Data](https://registry.opendata.aws/pmc-oa/) PDFs contain 65 pages. PyMuPDF was used to extract captions and render the pages. Chosen crops were inspected a second time. Of 28 selected views, 18 have a unique reference ID, nine combine multiple structures and one is a full-length AlphaFold prediction. An additional paper retrieved during parallel collection fell after the stopping point and is excluded. DOIs, PDF URLs and SHA-256 digests are recorded in references.json. Local PDFs are for evaluation only. No reader output was inspected or used for labeling.

## Group E

Continuation of the fixed New C search, eligibility and view selection protocol. The stopping rule of eight further eligible papers (or exhaustion of the ordered 72 results) was set before collecting E labels or testing the reader on E. Search all Europe PMC metadata with the query below. Sort locally by first publication date descending and PMCID ascending to resolve ties. Start immediately after the end of D at rank 39. Include the next eight eligible articles. Use original research articles on nonpathogenic proteins that report a new X-ray crystallographic protein structure. Exclude Cas systems, viruses, pathogenic organisms, toxins, clinical isolates, pathogens' virulence factors and studies of uncertain suitability, corrections, methods-only research, nonprotein-only experiments, and papers lacking an available unencrypted PDF from PMC, Europe PMC, or the publisher. Exclude earlier benchmark or new A/B DOIs by script. No eligibility check depends on number of deposits, text extraction, visible PDB numbers or the model output.

Query: (JOURNAL:"Acta Crystallogr F Struct Biol Commun" OR JOURNAL:"Acta Crystallogr D Struct Biol") AND FIRST_PDATE:[2021-01-01 TO 2026-12-19] AND OPEN_ACCESS:Y AND HAS_PDF:Y AND TITLE:"crystal structure"

View selection. Select up to four complete structural overview panels per paper in PDF order, using figure number, letter, then reading order. Include complete molecular ribbon and surface views of an entire protein or crystallized construct or assembly, including comparisons and overlays, even if ambiguous. Exclude close-ups of specific contacts, active sites or isolated parts of a larger solved protein, schematics, graphs, electrophoresis, unit-cell packings and diffraction images. One physically separate overview view is one target. Superpositions at one location are one target, with no unique ID if multiple PDBs are needed. Keep papers with no qualifying views. Coordinates are normalized [x,y,width,height] from top left. Assign a PDB only when evidence in the article (or direct external confirmation) supports it uniquely. The reviewer inspected the original figures, captions, and text before predictions. These are single-reviewer labels, not independent adjudications.

As for D, count each physically distinct half of stereo pairs separately and retain overviews without a unique PDB, including predictions, mixed views and protein structures incorporating nucleic acids from different entries. Exclude unnumbered cover thumbnails duplicating numbered views. A source ID can require symmetry expansion or assembly.

### Extraction log

The [Europe PMC REST search](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=%28JOURNAL%3A%22Acta+Crystallogr+F+Struct+Biol+Commun%22+OR+JOURNAL%3A%22Acta+Crystallogr+D+Struct+Biol%22%29+AND+FIRST_PDATE%3A%5B2021-01-01+TO+2026-12-19%5D+AND+OPEN_ACCESS%3AY+AND+HAS_PDF%3AY+AND+TITLE%3A%22crystal+structure%22&format=json&pageSize=90) returned 72 records on 19 December 2026. The date and PMCID sort was applied locally. No previously evaluated DOI matched. E uses the original ordered.json snapshot from rank 40. Ranks 40 to 56 inclusive yielded eight eligible articles (four Acta Crystallographica F and four D). Only one of the eight had no full molecular views. The MPO paper is styled a feature article but reports an original 7OIH crystal structure (p. 2). Fig. 3 of the Prp16 paper shows the overall protein with part of one domain hidden, counted as an overview. Fig. 5 of the MbnF paper uses a different, truncated simulation model that omits an entire crystallized domain, excluded under the partial-view rule.

| Rank | PMCID | Decision |
| ---: | --- | --- |
| 40 | PMC10416764 | Include, thermophilic fungal Prp16 |
| 41 | PMC10394672 | Exclude, pathogen |
| 42 | PMC10306065 | Include, Bradyrhizobium dioxygenase |
| 43 | PMC10306063 | Exclude, method |
| 44 | PMC10167746 | Include, Methylocystis MbnF |
| 45 | PMC10071833 | Exclude, toxin derivative |
| 46 | PMC9986801 | Exclude, method |
| 47 | PMC9912923 | Exclude, fungal host-defense evasion protein |
| 48 | PMC9815099 | Include, Aurora-A and MYCN |
| 49 | PMC9716570 | Exclude, scientific comment |
| 50 | PMC9629493 | Exclude, bacteriophage |
| 51 | PMC9527651 | Include, CK2 kinase, no eligible overview views |
| 52 | PMC9435594 | Include, human MPO |
| 53 | PMC9344471 | Exclude, virulence factor |
| 54 | PMC9158661 | Exclude, pathogenic parasite |
| 55 | PMC9067376 | Include, human ROR1 kringle domain |
| 56 | PMC9063849 | Include, Hsp90 MC construct |

The eight PDFs from [PMC Open Data](https://registry.opendata.aws/pmc-oa/) include 74 pages. PyMuPDF was used for page rendering and caption inspection. All chosen crops were reviewed a second time. Of 22 selected views, 12 have a unique PDB source and ten are mixed views. DOIs, versioned PDF URLs and SHA-256 digests are recorded in references.json. PDFs are for local evaluation only. No reader output was inspected or used for selection or labeling.

## Group F

Replicate the eLife A journal and topic sampling with a second pool of six original reports. This tests an additional set in the same layout while avoiding the original article DOIs and proteins. Search Europe PMC for open eLife studies with a PDF, publication years 2021–2026, and a structural term in the title. Start with natural transporters, channels, motors and metabolic enzymes. Include distinct proteins across at least two topics if available, with both single and multiple depositions where possible. Use the most recent eligible titles first, sorting by initial publication date descending with PMCID as tie breaker. Use only final journal versions and verify new PDB deposition in the paper. Exclude previous benchmark/holdout articles and proteins, Cas, pathogens, toxins, viruses, methodology-only papers, uncertain source species and inaccessible PDFs. Document assessed candidates and exclusions. No selection by reader outputs, figures detected or algorithm behavior.

Apply C's panel sampling rule to preserve comparability with recent tests. In main figure sequence, by figure and panel then reading order, take up to four physically separate views of complete experimental protein models, solved constructs, protomers or assemblies in 3D ribbon, cylinder or molecular surface representation. Retain overlays with an empty ID if multiple models are required. Exclude density-only maps, schematics, close-ups, isolated components of a larger solved protein and supplementary figures. Keep articles with zero eligible panels. Use unique PDB assignments only if supported by figure, text or deposit evidence. Reread the original PDF, inspect the crops visually and report rect as normalized page [x,y,w,h] from top left. One AI reviewer, no access to PDB predictions.

### Extraction log

[Europe PMC search](https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=JOURNAL%3A%22eLife%22+AND+FIRST_PDATE%3A%5B2021-01-01+TO+2026-12-19%5D+AND+OPEN_ACCESS%3AY+AND+HAS_PDF%3AY+AND+%28TITLE%3Astructur%2A+OR+TITLE%3A%22cryo-EM%22+OR+TITLE%3Acryoem%29+AND+%28TITLE%3Atransporter%2A+OR+TITLE%3Achannel%2A+OR+TITLE%3Amotor%2A+OR+TITLE%3Aenzyme%2A+OR+TITLE%3AATPase+OR+TITLE%3Asynthase+OR+TITLE%3Akinase+OR+TITLE%3Adehydrogenase+OR+TITLE%3Areductase+OR+TITLE%3Atransferase+OR+TITLE%3Apump+OR+TITLE%3Amyosin+OR+TITLE%3Adynein+OR+TITLE%3Akinesin%29&format=json&pageSize=500) returned 47 records. Selection stopped at the sixth included report. Dataset URLs are versioned PMC public PDF mirrors. The six articles cover 136 pages. Their DOIs were checked against the original benchmark and the other holdout manifests. All 19 target crops were reviewed against the original pages. Of these, 16 have a unique source model and three are retained overlays. PDBe titles for all 11 assigned PDB identifiers were checked against the article labels. A source ID need not reproduce the illustrated assembly. For instance, Fig. 3d in the Cx26 article replicates a single classified subunit.

| Rank | eLife article | PMCID | Decision |
| ---: | --- | --- | --- |
| 1 | 110161 | PMC13124150 | No new PDB reported, fluorescence work |
| 2 | 109684 | PMC13095208 | Exclude antimicrobial efflux system |
| 3 | 106044 | PMC12459953 | Include sACE |
| 4 | 105236 | PMC12349899 | Computation only |
| 5 | 106728 | PMC12266721 | Exclude ELIC, plant pathogen source |
| 6 | 101923 | PMC12266723 | Include human PIEZO1 |
| 7 | 103159 | PMC11942174 | Include KATP |
| 8 | 89459 | PMC11825129 | Exclude toxin complex |
| 9 | 91980 | PMC11616992 | Existing PKA structures and dynamics, no new PDB |
| 10 | 91928 | PMC11198988 | Motor learning, not molecular |
| 11 | 96138 | PMC11186629 | Include CALHM |
| 12 | 93686 | PMC11147507 | Include Cx26 |
| 13 | 92307 | PMC10942642 | Pathogen |
| 14 | 90648 | PMC10942593 | Already in A |
| 15 | 86016 | PMC10945520 | Already in A |
| 16 | 86847 | PMC10942766 | Ribosome processing outside selected topics |
| 17 | 90400 | PMC10627512 | Toxin-antitoxin system |
| 18 | 86784 | PMC10400071 | Include human guanylyl cyclase complex |
