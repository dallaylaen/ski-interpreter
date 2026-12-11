import { expect } from 'chai';

import { SKI, Atomic } from '../../../src';
import { stripAlias, isInstanceOf } from '../../lib/assert';

describe('Atomic: supports legacy @atomic def', () => {
  const ski = new SKI();
  it('throws by default', () => {
    expect(() => ski.parse('@atomic T = x->y->y x')).to.throw(/deprecated/);
    isInstanceOf(stripAlias(ski.parse('@atomic T = x->y->y x', { compat: true })), Atomic );
  });

  it('can be user in deserializeation', () => {
    ski.bulkAdd(['@atomic T = x->y->y x']);
    isInstanceOf(ski.getTerms().T, Atomic);
  });
});
