'use strict';

/**
 *  @desc Reporting harness for tuning SKI.extras.search2().
 *
 *  Unlike bench.js, this script does not try to tune search2 itself -
 *  it just runs a fixed list of "find term X built from basis Y" cases
 *  and reports how expensive the search was, so that a human can tweak
 *  the WEIGHTS in src/search2.ts (or pass --weights/--options) and see
 *  whether a change made things better or worse.
 *
 *  Run `node bench/search2.js --help` for full usage and options.
 */

const fs = require('node:fs/promises');
const { SKI } = require('../lib/ski-interpreter.cjs');
const { bench, compareNum } = require('./lib/stats');
const { search, search2 } = SKI.extras;
let algo = search2;

const CASES = [
  ['C', 'S', 'K'],
  ['B', 'S', 'K'],
  ['W', 'S', 'K'],
  ['CI', 'S', 'K'],
  ['X=x->xSK', 'S', 'K'],
  ['S', 'B', 'C', 'K', 'W'],
  ['CI', 'B', 'C', 'K', 'W'],
  ['BC(CI)', 'B', 'C', 'K', 'W'],
  ['CI', 'B', 'C', 'K'],
  ['BC(CI)', 'B', 'C', 'K'],
  ['CI', 'B', 'C', 'K', 'W', 'S', 'I'],
  ['BC(CI)', 'B', 'C', 'K', 'W', 'S', 'I'],
  ['X=x->xSK', 'B', 'C', 'K', 'W', 'S', 'I'],
  ['B', 'X=x->xSK'],
  ['W', 'X=x->xSK'],
];

const DEFAULT_OPTIONS = { tries: 100_000 };

const USAGE = `Usage: node bench/search2.js [save|compare <file>] [options]

Reporting harness for tuning SKI.extras.search2(). Runs a fixed list of
"find term X built from basis Y" cases and reports how expensive the
search was, so you can tweak WEIGHTS in src/search2.ts (or pass
--weights/--options below) and see whether a change helped or hurt.

Modes:
  (no action)        print a results table + summary to console (default)
  save               print raw JSON results to stdout, e.g.:
                       node bench/search2.js save > baseline.json
  compare <file>     compare current results against a saved baseline, e.g.:
                       node bench/search2.js compare baseline.json

Options:
  --weights='{"duplicate":3}'
                     merged on top of the default search2 scoring weights
  --options='{"tries":200000}'
                     merged on top of the default search options
  -n=<number>        how many timing samples to collect per case (default 1).
                     WARNING: this re-runs every case n times, so total wall
                     time scales ~linearly with n - found/total/probed/gen
                     are exact after a single run and do not need repeats;
                     only increase -n if you specifically need stabler
                     duration stats (mean/stdev/median/p95).
  -h, --help         show this help and exit

Per case, the table reports:
  found    whether the target was located at all within the tries budget
  total    number of terms generated (search2's \`total\`)
  probed   number of distinct terms actually run through the predicate
  gen      generation at which the search stopped
  duration trimmed mean/p95 wall time in ms, over -n repeats
`;

function parseFlags (argv) {
  const flags = { weights: undefined, options: undefined, n: 1, help: false };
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
} else {
  const results = runCases(flags);
  printTable(results);
  printSummary(results);
}

function runCases ({ weights, options, n }) {
  const ski = new SKI();
  const searchOptions = { ...DEFAULT_OPTIONS, ...options, weights: { ...options?.weights, ...weights } };

  const results = {};
  for (const src of CASES) {
    const label = caseLabel(src);
    results[label] = runCase(ski, src, searchOptions, n);
  }
  return results;
}

function caseLabel (src) {
  const [target, ...base] = src;
  return `${target} <- ${base.join(', ')}`;
}

function runCase (ski, src, searchOptions, n) {
  const [target, ...base] = src.map(s => ski.parse(s));
  const canon = target.infer().expr;
  if (!canon)
    throw new Error('case target does not normalize: ' + src[0]);

  // search2 is deterministic: the same `drain()` call gives us both the
  // deterministic fields (found/total/probed/gen) and a timing sample.
  // Collect n timing samples, re-using the last of them for the stable fields.
  let last;
  const duration = bench(() => {
    last = drain(base, searchOptions, canon);
  }, { n });

  return {
    found:   !!last.found,
    total:   last.total,
    probed:  last.probed,
    gen:     last.gen,
    duration,
  };
}

function drain (base, searchOptions, canon) {
  const gen = algo(
    base,
    searchOptions,
    (e, prop) => {
      if (!prop.expr)
        return -1; // skip
      if (canon.equals(prop.expr))
        return { found: true, stop: true };
    }
  );

  let last;
  for (last of gen) {
    if (last.found) break;
  } // only interested in the last progress tick

  if (!last)
    throw new Error('no progress emitted');

  return last;
}

function printTable (results) {
  const rows = {};
  for (const [label, r] of Object.entries(results)) {
    rows[label] = {
      found:  r.found ? 'yes' : 'NO',
      total:  r.total,
      probed: r.probed,
      gen:    r.gen,
      'duration(ms)': r.duration.mean.toFixed(2),
      p95: r.duration.p95.toFixed(2),
    };
  }
  console.table(rows);
}

function printSummary (results) {
  const entries = Object.values(results);
  const foundCount = entries.filter(r => r.found).length;
  const totalTries = entries.reduce((a, r) => a + r.total, 0);
  const totalProbed = entries.reduce((a, r) => a + r.probed, 0);
  const totalDuration = entries.reduce((a, r) => a + r.duration.mean, 0);

  console.log(
    `\nfound: ${foundCount}/${entries.length}, ` +
    `total tries: ${totalTries}, probed: ${totalProbed}, ` +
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
    console.log(`  probed: ${compareNum(c.probed, b.probed)}`);
    console.log(`  gen: ${compareNum(c.gen, b.gen)}`);
    for (const param of ['mean', 'stdev', 'median', 'p95']) {
      console.log(`  duration.${param}: ` + compareNum(c.duration[param], b.duration?.[param]));
    }
  }
}
