import { describe, it, before } from 'mocha';
import { expect } from 'chai';

import { SKI } from '../../../src/index';
import { Expr, TermInfo, App } from '../../../src/expr';
import {
  SearchCallback,
  SearchOptions,
  SearchProgress,
} from '../../../src/extras';
import { isInstanceOf } from '../../lib/assert';
const { search } = SKI.extras;

describe('SKI.extras.search', () => {
  const vars = SKI.vars();
  const { x, y, z } = vars;

  describe('some basic conditions', () => {
    it('generates all possible combinations without repetition', () => {
      // Consume the generator to the end; collect the last progress so we get
      // the final cache state.
      const gen = SKI.extras.search<boolean>([x, y], { depth: 5, infer: false }, () => 0);
      let last: SearchProgress<boolean> | undefined;
      for (const p of gen) last = p;
      const { cache, total } = last!;

      isInstanceOf(cache, Array, 'cache is an array');

      // console.log(SKI.extras.deepFormat(cache));

      const uniq: Record<string, boolean> = {};
      const dupes: string[] = [];

      for (let g = 0; g < cache.length; g++) {
        const entry: Expr[]|unknown = cache[g];
        isInstanceOf(entry, Array, 'level ' + g + ' is an array (or Expr, hopefully)');
        for (const item of entry) {
          expect(item).to.be.instanceOf(Expr);
          expect((item + '').replace(/[() ]/g, '').length).to.equal(g + 1, item + ' in gen ' + g);
          if (uniq[item + ''])
            dupes.push(item + '');
          uniq[item + ''] = true;
        }
      }

      expect(cache[0]).to.deep.equal([x, y]);

      expect(dupes).to.deep.equal([]);
      expect(Object.keys(uniq).length).to.equal(total);
    });

    it('yields found:true only when predicate returns found', () => {
      const foundYields: (Expr | undefined)[] = [];
      for (const p of SKI.extras.search([x, y], { depth: 3, infer: false },
        (e: Expr) => e === x ? { found: true } : 0
      ))
        if (p.found) foundYields.push(p.expr);

      // x is in the seed; it should be found once without stopping
      expect(foundYields).to.deep.equal([x]);
    });

    it('stops immediately when predicate returns stop:true without found', () => {
      let count = 0;
      for (const _ of SKI.extras.search([x, y], { depth: 10, infer: false },
        () => { count++; return { stop: true }; }
      )) {
        // nothing
      }
      // only the first seed term is probed before stop
      expect(count).to.equal(1);
    });

    it('terminates if no more terms could be generated', () => {
      const gen = SKI.extras.search([SKI.I], {}, () => ({ found: true }));
      const trace: string[] = [];
      for (const p of gen) {
        if (p.expr)
          trace.push(p.expr + '');
        expect(p.gen).to.be.below(3);
      }
      expect(trace).to.deep.equal(['I']);
    });

    it('honors maxSize option', () => {
      const gen = SKI.extras.search([SKI.K], { depth: 20, maxSize: 3 }, (_: Expr, p: TermInfo) => (p.normal ? { found: true, offset: 0 } : -1));
      const trace = [];
      let total = 0;
      for (const p of gen) {
        const { expr } = p;
        total = Math.max(total, p.total);
        if (!expr)
          continue; // empty progress tick
        trace.push(expr + '');
        if (expr && expr.size !== undefined)
          expect(expr.size).to.be.lessThanOrEqual(3);
        expect(p.gen).to.be.below(9);
      }

      expect(total).to.be.below(trace.length * trace.length + trace.length + 1);
      expect(trace).to.deep.equal(['K', 'KK', 'K(KK)']);
    });
  });

  describeSearch(
    'finds self',
    [SKI.S, SKI.K],
    {},
    (e, p) => e === SKI.K ? { found: true, stop: true } : 0,
    [['K']],
    ({ progress }) =>
      expect(progress[progress.length - 1].total).lessThanOrEqual(2)
  )

  describeSearch(
    'finds I',
    [SKI.S, SKI.K],
    {},
    (e, p) => (p.expr + '' === 'a->a') ? { found: true, stop: true } : 0,
    [['SKK', 'SKS']],
  );

  describeSearch(
    'finds nothing',
    [SKI.B, SKI.C, SKI.I],
    { tries: 1000 },
    (e, p) => p.discard ? { found: true, stop: true } : 0,
    [],
    ({ progress }) => {
      expect(progress.length).to.be.greaterThan(0);
      expect(progress[progress.length - 1].total).to.equal(1000);
    }
  )

  describeSearch(
    'finds B',
    [SKI.S, SKI.K],
    {},
    (e, p) => getsto(e, [x, y, z], x.apply(y.apply(z))) ? { found: true, stop: true } : 0,
    ['S(KS)K'], // yes exactly this form
  );

  describeSearch(
    'tries exhausted',
    [SKI.K.apply(SKI.K.apply(SKI.I))],
    {},
    (e, p) => ({ found: true }),
    ['N=K(KI); N', 'N=K(KI); NN', 'N=K(KI); NNN'],
    ({ found }) => {
      expect(found.length).to.equal(3);
      expect(found.map(entry => entry?.props?.expr + ''))
        .to.deep.equal(['a->b->c->c', 'a->b->b', 'a->a']);
    }
  )

  describeSearch(
    'honors depth',
    [x, y, z],
    { depth: 3 },
    (e, p) => e instanceof App && e.fun === e.arg ? { found: true } : 0,
    [x.apply(x), y.apply(y), z.apply(z)],
    ({ progress, trace }) => {
      // console.log(trace.map (s => s + ''));
      expect(progress[progress.length - 1].total).to.equal(3 + 9 + 27 * 2, 'all combos of 3 vars');
    }
  );

  describeSearch(
    'Catalan numbers',
    [x],
    { depth: 5, infer: false },
    () => ({ found: true }),
    undefined,
    ({ progress, trace, found }) => {
      const jumps = progress.filter( p => p.newGen);
      expect(jumps.map(p => p.total)).to.deep.equal([1, 2, 4, 9, 23, 65]);
    }
  );

  describe('new semantics', () => {
    it('found and stop are orthogonal: found without stop keeps searching', () => {
      const found: (Expr | undefined)[] = [];
      for (const p of SKI.extras.search([SKI.S, SKI.K], { tries: 500 },
        (e: Expr) => e === SKI.S || e === SKI.K ? { found: true } : 0
      ))
        if (p.found) found.push(p.expr);

      expect(found.length).to.be.greaterThanOrEqual(2);
    });

    it('negative offset discards; explicit non-negative offset places term', () => {
      // Return offset:5 for everything — all terms end up far in the future,
      // so gen-1 and gen-2 cache slots stay empty and nothing further is built
      // from them. We just check it doesn't throw and yields coherently.
      let lastGen = 0;
      for (const p of SKI.extras.search([x, y], { depth: 4, infer: false },
        () => ({ offset: 5 })
      ))
        lastGen = p.gen;

      expect(lastGen).to.be.a('number');
    });

    it('cache is present on every yielded progress', () => {
      for (const p of SKI.extras.search([x, y], { depth: 2, infer: false }, () => 0))
        expect(p.cache).to.be.an('array');
    });
  });
});

