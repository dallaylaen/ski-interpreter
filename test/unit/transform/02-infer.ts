import { describe, it } from 'mocha';
import { expect } from 'chai';
import { Expr, Lambda, SKI } from '../../../src';
import { TermInfo } from '../../../src/expr';

import { isInstanceOf } from '../../lib/assert';

describe('Expr.infer', () => {
  describe('properties', () => {
    it('returns predictable properties', () => {
      const res = SKI.S.infer();
      expect(res.proper).to.equal(true);
      expect(res.normal).to.equal(true);
      expect(res.arity).to.equal(3);
      expect((res.expr + '').replace(/ /g, '')).to.equal('a->b->c->ac(bc)');
    });

    it('avoids variable name clashes', () => {
      const ski = new SKI();
      const expr = ski.parse('Ka');
      const res = expr.infer();

      expect(res.expr + '').to.equal('b->a');
    });
  });

  describe('some edge cases', () => {
    it('Should withstand atomic Y', () => {
      const ski = new SKI();
      const Y = ski.parse('Yx=x(Yx)');

      const result = Y.infer({ max: 200, maxArgs: 5, maxSize: 30 });

      expect(result.normal).to.equal(false, 'no normal form, sorry');
      expect(result.arity).to.equal(1, 'arity should be 1');
      expect(result.headNormal).to.equal(true, 'at least head-normal term reached');

      isInstanceOf(result.partialExpr, Expr, 'partialExpr should be an expression');
      expect(result.partialExpr.toString()).to.match(/a->a\(a\(a/,
        'partialExpr stringifies to some kind of infinity');
    });

    it('returns the same for x and Ix', () => {
      const ski = new SKI();
      const x = ski.parse('x');
      const Ix = SKI.I.apply(x);

      const resultX = x.infer();
      const resultIx = Ix.infer();

      // steps are different, remove
      delete resultX.steps;
      delete resultIx.steps;

      expect(resultIx).to.deep.equal(resultX);
    });
  });

  // now expression test cases
  // proper terms
  describeTerm(
    'I',
    { normal: true, arity: 1, headArity: 0, headIndex: 0, proper: true, discard: false, duplicate: false },
    'x->x',
    { steps: [1, 2] },
  );

  describeTerm(
    'SKK',
    { normal: true, arity: 1, proper: true, discard: false, duplicate: false },
    'x->x',
    { steps: [1, 5] },
  );

  describeTerm(
    'K',
    { normal: true, arity: 2, proper: true, discard: true, duplicate: false, skip: new Set([1]), regular: true },
    'a->b->a'
  );
  describeTerm(
    'S',
    { normal: true, arity: 3, proper: true, discard: false, duplicate: true, dup: new Set([2]), regular: true },
    'x->y->z->x z (y z)',
    { steps: [1, 1] },
  );
  describeTerm(
    'M=SII; M',
    { normal: true, arity: 1, proper: true, discard: false, duplicate: true, regular: true },
    'x->x x'
  );
  describeTerm(
    'iota = x->xSK; iota',
    { normal: true, arity: 1, proper: false, discard: true, duplicate: true, regular: true, callable: new Set([0]) },
    'x->x(a->b->c->a c (b c))(a->b->a)'
  );
  describeTerm(
    'KI',
    { normal: true, arity: 2, proper: true, discard: true, duplicate: false, skip: new Set([0]), regular: false },
    'x->y->y'
  );
  describeTerm(
    'T=CI; T',
    { normal: true, arity: 2, proper: true, discard: false, duplicate: false, regular: false },
    'x->y->y x'
  );
  describeTerm(
    'T=CI; V=BCT; V',
    { normal: true, arity: 3, proper: true, discard: false, duplicate: false, regular: false },
    'x->y->z->z x y'
  );
  describeTerm(
    'SK',
    { normal: true, arity: 2, proper: true, discard: true, duplicate: false, skip: new Set([0]) },
    'x->y->y',
    { steps: [2, 2] },
  );
  describeTerm(
    'CI',
    { normal: true, arity: 2, proper: true, discard: false, duplicate: false },
    'x->y->y x'
  );

  describeTerm(
    'x->y->x x',
    {
      normal:    true,
      arity:     2,
      proper:    true,
      discard:   true,
      duplicate: true,
      skip:      new Set([1]),
      dup:       new Set([0])
    },
    'x->y->x x'
  );
  describeTerm(
    '5',
    { normal: true, arity: 2, proper: true, discard: false, duplicate: true, dup: new Set([0]) },
    'x->y->x(x(x(x(x y))))'
  );
  describeTerm(
    '42',
    { normal: true, arity: 2, proper: true, discard: false, duplicate: true, dup: new Set([0]) },
    undefined,
    { steps: [1, 10] }
  );
  describeTerm(
    '1042',
    { normal: true, arity: 2, proper: true, discard: false, duplicate: true, dup: new Set([0]) },
    undefined,
    { steps: [1, 10] }
  );

  // improper normal terms

  describeTerm(
    '(a->a y) x',
    { normal: true, arity: 0, proper: false, discard: false, duplicate: false },
    'x y',
  );

  // improper
  describeTerm(
    'CIS',
    { normal: true, arity: 1, proper: false, discard: false, duplicate: true },
    'x->x(a->b->c->a c (b c))'
  );
  describeTerm(
    'x->xSK',
    { normal: true, arity: 1, proper: false, duplicate: true, discard: true },
    'x->x(a->b->c->a c (b c))(a->b->a)'
  );
  describeTerm(
    'x->x(a->b->c->a c (b c))(a->b->a)',
    { normal: true, arity: 1, proper: false, duplicate: true, discard: true }
  );
  describeTerm(
    'x->x(a->b->c->d->e->y->z->y)(a->b->c->a c b)(a->b->c->a(b c))',
    { normal: true, arity: 1, proper: false, discard: true, duplicate: false },
    'x->x(a->b->c->d->e->y->z->y)(a->b->c->a c b)(a->b->c->a(b c))',
  );

  describeTerm(
    'x->K(xS)',
    { normal: true, arity: 2, proper: false, discard: true, duplicate: true, skip: new Set([1]) },
    'x->y->x(a->b->c->a c (b c))'
  );
  describeTerm(
    'x',
    { normal: true, arity: 0, proper: false, discard: false, duplicate: false },
    'x',
    { steps: [0, 0] },
  );
  describeTerm(
    'x y',
    { normal: true, arity: 0, proper: false, discard: false, duplicate: false },
    'x y',
    { steps: [0, 0] },
  );
  describeTerm(
    'T=CI; 5 (Ty) x',
    { normal: true, arity: 0, proper: false, discard: false, duplicate: false },
    'x y y y y y',
    { steps: [5, 30] },
  );
  describeTerm(
    'x->y x',
    { normal: true, arity: 1, proper: false, discard: false, duplicate: false },
    'x->y x'
  );
  describeTerm(
    'By',
    { normal: true, arity: 2, proper: false, discard: false, duplicate: false },
    'a->b->y(a b)'
  );

  describeTerm(
    'P=a->b->c->d->b(a d c); P',

    { normal: true, arity: 4, proper: true, discard: false, duplicate: false },
    'a->b->c->d->b(a d c)'
  );
  describeTerm(
    'P=x->y->z->t->y (x t z); P(PII)',
    { normal: true, arity: 3, proper: true, discard: false, duplicate: false },
    'a->b->c->a(b c)'
  );

  // lambda maps to itself
  describeTerm(
    'x->y->z->x z y',
    { normal: true, arity: 3, proper: true, discard: false, duplicate: false },
    'x->y->z->x z y'
  );

  describeTerm(
    'x->x(y->x y)(y->y x)',
    { normal: true, arity: 1, proper: false, discard: false, duplicate: true, dup: new Set([0]) },
    'x->x(y->x y)(y->y x)',
  );

  describeTerm(
    'lst = BS(C(BB)); nil = KI; (lst x1 (lst x2 (lst x3 nil)))',
    { normal: true, arity: 2, proper: false, duplicate: true, discard: false, dup: new Set([0]) },
    'f->z->f x1 (f x2 (f x3 z))'
  );

  describeTerm(
    'x (SK) (KI) (CK) (a->b->b)',
    { normal: true, arity: 0, proper: false, discard: true, duplicate: false },
    'x(a->b->b)(a->b->b)(a->b->b)(a->b->b)',
  );

  // discarding of nonterminating terms remains terminating
  describeTerm(
    'CK(WWW)',
    { normal: true, arity: 1, proper: true, discard: false, duplicate: false },
    'x->x'
  );

  describeTerm(
    'Yx=x(Yx); Y(CK)', // fix KI == I
    { normal: true, proper: true, regular: true, discard: false, duplicate: false, arity: 1 },
    'a->a'
  );

  describeTerm(
    'Yx=x(Yx); x(Y(CK))', // fix KI == I
    { normal: true, proper: false, regular: false, discard: false, duplicate: false, arity: 0 },
    'x(a->a)'
  );

  // non-normal terms, expect partial success
  describeTerm(
    'Yx = x(Yx)',
    { normal: false, proper: false, headNormal: true, arity: 1, headArity: 1, headIndex: 0 },
  )

  describeTerm(
    'Yx = x(Yx); Y(SI)',
    { normal: false, proper: false, headNormal: true, arity: 1, headArity: 1, headIndex: 0 },
  )

  describeTerm(
    '(a->a a)(a->b->c->b(a a b)c)',
    { normal: false, proper: false },
    undefined,
  );

  describeTerm(
    'C(BWB)(C(BWB))',
    { normal: false, proper: false },
  );

  describeTerm(
    'WI(C(K(WI)))', // quine
    { normal: false, proper: false }
  );

  describeTerm(
    'S(S(SS))SSS',
    { normal: false, headNormal: true, arity: 1 },
    undefined,
    { max: 50, steps: [0, 50] }
  );

  describeTerm(
    'SII(SII)',
    { normal: false, proper: false, headNormal: false },
    undefined,
    { max: 50, steps: [0, 50] }
  );

  describeTerm(
    'Z=a->b->c->a c (b c); G=a->b->a; ZZG(G(ZZG))',
    { normal: false, proper: false, headNormal: false },
    undefined,
    { max: 600, steps: [0, 600], maxArgs: 32 }
  );

  describeTerm(
    'SSK(K(SSK)) // quine',
    { normal: false, proper: false, headNormal: false },
    undefined,
    { max: 600, steps: [0, 600], maxArgs: 48 }
  );

  /*
    // TODO

  // non-normal terms proper
  describeTerm(
    'C(BWB)(C(BWB))',
    { normal: false, proper: false, discard: false, duplicate: true },
    '(a->b->b(a a))(a->b->b(a a))'
  );

  // infinite recursion
  describeTerm(
    'SII(SII)',
    {normal: false, proper: false, discard: false, duplicate: true, },
    '(x->x x)(x->x x)',
    {steps: [100, 1020]},
  );
  describeTerm(
    'M=WI; MM',
    {normal: false, proper: false, discard: false, duplicate: true, },
    '(x->x x)(x->x x)'
  );
  describeTerm(
    'M=WI; x->MM',
    {normal: false, proper: false, discard: true, duplicate: true, skip: new Set([0])},
    'x->(y->y y)(y->y y)',
    {max: 100},
  );

  // Y combinator
  describeTerm(
    'Y=WI(W(B(SI)))',
    {normal: false, proper: false, discard: false, duplicate: true,},
    undefined,
    { max: 100, maxArgs: 10 },
  );

  // ditto but in lambda form
  describeTerm(
    '(x->x x)(a->b->b(a a b))',
    {normal: false, proper: false, discard: false, duplicate: true,},
    undefined,
    { max: 100, maxArgs: 10 },
  );
  //    ['(a->b->a b b)((a->b->c->a(b c))((a->b->c->a c(b c))(a->a)))((a->b->a b b)((a->b->c->a(b c))((a->b->c->a c(b c))(a->a))))',
  //      {found: false, arity: 0, });

  // lazy Y combinator
  // TODO in theory this guy could have arity = 2 because Z f x = f (Z f) x
  //      but then the closed form will be different from the expected one...
  describeTerm(
    'WI(BBB(BW)(BBBCC)(K(BWB(SI))))',
    { normal: false, proper: false, discard: false, duplicate: true },
    '(a->a a)(g->f->x->f(g g f) x)'
  );

  // quine eats all args
  describeTerm(
    'WI(SBK)',
    {normal: false, proper: false, discard: true, duplicate: true, },
    '(x->x x) (x->y->x x)',
    { maxArgs: 10, max: 100 }
  );

  */
});

type ExpectedProps = Partial<TermInfo>;

function describeTerm (
  term: string,
  expected: ExpectedProps,
  lambda?: string,
  options: { max?: number, maxArgs?: number, steps?: [number, number] } = {}
) {
  describe('handles ' + term, () => {
    let result: Promise<{
      runOptions: { max: number, maxArgs: number },
      ski: SKI,
      steps: TermInfo['steps'],
      canon: TermInfo['expr'],
      flags: Omit<TermInfo, 'steps' | 'expr'>
    }> | undefined;
    const getResult = () => {
      if (!result) {
        result = Promise.resolve().then(() => {
          const runOptions = {
            max:     options.max     ?? 100,
            maxArgs: options.maxArgs ?? 32,
          };

          const ski = new SKI();
          const found = ski.parse(term).infer(runOptions);
          const { steps, expr: canon, ...flags } = found;
          return { runOptions, ski, steps, canon, flags };
        });
      }
      return result;
    };

    it('produces a step count', async () => {
      const { runOptions, steps } = await getResult();
      expect(steps).to.be.a('number');
      const limits = options.steps;
      if (limits)
        expect(steps).to.be.within(limits[0], limits[1]);
      expect(steps).to.be.within(0, runOptions.max);
    });

    it('produces logically consistent properties', async () => {
      const { flags } = await getResult();
      expect(typeof flags.normal).to.equal('boolean');
      expect(typeof flags.proper).to.equal('boolean');
      if (flags.proper)
        expect(flags.normal).to.equal(true, 'Proper implies normal');
      if (typeof flags.arity === 'number')
        expect(flags.headNormal).to.equal(true, 'Arity implies headNormal');
    });

    it('produces exactly expected properties', async () => {
      const { flags } = await getResult();
      expect(flags).to.deep.include(expected, 'Term: ((' + term + ')), flags = ' + JSON.stringify(flags) + ' vs ' + JSON.stringify(expected) );
    });

    if (lambda || expected.normal) {
      it('is idempotent', async () => {
        const { canon } = await getResult();
        const redo = canon!.infer({ max: 100 });
        canon!.expect(redo.expr!);
        // TODO expect(redo.steps).to.equal(0);
      });
      it('is back parseable', async () => {
        const { ski, canon } = await getResult();
        canon!.expect(ski.parse('' + canon));
      });
    }

    if (lambda) {
      it('produces exactly expected result', async () => {
        const { ski, canon } = await getResult();
        ski.parse(lambda).expect(canon!);
      });
    }

    it('produces at least partial result', async () => {
      const { flags, canon } = await getResult();
      if (flags.normal) {
        expect(flags.partialExpr).to.equal(undefined, 'normal => no partial');
        expect(canon).to.be.instanceOf(Expr);
      } else {
        const {
          partialExpr: expr,
          headNormal
        } = flags;
        isInstanceOf(expr, Expr);
        // TODO add more checks
        if (headNormal)
          isInstanceOf(expr, Lambda);
      }
    });
  });
}
