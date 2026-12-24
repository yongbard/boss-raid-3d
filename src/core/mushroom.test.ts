import { expect, test } from 'vitest';
import { createWorld, step } from './world';
import { availablePatterns, createMushroom, runPattern, thinkMushroom } from './mushroom';
import type { PlayerInput, World } from './types';
import { MUSHROOM as M } from '../data/mushroom';
import { ARENA_R } from '../data/arena';
import { PLAYER } from '../data/player';
import { DIFFICULTY } from '../data/difficulty';
import { HIT } from '../data/hit';

const DT = 1 / 60;
const noThink = () => {};
function run(w: World, seconds: number, think: typeof thinkMushroom | typeof noThink = noThink, input: Partial<PlayerInput> = {}) {
  const ev = [];
  for (let i = 0; i < Math.round(seconds * 60); i++)
    ev.push(...step(w, DT, w.players.map(p => ({ id: p.id, mx: 0, my: 0, ...input })), think));
  return ev;
}
const world = (players = 1) => createWorld(3, players, createMushroom);

test('체력 구간별 패턴, 바로 전 패턴과 분열 뒤 7 제외', () => {
  const w = world(), b = w.bosses[0];
  b.lastPattern = 2;
  expect(availablePatterns(w, b)).toEqual([1, 3, 4]);
  b.lastPattern = 0;
  b.hp = b.maxHp * 0.5;
  expect(availablePatterns(w, b)).toEqual([1, 2, 3, 4, 5, 6, 9]);
  b.hp = b.maxHp * 0.2;
  expect(availablePatterns(w, b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  w.split = true;
  expect(availablePatterns(w, b)).toEqual([1, 2, 3, 4, 5, 6, 8, 9]);
});

test('패턴 1 포자 구름: 원 3개, 예고 뒤 tick 마다', () => {
  const w = world(), b = w.bosses[0], p = w.players[0];
  runPattern(w, b, 1);
  expect(w.hazards).toHaveLength(3);
  for (const h of w.hazards) {
    expect(h.shape).toMatchObject({ k: 'circle', r: M.p1.r });
    expect(h.tick).toBe(M.p1.tick);
    expect(h.dmg).toBe(M.p1.dmg);
  }
  // 사람 위에 정확히 하나를 놓고 다른 것은 치워서 피해를 잰다
  w.hazards = [w.hazards[0]];
  Object.assign(w.hazards[0].shape, { x: p.x, y: p.y });
  run(w, M.p1.warn - 0.1);
  expect(p.hp).toBe(PLAYER.hp);
  run(w, 1.0);
  expect(p.hp).toBe(PLAYER.hp - 2 * M.p1.dmg);
});

test('패턴 2 뿌리 두 번: 두 번째 줄은 첫 줄과 30도 다른 각도, 0.6초 뒤', () => {
  const w = world(), b = w.bosses[0];
  runPattern(w, b, 2);
  expect(w.hazards).toHaveLength(14);
  const ang = (i: number) => { const s = w.hazards[i].shape as { x: number; y: number }; return Math.atan2(s.y - b.y, s.x - b.x); };
  const d = Math.abs(Math.atan2(Math.sin(ang(7) - ang(0)), Math.cos(ang(7) - ang(0))));
  expect(d).toBeCloseTo(Math.PI / 6);
  expect(w.hazards[7].warnUntil - w.hazards[0].warnUntil).toBeCloseTo(M.p2.again);
  expect(w.hazards[7].warnFrom).toBeGreaterThan(w.hazards[0].warnFrom); // 두 번째 줄 예고는 나중에 보임
});

test('패턴 2 뿌리: 원 7개가 보스 → 대상 직선 위 80 간격, 0.12씩 늦게', () => {
  const w = world(), b = w.bosses[0], p = w.players[0];
  runPattern(w, b, 2);
  w.hazards = w.hazards.slice(0, 7);
  const a = Math.atan2(p.y - b.y, p.x - b.x);
  w.hazards.forEach((h, i) => {
    const s = h.shape as { x: number; y: number; r: number };
    expect(s.r).toBe(M.p2.r);
    const d = Math.hypot(s.x - b.x, s.y - b.y);
    expect(Math.atan2(s.y - b.y, s.x - b.x)).toBeCloseTo(a);
    if (i > 0) {
      const q = w.hazards[i - 1].shape as { x: number; y: number };
      expect(d - Math.hypot(q.x - b.x, q.y - b.y)).toBeCloseTo(M.p2.spacing);
      expect(h.warnUntil - w.hazards[i - 1].warnUntil).toBeCloseTo(M.p2.delay);
    }
  });
});

test('패턴 3 포자 비: 덩어리 6개가 사람 둘레 within 안, 하나씩 늦게, 떨어진 자리에 독 장판', () => {
  const w = world(), b = w.bosses[0], p = w.players[0];
  runPattern(w, b, 3);
  const drops = w.hazards.filter(h => h.fx === 'drop'), pools = w.hazards.filter(h => h.fx === 'puddle');
  expect(drops).toHaveLength(M.p3.count);
  expect(pools).toHaveLength(M.p3.count);
  drops.forEach((h, i) => {
    const s = h.shape as { x: number; y: number; r: number };
    expect(s.r).toBe(M.p3.r);
    expect(Math.hypot(s.x - p.x, s.y - p.y)).toBeLessThanOrEqual(M.p3.within + 1e-6);
    expect(h.dmg).toBe(M.p3.dmg);
    if (i > 0) expect(h.warnUntil - drops[i - 1].warnUntil).toBeCloseTo(M.p3.delay);
    const q = pools[i], qs = q.shape as { x: number; y: number; r: number };
    expect([qs.x, qs.y, qs.r]).toEqual([s.x, s.y, M.p3.puddleR]);
    expect(q.warnUntil).toBeCloseTo(h.activeUntil);
    expect([q.tick, q.dmg]).toEqual([M.p3.tick, M.p3.puddleDmg]);
    expect(q.activeUntil - q.warnUntil).toBeCloseTo(M.p3.puddle);
  });
  expect(w.adds).toHaveLength(0); // 졸개 없음
});

test('패턴 3: 덩어리에 맞으면 보통, 독 장판 위에 서 있으면 작음씩', () => {
  const w = world(), b = w.bosses[0], p = w.players[0];
  runPattern(w, b, 3);
  w.hazards = w.hazards.filter((_, i) => i === 0 || i === M.p3.count); // 첫 덩어리와 그 독 장판만
  const s = w.hazards[0].shape as { x: number; y: number };
  p.x = s.x; p.y = s.y;
  run(w, M.p3.warn - DT);
  const before = p.hp;
  run(w, DT * 3);
  expect(before - p.hp).toBeCloseTo(M.p3.dmg, 0); // 독 장판은 덩어리가 끝난 뒤라 같이 맞지 않음
  p.invulnUntil = 0; p.dash = undefined; p.x = s.x; p.y = s.y;
  const hp = p.hp;
  run(w, M.p3.tick + DT * 2);
  expect(p.hp).toBeLessThan(hp);
});

test('패턴 4 돌진: 예고 동안 그대로, 그 뒤 대상 쪽으로, 사각 안이면 피해, 투기장 안에서 멈춤', () => {
  const w = world(), b = w.bosses[0], p = w.players[0]; // p 는 (0, 400)
  b.x = 0; b.y = 100; // 650 을 다 가면 투기장 밖이 되는 자리
  const x0 = b.x, y0 = b.y;
  runPattern(w, b, 4);
  run(w, M.p4.warn - 0.1);
  expect([b.x, b.y]).toEqual([x0, y0]);
  run(w, 1.5);
  expect(b.y).toBeGreaterThan(y0);
  expect(Math.hypot(b.x, b.y)).toBeLessThanOrEqual(ARENA_R - b.r + 1e-6);
  expect(p.hp).toBe(PLAYER.hp - M.p4.dmg);
});

test('같은 시드면 30초 패턴 순서가 같다', () => {
  const order = () => {
    const w = world();
    w.bosses[0].hp = w.bosses[0].maxHp * 0.5;
    w.players[0].shieldUntil = Infinity; // 하드코어 피해로 일찍 죽으면 패턴이 멈춤
    return run(w, 30, thinkMushroom).filter(e => e.type === 'pattern').map(e => (e as { pattern: number }).pattern);
  };
  const a = order();
  expect(a.length).toBeGreaterThan(5);
  expect(order()).toEqual(a);
});

test('패턴 5 그물: 안에서는 절반 속도, 피해 없음', () => {
  const w = world(), b = w.bosses[0], p = w.players[0];
  runPattern(w, b, 5);
  run(w, M.p5.warn + 0.05);
  const x0 = p.x;
  run(w, 1, noThink, { mx: 1 });
  expect(p.x - x0).toBeCloseTo(PLAYER.speed * (1 - M.p5.slow), 0);
  expect(p.hp).toBe(PLAYER.hp);
});

test('패턴 6 포자 폭발: 43개 고리에 연속 5칸 틈, 0.8초 뒤 다른 틈으로 한 번 더', () => {
  const w = world(), b = w.bosses[0];
  runPattern(w, b, 6);
  const slots = (bs: typeof w.bullets) => bs.map(x => {
    const a = Math.atan2(x.vy, x.vx);
    return Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2 / M.p6.count)) % M.p6.count;
  });
  const gapOf = (bs: typeof w.bullets) => {
    const have = new Set(slots(bs));
    const miss = Array.from({ length: M.p6.count }, (_, i) => i).filter(i => !have.has(i));
    expect(miss).toHaveLength(M.p6.gapCount);
    // 연속: 빠진 칸들 중 앞 칸이 빠지지 않은 칸이 정확히 하나 (원형)
    expect(miss.filter(i => !miss.includes((i + M.p6.count - 1) % M.p6.count))).toHaveLength(1);
    return miss;
  };
  const now = w.bullets.filter(x => !x.from || x.from <= w.t);
  const later = w.bullets.filter(x => x.from && x.from > w.t);
  expect(now).toHaveLength(M.p6.count - M.p6.gapCount);
  expect(later).toHaveLength(M.p6.count - M.p6.gapCount);
  expect(later[0].from! - w.t).toBeCloseTo(M.p6.second);
  expect(gapOf(later)).not.toEqual(gapOf(now));
  // 늦은 탄은 시작 전에는 움직이지 않는다
  const y0 = later[0].y;
  run(w, 0.5);
  expect(later[0].y).toBe(y0);
});

