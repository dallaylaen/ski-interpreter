'use strict';

/**
 *  @desc Reporting harness for tuning SKI.extras.search2().
 *
 *  Unlike bench.js, this script does not try to tune search2 itself -
 *  it just runs a fixed list of "find these targets built from this basis"
 *  cases (loaded from a JSON samples file, see bench/sample-search.json and
 *  bench/generate-search-baseline.js) and reports how expensive the search
 *  was, so that a human can tweak the WEIGHTS in src/search2.ts (or pass
 *  --weights/--options) and see whether a change made things better or
 *  worse.
 *
 *  The samples file doubles as a baseline: each target comes with the
 *  `inferred`/`probed` cost and the `solution` (the term that was actually
 *  found, its size and infer() step count) that a prior run produced. The
 *  `score` action penalizes results that regress against that baseline -
 *  see scoreOf() below.
 *
 *  Run `node bench/search2.js --help` for full usage and options.
 */

const fs = require('node:fs/promises');
const path = require('node:path');
const { SKI } = require('../lib/ski-interpreter.cjs');
const { bench, compareNum } = require('./lib/stats');
const { search, search2 } = SKI.extras;
let algo = search2;

const DEFAULT_SAMPLES = path.join(__dirname, 'sample-search.json');
const DEFAULT_OPTIONS = { tries: 100_000 };

/**
 *  Penalty weights used by scoreOf() on top of the baseline-agnostic
 *  log(inferred + 1) cost (see USAGE for the rationale behind that part):
 *    - reducible: the found term still contains a redex (i.e. `expr.step()`
 *      would change it) - it's not the term's own irreducible form, so it's
 *      a worse answer than one that is.
 *    - sizeOverage: per unit the found term's size exceeds the baseline
 *      solution's size.
 *    - stepsOverage: per unit the found term's infer() step count exceeds
 *      the baseline solution's step count.
 */
const SCORE_WEIGHTS = {
  reducible:    5,
  sizeOverage:  1,
  stepsOverage: 0.1,
};

/**
 * Returns a search-compatible callback that yields when a target was matched
 * and stops once all of them were found. Copied from
 * bench/generate-search-baseline.js so both scripts agree on what "found"
 * means and search each base only once for however many targets it has.
 * @param targets
 * @returns {(function(*, *): (number|{found: *, stop: boolean}|undefined))|*}
 */
function allOf (targets) {
  const pending = {};
  for (const expr of targets) {
    const props = expr.infer();
    if (!props.expr)
      throw new Error(`No canonical form found for ${expr}`);
    if (pending[props.expr + ''])
      throw new Error(`Term ${expr} has the same canonical form as ${pending[props.expr + '']}`);
    pending[props.expr + ''] = expr;
  }
  return function (expr, props) {
    if (!props.expr)
      return -1;
    const term = pending[props.expr + ''];
    if (term) {
      delete pending[props.expr + ''];
      return { found: term, stop: Object.keys(pending).length === 0 };
    }
  }
}

/**
 *  Objective formula for optimizers (see bench/tune-search.py):
 *    cost(target) = found
 *      ? log(inferred + 1)
 *        + (reducible ? SCORE_WEIGHTS.reducible : 0)
 *        + max(0, size - baseline.size) * SCORE_WEIGHTS.sizeOverage
 *        + max(0, steps - baseline.steps) * SCORE_WEIGHTS.stepsOverage
 *      : PENALTY
 *    score = sum(cost(target) for target in all samples' reachable[])
 *  `inferred` (not `total`/`probed`) is used because it's the step that
 *  actually does the expensive work (infer()); `total` is cheap symbolic
 *  construction and saturates near the tries budget regardless of how
 *  quickly a term is actually found (see USAGE above). `probed` undercounts,
 *  since duplicate terms still pay the infer() cost but never reach the
 *  predicate. PENALTY is set well above the worst-case found cost
 *  (log(tries)), so no amount of successes can make a configuration that
 *  fails a case look better than one that finds it, however expensively.
 *  On top of that, found terms are penalized for regressing against the
 *  baseline recorded in the samples file: being reducible (not their own
 *  normal form), longer than the baseline solution, or needing more
 *  infer() steps than the baseline solution.
 */
function scoreOf (results, searchOptions) {
  const tries = searchOptions.tries ?? Infinity;
  const penalty = Math.log(tries) + 10;
  let score = 0;
  for (const r of Object.values(results)) {
    if (!r.found) {
      score += penalty;
      continue;
    }
    let cost = Math.log(r.inferred + 1);
    if (r.solution.reducible)
      cost += SCORE_WEIGHTS.reducible;
    const baseline = r.baseline.solution;
    if (r.solution.size > baseline.size)
      cost += (r.solution.size - baseline.size) * SCORE_WEIGHTS.sizeOverage;
    if (r.solution.steps > baseline.steps)
      cost += (r.solution.steps - baseline.steps) * SCORE_WEIGHTS.stepsOverage;
    score += cost;
  }
  return score;
}

