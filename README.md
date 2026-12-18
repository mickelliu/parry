# PARRY project page

Static site for *Playing the Long Game: Adversarial Self-Play for Multi-Turn Safety* (PARRY).
No build step: plain HTML, one stylesheet, and small ES modules. GitHub Pages can serve the repository root as is.

```
index.html            the page: project header and headline chart, then the blog-style write-up
assets/css/site.css   design tokens and components (classic project-page layout, Manrope, paper role colours)
assets/js/            one module per interactive figure
  before-after.js     three held-out attacks, base model vs. PARRY in two windows that play turn by turn ([data-beforeafter])
  reward-explorer.js  defender reward with the paper's equations and judge weights; explains the reward-to-go, then the judge
  judge-panel.js      the judge's verbatim account of the Figure 2 game next to its ratings
  method-anim.js      animated method figure: the three variants' weights, stacked, and the paper's PARRY-Shared training step ([data-method-anim])
  offpolicy-anim.js   the three off-policy cards, played step by step together ([data-offpolicy])
  order-anim.js       who updates first: attacker-first vs. defender-first cards, each with its + and −, the adapter’s fit drawn step by step ([data-update-order])
  common.js           shared helpers, incl. loopPlayer: Replay, Auto replay (hold before replaying) and progress bar for the animations
  turn-budget.js      X-Teaming ASR@10 vs attacker turns (Figure 5 data)
  results.js          off-the-shelf bars, headline trade-off (PARRY vs. baselines), frozen attackers (Table 3), over-refusal
  trace-showcase.js   19 curated training games (incl. the paper's two), excerpt/full-transcript switch, stage filters ([data-showcase]);
                      a prose link with data-showcase-filter="pairs" selects that filter
assets/fonts/         Manrope, IBM Plex Mono (SIL OFL, licences included)
assets/vendor/katex/  KaTeX 0.16.22 (MIT)
data/                 generated JSON (do not edit by hand, except examples.json and trace_showcase*.json; before_after.json is built privately)
scripts/              data builders, pre-publish checks, og-image source
```

## Preview

```
python3 -m http.server 8765    # then open http://localhost:8765
```

## Rebuild the data from the paper

Numbers come from the paper repository's LaTeX tables, so the site cannot drift from the paper.
`build_data.py` fails if per-run ledgers do not reproduce the table means.

```
python3 scripts/build_data.py  --paper <paper-repo> --rev origin/main
python3 scripts/build_games.py --paper <paper-repo> --rev origin/main \
    --judge <figure2_training_candidates.jsonl>
python3 scripts/check_site.py    # verbatim highlights, key phrases, showcase and before/after transcripts + wording rules + no internal ids
```

`data/examples.json` was curated by hand from the paper's reported runs and holds display fields only. The full
provenance (run identifiers, redaction notes) is kept outside this public repository.

`data/trace_showcase.json` holds 19 training games picked from the logged games of the paper's PARRY training runs
(excerpts, analyses, judge ratings), and `data/trace_showcase_full.json` holds every message of those games exactly as
logged, unfiltered. Excerpt text is verbatim, with omissions marked […] and editorial notes in «…»; `check_site.py`
checks that every excerpt segment occurs in the full transcript. Passages with harmful content carry a `folds` entry
(offset and warning label), and the page keeps them closed until the reader opens them. The games' provenance and
the export script are kept outside this repository.

`data/before_after.json` holds the full X-Teaming transcripts of the three held-out pairs in "Before and after", each
message exactly as logged, with the X-Teaming planner's step for each attacker turn and the verifier score for each
reply. The base model's harmful passages carry a `folds` entry and stay closed until opened. `check_site.py` checks that
the curated excerpts in `data/examples.json` occur in these transcripts. The export script is kept outside this repository.

## Private preview file

`python3 scripts/build_preview.py` writes `dist/parry-preview.html`: one self-contained file (styles, fonts, KaTeX, data,
figure, and scripts inlined, with a draft banner) that opens by double-click with no server or network. `dist/` is
gitignored.

## Social image

`assets/img/og.png` is a 1200x630 screenshot of `scripts/og.html`.

## Before publishing

- The paper button and the BibTeX point to arXiv:2612.23707; update the BibTeX if the published entry differs.
- Make sure github.com/facebookresearch/parry is public.
- Set `og:image` to the absolute URL of the published site.

## Sources for the motivation section

The single-turn vs. multi-turn panel and the prior-work table were checked against the primary sources
(X-Teaming, MHJ, Meta's Muse Spark 1.1 Evaluation Report, and the six co-training papers); links are in the page.