test('패턴 7 분열: 한 번만, 반씩, 둘 다 잡아야 이김', () => {
  const w = world(), b = w.bosses[0];
  b.hp = 2000;
  runPattern(w, b, 7);
  expect(w.bosses).toHaveLength(2);
  expect(w.bosses.map(x => x.hp)).toEqual([1000, 1000]);
  expect(w.bosses.map(x => x.maxHp)).toEqual([M.hp, M.hp]);
  expect(w.bosses[1].x - w.bosses[0].x).toBeCloseTo(2 * M.p7.offset);
  expect(w.split).toBe(true);
  runPattern(w, w.bosses[0], 7);
  expect(w.bosses).toHaveLength(2);
  w.bosses[0].hp = 0;
  run(w, DT);
  expect(w.result).toBe('playing');
  w.bosses[0].hp = 0;
  run(w, DT);
  expect(w.result).toBe('win');
});

test('패턴 8 숲의 분노: 안전 원 3개는 반지름 350 안, 서로 200 이상, 밖이면 200', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const w = createWorld(seed, 1, createMushroom);
    runPattern(w, w.bosses[0], 8);
    const s = w.hazards[0].shape;
    if (s.k !== 'safe') throw new Error('safe 아님');
    expect(s.circles).toHaveLength(M.p8.count);
    for (const c of s.circles) {
      expect(Math.hypot(c.x, c.y)).toBeLessThanOrEqual(M.p8.within + 1e-6);
      expect(c.r).toBe(M.p8.r);
    }
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++)
      expect(Math.hypot(s.circles[i].x - s.circles[j].x, s.circles[i].y - s.circles[j].y)).toBeGreaterThanOrEqual(M.p8.apart);
  }
  const w = world(2), [a, c] = w.players;
  runPattern(w, w.bosses[0], 8);
  const s = w.hazards[0].shape as { circles: { x: number; y: number }[] };
  a.x = s.circles[0].x; a.y = s.circles[0].y;
  c.x = 0; c.y = -ARENA_R + 30;
  run(w, M.p8.warn + 0.1);
  expect(a.hp).toBe(PLAYER.hp);
  expect(c.alive).toBe(false); // 즉사
});