const USAGE = `Usage: node bench/search2.js [save|compare <file>] [options]

Reporting harness for tuning SKI.extras.search2(). Loads a JSON samples
file (default: bench/sample-search.json, see bench/generate-search-baseline.js
for how to produce one) listing bases and the targets reachable from them,
searches each base exactly once for all of its targets, and reports how
expensive the search was and how the found terms compare to the baseline
solutions recorded in the samples file, so you can tweak WEIGHTS in
src/search2.ts (or pass --weights/--options below) and see whether a change
helped or hurt.

Modes:
  (no action)        print a results table + summary to console (default)
  save               print raw JSON results to stdout, e.g.:
                       node bench/search2.js save > baseline.json
  compare <file>     compare current results against a previous save, e.g.:
                       node bench/search2.js compare baseline.json
  score              print a single objective number (lower = better), suitable
                       for driving an external optimizer (see bench/tune-search.py), e.g.:
                       node bench/search2.js score --weights='{"duplicate":3}'

Options:
  --samples=<file>   JSON samples file to load (default: bench/sample-search.json)
  --weights='{"duplicate":3}'
                     merged on top of the default search2 scoring weights
  --options='{"tries":200000}'
                     merged on top of the default search options
  --old              use the older, generations-based SKI.extras.search()
                     instead of search2() (for comparison)
  -n=<number>        how many timing samples to collect per base (default 1).
                     WARNING: this re-runs every base's search n times, so
                     total wall time scales ~linearly with n -
                     found/total/inferred/probed/gen/solution are exact
                     after a single run and do not need repeats; only
                     increase -n if you specifically need stabler duration
                     stats (mean/stdev/median/p95).
  -h, --help         show this help and exit

Per target, the table reports:
  found    whether the target was located at all within the tries budget
  total    number of candidate terms symbolically constructed (search2's \`total\`)
           at the point this target was found. Cheap to generate, so this
           tends to saturate near the tries budget and is NOT a good proxy
           for actual cost - see \`inferred\` instead.
  inferred number of terms actually run through infer() by the point this
           target was found - the expensive step, and the best proxy for
           the real cost of the search
  probed   number of distinct terms (post-dedup) actually run through the
           predicate by the point this target was found
  gen      generation at which this target was found
  size     size of the found term, vs. the baseline solution's size
  steps    infer() steps of the found term, vs. the baseline solution's steps
  reducible whether the found term still contains a redex (i.e. is not its
           own irreducible form)
  duration trimmed mean/p95 wall time in ms to search the whole base, over
           -n repeats (shared by every target found in that base)
`;

