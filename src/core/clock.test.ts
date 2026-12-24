import { expect, test } from 'vitest';
import { advanceFrame, STEP } from './clock';

test('한 프레임 1/60 이면 조각 1', () => {
  expect(advanceFrame(0, 1 / 60).steps).toBe(1);
});

test('긴 멈춤 뒤에도 0.1초만 진행', () => {
  expect(advanceFrame(0, 5).steps).toBe(6);
});

test('남은 조각은 다음 프레임에 이어진다', () => {
  const a = advanceFrame(0, STEP * 0.6);
  expect(a.steps).toBe(0);
  const b = advanceFrame(a.acc, STEP * 0.6);
  expect(b.steps).toBe(1);
  expect(b.acc).toBeCloseTo(STEP * 0.2);
});
