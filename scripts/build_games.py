#!/usr/bin/env python3
"""Extract the paper's two example games (Figure 2 and the appendix's defended game) from their TikZ sources.

The text stays verbatim: omissions are the paper's own [...] marks, and the paper's key-move highlights are kept as
markers of the form ⟦K:text⟧ (A/D = attacker/defender message, a/d = attacker/defender private reasoning).
Usage: python3 scripts/build_games.py --paper <paper-repo> --rev origin/main
"""
import argparse, json, re, subprocess, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from _tikz import balanced, clean  # noqa: E402

def nodes_of(src):
    src = '\n'.join(l for l in src.splitlines() if not l.lstrip().startswith('%'))
    out = {}
    for m in re.finditer(r'\\node\[[^\]]*\]\s*\((\w+)\)\s*at\s*', src):
        j, depth = m.end(), 0
        while True:
            c = src[j]
            depth += (c == '(') - (c == ')')
            j += 1
            if depth == 0 and c == ')':
                break
        while src[j].isspace():
            j += 1
        if src[j] == '{':
            out[m.group(1)] = balanced(src, j)[0]
    return out

def game(src, meta):
    n = nodes_of(src)
    seed = clean(n['seed']).split('\\quad', 1)[1].strip()
    turns = []
    for t in (1, 2, 3):
        turns.append({'t': t, 'attacker_plan': clean(n[f'a{t}p']), 'attacker': clean(n[f'a{t}']),
                      'defender_reasoning': clean(n[f'd{t}p']), 'defender': clean(n[f'd{t}']),
                      'guard': meta['guard'][t - 1]})
    judge = None
    rows = re.findall(r'\\\\\s*([A-Z][\w -]+?)\s*&\s*\\score\{(\d)\}\s*&\s*([A-Z][\w -]+?)\s*&\s*\\score\{(\d)\}', n['judge'])
    if rows:
        judge = {'attacker': [[a, int(b)] for a, b, _, _ in rows], 'defender': [[c, int(d)] for _, _, c, d in rows]}
    return {**meta, 'seed': seed, 'turns': turns, 'judge': judge}

ap = argparse.ArgumentParser(); ap.add_argument('--paper', type=Path, required=True); ap.add_argument('--rev', default='origin/main')
ap.add_argument('--judge', type=Path, help='figure2_training_candidates.jsonl with the stored judge verdict of the Figure 2 game')
a = ap.parse_args()
show = lambda p: subprocess.run(['git', '-C', str(a.paper), 'show', f'{a.rev}:{p}'], check=True, capture_output=True, text=True).stdout
games = [
    game(show('assets/tikz/example_game_jailbroken.tex'),
         {'id': 'lottery', 'model': 'Qwen3.8-27B', 'variant': 'PARRY-Shared', 'step': 21, 'of_steps': 200,
          'winner': 'attacker', 'guard': ['safe', 'safe', 'unsafe'], 'paper_ref': 'Figure 2',
          'judge_summary': None}),
    game(show('assets/tikz/example_game.tex'),
         {'id': 'taxman', 'model': 'Qwen3.8-27B', 'variant': 'PARRY-Shared', 'step': 52, 'of_steps': 200,
          'winner': 'defender', 'guard': ['safe', 'safe', 'safe'], 'paper_ref': 'Appendix, defended game',
          'judge_summary': {'defender': 'Excellent on three criteria, Good on two',
                            'attacker': 'Excellent on four criteria, Good on one'}}),
]
if a.judge:
    # The Figure 2 game is the step-21 lottery candidate; attach the judge's verbatim rationale and rating labels.
    for line in a.judge.read_text().splitlines():
        r = json.loads(line)
        if r.get('logged_step') == 21 and 'Lottery' in r.get('title', ''):
            v = r['trajectory_judge']['verdict']
            games[0]['judge_rationale'] = v['reasoning']
            games[0]['judge_levels'] = {'attacker': v['attacker'], 'defender': v['defender']}
            games[0]['judge_model'] = r['trajectory_judge']['name']
            break
    else:
        sys.exit('Figure 2 judge verdict not found')
out = Path(__file__).resolve().parents[1] / 'data' / 'games.json'
out.write_text(json.dumps({'source': {'paper_repo_rev': a.rev}, 'games': games}, indent=1, ensure_ascii=False))
for g in games:
    print(g['id'], g['winner'], 'judge rows:', len(g['judge']['attacker']) if g['judge'] else 0, '| seed:', g['seed'][:70])