function parseFlags (argv) {
  const flags = { weights: undefined, options: undefined, samples: DEFAULT_SAMPLES, n: 1, help: false };
  const positional = [];
  for (const arg of argv) {
    if (arg === '-h' || arg === '--help') {
      flags.help = true;
    } else if (arg === '--old') {
      algo = search;
    } else if (arg.startsWith('--weights=')) {
      flags.weights = JSON.parse(arg.slice('--weights='.length));
    } else if (arg.startsWith('--options=')) {
      flags.options = JSON.parse(arg.slice('--options='.length));
    } else if (arg.startsWith('--samples=')) {
      flags.samples = arg.slice('--samples='.length);
    } else if (arg.startsWith('-n=')) {
      flags.n = Number.parseInt(arg.slice('-n='.length), 10);
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

const [_node, _script, ...rest] = process.argv;
const { flags, positional } = parseFlags(rest);
const [action, file] = positional;

if (flags.help) {
  console.log(USAGE);
} else if (action === 'compare') {
  fs.readFile(file).then(content => {
    const old = JSON.parse(content.toString());
    compare(runCases(flags), old);
  });
} else if (action === 'save') {
  console.log(JSON.stringify(runCases(flags)));
} else if (action === 'score') {
  console.log(scoreOf(runCases(flags), buildSearchOptions(flags)));
} else {
  const results = runCases(flags);
  printTable(results);
  printSummary(results);
}

function buildSearchOptions ({ weights, options }) {
  return { ...DEFAULT_OPTIONS, ...options, weights: { ...options?.weights, ...weights } };
}

function loadSamples (file) {
  // samples files are plain JSON; synchronous require() is fine here since
  // this happens once, before any of the (much more expensive) searches run.
  return JSON.parse(require('node:fs').readFileSync(file, 'utf8'));
}

function runCases (flags) {
  const ski = new SKI({ atomic: true });
  const searchOptions = buildSearchOptions(flags);
  const samples = loadSamples(flags.samples);

  const results = {};
  for (const sample of samples)
    runSample(ski, sample, searchOptions, flags.n, results);
  return results;
}

function runSample (ski, sample, searchOptions, n, results) {
  const base = sample.base.map(s => ski.parse(s));
  const wanted = sample.reachable.map(r => ski.parse(r.target));
  const baseLabel = sample.base.join(', ');

  // search2 is deterministic: the same drain() call gives us both the
  // deterministic per-target records and a timing sample. Collect n timing
  // samples, re-using the last of them for the stable fields.
  let last;
  const duration = bench(() => {
    last = drain(base, wanted, searchOptions);
  }, { n });

  wanted.forEach((target, i) => {
    const baseline = sample.reachable[i];
    const label = `${baseline.target} <- ${baseLabel}`;
    results[label] = { ...last[i], duration, baseline };
  });
}

function drain (base, wanted, searchOptions) {
  const callback = allOf(wanted);
  const byTarget = new Map(wanted.map((w, i) => [w, i]));
  const records = new Array(wanted.length).fill(null);

  const gen = algo(base, searchOptions, callback);

  let last;
  for (last of gen) {
    if (last.found) {
      const i = byTarget.get(last.found);
      records[i] = {
        found:    true,
        total:    last.total,
        inferred: last.inferred,
        probed:   last.probed,
        gen:      last.gen,
        solution: {
          expr:      last.expr + '',
          size:      last.expr.size,
          steps:     last.expr.infer().steps,
          reducible: last.expr.step().changed,
        },
      };
    }
    if (last.stop)
      break;
  }

  if (!last)
    throw new Error('no progress emitted');

  for (let i = 0; i < records.length; i++) {
    if (!records[i]) {
      records[i] = {
        found:    false,
        total:    last.total,
        inferred: last.inferred,
        probed:   last.probed,
        gen:      last.gen,
        solution: null,
      };
    }
  }

  return records;
}

function printTable (results) {
  const rows = {};
  for (const [label, r] of Object.entries(results)) {
    rows[label] = {
      found:    r.found ? 'yes' : 'NO',
      total:    r.total,
      inferred: r.inferred,
      probed:   r.probed,
      gen:      r.gen,
      size:     r.found ? `${r.solution.size} (base ${r.baseline.solution.size})` : '',
      steps:    r.found ? `${r.solution.steps} (base ${r.baseline.solution.steps})` : '',
      reducible: r.found ? (r.solution.reducible ? 'yes' : 'no') : '',
      'duration(ms)': r.duration.mean.toFixed(2),
      p95: r.duration.p95.toFixed(2),
    };
  }
  console.table(rows);
}

function printSummary (results) {
  const entries = Object.values(results);
  const foundCount = entries.filter(r => r.found).length;
  const reducibleCount = entries.filter(r => r.found && r.solution.reducible).length;
  const totalTries = entries.reduce((a, r) => a + r.total, 0);
  const totalInferred = entries.reduce((a, r) => a + r.inferred, 0);
  const totalProbed = entries.reduce((a, r) => a + r.probed, 0);
  const seenDuration = new Set();
  let totalDuration = 0;
  for (const r of entries) {
    if (seenDuration.has(r.duration)) continue;
    seenDuration.add(r.duration);
    totalDuration += r.duration.mean;
  }

  console.log(
    `\nfound: ${foundCount}/${entries.length}, reducible: ${reducibleCount}/${foundCount}, ` +
    `total tries: ${totalTries}, inferred: ${totalInferred}, probed: ${totalProbed}, ` +
    `sum duration: ${totalDuration.toFixed(2)}ms`
  );
}

function compare (current, baseline) {
  for (const label of Object.keys(current).sort()) {
    const c = current[label];
    const b = baseline[label] ?? {};
    const foundFlip = b.found !== undefined && b.found !== c.found;
    console.log(`${label}:${foundFlip ? '  [!] found changed: ' + b.found + ' -> ' + c.found : ''}`);
    console.log(`  found: ${c.found}`);
    console.log(`  total: ${compareNum(c.total, b.total)}`);
    console.log(`  inferred: ${compareNum(c.inferred, b.inferred)}`);
    console.log(`  probed: ${compareNum(c.probed, b.probed)}`);
    console.log(`  gen: ${compareNum(c.gen, b.gen)}`);
    if (c.found) {
      console.log(`  solution.size: ${compareNum(c.solution.size, b.solution?.size)}`);
      console.log(`  solution.steps: ${compareNum(c.solution.steps, b.solution?.steps)}`);
      console.log(`  solution.reducible: ${c.solution.reducible}`);
    }
    for (const param of ['mean', 'stdev', 'median', 'p95']) {
      console.log(`  duration.${param}: ` + compareNum(c.duration[param], b.duration?.[param]));
    }
  }
}
