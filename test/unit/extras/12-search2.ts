import { expect } from 'chai';

import { SKI } from '../../../src';
import { App, Expr } from '../../../src/expr';
import { isInstanceOf } from '../../lib/assert';
const { search2 } = SKI.extras;

// const ski = new SKI();

describe('search2 (heap based)', () => {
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
        expect(trace.length).to.be.lessThan(10);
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
});

function expectBuiltFrom (expr: Expr, seed: Expr[]) {
  expr.traverse(e => {
    if (!(e instanceof App) && !seed.includes(e)) {
      expect(false).to.equal(true,
        `${expr} is not built from ${seed.join(', ')}: \n${expr.diag()}`);
    }
  })
}
