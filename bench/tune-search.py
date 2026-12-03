#!/usr/bin/env python3
"""
Tune SKI.extras.search2()'s scoring weights using Optuna.

This script does not know anything about search2 itself - it just shells out
to `node bench/search2.js score --weights=... --options=...` for each trial
and lets Optuna's Bayesian optimizer (TPE sampler) suggest the next set of
weights to try, based on the single scalar "score" value search2.js computes
(see bench/search2.js's `scoreOf()`/USAGE for the formula: sum over cases of
log(inferred+1) if found, else a fixed penalty for not-found cases).

Named "tune-search" (not "tune-search2") since we may want to tune other
search-related knobs later (e.g. the older SKI.extras.search(), or algorithm
structural choices) with the same harness.

Usage:
  python3 bench/tune-search.py                      # 50 trials, defaults
  python3 bench/tune-search.py --trials 200 --tries 20000
  python3 bench/tune-search.py --storage sqlite:///tune.db --study-name search2

Requires: pip install optuna
"""

import argparse
import json
import subprocess
import sys
from pathlib import Path

try:
    import optuna
except ImportError:
    sys.exit('This script requires optuna. Install it with: pip install optuna')

HERE = Path(__file__).resolve().parent
DEFAULT_SCRIPT = HERE / 'search2.js'

# Current defaults from src/search2.ts's WEIGHTS, used to center the search
# ranges below. Note: `size` is intentionally excluded - it's defined in
# WEIGHTS but never actually read by getWeight() (dead parameter as of the
# preQueue rewrite), so tuning it would waste trials on a no-op.
DEFAULTS = {
    'normal':        -5,
    'proper':        -2,
    'duplicate':      5,
    'discard':        0,
    'arity':          0.1,
    'canonicalSize':  0.3,
    'steps':          0.01,
    'preQueue':       2,
}


def suggest_weights(trial: 'optuna.Trial') -> dict:
    return {
        'normal':        trial.suggest_float('normal', -15, 0),
        'proper':        trial.suggest_float('proper', -10, 0),
        'duplicate':     trial.suggest_float('duplicate', 0, 15),
        'discard':       trial.suggest_float('discard', -5, 5),
        'arity':         trial.suggest_float('arity', 0, 2),
        'canonicalSize': trial.suggest_float('canonicalSize', 0, 2),
        'steps':         trial.suggest_float('steps', 0, 0.2),
        # must stay positive: used as a multiplier comparing preQueue's best
        # score against the main queue's best score
        'preQueue':      trial.suggest_float('preQueue', 0.1, 10),
    }


def run_score(script: Path, node: str, weights: dict, options: dict) -> float:
    args = [
        node, str(script), 'score',
        '--weights=' + json.dumps(weights),
        '--options=' + json.dumps(options),
    ]
    result = subprocess.run(args, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(
            f'bench/search2.js score failed (exit {result.returncode}):\n{result.stderr}'
        )
    try:
        return float(result.stdout.strip())
    except ValueError:
        raise RuntimeError(f'bench/search2.js score did not print a number:\n{result.stdout!r}')


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--trials', type=int, default=50, help='number of Optuna trials (default: 50)')
    parser.add_argument('--tries', type=int, default=20_000,
                         help='search2 tries budget per case during tuning (default: 20000; '
                              'lower than search2.js\'s own default of 100000 to keep trials fast)')
    parser.add_argument('--node', default='node', help='node executable to use (default: node)')
    parser.add_argument('--script', default=str(DEFAULT_SCRIPT), help='path to bench/search2.js')
    parser.add_argument('--study-name', default=None, help='Optuna study name, for use with --storage')
    parser.add_argument('--storage', default=None,
                         help='Optuna storage URL (e.g. sqlite:///tune.db) to persist/resume a study')
    parser.add_argument('--jobs', type=int, default=1, help='parallel trials (default: 1)')
    parser.add_argument('--seed-defaults', action='store_true',
                         help='enqueue the current src/search2.ts WEIGHTS as the first trial, '
                              'so the optimizer has a known-good baseline to beat')
    args = parser.parse_args()

    script = Path(args.script)
    if not script.exists():
        sys.exit(f'script not found: {script}')

    options = {'tries': args.tries}

    def objective(trial: 'optuna.Trial') -> float:
        weights = suggest_weights(trial)
        return run_score(script, args.node, weights, options)

    study = optuna.create_study(
        direction='minimize',
        study_name=args.study_name,
        storage=args.storage,
        load_if_exists=True,
    )

    if args.seed_defaults:
        study.enqueue_trial(DEFAULTS)

    study.optimize(objective, n_trials=args.trials, n_jobs=args.jobs)

    print('\nBest score:', study.best_value)
    print('Best weights (paste into src/search2.ts WEIGHTS, or pass as --weights to bench/search2.js):')
    print(json.dumps(study.best_params, indent=2))


if __name__ == '__main__':
    main()