test('패턴 8: 살아 있는 사람마다 닿을 수 있는 안전 원이 있다 (가장자리·여럿 포함)', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const w = createWorld(seed, 3, createMushroom);
    w.players.forEach((p, i) => {
      const a = w.rng() * Math.PI * 2, d = i === 0 ? ARENA_R - PLAYER.r : w.rng() * (ARENA_R - PLAYER.r);
      p.x = Math.cos(a) * d; p.y = Math.sin(a) * d;
    });
    runPattern(w, w.bosses[0], 8);
    const s = w.hazards[0].shape as { circles: { x: number; y: number }[] };
    for (const p of w.players)
      expect(Math.min(...s.circles.map(c => Math.hypot(c.x - p.x, c.y - p.y)))).toBeLessThanOrEqual(M.p8.reach);
  }
});

test('안전 원 장판이 남아 있으면 패턴 8 을 다시 고르지 않는다 (분열 뒤 겹침 방지)', () => {
  const w = world(), b = w.bosses[0];
  b.hp = b.maxHp * 0.2;
  runPattern(w, b, 8);
  expect(availablePatterns(w, b)).not.toContain(8);
  w.hazards = [];
  expect(availablePatterns(w, b)).toContain(8);
});

const easy = { ...DIFFICULTY.easy };

