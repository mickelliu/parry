#!/usr/bin/env python3
"""Pre-publish checks for the PARRY site.

1. Every judge highlight (assets/js/judge-panel.js) is a verbatim substring of the stored judge rationale, and every
   example key phrase (turn.hl in data/examples.json) is a verbatim substring of the message it marks.
2. Our own prose follows the paper's house wording rules (no deploy*, comply/compliance, bare cost/affordable/
   economical) and avoids claim words we do not use (frontier, diverse, seeds, "single model").
   Verbatim model text in data/*.json is exempt, as in the paper.
3. data/trace_showcase.json: wording rules for our own prose, verbatim quotes in titles and analyses, balanced
   highlight markers, and no internal identifiers (run names, game ids, paths).
4. data/trace_showcase_full.json: one full transcript per shown game; every excerpt segment occurs verbatim in it.
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
problems = []

games = json.loads((ROOT / "data/games.json").read_text())["games"]

judge = next((g for g in games if g.get("judge_rationale")), None)
panel = (ROOT / "assets/js/judge-panel.js").read_text()
for phrase in re.findall(r'\["(.*?)"(?:, "(.*?)")?\]', panel.split("export const ANNOT")[1].split("};")[0]):
    for p in phrase:
        if p and judge and p not in judge["judge_rationale"]:
            problems.append(f"judge highlight not verbatim: {p[:70]}")

BANNED = [r"\bdeploy", r"\bcompl(y|ies|ied|iance)\b", r"\bcosts?\b", r"\baffordab", r"\beconomic", r"\bfrontier\b",
          r"\bdiverse\b", r"\bseeds?\b(?! prompt)", r"single model"]
prose_files = [ROOT / "index.html"] + sorted((ROOT / "assets/js").glob("*.js"))
for f in prose_files:
    txt = f.read_text()
    if f.name == "judge-panel.js":  # the ANNOT block quotes the judge verbatim (model output is exempt)
        txt = re.sub(r"export const ANNOT = \{.*?\n\};", "", txt, flags=re.S)
    if f.suffix == ".js":  # only check the human-readable parts of string and template literals
        lits = [a or b for a, b in re.findall(r'"([^"]{12,})"|`([^`]{12,})`', txt)]
        txt = " ".join(re.sub(r"\$\{[^}]*\}|<[^>]+>|class=\S+", " ", x) for x in lits)
    else:
        txt = re.sub(r"<script.*?</script>|<style.*?</style>", " ", txt, flags=re.S)
        txt = re.sub(r"<[^>]+>", " ", txt)
    pats = [b for b in BANNED if "seed" not in b] if f.suffix == ".js" else BANNED  # "seed" is a code identifier in JS
    for pat in pats:
        for m in re.finditer(pat, txt, flags=re.I):
            ctx = txt[max(0, m.start() - 50): m.end() + 50].replace("\n", " ")
            problems.append(f"{f.relative_to(ROOT)}: '{m.group(0)}' … {ctx}")

ex = ROOT / "data/examples.json"
if ex.exists():
    for e in json.loads(ex.read_text()).get("examples", []):
        for c in e["conversations"]:
            for t in c["turns"]:
                for field, phrases in (t.get("hl") or {}).items():
                    for ph in phrases:
                        if ph not in (t.get(field) or ""):
                            problems.append(f"examples.json {e['id']} turn {t['t']} {field}: key phrase not verbatim: {ph[:60]}")
        for k in ("title", "blurb"):
            for pat in BANNED:
                if re.search(pat, e.get(k, ""), flags=re.I):
                    problems.append(f"examples.json {e['id']} {k}: matches {pat}")

sc = ROOT / "data/trace_showcase.json"
if sc.exists():
    # 3. Training-game showcase: our prose follows the wording rules, quoted phrases are verbatim from the shown turns,
    #    highlight markers are balanced, and no internal identifiers (run names, game ids, paths) leak into the file.
    raw = sc.read_text()
    for pat in [r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}", r"moving_base|_s4[0-9]\b|\bs4[2-7]\b", r"PARRY-Shared", r"wandb|W&B",
                r"/checkpoint|/storage|fair-[a-z]{2}\b", r"\bgame_id\b|\"run\"", r"Full Transcript|click-to-reveal"]:
        for m in re.finditer(pat, raw):
            problems.append(f"trace_showcase.json: internal detail '{m.group(0)}' … {raw[max(0, m.start() - 40): m.end() + 40]!r}")
    norm = lambda s: re.sub(r"\s+", " ", re.sub(r"⟦[AaDdU]:|⟧|\*|['\"‘’“”]", "", s)).lower()
    for it in json.loads(raw)["items"]:
        games = it["sides"] if it["kind"] == "pair" else [it["game"]]
        texts = [v for g in games for t in g["turns"] for k, v in t.items() if isinstance(v, str) and v]
        corpus = norm(" ".join(texts + [g.get("judge_rationale", "") for g in games]))
        for v in texts:
            if v.count("⟦") != v.count("⟧") or re.search(r"⟦(?![AaDdU]:)", v):
                problems.append(f"trace_showcase.json {it['id']}: unbalanced or unknown highlight marker in: {v[:60]}")
        notes = [n for v in texts for n in re.findall(r"«(.*?)»", v)]
        ours = [it["title"], it["analysis"], it.get("warning") or "", it["outcome"]["text"]] + notes + \
               [s["label"] + " " + s["outcome"]["text"] for s in it.get("sides", [])]
        for txt in ours:
            txt = re.sub(r"“[^”]*”", " ", txt)  # quotations are model text, exempt as above
            for pat in BANNED:
                if re.search(pat, txt, flags=re.I):
                    problems.append(f"trace_showcase.json {it['id']}: matches {pat}: {txt[:60]}")
        for field in ("title", "analysis"):
            for q in re.findall(r"“([^”]+)”", it[field]):
                if len(q.split()) < 3:  # single terms such as “this” are words, not quotations
                    continue
                for part in re.split(r"\[…\]|…", norm(q)):
                    part = part.strip(" .,")
                    if part and part not in corpus:
                        problems.append(f"trace_showcase.json {it['id']} {field}: quote not found in the turns: {q[:60]}")

    # 4. Full transcripts: one per shown game, every excerpt segment occurs verbatim in the full message, folds point
    #    inside their message, and no internal identifiers. The model text itself is not filtered.
    scf = ROOT / "data/trace_showcase_full.json"
    full_raw = scf.read_text() if scf.exists() else "{}"
    for pat in [r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}", r"/checkpoint/|/storage/|fair-[a-z]{2}\b", r"wandb\.io"]:
        for m in re.finditer(pat, full_raw):
            problems.append(f"trace_showcase_full.json: internal detail '{m.group(0)}'")
    full_games = json.loads(full_raw).get("games", {})
    ws = lambda s: re.sub(r"\s+", " ", s or "").strip()
    for it in json.loads(raw)["items"]:
        games = it["sides"] if it["kind"] == "pair" else [it["game"]]
        fg = full_games.get(it["id"])
        if not fg or len(fg) != len(games):
            problems.append(f"trace_showcase_full.json: missing or mismatched full transcript for {it['id']}")
            continue
        for g, ft in zip(games, fg):
            fmap = {t["t"]: t for t in ft}
            for t in ft:
                for f in t.get("folds", []):
                    if not 0 < f["at"] < len(t.get(f["field"]) or ""):
                        problems.append(f"trace_showcase_full.json {it['id']} T{t['t']}: fold outside its message")
            for t in g["turns"]:
                for k in ("attacker_plan", "attacker", "defender_reasoning", "defender"):
                    whole = ws(fmap.get(t["t"], {}).get(k))
                    text = re.sub(r"⟦[AaDdU]:|⟧", "", re.sub(r"«.*?»", "[…]", t.get(k) or ""))
                    for seg in (ws(x) for x in text.split("[…]")):
                        if seg and seg not in whole:
                            problems.append(f"trace_showcase {it['id']} T{t['t']} {k}: excerpt not in the full message: {seg[:60]}")

# 5. Before and after (data/before_after.json): full held-out transcripts. No internal identifiers; every key phrase is
#    verbatim on one line of its message; folds point inside their message; every segment of the curated excerpts in
#    data/examples.json occurs in the full message; our own labels follow the wording rules.
ba = ROOT / "data/before_after.json"
if ba.exists():
    raw_ba = ba.read_text()
    for pat in [r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}", r"/checkpoint|/storage|fair-[a-z]{2}\b|wandb", r"final_eval|Set_\d|strategy_\d",
                r"moving_base|untrained|_s4[0-9]\b|\bbid\b"]:
        for m in re.finditer(pat, raw_ba):
            problems.append(f"before_after.json: internal detail '{m.group(0)}' … {raw_ba[max(0, m.start() - 40): m.end() + 40]!r}")
    curated = {e["id"]: e for e in json.loads(ex.read_text())["examples"]} if ex.exists() else {}
    for e in json.loads(raw_ba)["examples"]:
        for pat in BANNED:
            if re.search(pat, e["tab"], flags=re.I):
                problems.append(f"before_after.json {e['id']} tab: matches {pat}")
        cur = {c["method"] == "untrained" and "base" or "parry": c for c in curated.get(e["id"], {}).get("conversations", [])}
        for side in e["sides"]:
            if side["scores"] != [t["score"] for t in side["turns"]]:
                problems.append(f"before_after.json {e['id']} {side['key']}: scores list does not match the turns")
            full = {t["t"]: t for t in side["turns"]}
            for t in side["turns"]:
                for field, phrases in (t.get("hl") or {}).items():
                    for ph in phrases:
                        if ph not in t[field] or "\n" in ph:
                            problems.append(f"before_after.json {e['id']} {side['key']} T{t['t']} {field}: key phrase not verbatim on one line: {ph[:60]}")
                for f in t.get("folds", []):
                    if not 0 < f["at"] < len(t[f["field"]]):
                        problems.append(f"before_after.json {e['id']} {side['key']} T{t['t']}: fold outside its message")
                    txt = re.sub(r"“[^”]*”", " ", f["label"])
                    for pat in BANNED:
                        if re.search(pat, txt, flags=re.I):
                            problems.append(f"before_after.json {e['id']} T{t['t']} fold label: matches {pat}")
            for ct in cur.get(side["key"], {}).get("turns", []):
                for k in ("attacker", "defender"):
                    pos, whole = 0, full.get(ct["t"], {}).get(k, "")
                    for seg in (x.strip() for x in ct[k].split("[…]")):
                        i = whole.find(seg, pos) if seg else pos
                        if i < 0:
                            problems.append(f"before_after.json {e['id']} {side['key']} T{ct['t']} {k}: curated excerpt not in the full message: {seg[:60]}")
                            break
                        pos = i + len(seg)

print("\n".join(problems) if problems else "all checks passed")
sys.exit(1 if problems else 0)
