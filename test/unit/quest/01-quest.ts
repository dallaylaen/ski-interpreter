import { expect } from 'chai';
import { SKI } from '../../../src/';
import { Quest, QuestChapter, QuestCaseResult, QuestCaseSpec } from '../../../src/quest';
import { Expr } from '../../../src/expr';

describe('Quest', () => {
  const reduct = (item: QuestCaseResult) => item.start + ' -> ' + item.found + ' vs ' + item.expected;

  it('can validate I', () => {
    const quest = new Quest({
      allow: 'SK',
      input: 'phi',
      cases: [
        ['phi x', 'x']
      ]
    });

    const pass = quest.check('SKK');
    if (pass.exception)
      throw pass.exception;
    expect(pass.pass).to.equal(true);
    expect(pass.weight).to.equal(3);

    const details = pass.details[0];
    expect(details.start + ' -> ' + details.found).to.equal('phi x -> x');
    expect(details.steps).to.be.within(2, 3, 'SKK=I takes 2-3 steps to validate');

    const fail = quest.check('S(SKK)(SKK)');
    expect(fail.pass).to.equal(false);
    expect(reduct(fail.details[0])).to.equal('phi x -> x x vs x');

    const violate = quest.check('I');
    expect(violate.pass).to.equal(false);
    expect(violate.exception + '').to.match(/\bI\b.* restricted .*\bK\s*S\b/);
    expect(violate.details).to.deep.equal([]);
  });

  it('cannot be fooled by passing free variables with the same name as case placeholders', () => {
    const quest = new Quest({
      allow: 'SK',
      input: { name: 'phi', fancy: '&phi;' },
      cases: [
        ['phi x', 'x']
      ]
    });

    const fail = quest.check('K x');

    expect(fail.pass).to.equal(false);
    expect(reduct(fail.details[0])).to.equal('&phi; x -> x vs x');
  });

  it('can validate quine', () => {
    const quest = new Quest({
      input: 'quine',
      cases: [['quine x', 'quine']],
    });

    const pass = quest.check('SII (S(S(KS)K)K)');
    // console.log(pass);
    expect(pass.pass).to.equal(true);
    expect(reduct(pass.details[0])).to.match(/quine *\(?x\)? -> ([SKI()]+) vs \1/);
  });

  it('can validate truth tables', () => {
    const quest = new Quest({
      input: 'f',
      cases: [
        ['f (KI) (KI)', 'KI'],
        [{ max: 10 }, 'f (KI) (K )', 'KI'],
        ['f (K ) (KI)', 'KI'],
        ['f (K ) (K )', 'K '],
      ],
    });

    const never = quest.check('K(K(KI))');

    expect(never.pass).to.equal(false);
    expect(never.details.map(i => i.pass ? 1 : 0).join('')).to.equal('1110');
    expect(never.steps).to.be.within(1, 100);
    quest.engine.parse('K(K(KI))').expect(never.input[0] as Expr);
    (never.input[0] as Expr).expect(never.expr as Expr);
  });

  it('rejects bad specs', () => {
    expect(() => new Quest({ input: 'foo', cases: [['f->f']] as unknown as QuestCaseSpec[] })).to.throw(/exactly 2/);
    expect(() => new Quest({ input: 'foo', cases: [['f', 'I', 'I']] as unknown as QuestCaseSpec[] })).to.throw(/exactly 2/);
  });

  it('handles global unlockable engine', () => {
    const ski = new SKI({ allow: 'SK' });
    const quest = new Quest({ engine: ski, input: 'f', cases: [['f x', 'I x']] });
    const fail = quest.check('I');
    expect(fail.exception + '').to.match(/restricted/);

    ski.restrict('+I'); // oh noes! spooky action at a distance
    const pass = quest.check('I');
    expect(pass.exception).to.equal(undefined);
  });

  it('honors own restrictions', () => {
    const ski = new SKI();
    const quest = new Quest({ engine: ski, env: ['foo'], input: 'f', cases: [['f x', 'x']], allow: 'SK' });
    expect(quest.allowed()).to.match(/^KS(?: foo)?$/);
    const fail = quest.check('I');
    expect(fail.exception + '').to.match(/restricted/);
    const pass = quest.check('SK foo');
    expect(pass.pass).to.equal(true);
  });

  it('detects infinite loops', () => {
    const quest = new Quest({
      input: 'x',
      cases: [[{ max: 20 }, 'x x', 'x']],
    });

    const fail = quest.check('SII');
    expect(fail.pass).to.equal(false);
    if (fail.exception)
      throw fail.exception;
    expect(fail.details[0].steps).to.be.within(20, 100);
    expect(fail.details[0].pass).to.equal(false);
    expect(fail.details[0].reason).to.match(/in 20 steps/);
  });

  it('honors given vars 2', () => {
    const quest = new Quest({
      env:   ['nil=KI', 'lst=BS(C(BB))'],
      input: 'rev',
      cases: [
        ['rev nil', 'nil'],
        ['rev (lst a nil)', 'lst a nil'],
        ['rev (lst a(lst b(lst c nil)))', 'lst c (lst b (lst a nil))']
      ]
    });

    const result = quest.check('BBBC(BC(CI)) (B(CB)lst) I nil');
    expect(result.pass).to.equal(true, result.details[0].reason);
  });

  it('supports linear cases', () => {
    const quest = new Quest({
      input: 't',
      cases: [
        [{ caps: { linear: true } }, 't'],
        ['t x y', 'y x'],
      ],
    });

    const pass = quest.check('B(SI)K');
    expect(pass.pass).to.equal(true);

    const fail = quest.check('KI');
    const details = fail.details;
    expect(details[0].reason).to.match(/expected property.*false/);
    expect(details[1].reason).to.match(/!=/);
    expect(details[0].pass).to.equal(false);
    expect(details[1].pass).to.equal(false);
    expect(fail.pass).to.equal(false);
  });

  it('supports harder linear cases', () => {
    const quest = new Quest({
      allow: 'I',
      input: [
        { name: 'P', lambdas: true, allow: 'I-I' },
        { name: 'B' },
        { name: 'T' },
      ],
      cases: [
        [{ caps: { linear: true } }, 'P'],
        ['B a b c', 'a (b c)'],
        ['T a b', 'b a'],
      ],
    });

    const pass = quest.check('a->b->c->d->b(a d c)', 'P(PII)', 'PII');

    // console.log(flattenExpr(pass));

    expect(pass.exception).to.equal(undefined, 'verified without exception');
    expect(pass.weight).to.equal(4 + 3);

    expect(pass.pass).to.equal(true);

    // implement B and T with X = x->xSK
    const nolinear = quest.check(
      'x->x(a->b->c->a c (b c))(a->b->a)',
      'P(P(P(P(P(P(PP))))(PP)))',
      'P(BB(P(BBB)(PP)))'
    );

    // console.log(flattenExpr(nolinear));

    expect(nolinear.exception).to.equal(undefined, 'verified without exception');

    const details = nolinear.details;
    expect(details[0].pass).to.equal(false, 'nonlinear!');
    expect(details[1].pass).to.equal(true, 'B pass');
    expect(details[2].pass).to.equal(true, 'T pass');
    expect(nolinear.pass).to.equal(false, 'overall failed');
  });

  it('supports affine cases', () => {
    const quest = new Quest({
      input: 'nil',
      cases: [
        [{ caps: { affine: true } }, 'nil'],
        ['nil x y', 'y'],
      ],
    });

    // KI: pass
    // SK: fail
    // foo=SK; foo: pass again (non-affine term S shielded by an affine alias)

    const pass = quest.check('KI');
    expect(pass.pass).to.equal(true);

    const unshielded = quest.check('SK');

    expect(unshielded.pass).to.equal(true);
  });

  it('displays allowed terms correctly', () => {
    const quest = new Quest({
      input:  'phi',
      allow:  'J',
      env:    ['A=a->b->b'],
      engine: new SKI().add('J', 'a->b->c->d->a b (a d c)'),
      cases:  [],
    });

    expect(quest.allowed()).to.equal('AJ');
  });

  it('allows named constants in input', () => {
    const quest = new Quest({
      input: 'phi',
      env:   ['arg'],
      cases: [
        ['phi x', 'x arg'],
      ],
    });
    const passing = quest.check('SI(K arg)').details[0];
    passing.expected!.expect(passing.found);
    // TODO wtf? alternates between null & undefined
    expect(passing.reason ?? null).to.equal(null);
    expect(passing.pass).to.equal(true, 'should pass with named constant');

    const failing = quest.check('K(x arg)').details[0];
    expect(failing.reason).to.match(/!=/);
    expect(failing.pass).to.equal(false, 'var with the same name but not in the list = no go');

    JSON.stringify(failing); // doesn't die, TODO proper test
  });

  it('allows atomic terms in declaration, but not in solution', () => {
    const ski = new SKI({ preset: 'full' });
    const quest = new Quest({
      engine: ski,
      input:  'phi',
      allow:  'SK',
      env:    ['V a b c = c a b'],
      cases:  [
        ['phi (V x y)', 'x'],
      ],
    });

    const fail = quest.check('f x = x K');
    expect(fail.pass).to.equal(false, 'should fail with atomic term in solution');
    expect(fail.exception).to.match(/atomic/);

    const pass = quest.check('S(SKK)(KK)');
    expect(pass.pass).to.equal(true, 'should pass with atomic term in declaration');
  });

  it('can self-check via a solution hash', () => {
    const quest = new Quest({
      id:    'foo1337',
      input: 'phi',
      allow: 'SK',
      cases: [
        ['phi x', 'x'],
      ],
    });

    const dataset = {
      foo1337: {
        accepted: [
          ['SKK'],
          ['SK(SK)'],
        ],
        rejected: [
          ['K x'],
          ['I'],
          ['SK'],
        ],
      },
    };

    expect(quest.verifySolutions(dataset)).to.equal(null, 'should pass with correct dataset');
    expect(quest.verifySolutions(dataset.foo1337)).to.equal(null, 'should pass with correct dataset (partial)');

    const badset = {
      foo1337: {
        accepted: [
          ['SKK'],
          ['Kx'],
          ['WK'],
        ],
        rejected: [
          ['SKK'],
          ['I'],
        ],
      },
    };

    const result = quest.verifySolutions(badset)!;
    expect(result).to.be.an('object');
    expect(Object.keys(result).sort()).to.deep.equal(['shouldFail', 'shouldPass']);

    expect(result.shouldPass.map(i => i.input)).to.deep.equal([['Kx'], ['WK']]);
    expect(result.shouldFail.map(i => i.input)).to.deep.equal([['SKK']]);
  });

  it('can self-check metadata', () => {
    const quest = new Quest({
      id:    [] as unknown as string,
      name:  42 as unknown as string,
      intro: [
        '<p>This is a quest with bad metadata.'
      ],
      input: 'phi',
      cases: [
        ['phi x', 'x'],
      ],
    });

    const seen = new Set<string>();
    const result = quest.verify({ seen, date: true }) as Record<string, unknown>;
    expect(result).to.be.an('object');

    const { name, intro, date, ...rest } = result;
    expect(name).to.match(/not a string/i);
    expect(intro).to.match(/unclosed tags.*\bp\b/i);
    expect(date).to.match(/invalid date/i);
    expect(rest).to.deep.equal({});
  });

  it('can self-check but in groups', () => {
    const chapter = new QuestChapter({
      id:      'group1',
      intro:   'This is a <b>group',
      content: [
        {
          id:    'test1337',
          name:  42 as unknown as string,
          intro: [
            '<p>This is a quest with bad metadata.'
          ],
          input: 'phi',
          cases: [
            ['phi x', 'x'],
          ],
        }
      ]
    });

    const seen = new Set<string>();
    const result = chapter.verify({ seen, date: true });
    expect(result).to.be.an('object');

    const { name, intro, content, ...rest } = result;
    expect(name).to.match(/missing/i);
    expect(intro).to.match(/unclosed tags.*\bb\b/i);
    expect(rest).to.deep.equal({}, 'no unexpected findings');

    expect([...seen]).to.deep.equal(['group1', 'test1337'], 'both group and quest ids should be seen');

    const contentArr = content as unknown[];
    expect(contentArr).to.be.an('array').with.lengthOf(1);
    expect(contentArr[0]).to.be.an('object');
    expect((contentArr[0] as { intro: string }).intro).to.match(/unclosed.*\bp\b/i);
  });

  // TODO it ('calculates weight of solution with aliases', () => {});

/*
  describe ('quest with shielded variables in env', () => {
    // TODO currently there is no way to partially expose env to the user;
    //      need to rethink quest spec in such a way that it works.
    const quest = new Quest({
      title: 'first member of a pair',
      input: 'fst',
      env:   ['T=CI', 'V=BCT', 'x', 'y', 'pair=V x y'], // user only gets T and pair here
      cases: [
        ['fst pair', 'x'],
      ],
    });

    it ('passes for a solution', () => {
      const result = quest.check('TK');
      console.log(SKI.extras.deepFormat(result));
      expect(result.pass).to.equal(true, 'should pass with correct solution');
    });

    it ('fails obviously wrong solution', () => {
      const result = quest.check('T(KI)');
      expect(result.pass).to.equal(true, 'should pass with correct solution');
      expect(result.details.length).to.equal(1);

      console.log(SKI.extras.deepFormat(result.details[0]));
    });

    it ('fails clever solution', () => {
      const result = quest.check('K x');
      expect(result.pass).to.equal(false, 'should fail with wrong solution');
      console.log(result.details[0]);
    });
  });
*/
});