test('easy: 체력 0.7배, 패턴 8 없음', () => {
  const w = createWorld(3, 1, createMushroom, { mods: easy }), b = w.bosses[0];
  expect(b.maxHp).toBeCloseTo(M.hp * 0.7);
  b.hp = b.maxHp * 0.1;
  expect(availablePatterns(w, b)).not.toContain(8);
});

test('easy: 몸통 박치기 예고 1.5배, 돌진은 예고 끝에 시작', () => {
  const w = createWorld(3, 1, createMushroom, { mods: easy }), b = w.bosses[0];
  runPattern(w, b, 4);
  expect(w.hazards[0].warnUntil).toBeCloseTo(M.p4.warn * 1.5);
  expect(b.charge!.from).toBeCloseTo(w.hazards[0].warnUntil);
});

test('easy: 다음 패턴까지 busy 도 1.5배', () => {
  const w = createWorld(3, 1, createMushroom, { mods: easy }), b = w.bosses[0];
  w.t = b.nextPatternAt;
  thinkMushroom(w, b);
  const n = b.lastPattern, busy = runPattern(createWorld(3, 1, createMushroom), createWorld(3, 1, createMushroom).bosses[0], n);
  expect(b.nextPatternAt - w.t).toBeCloseTo(busy * 1.5 + M.gap);
});

test('expert: 예고가 0.75배라 안전 원도 그만큼 가까이 (느린 장판 위에서도 닿게)', () => {
  const reach = (M.p8.reach - M.p8.r) * DIFFICULTY.expert.warn + M.p8.r;
  for (let seed = 1; seed <= 300; seed++) {
    const w = createWorld(seed, 3, createMushroom, { mods: DIFFICULTY.expert });
    w.players.forEach((p, i) => {
      const a = w.rng() * Math.PI * 2, d = i === 0 ? ARENA_R - PLAYER.r : w.rng() * (ARENA_R - PLAYER.r);
      p.x = Math.cos(a) * d; p.y = Math.sin(a) * d;
    });
    runPattern(w, w.bosses[0], 8);
    const s = w.hazards[0].shape as { circles: { x: number; y: number }[] };
    for (const p of w.players)
      expect(Math.min(...s.circles.map(c => Math.hypot(c.x - p.x, c.y - p.y)))).toBeLessThanOrEqual(reach + 1e-6);
  }
});

test('expert 분열 뒤 두 버섯왕이 같이 생각해도 한 번에 패턴은 둘까지 (겹치기는 보스가 하나일 때만)', () => {
  for (let seed = 0; seed < 30; seed++) {
    const w = createWorld(seed, 1, createMushroom, { mods: DIFFICULTY.expert }), b = w.bosses[0];
    b.hp = b.maxHp * 0.2;
    runPattern(w, b, 7);
    expect(w.bosses.length).toBe(2);
    for (const x of w.bosses) x.nextPatternAt = 0;
    w.pendingEvents.length = 0;
    for (const x of w.bosses) thinkMushroom(w, x);
    expect(w.pendingEvents.length).toBeLessThanOrEqual(2);
  }
});

