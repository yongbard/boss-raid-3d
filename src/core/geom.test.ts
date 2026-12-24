import { expect, test } from 'vitest';
import { contains, clampToArena } from './geom';
import { ARENA_R } from '../data/arena';
import type { Shape } from './types';

test('rect 는 방향과 폭을 따른다', () => {
  const s = { k: 'rect', x: 0, y: 0, angle: 0, len: 100, w: 20 } as const;
  expect(contains(s, 50, 9)).toBe(true);
  expect(contains(s, 50, 11)).toBe(false);
  expect(contains(s, -1, 0)).toBe(false);
  expect(contains({ ...s, angle: Math.PI / 2 }, 0, 50)).toBe(true);
});

test('circle 은 반지름 안', () => {
  const s = { k: 'circle', x: 10, y: 10, r: 5 } as const;
  expect(contains(s, 13, 13)).toBe(true);
  expect(contains(s, 16, 10)).toBe(false);
});

test('safe 는 원 밖만 위험', () => {
  const s: Shape = { k: 'safe', circles: [{ x: 0, y: 0, r: 50 }] };
  expect(contains(s, 10, 0)).toBe(false);
  expect(contains(s, 100, 0)).toBe(true);
});

test('clampToArena 는 반지름 안으로', () => {
  const p = { x: 1000, y: 0 };
  clampToArena(p, 20);
  expect(p.x).toBeCloseTo(ARENA_R - 20);
  const q = { x: 10, y: 0 };
  clampToArena(q, 20);
  expect(q.x).toBe(10);
});

test('삼각형 안·밖', () => {
  const s: Shape = { k: 'tri', pts: [{ x: 0, y: -100 }, { x: 87, y: 50 }, { x: -87, y: 50 }] };
  expect(contains(s, 0, 0)).toBe(true);
  expect(contains(s, 0, 80)).toBe(false);
  expect(contains(s, 80, -80)).toBe(false);
});
