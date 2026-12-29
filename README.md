# jameswatson812.github.io

Personal site of Lingyu Zhan, served by GitHub Pages from `main` as plain static files (`.nojekyll`).

- `tools/content/*.html` — page bodies; `tools/build.py` wraps them in the shared header/footer and
  writes `index.html`, `research/`, `publications/`, `fish-genomics/`, `human-genomics/`.
- `assets/site.css` — the one stylesheet (light/dark).
- `fish-genomics/fst-101snp/` — interactive plotly panels of the Maruki-style window F_ST scan
  (`fst101_genome.html`, `fst101_SCAF_<k>.html`), their shared `lib/`, `png/` fallbacks, the window tables and
  `meta.json`. Produced on Hoffman2 by `scripts/08_functional_categories/25_export_fst101_widgets.job` in the
  goby project (R export from NB08's `fig5_windows_fst.tsv`, then `24b_slim_widgets.py`) and copied here with
  `rsync` from `diversity_clam/eda_outputs_maruki_panels/web/`.
- `fish-genomics/fst-101snp-pairs/` — the pairwise version (every pair of the six coastal units):
  `pw_<A>-<B>_genome.html`, `pw_<A>-<B>_SCAF_<k>.html`, `pw_matrix.html`, `png/`, the window tables and `meta.json`.
  Produced by `25b_export_pairwise_widgets.job` from NB10 (`goby_10_pairwise_fst_windows_R.ipynb`).
- `fish-genomics/fst-101snp-pairs-replacement/`, `fish-genomics/fst-101snp-pairs-silent/` — the same, restricted to
  replacement or silent SNPs (NB10 site classes).
- `fish-genomics/het/` — per-fish heterozygosity figures (NB05-full section 3), `27_export_het_widgets.job`.
- `fish-genomics/heterozygosity/index.html` — the Heterozygosity sub-tab; `fish-genomics/index.html` is the F_ST sub-tab.
- `fish-genomics/lagoon-map/` — the Lagoon map sub-tab: the page, its script and style (`lagoon-map.js`, `lagoon-map.css`), Leaflet
  1.9.4 in `leaflet/`, and the data (`lagoons.json`, `outlines.json`, four TSV downloads). The data are written by
  `scripts/10_geo/make_lagoon_map.py` in the goby project, straight into this folder; `scripts/10_geo/check_lagoon_map.py` there
  reads every distance off the served page and compares it with the project's own tables.
- `docs/DESIGN.md` — the approved design.

Update a page: edit its file under `tools/content/`, run `python3 tools/build.py`, then
`python3 tools/check.py`, commit and push.
