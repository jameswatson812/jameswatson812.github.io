# Personal site design (approved 2026-09-25)

Rebuild of https://jameswatson812.github.io as a plain static site, with a Fish genomics tab that
publishes the interactive 1 kb sliding-window F_ST figures from the tidewater goby project.

## Decisions
- **Foundation:** hand-written HTML + one CSS file, no Jekyll, no build on GitHub (`.nojekyll`).
  `tools/build.py` stamps the shared header/footer onto `tools/content/*.html`; output pages are committed.
- **Repo and storage:** the existing `jameswatson812/jameswatson812.github.io` repository (branch `main`,
  Pages already enabled) is kept, its dead Hexo remnants removed. The working copy lives on the Google
  Drive mount at `My Drive/github/jameswatson812.github.io/` so the site is backed up with the rest of
  the user's files.
- **Tabs:** Home | Research | Publications | Fish genomics | Human genomics. Home carries the name,
  affiliation and a one-line background; Research, Publications and Human genomics are placeholders.
- **Fish genomics page:** intro to the study and the 1 kb window F_ST analysis with its key numbers, the
  genome-wide interactive overview embedded at the top, a scaffold menu (SCAF_1..22) that swaps a second
  panel loaded on demand, download links for the outlier and full window tables, static PNG fallbacks.
- **Figures:** exported on Hoffman2 by `24_export_fst_widgets.job` from the window table that
  `goby_09_fst_windows_1kb_R.ipynb` writes, using the notebook's plotting code. Widgets are saved with
  `selfcontained = FALSE` so one `lib/` directory (~4 MB) serves all 23 panels; the genome overview uses
  one WebGL trace per scaffold with integer coordinates (kb, F_ST per mille; axes relabelled) because
  plotly's JSON writer prints doubles to 50 digits, and `24b_slim_widgets.py` collapses the per-point copies
  of scalar hover attributes that plotly for R emits (23 MB -> 7.8 MB for the overview). Served under
  `fish-genomics/fst-1kb/`.
- **Verification:** `tools/check.py` (links resolve, titles present, size limits) before every push;
  after the push, HTTP 200 on every tab and a browser check that the widgets render and hover works.

## Not in scope
Email address on the home page (left off until the owner says so), per-scaffold PNGs embedded in the
page (linked only), the notebook's own 163 MB size (a `partial_bundle()` fix in the generator is a
separate follow-up).

## Revision 2026-09-25: 101-SNP windows replace the 1 kb scan
The 1 kb physical windows (234,379 points) were judged too dense to read. The Fish genomics tab now
shows the Maruki-style scan from NB08 instead: non-overlapping windows of 101 consecutive SNPs with
North-metapopulation MAF >= 0.1 (1,010 windows, one dot each), outliers by the paper's bin-wise t rule.
Same page structure and pipeline; the export reads `eda_outputs_maruki_panels/fig5_windows_fst.tsv`
(`25_export_fst101_widgets.job`) and the page's numbers come from its `meta.json`, including NB08's
printed SNP counts extracted from the executed notebook. The "How to read these" section was replaced
by "SNPs and windows used here": samples, site filters, frequency filter, window rule and totals.
The 1 kb panels were removed from the site; they remain in git history and on the cluster under
`eda_outputs_fst_windows_1kb/web/`.

## Revision 2026-09-26: pairwise scans between coastal units
User request: the same window design for every pair of coastal units. NB10
(`goby_10_pairwise_fst_windows_R.ipynb`) computes, for each of the 15 pairs of the six units (South
Coast included), Weir-Cockerham theta with K = 2 over SNPs with >= 5 fish genotyped in both units and
pooled MAF >= 0.1, in non-overlapping 101-SNP windows, with the bin-wise outlier rule applied per pair.
`25b_export_pairwise_widgets.job` exports a genome overview and per-scaffold panels for every pair plus
a genome-wide F_ST matrix; the page gets a "Pairwise scans" section with pair and scaffold menus, a
summary table filled from `meta.json`, and the downloads. Only genome-wide PNGs are kept as fallbacks
(one per pair); per-scaffold PNGs would be 330 files for little gain.

## Revision 2026-09-26 (b): sub-tabs, heterozygosity, site classes
- Fish genomics pages now carry a sub-tab bar: "F_ST scans" (`fish-genomics/`) and "Heterozygosity"
  (`fish-genomics/heterozygosity/`), rendered by `fish_subnav()` in `tools/build.py`.
- Heterozygosity: the two per-fish silent-site figures of NB05-full section 3 (by unit, by subunit,
  coloured by sampling era) exported by `27_export_het_widgets.job` into `fish-genomics/het/`.
- Pairwise scans: NB10 now runs three site classes (all, replacement, silent), each exported by
  `25b_export_pairwise_widgets.job` into `fish-genomics/fst-101snp-pairs[-replacement|-silent]/`; the
  page's pairwise section has a site-class switch that swaps the matrix, the summary table and the panels.
  A pair without a complete window gets a placeholder overview so every URL the page can build exists.

## Correction 2026-10-06
The southern species is *Eucyclogobius kristinae* (Swift et al. 2016, PLoS ONE 11:e0158543); earlier text said "E. kefauveri", a name that does not exist.

## Revision 2026-10-29: Mitochondria sub-tab
User request: publish the cohort pairwise mitochondrial-difference heatmap of NB11
(`goby_11_mtdna_eda_R.ipynb`, section 4). The notebook's heatmap cell exports the figure itself into
`eda_outputs_mtdna/web/` (a plotly heatmap trace over the raw counts with a square-root colour scale, saved
with `selfcontained = FALSE` beside its `lib/`, plus the PNG, the two tables and `meta.json`); the folder is
copied to `fish-genomics/mt/`. The page `fish-genomics/mitochondria/` (content `tools/content/fish-mt.html`,
tokens from `mt_tokens()`) is the third Fish genomics sub-tab. The figure shows the fish of the 303 nuclear
analysis set only, ordered by the along-coast distance of each lagoon from `coastal_distance_site.tsv`.

## Revision 2026-12-29: Lagoon map sub-tab
User request: a map of all lagoons with the coastal units and subunits marked; clicking a lagoon lists its distance to every
other one beside the map; the distance along the coast of each unit; distances for subunits; lagoon size. A separate page, not a
notebook figure.
- **Page:** `fish-genomics/lagoon-map/` (content `tools/content/fish-map.html`, tokens from `map_tokens()`), the fourth Fish genomics
  sub-tab. Hand-written JavaScript over a local copy of Leaflet; the base map is USGS The National Map (public domain, no key).
- **One selection, three views:** map, side list and the coast laid out straight all draw from the same selection. A lagoon, a
  subunit or a unit can be selected; each has its own address (`#rincon-creek`, `#CO03`, `#conception`).
- **Distances** are those of the project's along-coast tables. Eleven lagoons whose point in those tables was 1 to 7 km from the
  lagoon were measured again by the same rule; the page names them and `lagoons.tsv` carries both positions.
- **Colours** are the project's six unit colours, as in the notebooks and the Mitochondria page.
- **Cache:** the script, style and data are requested with a version tag that `build.py` derives from their contents.
