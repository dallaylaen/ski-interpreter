'use strict';

/**
 *  Shared stats helpers for bench/*.js scripts.
 */

/**
 *  Run `fun` `n` times, timing each run with performance.now(), and return
 *  trimmed stats (see stat()) over the collected durations in milliseconds.
 */
function bench (fun, options = {}) {
  const { performance } = require('node:perf_hooks');
  const trim = options.trim ?? 0.2;
  const n = options.n ?? 20;

  const values = [];
  for (let i = 0; i < n; i++) {
    const start = performance.now();
    fun();
    const end = performance.now();
    values.push(end - start);
  }

  return stat(values, { trim });
}

// skipping a perfect stats-logscale use case
function stat (values, options = {}) {
  const trim = options.trim ?? 0;
  // guard against trimming away everything when values is small (e.g. n=1,2)
  const keep = Math.max(1, Math.round(values.length * (1 - trim)));
  const sorted = values.slice().sort((a, b) => a - b)
    .slice(0, keep);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const sumsq = sorted.reduce((a, b) => a + b * b, 0);

  return {
    count:  sorted.length,
    mean:   sum / sorted.length,
    stdev:  Math.sqrt(sumsq / sorted.length - (sum / sorted.length) ** 2),
    min:    sorted[0],
    median: sorted[Math.floor(sorted.length * 0.5)],
    p95:    sorted[Math.floor(sorted.length * 0.95)],
  };
}

function compareNum (current, baseline) {
  if (baseline === undefined || baseline === null)
    return '' + current;
  const relative = 100 * (current - baseline) / baseline;
  return current.toFixed(2) + ' (' + (relative > 0 ? '+' : '') + relative.toFixed(1) + '%)';
}

module.exports = { bench, stat, compareNum };
