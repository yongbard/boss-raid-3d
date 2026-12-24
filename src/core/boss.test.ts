import { expect, test } from 'vitest';
import { createWorld } from './world';
import { createMushroom, runPattern, thinkMushroom } from './mushroom';
import { createQueen, thinkQueen } from './queen';
import type { Boss, World } from './types';
import { MUSHROOM as M } from '../data/mushroom';
import { DIFFICULTY } from '../data/difficulty';

/** 한 번 생각시키고 고른 패턴들 */
function think(w: World, b: Boss, f: (w: World, b: Boss) => void = thinkMushroom) {
  w.pendingEvents = [];
  b.nextPatternAt = 0;
  f(w, b);
  return [...w.pendingEvents.map(e => (e as { pattern: number }).pattern), ...(b.counter ? [b.counter.n] : [])]; // 카운터 패턴은 준비부터
}

test('쿨이 안 끝난 패턴은 고르지 않는다', () => {
  for (let seed = 0; seed < 20; seed++) {
    const w = createWorld(seed, 1, createMushroom), b = w.bosses[0];
    b.readyAt = { 1: 99, 2: 99, 3: 99 };
    expect(think(w, b)).toEqual([4]);
  }
});

test('모두 쿨이면 쿨이 가장 먼저 끝나는 것', () => {
  const w = createWorld(1, 1, createMushroom), b = w.bosses[0];
  w.t = 10;
  b.readyAt = { 1: 50, 2: 30, 3: 40, 4: 60 };
  expect(think(w, b)).toEqual([2]);
});

test('쓴 패턴은 w.t + cd 까지 쿨', () => {
  const w = createWorld(2, 1, createMushroom), b = w.bosses[0];
  w.t = 5;
  const [n] = think(w, b);
  expect(b.readyAt?.[n]).toBe(5 + M.cd[n]);
});

const clear = (w: World, b: Boss) => { w.hazards = []; w.bullets = []; b.mech = undefined; }; // 앞 공략이 끝난 것으로

test('2구간에 들어가면 다음은 공략 1(9), 3구간은 공략 2(8), 한 번에 둘 다 넘으면 9 다음 8', () => {
  for (let seed = 0; seed < 20; seed++) {
    const w = createWorld(seed, 1, createMushroom), b = w.bosses[0];
    b.hp = b.maxHp * 0.5;
    expect(think(w, b)).toEqual([9]);
    expect(b.mech1Done).toBe(true);
    expect(b.mech?.n).toBe(9);
    const v = createWorld(seed, 1, createMushroom), c = v.bosses[0];
    c.hp = c.maxHp * 0.2;
    expect(think(v, c)).toEqual([9]);
    clear(v, c);
    expect(think(v, c)).toEqual([8]);
    expect(c.finaleDone).toBe(true);
    clear(v, c);
    expect(think(v, c)).not.toContain(8); // 쿨 45
  }
});

test('쉬움은 공략 2 없음, 공략 1 은 있음', () => {
  const w = createWorld(3, 1, createMushroom, { mods: DIFFICULTY.easy }), b = w.bosses[0];
  b.hp = b.maxHp * 0.2;
  expect(think(w, b)).toEqual([9]);
  clear(w, b);
  expect(think(w, b)).not.toContain(8);
});

test('공략 쿨 45, 공략은 다른 패턴과 겹치지 않음', () => {
  const w = createWorld(5, 1, createMushroom), b = w.bosses[0];
  w.t = 10; b.hp = b.maxHp * 0.5;
  think(w, b);
  expect(b.readyAt?.[9]).toBe(10 + 45);
  for (let seed = 0; seed < 60; seed++) {
    const v = createWorld(seed, 1, createMushroom), c = v.bosses[0];
    c.hp = c.maxHp * 0.2; c.mech1Done = true; c.finaleDone = true;
    const ns = think(v, c);
    if (ns.includes(9) || ns.includes(8)) expect(ns).toHaveLength(1);
  }
});

test('즉사를 못 쓰면(쉬움, 안전 원 남음) 평소처럼 고른다', () => {
  const w = createWorld(3, 1, createMushroom, { mods: DIFFICULTY.easy }), b = w.bosses[0];
  b.hp = b.maxHp * 0.2;
  const ns = think(w, b);
  expect(ns.length).toBe(1);
  expect(ns[0]).not.toBe(8);
  const h = createWorld(3, 1, createMushroom), hb = h.bosses[0];
  hb.hp = hb.maxHp * 0.2;
  runPattern(h, hb, 8); // 안전 원이 남아 있음
  const hs = think(h, hb);
  expect(hs.length).toBeGreaterThan(0);
  expect(hs).not.toContain(8);
});

test('보통 3구간은 패턴 둘이 나올 때가 있고 2구간은 하나 / 전문가 2구간 둘', () => {
  const count = (mods: typeof DIFFICULTY.hard, ratio: number) => {
    let twos = 0;
    for (let seed = 0; seed < 40; seed++) {
      const w = createWorld(seed, 1, createQueen, { mods }), b = w.bosses[0];
      b.hp = b.maxHp * ratio; b.finaleDone = true; b.mech1Done = true;
      const ns = think(w, b, thinkQueen);
      if (ns.length === 2) twos++;
    }
    return twos;
  };
  expect(count(DIFFICULTY.hard, 0.2)).toBeGreaterThan(0);
  expect(count(DIFFICULTY.hard, 0.5)).toBe(0);
  expect(count(DIFFICULTY.expert, 0.5)).toBeGreaterThan(0);
  expect(count(DIFFICULTY.expert, 0.9)).toBe(0);
});

test('분열한 두 버섯왕의 쿨은 따로', () => {
  const w = createWorld(4, 1, createMushroom), b = w.bosses[0];
  b.hp = b.maxHp * 0.2; b.finaleDone = true; b.mech1Done = true;
  b.readyAt = { 1: 0 };
  runPattern(w, b, 7);
  const twin = w.bosses[1];
  expect(twin.readyAt).not.toBe(b.readyAt);
  const [n] = think(w, b);
  expect(twin.readyAt?.[n]).toBeUndefined();
});
