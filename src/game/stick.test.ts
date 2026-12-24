import { afterEach, expect, test } from 'vitest';
import { stickStart } from './stick';
import { setStickMode, stickMode } from './settings';

afterEach(() => { delete (globalThis as { localStorage?: Storage }).localStorage; });

test('떠다님: 왼쪽 절반은 누른 자리, 오른쪽 절반은 없음', () => {
  expect(stickStart('float', 300, 400)).toEqual({ x: 300, y: 400 });
  expect(stickStart('float', 700, 400)).toBeNull();
});

test('고정: 기본 자리 둘레(반지름 144)만, 시작점은 늘 기본 자리', () => {
  expect(stickStart('fixed', 200 + 140, 560)).toEqual({ x: 200, y: 560 });
  expect(stickStart('fixed', 200 + 150, 560)).toBeNull();
  expect(stickStart('fixed', 500, 200)).toBeNull();
});

test('설정: 저장소가 없으면 떠다님, 바꾸면 기억', () => {
  expect(stickMode()).toBe('float');
  const m = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v) };
  expect(stickMode()).toBe('float');
  setStickMode('fixed');
  expect(stickMode()).toBe('fixed');
  m.set('boss-raid-3d-stick', 'garbage');
  expect(stickMode()).toBe('float');
});
