import { expect, test } from 'vitest';
import { aimAt } from './aim';
import { createWorld } from './world';
import type { Boss, SkillSpec, World } from './types';

const shot: SkillSpec = { kind: 'shot', dmg: 10, cd: 1, mana: 0, range: 700, speed: 900, pierce: false };
const bosses = (...xy: [number, number][]) => (w: World): Boss[] =>
  xy.map(([x, y]) => ({ id: w.nextId++, x, y, r: 50, hp: 100, maxHp: 100, nextPatternAt: Infinity, lastPattern: 0 }));

test('겨눈 자리는 reach 로 잘린다', () => {
  const w = createWorld(1, 1, bosses([0, -200]));
  const p = w.players[0];
  expect(aimAt(w, p, shot, { x: 2000, y: 0 })).toEqual({ x: p.x + 700, y: p.y });
  expect(aimAt(w, p, shot, { x: 100, y: 0 })).toEqual({ x: p.x + 100, y: p.y });
});

test('자동: 사거리 안 가장 가까운 적', () => {
  const w = createWorld(1, 1, bosses([0, -200], [0, 300]));
  expect(aimAt(w, w.players[0], shot)).toEqual({ x: 0, y: 300 });
});

test('자동: 적이 없으면(땅속) 보는 쪽으로 reach', () => {
  const w = createWorld(1, 1, bosses([0, -200]));
  w.bosses[0].hiddenUntil = 99;
  const p = w.players[0];
  expect(aimAt(w, p, shot)).toEqual({ x: p.x, y: p.y - 700 });
});

test('자동: 거리는 몸 가장자리까지 (가운데는 사거리 밖이어도)', () => {
  const w = createWorld(1, 1, bosses([0, -330]));
  const p = w.players[0]; p.x = 0; p.y = 400; // 가운데까지 730, 몸(r 50)까지 680
  expect(aimAt(w, p, shot)).toEqual({ x: 0, y: -330 });
});
