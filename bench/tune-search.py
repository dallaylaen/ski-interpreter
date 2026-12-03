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

Which weights to tune (and their ranges) are given as positional arguments,
NAME=LOW..HIGH to have Optuna search that range, or NAME=VALUE to hold it
fixed at a constant for every trial. This means adding a new weight to
src/search2.ts's WEIGHTS does NOT require editing this script - just pass it
on the command line. If no positional params are given at all, a built-in
default set (DEFAULT_PARAMS below) is used, covering the weights known at
the time this script was last touched; keep it updated if convenient, but
it's not required - you can always just list params explicitly.

Usage:
  python3 bench/tune-search.py                      # 50 trials, built-in default params
  python3 bench/tune-search.py duplicate=0..15 reducible=0..5 discard=0
  python3 bench/tune-search.py --trials 200 --tries 20000 normal=-15..0 proper=-10..0
  python3 bench/tune-search.py --storage sqlite:///tune.db --study-name search2
  python3 bench/tune-search.py --trial-timeout 15 --timeout 1800   # cap runaway trials and total run time

Requires: pip install optuna
"""

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path
from typing import Optional

try:
    import optuna
except ImportError:
    sys.exit('This script requires optuna. Install it with: pip install optuna')

HERE = Path(__file__).resolve().parent
DEFAULT_SCRIPT = HERE / 'search2.js'

# A score worse than any plausible real outcome, used when a trial times out
# or otherwise fails to produce a usable score, so the optimizer learns to
# avoid that region without crashing the whole study.
WORST_SCORE = 1e9

# Used only when no positional params are given on the command line - a
# reasonable starting point covering the weights known as of this writing.
# `size` is deliberately omitted: it's defined in src/search2.ts's WEIGHTS
# but never actually read by getWeight() (dead parameter as of the preQueue
# rewrite), so tuning it would waste trials on a no-op.
DEFAULT_PARAMS = [
    'normal=-15..0',
    'proper=-10..0',
    'duplicate=0..15',
    'discard=-5..5',
    'arity=0..2',
    'canonicalSize=0..2',
    'steps=0..0.2',
    'preQueue=0.1..10',       # must stay positive: multiplies a queue score for comparison
    'reducible=0..5',
    'doubleDuplicate=0..5',
]

# Actual current defaults from src/search2.ts's WEIGHTS, used only to seed a
# first "known good" trial with --seed-defaults. Keep in sync if you like,
# but it's not required: any tuned param missing here is simply sampled
# normally instead of seeded.
SEED_DEFAULTS = {
    'normal':          -5,
    'proper':          -2,
    'duplicate':        5,
    'discard':          0,
    'arity':            0.1,
    'canonicalSize':    0.3,
    'steps':            0.01,
    'preQueue':         2,
    'reducible':        1.2,
    'doubleDuplicate':  2,
}


class Param:
    """A single tunable or fixed weight, parsed from a NAME=... CLI token."""

    __slots__ = ('name', 'low', 'high', 'fixed')

    def __init__(self, name: str, low: Optional[float], high: Optional[float], fixed: Optional[float]):
        self.name = name
        self.low = low
        self.high = high
        self.fixed = fixed

    @property
    def is_fixed(self) -> bool:
        return self.fixed is not None

    def __str__(self) -> str:
        return f'{self.name}={self.fixed}' if self.is_fixed else f'{self.name}={self.low}..{self.high}'


def parse_param(token: str) -> Param:
    if '=' not in token:
        raise ValueError(f'malformed param {token!r}, expected NAME=LOW..HIGH or NAME=VALUE')
    name, spec = token.split('=', 1)
    name = name.strip()
    if not name:
        raise ValueError(f'malformed param {token!r}, missing a name before \'=\'')

    if '..' in spec:
        low_s, high_s = spec.split('..', 1)
        try:
            low, high = float(low_s), float(high_s)
        except ValueError:
            raise ValueError(f'malformed range in param {token!r}, expected NAME=LOW..HIGH')
        if low > high:
            raise ValueError(f'malformed range in param {token!r}: low ({low}) > high ({high})')
        return Param(name, low, high, None)

    try:
        value = float(spec)
    except ValueError:
        raise ValueError(f'malformed param {token!r}, expected NAME=LOW..HIGH or NAME=VALUE')
    return Param(name, None, None, value)


def suggest_weights(trial: 'optuna.Trial', params: list) -> dict:
    weights = {}
    for p in params:
        weights[p.name] = p.fixed if p.is_fixed else trial.suggest_float(p.name, p.low, p.high)
    return weights


def run_score(script: Path, node: str, weights: dict, options: dict, trial_timeout: Optional[float]) -> float:
    args = [
        node, str(script), 'score',
        '--weights=' + json.dumps(weights),
        '--options=' + json.dumps(options),
    ]
    try:
        result = subprocess.run(args, capture_output=True, text=True, timeout=trial_timeout)
    except subprocess.TimeoutExpired:
        raise RuntimeError(f'timed out after {trial_timeout}s')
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
    parser.add_argument('params', nargs='*', metavar='NAME=LOW..HIGH',
                         help='weights to tune, e.g. duplicate=0..15, or NAME=VALUE to hold a weight '
                              'fixed. If none are given, a built-in default set is used (see '
                              'DEFAULT_PARAMS in this script\'s source).')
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
    parser.add_argument('--trial-timeout', type=float, default=30,
                         help='max seconds to let a single trial\'s node subprocess run before '
                              'killing it (default: 30; some weight combinations can make search2 '
                              'run very slowly or effectively forever). Pass 0 to disable.')
    parser.add_argument('--timeout', type=float, default=None,
                         help='max total seconds for the whole tuning run (default: unbounded, '
                              'runs --trials trials no matter how long that takes). Whichever of '
                              '--trials/--timeout is reached first stops the study.')
    parser.add_argument('--seed-defaults', action='store_true',
                         help='enqueue the current src/search2.ts WEIGHTS (SEED_DEFAULTS in this '
                              'script, restricted to whatever params are being tuned) as the first '
                              'trial, so the optimizer has a known-good baseline to beat')
    args = parser.parse_args()

    script = Path(args.script)
    if not script.exists():
        sys.exit(f'script not found: {script}')

    param_tokens = args.params or DEFAULT_PARAMS
    if not args.params:
        print('No params given, using built-in DEFAULT_PARAMS (see --help / source).', file=sys.stderr)

    try:
        params = [parse_param(tok) for tok in param_tokens]
    except ValueError as e:
        parser.error(str(e))

    tuned = [p for p in params if not p.is_fixed]
    fixed = [p for p in params if p.is_fixed]
    print('Tuning:', ', '.join(str(p) for p in tuned) or '(none)', file=sys.stderr)
    print('Fixed:  ', ', '.join(str(p) for p in fixed) or '(none)', file=sys.stderr)

    options = {'tries': args.tries}
    trial_timeout = args.trial_timeout or None  # 0 -> None (disabled)

    def objective(trial: 'optuna.Trial') -> float:
        weights = suggest_weights(trial, params)
        start = time.monotonic()
        try:
            return run_score(script, args.node, weights, options, trial_timeout)
        except RuntimeError as e:
            elapsed = time.monotonic() - start
            print(f'[trial {trial.number}] failed after {elapsed:.1f}s: {e}', file=sys.stderr)
            return WORST_SCORE

    study = optuna.create_study(
        direction='minimize',
        study_name=args.study_name,
        storage=args.storage,
        load_if_exists=True,
    )

    if args.seed_defaults:
        seed = {p.name: SEED_DEFAULTS[p.name] for p in tuned if p.name in SEED_DEFAULTS}
        missing = [p.name for p in tuned if p.name not in SEED_DEFAULTS]
        if missing:
            print(f'--seed-defaults: no known default for {", ".join(missing)}, left unseeded', file=sys.stderr)
        study.enqueue_trial(seed)

    study.optimize(objective, n_trials=args.trials, n_jobs=args.jobs, timeout=args.timeout)

    print('\nBest score:', study.best_value)
    print('Best weights (paste into src/search2.ts WEIGHTS, or pass as --weights to bench/search2.js):')
    print(json.dumps({**{p.name: p.fixed for p in fixed}, **study.best_params}, indent=2))


if __name__ == '__main__':
    main()
