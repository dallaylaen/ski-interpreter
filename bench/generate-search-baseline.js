'use strict';

const { SKI } = require('../src');
const { search } = SKI.extras;

const ski = new SKI({ atomic: true });
ski.add('T', 'Ta b = b a');
ski.add('V', 'Va b c = c a b');

const bases = [
  ['S', 'K'],
  ['B', 'C', 'K', 'W'],
  ['X=x->xSK'],
  ['M=WI', 'T=CI', 'A=KI', 'B'],
  ['B', 'C', 'I', 'K', 'S', 'W'],
];

const targets = [
  'S', 'C', 'B', 'W', 'K',
  'CI', 'BC(CI)', '+', '3', '4', 'BWB',
  'x->xSK',
  'x->xS(BKK)',
  'n->n(C(BT)+)(K 0)I',
  'BV(BBBK)',
  'x->x(KI)K',
];

const wanted = targets.map(s => ski.parse(s));

const out = [];

for (const base of bases) {
  const seed = base.map(s => ski.parse(s));
  const callback = allOf(wanted);

  say(`// --- in base ${base.join(', ')} ---`)
  const gen = search(seed, { tries: 100000, max: 200, maxArgs: 7 }, callback);

  const reachable = [];
  for (const progress of gen) {
    if (progress.found && progress.expr.size > 3) {
      reachable.push({
        inferred: progress.inferred,
        probed:   progress.probed,
        target:   progress.found,
        solution: {
          expr:  progress.expr,
          size:  progress.expr.size,
          steps: progress.expr.infer().steps,
        }
      });
    }
    if (!progress.found)
      say(`// depth ${progress.gen}, ${progress.probed}/${progress.inferred}`);
  }

  out.push({ base, reachable });
}

console.log(JSON.stringify(out, null, 2));

/**
 * Returns a search-compatible callback that yields if a target was matched
 * and stops if all were found.
 * @param targets
 * @returns {(function(*, *): (number|{found: *, stop: boolean}|undefined))|*}
 */
function allOf (targets) {
  const pending = {};
  for (const expr of targets) {
    const props = expr.infer();
    if (!props.expr)
      throw new Error(`No canonical form found for ${expr}`);
    if (pending[props.expr + ''])
      throw new Error(`Term ${expr} has the same canonical form as ${pending[props.expr + '']}`);
    pending[props.expr + ''] = expr;
  }
  return function (expr, props) {
    if (!props.expr)
      return -1;
    const term = pending[props.expr + ''];
    if (term) {
      delete pending[props.expr + ''];
      return { found: term, stop: Object.keys(pending).length === 0 };
    }
  }
}

function say (s) {
  process.stderr.write(s + '\n');
}
