import { expect, test } from 'vitest';
import { campDecision, type Ready } from './session';

const ready = (xs: [number, number, boolean][]) => new Map<number, Ready>(xs.map(([s, stage, out]) => [s, { stage, out }]));

test('한 사람만 준비 → wait, 둘 다 → 그 스테이지 싸움', () => {
  expect(campDecision([0, 1], ready([[0, 1, false]]))).toBe('wait');
  expect(campDecision([0, 1], ready([[0, 1, false], [1, 1, false]]))).toEqual({ fight: 1 });
});

test('나간 사람은 기다리지 않는다 (준비 기록이 남아 있어도 지금 자리만 봄)', () => {
  expect(campDecision([0, 2], ready([[0, 0, false], [2, 0, false]]))).toEqual({ fight: 0 });
  expect(campDecision([0], ready([[0, 2, false], [1, 0, false]]))).toEqual({ fight: 2 });
});

test('모두 구경 → over, 구경 + 준비 → 준비한 사람 스테이지', () => {
  expect(campDecision([0, 1], ready([[0, 0, true], [1, 0, true]]))).toBe('over');
  expect(campDecision([0, 1], ready([[0, 0, true], [1, 2, false]]))).toEqual({ fight: 2 });
});
