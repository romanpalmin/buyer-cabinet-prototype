import { describe, expect, it } from 'vitest';
import { formatMoney, formatQuantity } from './format';

describe('formatMoney', () => {
  it('13178600 копеек → 131 786 ₽ без копеек', () => {
    expect(formatMoney(13_178_600)).toMatch(/131[\s\u00a0]786/);
    expect(formatMoney(13_178_600)).toMatch(/₽|руб/);
  });

  it('203800 копеек → 2 038 ₽', () => {
    expect(formatMoney(203_800)).toMatch(/2[\s\u00a0]038/);
  });

  it('нецелые рубли показывают копейки', () => {
    expect(formatMoney(10_501)).toMatch(/105,01/);
  });
});

describe('formatQuantity', () => {
  it('целое число без десятичных', () => {
    expect(formatQuantity(32)).toBe('32');
  });
});
