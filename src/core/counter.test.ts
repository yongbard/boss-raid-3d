// 카운터 (설계 docs/2026-12-11-phase9-design.md 5.2절)
import { expect, test } from 'vitest';
import { addHazard, createWorld, hurt, step } from './world';
import { thinkWith, groggy, type ThinkOpts } from './boss';
import { applyDmg } from './sync';
import type { Boss, Mods, World } from './types';
import { COUNTER } from '../data/counter';
import { GROGGY } from '../data/groggy';
import { HARD_MODS } from '../data/difficulty';

const DT = 1 / 60;
const dummy = (w: World): Boss[] => [{ id: w.nextId++, x: 0, y: -200, r: 70, hp: 100000, maxHp: 100000, nextPatternAt: 0, lastPattern: 0 }];
const world = (mods: Mods = HARD_MODS, players = 1) => { const w = createWorld(1, players, dummy, { mods }); return { w, b: w.bosses[0], p: w.players[0] }; };
/** 패턴 n: 보스 자리에 장판 하나(fx 로 번호 표시 대신 dmg = n), 1초 묶임 */
const fake = (w: World, b: Boss, n: number) => { addHazard(w, { k: 'circle', x: b.x, y: b.y, r: 50 }, { warn: 0.2, active: 0.2, dmg: n }); return 1; };
const opts = (o: Partial<ThinkOpts> = {}): ThinkOpts => ({ phase2: 0.6, phase3: 0.25, solo: [], cd: {}, mech: [9, 8], counter: [4], ...o });
const think = (w: World, b: Boss, avail = [4], o = opts()) => thinkWith(w, b, () => avail, fake, 0.7, o);
const pats = (w: World) => w.hazards.filter(h => !h.byPlayer).map(h => h.dmg);
/** 보스 생각만 t 까지 (step 없이) */
const until = (w: World, b: Boss, t: number, o = opts()) => { while (w.t < t - 1e-9) { w.t += DT; if (!(b.stunUntil !== undefined && w.t < b.stunUntil)) think(w, b, [4], o); } };

test('카운터 패턴은 준비 뒤 틈, 그동안 장판 없음', () => {
  const { w, b } = world();
  think(w, b);
  expect(b.counter).toEqual({ n: 4, from: COUNTER.prep, until: COUNTER.prep + COUNTER.window });
  expect(pats(w)).toEqual([]);
});

test('틈 안 W 맞힘 → 카운터: 패턴 취소, 기절, 게이지 +35', () => {
  const { w, b } = world();
  think(w, b);
  w.t = b.counter!.from + 0.1;
  hurt(w, b, 100, undefined, undefined, undefined, { key: 'w', by: 0 });
  expect(b.counter).toBeUndefined();
  expect(b.stunUntil).toBeCloseTo(w.t + COUNTER.stun);
  expect(b.gauge).toBeCloseTo((100 / b.maxHp) * GROGGY.perHp + COUNTER.gauge);
  expect(b.counterAt).toBe(w.t);
  expect(b.nextPatternAt).toBeCloseTo(w.t + COUNTER.stun + COUNTER.rest);
  const t0 = w.t;
  until(w, b, t0 + COUNTER.stun);
  expect(pats(w)).toEqual([]);
});

test('틈 밖·Q·R 은 카운터 아님, 틈이 끝나면 패턴이 나옴', () => {
  const { w, b } = world();
  think(w, b);
  const c = b.counter!;
  w.t = c.from - 0.05; hurt(w, b, 10, undefined, undefined, undefined, { key: 'w', by: 0 });
  w.t = c.from + 0.1; hurt(w, b, 10, undefined, undefined, undefined, { key: 'q', by: 0 });
  hurt(w, b, 10, undefined, undefined, undefined, { key: 'r', by: 0 });
  expect(b.counter).toEqual(c);
  until(w, b, c.until + DT);
  expect(b.counter).toBeUndefined();
  expect(pats(w)).toEqual([4]);
  expect(b.counterAt).toBeUndefined();
});

test('성좌는 그 대상에게 첫 틱만 카운터', () => {
  const zone = (w: World, x: number, y: number) => {
    const h = addHazard(w, { k: 'circle', x, y, r: 100 }, { warn: 0, active: 3, dmg: 5, tick: 0.5, byPlayer: true });
    h.src = { key: 'w', by: 0 };
  };
  const run = (w: World, b: Boss, t: number) => { while (w.t < t - 1e-9) step(w, DT, [{ id: 0, mx: 0, my: 0 }], () => {}); void b; };
  const a = world();
  a.b.nextPatternAt = Infinity;
  zone(a.w, a.b.x, a.b.y);
  run(a.w, a.b, 0.1); // 첫 틱은 틈 전
  a.b.counter = { n: 4, from: 0.3, until: 0.7 };
  run(a.w, a.b, 0.65); // 둘째 틱(0.5) 은 틈 안
  expect(a.b.counter).toBeDefined();
  const c = world();
  c.b.nextPatternAt = Infinity;
  c.b.counter = { n: 4, from: 0, until: 0.4 };
  zone(c.w, c.b.x, c.b.y);
  run(c.w, c.b, 0.05);
  expect(c.b.counter).toBeUndefined();
});

