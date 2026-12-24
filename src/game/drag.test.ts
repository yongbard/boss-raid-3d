import { expect, test } from 'vitest';
import { cancelled, dragAim } from './drag';

test('조금만 끌면 톡 (null)', () => {
  expect(dragAim(10, 0, 44)).toBeNull();
});

test('끈 쪽 단위 방향과 버튼 반지름 2배 기준 비율', () => {
  const a = dragAim(60, 0, 44)!;
  expect([a.x, a.y]).toEqual([1, 0]);
  expect(a.k).toBeCloseTo(60 / 88);
  expect(dragAim(200, 0, 44)!.k).toBe(1);
});

test('끌었다가 버튼 안으로 돌아와 놓으면 취소, 안 끌고 버튼 안에서 놓으면 아님', () => {
  const b = { x: 100, y: 100, r: 44 };
  expect(cancelled(105, 100, b, true)).toBe(true);
  expect(cancelled(105, 100, b, false)).toBe(false);
  expect(cancelled(200, 100, b, true)).toBe(false);
});
