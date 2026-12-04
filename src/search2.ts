import TinyQueue from 'tinyqueue';
import { Alias, Expr, InferOptions, TermInfo } from './expr';

import { SearchCallback, SearchProgress, SearchOptions, SearchCallbackResult } from './extras';

type QueueEntry = {
  expr: Expr,
  props: TermInfo,
  score: number,
};

/** Please make sure all weights work at 0 */
const WEIGHTS = {
  /** metaweights: how t oapply penalty - linear or proportionally? */
  weightLinear:    0.1,
  weightExp:       0.1,
  /** properties of the term itself */
  normal:          -10,
  proper:          -2,
  duplicate:       5,
  discard:         0,
  arity:           0.1,
  size:            2,
  canonicalSize:   0.3,
  steps:           0.01,
  /** queue / preQueue score ratio */
  preQueue:        2,
  /** guessing application score from applicands */
  // please look at the formula for penalty in  getWeight() below
  appReducible:    1,
  appDupDup:       0,
  appFunArity:     0.1,
  appArgArity:     0.1,
  appFunDuplicate: 0,
  appArgDuplicate: 0,
  appFunDiscard:   0,
  appArgDiscard:   0,
  appFunProper:    0,
  appArgProper:    0,
  appFunSteps:     0,
  appArgSteps:     0,
  appFunDensity:   0,
  appArgDensity:   0,
};

/** prevent stupid typoes in functions using these weights */
type WeightKey = keyof typeof WEIGHTS;

// same keys as above but all values are 0
// TODO type WEIGHTS_ZERO as Record<WeightKey, number>
const WEIGHTS_ZERO = Object.fromEntries(Object.keys(WEIGHTS).map(k => [k, 0]));
// hardcode meta-weights so that changing the zeroed ones has some effect
WEIGHTS_ZERO.weightLinear = 0.1;
WEIGHTS_ZERO.weightExp = 0.1;

/** The exact set of weight names search2() understands. Used to type the
 *  internal `weights` object (after merging in user overrides) so that a
 *  typo'd key - e.g. `weights.addFunSteps` instead of `weights.appFunSteps` -
 *  is a compile error instead of silently reading `undefined` and poisoning
 *  every score downstream with NaN.
 */

/** Throws if `value` is NaN/Infinity, instead of letting a bad score silently
 *  corrupt the search's priority queues (NaN comparisons are always false,
 *  so a single NaN score can make the heap stop reordering entirely).
 *  The most common cause is a typo'd weights key (see WeightKey above)
 *  or a TermInfo field that's unexpectedly undefined.
 */
function assertFinite (value: number, context: string): number {
  if (!Number.isFinite(value)) {
    throw new Error(`search2: computed a non-finite score (${value}) in ${context} - `
      + 'check for a typo\'d weights key or an undefined TermInfo field');
  }
  return value;
}

export function * search2<T> (seed: Expr[], options: SearchOptions, predicate: SearchCallback<T>): Generator<SearchProgress<T>> {
  const weights = { ...(options.resetWeights ? WEIGHTS_ZERO : WEIGHTS), ...options.weights } as Record<WeightKey, number>;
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
  let inferred = 0;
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
      inferred,
      probed,
      gen:   lastGen,
      newGen,
      cache: { terms, queue },
    };
  }

  const push = (expr: Expr): SearchCallbackResult<T> & { score?: number } => {
    // console.log('Trying expr = ' + expr);
    if (total > tries)
      return { stop: true };
    if (expr.size > depth)
      return {};
    const props = expr.infer(infer);
    inferred++;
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
    total++;
    const got = push(shielded);
    if (got.found !== undefined || got.stop)
      yield yieldMe(expr, got, 0);
    if (got.stop)
      return;
  }

  const preQueue = new TinyQueue<QueueEntry>([], (a, b) => a.score - b.score);

  while (queue.length) {
    const next = queue.pop()!;

    // console.log(`Fetched ${next.expr} with score = ${next.score}`);

    // now add all possible combinations of new+old to the queue
    if (total < tries) {
      for (const entry of [
        ...terms.map(x => combine(next, x, weights)),
        ...terms.map(x => combine(x, next, weights)),
        combine(next, next, weights)]) {
        if (total >= tries)
          break; // no more terms, drain queues
        total++;
        // TODO drop I foo and K foo bar (except once for every foo)
        preQueue.push(entry);
      }
    }

    terms.push(next);

    while (preQueue.length && (!queue.length || preQueue.peek()!.score < (2 ** weights.preQueue) * queue.peek()!.score)) {
      const entry = preQueue.pop()!;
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
  }

  // exhausted
  yield yieldMe(null!, { stop: true }, 0);
}

function getWeight (expr: Expr, props: TermInfo, weights: Record<WeightKey, number>) {
  const penalty = (
    (props.normal && !!props.expr ? 0 : -weights.normal)
      + (props.proper ? 0 : -weights.proper)
      + (props.duplicate ? weights.duplicate : 0)
      + (props.discard ? weights.discard : 0)
      + (props.arity ?? 0) * weights.arity
      + (props.expr?.size ?? 0) * weights.canonicalSize
      + (props.steps ?? 0) * weights.steps
  );
  const score = expr.size * 2 ** (penalty * weights.weightExp) + penalty * weights.weightLinear;
  return assertFinite(score, `getWeight(${expr})`);
}

function combine (fun: QueueEntry, arg: QueueEntry, weights: Record<WeightKey, number>): QueueEntry {
  const expr = fun.expr.apply(arg.expr);

  const penalty
    = (expr.step().changed ? weights.appReducible : 0)
    + (fun.props.duplicate && arg.props.duplicate ? weights.appDupDup : 0)
    + weights.appFunDensity * fun.score / fun.expr.size
    + weights.appArgDensity * arg.score / arg.expr.size
    + (fun.props.proper ? weights.appFunProper : 0)
    + (arg.props.proper ? weights.appArgProper : 0)
    + weights.appFunSteps * fun.props.steps!
    + weights.appArgSteps * arg.props.steps!
    + (fun.props.discard ? weights.appFunDiscard : 0)
    + (arg.props.discard ? weights.appArgDiscard : 0)
    + (fun.props.duplicate ? weights.appFunDuplicate : 0)
    + (arg.props.duplicate ? weights.appArgDuplicate : 0)
    + (fun.props.arity ?? 1)  * weights.appFunArity
    + (arg.props.arity ?? 1)  * weights.appArgArity
    ;

  const score = expr.size * (2 ** (penalty * weights.weightExp)) + penalty * weights.weightLinear;

  return {
    expr,
    props: { normal: false, proper: false }, // unknown
    score: assertFinite(score, `combine(${fun.expr}, ${arg.expr})`),
  }
}
