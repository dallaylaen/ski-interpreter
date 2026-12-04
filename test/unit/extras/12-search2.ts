import { expect } from 'chai';

import { SKI } from '../../../src';
import { App, Expr } from '../../../src/expr';
import { isInstanceOf } from '../../lib/assert';
import { SearchProgress } from '../../../src/extras';
const { search2, deepFormat } = SKI.extras;

const ski = new SKI();

describe('search2 (heap based)', () => {
  it('can enumerate all terms', () => {
    const seed = [SKI.I, SKI.K, SKI.S];

    // infinite stream of terms
    const gen = search2(
      seed,
      {},
      (_, props) => (props.normal ? { found: props } : -1)
    );

    const trace = [];
    for (let i = 0; i < 100; i++) {
      const progress = gen.next().value;
      if (!progress.found || !progress.expr)
        continue;
      trace.push(progress.expr);
      try {
        expect(progress.expr.size).to.be.lessThan(10, 'term size');
        expect(progress.found.arity).to.be.lessThan(10, 'term arity');
      } catch (err) {
        if (err instanceof Error)
          err.message = err.message + '; terms so far: ' + deepFormat(trace);
        throw err;
      }
    }

    expect(trace.length).to.be.greaterThan(50, 'at least 50 valid terms generated (no spam)');
  });

  describe('converges on simple tasks', () => {
    it('I', () => {
      const { x } = SKI.vars();
      const seed = [SKI.S, SKI.K];

      const gen = search2(
        seed,
        {},
        expr => {
          expectBuiltFrom(expr, seed);
          return expr.run(x).expr === x
            ? {
              found: true,
              stop:  true
            }
            : { offset: 0 }
        }
      );

      const trace = [];

      for (const progress of gen) {
        trace.push(progress);
        expect(trace.length).to.be.lessThan(10, 'last itersation: ' + JSON.stringify(progress));
      }

      expect(trace[trace.length - 1].stop).to.equal(true);

      const found = trace.filter(progress => progress.found);
      expect(found.length).to.equal(1);

      const result = found[0].expr;
      isInstanceOf(result, Expr);
      expectBuiltFrom(result, seed);

      expect(result + '').to.match(/^SK(S|K|SK)$/); // hardcoded but unlikely to arrive there other ways
    });
  });

  it('stops when nothing can be found', () => {
    const seed = [SKI.B, SKI.C, SKI.I]; // linear
    const { x, y } = SKI.vars();
    const gen = search2(
      seed,
      { tries: 100, progressInterval: 30 },
      expr => expr.run(x, y).expr.equals(x) ? { found: true, stop: true } : {}
    );

    const trace = getTrace(gen, 20);
    checkTrace(trace);

    expect(trace.filter(s => s.found).length).to.equal(0); // not found
  });

  it('exhausts possibilities (KKK...KI)', () => {
    const seed = [ski.parse('K(K(KI))')];

    const gen = search2(seed, { tries: 100 }, expr => undefined);

    const trace = getTrace(gen, 20);

    checkTrace(trace);

    expect(trace[trace.length - 1].probed).to.equal(4, 'only 4 terms generated whatsoever');
  });
});

function expectBuiltFrom (expr: Expr, seed: Expr[]) {
  expr.traverse(e => {
    if (!(e instanceof App) && !seed.includes(e)) {
      expect(false).to.equal(true,
        `${expr} is not built from ${seed.join(', ')}: \n${expr.diag()}`);
    }
  })
}

function getTrace<T> (gen: Generator<SearchProgress<T>>, max: number): SearchProgress<T>[] {
  const trace = [];

  for (const progress of gen) {
    trace.push(progress);
    if (trace.length >= max)
      break;
  }

  return trace;
}

function checkTrace<T> (trace: SearchProgress<T>[]) {
  try {
    // stop is only on the last entry
    expect(trace.filter(s => s.stop).length).to.equal(1, 'exactly one stop' );
    expect(trace[trace.length - 1].stop).to.equal(true, 'stop is the last');

    // some invariants
    for (let i = 0; i < trace.length; i++) {
      expect(trace[i].probed).to.be.greaterThanOrEqual(0, 'probed count is non-negative: ' + i);
      expect(trace[i].total).to.be.greaterThanOrEqual(trace[i].probed, 'total count is at least probed: ' + i);
    }

    // monotonic
    for (let i = 1; i < trace.length; i++) {
      expect(trace[i].total).to.be.greaterThanOrEqual(trace[i - 1].total, 'total conut decreases: ' + i);
      expect(trace[i].probed).to.be.greaterThanOrEqual(trace[i - 1].probed, 'probed count decreases: ' + i);
      expect(trace[i].gen).to.be.greaterThanOrEqual(trace[i - 1].gen, 'gen count decreases: ' + i);
      expect(trace[i].newGen).to.equal(trace[i - 1].gen < trace[i].gen, 'newGen flag indicates new generation ' + i);
    }
  } catch (e) {
    console.error('Bad execution trace in full(' + trace.length + '): ', deepFormat(trace));
    throw e;
  }
}
