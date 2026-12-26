import { describe, expect, it } from 'vitest';

import { safeReturnPath } from './returnPath';

describe('return path', () => {
  it.each(['/', '/products', '/stock/history?page=2#top', '/login-history'])(
    'accepts %s',
    (from) => {
      expect(safeReturnPath({ from })).toBe(from);
    },
  );

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    'products',
    '/login',
    '/login?x=1',
    42,
    undefined,
  ])('rejects %s', (from) => {
    expect(safeReturnPath({ from })).toBe('/');
  });

  it('accepts a missing state', () => {
    expect(safeReturnPath(null)).toBe('/');
  });
});
