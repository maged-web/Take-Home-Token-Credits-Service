import { describe, expect, it } from 'vitest';
import { formatTokens, tokenWord } from './format.ts';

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
