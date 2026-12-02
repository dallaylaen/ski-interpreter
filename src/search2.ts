import TinyQueue from 'tinyqueue';
import { Alias, Expr, InferOptions, TermInfo } from './expr';

import { ScoringWeights, SearchCallback, SearchProgress, SearchOptions, SearchCallbackResult } from './extras';

type QueueEntry = {
  expr: Expr,
  props: TermInfo,
  score: number,
};

const WEIGHTS: Required<ScoringWeights> = {
  normal:        -5,
  proper:        -2,
  duplicate:     5,
  discard:       0,
  arity:         0.1,
  size:          2,
  canonicalSize: 0.3,
  steps:         0.01,
};

export function * search2<T> (seed: Expr[], options: SearchOptions, predicate: SearchCallback<T>): Generator<SearchProgress<T>> {
  const weights = { ...WEIGHTS, ...options.weights };
  const infer: InferOptions = { max: options.max, maxArgs: options.maxArgs, maxSize: options.maxSize };
  const progressInterval = options.progressInterval ?? 1000;
  const tries = options.tries ?? Infinity;
  const depth = options.depth ?? Infinity;

  // search state
  const queue: TinyQueue<QueueEntry> = new TinyQueue([], (a: QueueEntry, b: QueueEntry) => a.score - b.score);
  const seen = new Set<string>();
  const terms: QueueEntry[] = [];

  // search progress meter
  let total = 0;
  let probed = 0;
  let lastGen = 1;
  let lastProgress = 0;

  const seedAlias: Alias[] = [];

  const unshield = (expr:Expr):Expr => expr.traverse( e => {
    for (const alias of seedAlias) {
      if (e === alias)
        return alias.impl;
    }
  }) ?? expr;

  function yieldMe<T> (expr: Expr, got: SearchCallbackResult<T>, gen: number): SearchProgress<T> {
    gen = Math.floor(gen);
    const newGen = gen > lastGen;
    if (newGen)
      lastGen = gen;
    return {
      ...(got.found !== undefined ? { expr: unshield(expr), found: got.found } : {}),
      ...(got.stop !== undefined ? { stop: got.stop } : {}),
      total,
      probed,
      gen:   lastGen,
      newGen,
      cache: { terms, queue },
    };
  }

  const push = (expr: Expr): SearchCallbackResult<T> & { score?: number } => {
    // console.log('Trying expr = ' + expr);
    total++;
    if (total > tries)
      return { stop: true };
    if (expr.size > depth)
      return {};
    const props = expr.infer(infer);
    if (!options.noskip && props.expr && seen.has(props.expr + ''))
      return {};
    seen.add(props.expr + '');
    let got = predicate(unshield(expr), props);
    probed++;
    if (typeof got !== 'object')
      got = { offset: got ?? 0 };
    if ((got.offset ?? 0) < 0)
      return {};
    const score = getWeight(expr, props, weights) + (got.offset ?? 0);
    // console.log(`Score of ${expr} = ${score}`);
    queue.push({ expr, props, score });
    return { ...got, score };
  }

  for (const expr of seed) {
    const shielded = expr.size === 1 ? expr : new Alias(expr + '', expr);
    if (shielded !== expr && shielded instanceof Alias)
      seedAlias.push(shielded);
    const got = push(shielded);
    if (got.found !== undefined || got.stop)
      yield yieldMe(expr, got, 0);
    if (got.stop)
      return;
  }

  while (queue.length) {
    const next = queue.pop()!;

    // console.log(`Fetched ${next.expr} with score = ${next.score}`);

    // now add all possible combinations of new+old to the queue
    for (const entry of [
      ...terms.map(x => combine(next, x)),
      ...terms.map(x => combine(x, next)),
      combine(next, next)]) {
      const { expr } = entry;
      const got = push(expr);
      const gen = expr.size;
      if (got.found !== undefined || got.stop || gen > lastGen || total > lastProgress + progressInterval) {
        yield yieldMe(expr, got, gen);
        lastProgress = total;
      }
      if (got.stop)
        return;
    }

    terms.push(next);
  }

  // exhausted
  yield yieldMe(null!, { stop: true }, 0);
}

function getWeight (expr: Expr, props: TermInfo, weights: Required<ScoringWeights>) {
  return expr.size * 2 ** ((
    (props.normal && !!props.expr ? 0 : -weights.normal)
      + (props.proper ? 0 : -weights.proper)
      + (props.duplicate ? weights.duplicate : 0)
      + (props.discard ? weights.discard : 0)
      + (props.arity ?? 0) * weights.arity
      + (props.expr?.size ?? 0) * weights.canonicalSize
      + (props.steps ?? 0) * weights.steps
  ) / 10);
}

function combine (fun: QueueEntry, arg: QueueEntry): QueueEntry {
  return {
    expr:  fun.expr.apply(arg.expr),
    score: ((fun.score ?? 0) + (arg.score ?? 0)),
    props: { normal: false, proper: false }, // unknown
  }
}