test('공략 9 포자 심장: 보스 둘레 원과 도넛(보스 곁만 안전)이 번갈아 4번, 뿌리 십자 두 번(45도), 모두 절반, 예고는 앞 조각이 터질 때 보임', () => {
  const w = world(), b = w.bosses[0];
  runPattern(w, b, 9);
  const hs = [...w.hazards].sort((x, y) => x.warnUntil - y.warnUntil);
  expect(hs.map(h => h.shape.k)).toEqual(['circle', 'safe', 'circle', 'safe', 'rect', 'rect', 'rect', 'rect', 'rect', 'rect', 'rect', 'rect']);
  expect(hs.every(h => h.dmg === HIT.half)).toBe(true);
  const c = hs[0].shape as { x: number; y: number; r: number }, s = hs[1].shape as { circles: { x: number; y: number; r: number }[] };
  expect([c.x, c.y, c.r]).toEqual([b.x, b.y, M.p9.r]);
  expect(s.circles).toEqual([{ x: b.x, y: b.y, r: M.p9.safe }]);
  const boom = [...new Set(hs.map(h => +h.warnUntil.toFixed(3)))];
  expect(boom.slice(1, 5).map((t, i) => t - boom[i])).toEqual(M.p9.gaps.map(g => expect.closeTo(g)));
  for (let i = 1; i < 4; i++) expect(hs[i].warnFrom).toBeCloseTo(hs[i - 1].warnUntil);
  const a1 = (hs[4].shape as { angle: number }).angle, a2 = (hs[8].shape as { angle: number }).angle;
  expect(Math.abs(Math.cos(2 * (a2 - a1)))).toBeLessThan(1e-6); // 45도 (십자라 90도 돌리면 같음)
});

test('공략 9: 안 → 밖 → 안 → 밖 차례로 서면 안 맞는다', () => {
  const w = world(), b = w.bosses[0], p = w.players[0];
  runPattern(w, b, 9);
  const hs = [...w.hazards].sort((x, y) => x.warnUntil - y.warnUntil);
  for (let i = 0; i < 4; i++) {
    const out = i % 2 === 0; // 원이 터지면 밖, 도넛이면 안
    if (i) run(w, hs[i - 1].activeUntil + 0.01 - w.t); // 앞 조각이 끝난 뒤 옮김
    p.x = b.x + (out ? M.p9.r + 60 : 60); p.y = b.y + 40;
    run(w, hs[i].warnUntil + 0.05 - w.t);
  }
  expect(p.hp).toBe(PLAYER.hp);
});

test('공략 8 숲의 분노 세 번: 안전 원 3 → 2 → 1, 모두 즉사, 앞 원마다 reach 안에 다음 원이 있고 다음 원은 앞 원 밖(움직여야 함), 라운드마다 앞 라운드가 끝나면 보임', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const w = createWorld(seed, 1, createMushroom), b = w.bosses[0];
    runPattern(w, b, 8);
    const rounds = w.hazards.filter(h => h.shape.k === 'safe').sort((x, y) => x.warnUntil - y.warnUntil);
    expect(rounds.map(h => (h.shape as { circles: unknown[] }).circles.length)).toEqual([3, 2, 1]);
    expect(rounds.every(h => h.dmg === HIT.lethal)).toBe(true);
    for (let k = 1; k < 3; k++) {
      expect(rounds[k].warnFrom).toBeCloseTo(rounds[k - 1].activeUntil);
      const prev = (rounds[k - 1].shape as { circles: { x: number; y: number; r: number }[] }).circles;
      const next = (rounds[k].shape as { circles: { x: number; y: number }[] }).circles;
      for (const q of prev) expect(Math.min(...next.map(c => Math.hypot(c.x - q.x, c.y - q.y)))).toBeLessThanOrEqual(M.p8.hop.reach + 1e-6);
      for (const c of next) for (const q of prev) expect(Math.hypot(c.x - q.x, c.y - q.y)).toBeGreaterThan(q.r);
    }
  }
});
