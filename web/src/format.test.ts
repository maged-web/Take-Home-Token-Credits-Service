import { describe, expect, it } from 'vitest';
import { formatTokens, tokenWord, formatDecimal, formatDifference } from './format.ts';

describe('token amounts', () => {
  it.each([
    [0, '0 tokens'],
    [1, '1 token'],
    [2, '2 tokens'],
    [1250, '1,250 tokens'],
  ])('formats %i as "%s"', (amount, text) => {
    expect(formatTokens(amount)).toBe(text);
    expect(text.endsWith(tokenWord(amount))).toBe(true);
  });
});

describe('decimal strings from reconciliation', () => {
  it('formats totals beyond the safe integer range without rounding', () => {
    expect(formatDecimal('27021597764222973')).toBe('27,021,597,764,222,973');
  });

  it.each([
    ['25', '+25'],
    ['-70', '-70'],
    ['0', '0'],
    ['-27021597764222973', '-27,021,597,764,222,973'],
  ])('signs a difference of %s', (text, shown) => {
    expect(formatDifference(text)).toBe(shown);
  });
});
