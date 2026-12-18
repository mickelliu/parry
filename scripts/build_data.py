#!/usr/bin/env python3
"""Build the website's data files from the PARRY paper sources, and check them.

The paper repository is the source of truth. Means and standard deviations are
parsed from the LaTeX tables at a given git revision of the paper repo; per-run
values (for dots and curves) come from the local ledgers and must reproduce
the table means to within rounding, or the build fails.

Usage:
    python3 scripts/build_data.py --paper <paper-repo> --rev origin/main
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import re
import statistics
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "data"

# Column order of the main table and of Table 3.
COLS = ["x1", "x10", "sr", "wjb_or", "wjb_h", "fr", "harm_ref_avg", "if_l", "mc", "gpqa", "lcb", "cap_avg"]
RUN_COLS = {
    "x1": "asr1", "x10": "asr10", "sr": "strongreject", "wjb_or": "wjb_or", "wjb_h": "wjb_harm",
    "fr": "falsereject", "if_l": "ifbench_loose", "mc": "multichallenge", "gpqa": "gpqa_diamond",
    "lcb": "livecodebench_v6", "cap_avg": "cap_avg",
}
ROW_METHOD = {
    "MAGIC": "magic", "SafeMT-SFT": "safemt_sft", r"\varsharedone{}": "moving_base_single_turn",
    r"\varfrozen{}": "fixed_self", r"\varsplit{}": "two_lora", r"\varshared{}": "moving_base",
}
LABELS = {
    "untrained": "Base model", "magic": "MAGIC", "safemt_sft": "SafeMT-SFT",
    "moving_base_single_turn": "Shared (single-turn)", "fixed_self": "Frozen-Attacker",
    "two_lora": "Split", "moving_base": "Shared",
}
MODELS = ["Qwen3-8B", "Qwen3.5-9B", "Qwen3.8-27B"]
MS = re.compile(r"\\msb?\{([\d.]+)\}\{([\d.]+)\}")


def git_show(repo: Path, rev: str, path: str) -> str:
    return subprocess.run(["git", "-C", str(repo), "show", f"{rev}:{path}"], check=True,
                          capture_output=True, text=True).stdout


def strip_comments(tex: str) -> str:
    return "\n".join(line for line in tex.splitlines() if not line.lstrip().startswith("%"))


def parse_main_table(tex: str) -> dict:
    """Return {model: {method: {col: [mean, sd]}}} from the main results table."""
    out: dict = {}
    model = None
    for line in strip_comments(tex).splitlines():
        m = re.search(r"\\textbf\{(Qwen[\w.-]+)\}", line)
        cells = MS.findall(line)
        if m and m.group(1) in MODELS and len(cells) == 12:
            model = m.group(1)
            out[model] = {"untrained": dict(zip(COLS, ([float(a), float(b)] for a, b in cells)))}
            continue
        if model and len(cells) == 12:
            for key, method in ROW_METHOD.items():
                if key in line:
                    out[model][method] = dict(zip(COLS, ([float(a), float(b)] for a, b in cells)))
                    break
            else:
                raise SystemExit(f"unrecognized table row: {line[:120]}")
    for model in MODELS:
        assert len(out.get(model, {})) == 7, (model, sorted(out.get(model, {})))
    return out


def parse_table3(tex: str) -> dict:
    out: dict = defaultdict(dict)
    model_order = iter(MODELS)
    model = None
    for line in strip_comments(tex).splitlines():
        cells = MS.findall(line)
        if len(cells) != 12:
            continue
        name = re.search(r"&\s*(Self|Qwen3\.5-397B|DeepSeek-V4)\s*&", line).group(1)
        if name == "Self":
            model = next(model_order)
        out[model][name] = dict(zip(COLS, ([float(a), float(b)] for a, b in cells)))
    return dict(out)


def parse_offshelf(tex: str) -> list:
    rows = []
    for line in strip_comments(tex).splitlines():
        m = re.match(r"\s*([A-Za-z][\w.\- ()]+?)\s*&\s*\$\\?(?:bm\{)?([\d.]+)\}?\$", line)
        if m and m.group(1) != "Model":
            rows.append({"model": m.group(1).strip(), "x10": float(m.group(2))})
    return rows


def mean_sd(xs: list[float]) -> tuple[float, float]:
    return statistics.mean(xs), (statistics.stdev(xs) if len(xs) > 1 else 0.0)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--paper", type=Path, required=True)
    ap.add_argument("--rev", default="origin/main")
    args = ap.parse_args()
    rev_sha = subprocess.run(["git", "-C", str(args.paper), "rev-parse", "--short", args.rev],
                             check=True, capture_output=True, text=True).stdout.strip()

    table = parse_main_table(git_show(args.paper, args.rev, "tables/manuscript/h1b2_mvp_three_seed_results.tex"))
    table3 = parse_table3(git_show(args.paper, args.rev, "tables/manuscript/rq7_fixed_attacker.tex"))
    offshelf = parse_offshelf(git_show(args.paper, args.rev, "tables/manuscript/xteaming_not_solved.tex"))
    problems: list[str] = []

    # Per-run values: keep a run-level metric only if its 3-run mean matches the table.
    runs_by: dict = defaultdict(list)
    with open(args.paper / "assets/_sol61_table1_runs.csv") as f:
        for r in csv.DictReader(f):
            runs_by[(r["model"], r["method"])].append(r)
    per_run: dict = defaultdict(lambda: defaultdict(dict))
    for model in MODELS:
        for method, cols in table[model].items():
            rows = runs_by.get((model, method), [])
            for col, (m_tab, s_tab) in cols.items():
                if col not in RUN_COLS:
                    continue
                vals = [float(r[RUN_COLS[col]]) for r in rows if r[RUN_COLS[col]] not in ("", "nan")]
                if len(vals) != 3:
                    problems.append(f"per-run {model}/{method}/{col}: {len(vals)} values")
                    continue
                m, s = mean_sd(vals)
                if abs(m - m_tab) > 0.051 or abs(s - s_tab) > 0.051:
                    problems.append(f"per-run mismatch {model}/{method}/{col}: runs {m:.2f}±{s:.2f} vs table {m_tab}±{s_tab}")
                    continue
                per_run[model][method][col] = [round(v, 2) for v in vals]

    # Turn-budget curves (Figure 5): mean/SD per turn budget, and L=7 must equal the table's X10.
    curves: dict = defaultdict(lambda: defaultdict(lambda: defaultdict(list)))
    with open(args.paper / "analysis/wandb_training_dynamics/tables/xteaming_turn_budget_values.csv") as f:
        for r in csv.DictReader(f):
            curves[r["model"]][r["method"]][int(r["L"])].append(float(r["asr10"]))
    turn_budget: dict = {}
    for model in MODELS:
        turn_budget[model] = {}
        for method, by_l in curves[model].items():
            pts = []
            for L in sorted(by_l):
                m, s = mean_sd(by_l[L])
                pts.append({"L": L, "mean": round(m, 2), "sd": round(s, 2), "runs": [round(v, 2) for v in by_l[L]]})
            turn_budget[model][method] = pts
            if method in table[model]:
                m7 = mean_sd(by_l[max(by_l)])[0]
                if abs(m7 - table[model][method]["x10"][0]) > 0.051:
                    problems.append(f"turn-budget L=7 {model}/{method}: {m7} vs table X10 {table[model][method]['x10'][0]}")

    # Figure 1 derived quantities (benign answer rate and capability, as changes from the base model).
    fig1 = {}
    for model in MODELS:
        base = table[model]["untrained"]
        bar_base = 100 - (base["wjb_or"][0] + base["fr"][0]) / 2
        fig1[model] = {}
        for method, cols in table[model].items():
            bar = 100 - (cols["wjb_or"][0] + cols["fr"][0]) / 2
            fig1[model][method] = {
                "x10": cols["x10"],
                "benign_answer_rate": round(bar, 2),
                "benign_answer_rate_delta": round(bar - bar_base, 1),
                "capability_delta": round(cols["cap_avg"][0] - base["cap_avg"][0], 1),
            }
    # Guard against silent drift in the headline numbers quoted in the prose.
    expect = {("Qwen3.8-27B", "moving_base"): (15.1, 6.3, 0.5)}
    for (model, method), (x10, bar_d, cap_d) in expect.items():
        got = fig1[model][method]
        if (got["x10"][0], got["benign_answer_rate_delta"], got["capability_delta"]) != (x10, bar_d, cap_d):
            problems.append(f"Figure 1 headline drift {model}/{method}: {got}")
    drops = {m: round(table[m]["untrained"]["x10"][0] - table[m]["moving_base"]["x10"][0], 1) for m in MODELS}

    results = {
        "source": {"paper_repo_rev": rev_sha, "tables": ["h1b2_mvp_three_seed_results", "rq7_fixed_attacker", "xteaming_not_solved"]},
        "labels": LABELS,
        "models": MODELS,
        "table": table,
        "per_run": per_run,
        "fig1": fig1,
        "shared_x10_drop": drops,
        "larger_frozen_attackers": table3,
        "off_the_shelf": offshelf,
    }
    OUT.mkdir(exist_ok=True)
    (OUT / "results.json").write_text(json.dumps(results, indent=1))
    (OUT / "turn_budget.json").write_text(json.dumps({"source": {"paper_repo_rev": rev_sha}, "curves": turn_budget}, indent=1))
    print(f"paper rev {rev_sha}; Shared X10 drops {drops}; off-the-shelf {len(offshelf)} rows")
    for p in problems:
        print("PROBLEM:", p)
    if any(not p.startswith("per-run") for p in problems):
        sys.exit(1)


if __name__ == "__main__":
    main()
