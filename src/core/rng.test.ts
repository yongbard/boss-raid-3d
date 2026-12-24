import { expect, test } from 'vitest';
import { makeRng } from './rng';

test('같은 시드는 같은 수열, 0 이상 1 미만', () => {
  const a = makeRng(7), b = makeRng(7);
  const xs = Array.from({ length: 100 }, a);
  expect(xs).toEqual(Array.from({ length: 100 }, b));
  expect(xs.every(x => x >= 0 && x < 1)).toBe(true);
});
