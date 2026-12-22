import { describe, it } from 'mocha';
import { expect } from 'chai';
import { EvalOptions, Expr, Lambda, SKI } from '../../../src';
import { TermInfo } from '../../../src/expr';

const ski = new SKI();

describe('infer is restartable', () => {
  checkSample('S(SKK)(SKK)', { max: 7 }, { expr: 'a->a a', proper: true, arity: 1, steps: [1, 20] });

  checkSample('(WB)(WB)(WB)I', { max: 7 }, { expr: 'a->a', proper: true, arity: 1, steps: [1, 100] });
});

function checkSample (
  src: string,
  options: EvalOptions,
  expected: TermInfo & { steps?: [number, number ], expr?: string }
) {
  describe('inferring: ' + src, () => {
    const expr = ski.parse(src);

    const trace: TermInfo[] = [];
    let partial = expr;
    let total = 0;
    for (let i = 0; i < 100; i++) {
      const res = partial.infer(options);
      trace.push(res);
      total += res.steps ?? 0;
      if (!res.partialExpr)
        break;
      partial = res.partialExpr;
    }

    const last = trace.pop()!;

    it('ends up as expected after ' + trace.length + ' iterations', () => {
      const { expr: haveExpr, steps: _, ...haveContent } = last;
      const { expr: wantExpr, steps: wantSteps, ...wantContent } = expected;

      if (wantExpr)
        ski.parse(wantExpr).expect(haveExpr);

      if (Array.isArray(wantSteps))
        expect(total).to.be.within(wantSteps[0], wantSteps[1]);

      expect(haveContent).to.deep.contain(wantContent);
    });

    it('converges to uninterrupted', () => {
      const res = expr.infer({ ...options, max: total * 2 });
      expect(res.normal).to.equal(true, 'infer completed');
      expect(res.expr).to.be.instanceOf(res.arity ? Lambda : Expr);
      res.expr!.expect(last.expr);
    });

    describe('iterations', () => {
      const sticky : TermInfo = { normal: false };
      for (let i = 0; i < trace.length; i++) {
        it('[' + i + ']: ' + trace[i].partialExpr, () => {
          const entry = trace[i];
          expect(entry.steps).to.be.within(1, options.max);
          expect(entry).to.deep.contain(sticky);
          if (entry.headNormal)
            sticky.headNormal = true;
          if (entry.arity !== undefined)
            sticky.arity = entry.arity;
          // TODO other fields avail in head-normal form
        })
      }
    });
  });
}
