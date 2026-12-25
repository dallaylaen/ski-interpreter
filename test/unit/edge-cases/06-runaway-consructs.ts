import { describe, it } from 'mocha';
import { expect } from 'chai';

import { Lambda, FreeVar } from '../../../src/expr.ts';

describe('various performance pitfalls', () => {
  it('Lambda subst time doubling', () => {
    fastEnough({ threshold: 10, slope: 0.2, min: 10, max: 35 }, n => {
      const args = [];
      const f = new FreeVar('f');

      for (let i = 0; i < n; i++)
        args.push(new FreeVar('v' + i));

      let expr = f.apply(...args);
      for (let i = args.length; i-- > 0;)
        expr = new Lambda(args[i], expr);

      const g = new FreeVar('g');
      const expr2 = expr.subst(f, g);

      expect(expr2 + '').to.match(/^v0->v1->.*->g v0 v1.*/);

      const expr3 = expr2.subst(g, new FreeVar('h'));
      expect(expr3 + '').to.match(/^v0->v1->.*->h v0 v1.*/);
    });
  });
});

function fastEnough (options: {threshold?: number, slope: number, min?: number, max: number, step?: number}, fn: (n: number) => void) {
  for (let i = options.min ?? 1; i <= options.max; i += options.step ?? 1) {
    const start = process.cpuUsage();
    fn(i);
    const duration = process.cpuUsage(start).user / 1000;
    const allowed = (options.threshold ?? 0) + options.slope * i ** 1.1;
    if (duration > allowed)
      throw new Error(`Runaway function consumed ${duration.toFixed(2)}ms of ${allowed.toFixed(2)}ms at ${i} of [${options.min}, ${options.max}]`);
  }
}
