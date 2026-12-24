// 그로기 게이지·공략 판정·완벽 (설계 docs/2026-12-11-phase8-design.md 4·5절)
import { expect, test } from 'vitest';
import { addHazard, createWorld, hurt, step } from './world';
import { bossTick, groggy, runMech } from './boss';
import type { Boss, World } from './types';
import { GROGGY } from '../data/groggy';

const DT = 1 / 60;
const idle = () => {};
const dummy = (w: World): Boss[] => [{ id: w.nextId++, x: 0, y: -200, r: 70, hp: 10000, maxHp: 10000, nextPatternAt: Infinity, lastPattern: 0 }];
const world = () => { const w = createWorld(1, 1, dummy); return { w, b: w.bosses[0], p: w.players[0] }; };
const run = (w: World, s: number) => { for (let i = 0; i < Math.round(s * 60); i++) step(w, DT, [{ id: 0, mx: 0, my: 0 }], idle); };
/** 공략 하나: 장판 하나를 (x, y) 에 두고 1초 묶임 */
const mechAt = (w: World, b: Boss, x: number, y: number) =>
  runMech(w, b, 9, (w2) => { addHazard(w2, { k: 'circle', x, y, r: 60 }, { warn: 0.2, active: 0.3, dmg: 10 }); return 1; });

test('최대 체력 25% 를 깎으면 그로기 (6초 기절, 게이지 0)', () => {
  const { w, b } = world();
  hurt(w, b, 2499);
  expect(groggy(w, b)).toBe(false);
  hurt(w, b, 1);
  expect(b.groggyUntil).toBeCloseTo(w.t + GROGGY.time);
  expect(b.stunUntil).toBeCloseTo(w.t + GROGGY.time);
  expect(b.gauge).toBe(0);
});

test('기절 스킬은 3배로 참', () => {
  const { w, b } = world();
  hurt(w, b, 1000, undefined, 0.5);
  expect(groggy(w, b)).toBe(true);
});

test('그로기 중 받는 피해 2배, 게이지는 안 참', () => {
  const { w, b } = world();
  hurt(w, b, 2500);
  const hp = b.hp;
  hurt(w, b, 100);
  expect(hp - b.hp).toBeCloseTo(200);
  expect(b.gauge).toBe(0);
});

test('공략 성공 +50, 누가 죽으면 없음', () => {
  const ok = world();
  mechAt(ok.w, ok.b, 500, 500);
  ok.w.t += 1.1; bossTick(ok.w, ok.b);
  expect(ok.b.mech).toBeUndefined();
  expect(ok.b.gauge).toBe(GROGGY.mechBonus);
  const dead = world();
  mechAt(dead.w, dead.b, 500, 500);
  dead.p.alive = false;
  dead.w.t += 1.1; bossTick(dead.w, dead.b);
  expect(dead.b.gauge ?? 0).toBe(0);
});

test('공략 중 가득 차면 공략이 끝난 뒤 그로기', () => {
  const { w, b } = world();
  mechAt(w, b, 500, 500);
  hurt(w, b, 2500);
  expect(groggy(w, b)).toBe(false);
  expect(b.groggyWait).toBe(true);
  w.t += 1.1; bossTick(w, b);
  expect(groggy(w, b)).toBe(true);
});

test('숨어 있으면 나온 뒤 그로기', () => {
  const { w, b } = world();
  b.hiddenUntil = w.t + 2;
  hurt(w, b, 2500);
  expect(groggy(w, b)).toBe(false);
  w.t += 2.1; bossTick(w, b);
  expect(groggy(w, b)).toBe(true);
});

test('공략 장판·탄에는 mech 표시, 그 전 것에는 없음', () => {
  const { w, b } = world();
  addHazard(w, { k: 'circle', x: 0, y: 0, r: 10 }, { warn: 1, active: 1, dmg: 1 });
  mechAt(w, b, 500, 500);
  expect(w.hazards.map(h => !!h.mech)).toEqual([false, true]);
  expect(b.mech).toMatchObject({ n: 9, alive: [0] });
});

test('방장 아닌 폰(follower)은 공략 끝·그로기를 판정하지 않음', () => {
  const f = world();
  f.w.follower = true;
  mechAt(f.w, f.b, 500, 500);
  run(f.w, 1.5);
  expect(f.b.mech).toBeDefined();
  const h = world();
  mechAt(h.w, h.b, 500, 500);
  run(h.w, 1.5);
  expect(h.b.mech).toBeUndefined();
});

test('완벽: 공략 장판에 안 닿고 끝나면 perfect 1, 닿으면 0', () => {
  const far = world();
  mechAt(far.w, far.b, 500, 500);
  run(far.w, 1.5);
  expect(far.p.perfect).toBe(1);
  const near = world();
  mechAt(near.w, near.b, near.p.x, near.p.y);
  run(near.w, 1.5);
  expect(near.p.perfect ?? 0).toBe(0);
});

test('손님 폰(follower)은 자기 피해로 게이지를 채우지 않음 (방장 값을 받음, 가짜 그로기 알림 방지)', () => {
  const { w, b } = world();
  w.follower = true;
  hurt(w, b, 5000);
  expect(groggy(w, b)).toBe(false);
  expect(b.gauge ?? 0).toBe(0);
});