test('쉬움은 틈 0.6', () => {
  const { w, b } = world({ ...HARD_MODS, warn: 1.5 });
  think(w, b);
  expect(b.counter!.until - b.counter!.from).toBeCloseTo(COUNTER.easyWindow);
});

test('손님 여유: 같이 하기면 패턴은 틈 끝 + 0.15, 손님 피해는 그때까지 받음', () => {
  const late = (dt: number) => {
    const { w, b } = world(HARD_MODS, 2);
    w.players[1].remote = { x: 0, y: 0 };
    think(w, b);
    const c = b.counter!;
    w.t = c.until + dt;
    applyDmg(w, [{ type: 'dmg', target: b.id, dmg: 10, key: 'e' }]);
    return b;
  };
  expect(late(0.1).counterAt).toBeDefined();
  expect(late(0.2).counterAt).toBeUndefined();
  const { w, b } = world(HARD_MODS, 2);
  w.players[1].remote = { x: 0, y: 0 };
  think(w, b);
  const c = b.counter!;
  until(w, b, c.until + 0.1);
  expect(pats(w)).toEqual([]);
  until(w, b, c.until + COUNTER.guest + DT);
  expect(pats(w)).toEqual([4]);
});

test('혼자면 틈 끝 뒤 내 피해는 카운터 아님', () => {
  const { w, b } = world();
  think(w, b);
  w.t = b.counter!.until + 0.1;
  hurt(w, b, 10, undefined, undefined, undefined, { key: 'w', by: 0 });
  expect(b.counterAt).toBeUndefined();
});

test('공략 중·그로기 중엔 준비 없이 바로', () => {
  const m = world();
  m.w.bosses.push({ ...m.b, id: 99, mech: { n: 9, t0: 0, until: 10, alive: [0] } });
  think(m.w, m.b);
  expect(m.b.counter).toBeUndefined();
  expect(pats(m.w)).toEqual([4]);
  const g = world();
  g.b.groggyUntil = 1; // 그로기 중에 think 가 돌 일은 없지만(기절), 판정은 그로기를 본다
  think(g.w, g.b);
  expect(g.b.counter).toBeUndefined();
});

test('준비 중 그로기 → 카운터 버림, 패턴 안 나옴', () => {
  const { w, b } = world();
  think(w, b);
  hurt(w, b, b.maxHp * GROGGY.full / GROGGY.perHp);
  expect(groggy(w, b)).toBe(true);
  until(w, b, b.groggyUntil! - DT);
  expect(pats(w)).toEqual([]);
  expect(b.counter).toBeUndefined();
});

test('준비 중 기절 → 틈이 지나고, 풀린 첫 생각에 패턴', () => {
  const { w, b } = world();
  think(w, b);
  b.stunUntil = b.counter!.until + 0.5;
  until(w, b, b.stunUntil + DT);
  expect(pats(w)).toEqual([4]);
});

test('겹침 구간 카운터 차례엔 겹침 없음', () => {
  const go = (counter: number[]) => {
    const { w, b } = world({ ...HARD_MODS, overlap: 2 });
    w.rng = () => 0; // 첫 번째(4) 를 고르고 겹침은 5
    b.hp = b.maxHp * 0.5; b.mech1Done = true;
    const o = opts({ counter });
    thinkWith(w, b, () => [4, 5], fake, 0.7, o);
    while (w.t < 2) { w.t += DT; thinkWith(w, b, () => [4, 5], fake, 0.7, o); if (pats(w).length) break; }
    return pats(w);
  };
  expect(go([])).toEqual([4, 5]);
  expect(go([4])).toEqual([4]);
});

test('손님 폰은 판정 안 함', () => {
  const { w, b } = world();
  think(w, b);
  w.follower = true;
  w.t = b.counter!.from + 0.1;
  hurt(w, b, 10, undefined, undefined, undefined, { key: 'w', by: 0 });
  expect(b.counter).toBeDefined();
});

test('실제 버섯왕: 준비가 오고, 틈에 수문장 W 를 맞히면 카운터', async () => {
  const { createMushroom, thinkMushroom } = await import('./mushroom');
  const { specOf, statsOf } = await import('./stats');
  const { CHARS } = await import('../data/characters');
  const spec = specOf(CHARS.guard, statsOf(CHARS.guard, 5, { str: 0, int: 0, agi: 0 }), { q: 1, w: 1, e: 1, r: 0 });
  const w = createWorld(3, 1, createMushroom, { specs: [spec] }), p = w.players[0], b = w.bosses[0];
  let preps = 0, seen = -1;
  for (let i = 0; i < 60 * 90 && b.counterAt === undefined; i++) {
    const c = b.counter;
    if (c && c.from !== seen) { seen = c.from; preps++; }
    p.hp = p.maxHp; p.mana = 999; p.cds.w = 0;
    const open = c && w.t >= c.from + 0.05 && w.t <= c.until;
    if (open) { p.x = b.x; p.y = b.y + b.r + 60; } // 보스 바로 아래에서 위로 돌진
    step(w, DT, [{ id: 0, mx: 0, my: 0, ...(open ? { cast: 'w' as const, aim: { x: 0, y: -100 } } : {}) }], thinkMushroom);
  }
  expect(preps).toBeGreaterThan(0);
  expect(b.counterAt).toBeDefined();
  expect(b.stunUntil).toBeGreaterThan(b.counterAt!);
});