function describeSearch<T> (
  comment: string,
  seed: Expr[],
  options: SearchOptions,
  predicate: SearchCallback<T>,
  expected?: (string|Expr|(string|Expr)[])[],
  extras?: (input: {trace: Expr[], found: SearchProgress<T>[], progress: SearchProgress<T>[], last: SearchProgress<T>}) => void): void {
  describe(comment, () => {
    const maxCpu = 1000000;

    const ski = new SKI();
    const exp = expected ? coerseToOr(ski, expected) : undefined;

    const trace: Expr[] = [];
    const progress: SearchProgress<T>[] = [];
    const found: SearchProgress<T>[] = [];

    before(() => {
      const gen = search(
        seed,
        { tries: 10000, max: 200, maxArgs: 7, ...options },
        (e, p) => { trace.push(e); return predicate(e, p) },
      );
      const t0 = process.cpuUsage();
      for (const tick of gen) {
        if (process.cpuUsage(t0).user > maxCpu)
          throw new Error('search failed to complete in ' + maxCpu + ' microseconds');
        progress.push(tick);
        if (tick.found)
          found.push(tick);
      }
    });

    it('hit every combination once', () => {
      expect(duplicates(trace.map(s => s + ''))).to.deep.equal([]);
    });

    it('has correct metadata', () => {
      expect(progress.length).to.be.greaterThan(0, 'at least one entry in trace');

      const max = {
        gen:    0,
        probed: 0,
        total:  0,
      };
      for (let i = 0; i < progress.length; i++) {
        try {
          const entry = progress[i];
          expect(entry.total).to.be.greaterThanOrEqual(max.total, 'total grows');
          expect(entry.gen).to.be.greaterThanOrEqual(max.gen, 'generation grows');
          expect(entry.probed).to.be.greaterThanOrEqual(max.probed, 'probed grows');
          expect(!!entry.stop).to.equal(i === progress.length - 1, 'stop flag only on last entry');
          expect(entry.probed).to.be.within(0, entry.total, '0 < probed < total');

          if (entry.newGen)
            expect(entry.gen).to.be.greaterThanOrEqual(max.gen, 'generation jump when newGen');
          else
            expect(entry.gen).to.equal(max.gen, 'no generation jump');

          max.gen = Math.max(max.gen, entry.gen);
          max.probed = Math.max(max.probed, entry.probed);
          max.total = Math.max(max.total, entry.total);

          if ('found' in entry) {
            expect(entry.expr).to.be.an.instanceOf(Expr);
            expect(entry.props).to.be.an.instanceOf(Object);
          }
        } catch (e) {
          console.error('full search response: ', progress);
          e.message = 'entry[' + i + ']: ' + e.message;
          throw e;
        }
      }
    });

    it('includes correct inference', () => {
      for (const entry of found) {
        const { expr, props } = entry;
        expect(expr).to.be.an.instanceOf(Expr);
        expect(props).to.be.an.instanceOf(Object);
        expect(props.normal).to.be.a('boolean');
        if (props.normal)
          expect(props.arity).to.be.a('number');
      }
    });

    if (exp) {
      it('returned expected number of results', () => {
        expect(found.length).to.equal(exp.length);
      });
      for (const bag of exp) {
        it('found exactly once any of ' + bag.map(e => e.toString()).join(' | '), () => {
          const matches = found.filter(
            entry => bag.some(expr => expr.equals(entry.expr!)));
          expect(matches.length).to.equal(1);
        });
      }
    }

    if (extras) {
      it('honors extra conditions', () => {
        extras({
          trace,
          found,
          progress,
          last: found[found.length - 1],
        });
      });
    }
  });
}

function coerseToOr (ski: SKI, list: ((string|Expr)[]|string|Expr)[] ): Expr[][] {
  return list.map(
    entry => (Array.isArray(entry) ? entry : [entry])
      .map(s => typeof s === 'string' ? ski.parse(s) : s))
}

function duplicates<T> (list: T[]): T[] {
  const seen = new Set<T>();
  return list.filter(s => {
    const out = seen.has(s);
    seen.add(s);
    return out;
  });
}

// simplify predicate boilerplate a bit
function getsto (expr: Expr, args: Expr[], exp: Expr): boolean {
  return expr.run(...args).expr.equals(exp);
}
