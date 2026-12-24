import { expect, test } from 'vitest';
import { createWorld, step } from './world';
import { availableQueen, createQueen, runQueen, thinkQueen } from './queen';
import { hidden } from './world';
import { HIT } from '../data/hit';
import type { PlayerInput, World } from './types';
import { QUEEN as Q } from '../data/queen';
import { ARENA_R } from '../data/arena';
import { PLAYER } from '../data/player';
import { DIFFICULTY } from '../data/difficulty';

const DT = 1 / 60;
const noThink = () => {};
function run(w: World, seconds: number, think: typeof thinkQueen | typeof noThink = noThink, input: Partial<PlayerInput> = {}) {
  for (let i = 0; i < Math.round(seconds * 60); i++)
    step(w, DT, w.players.map(p => ({ id: p.id, mx: 0, my: 0, ...input })), think);
}
const world = (players = 1) => createWorld(3, players, createQueen);

test('구간별 패턴, 바로 전·가짜 남음·숨음·안전 원 남음 제외', () => {
  const w = world(), b = w.bosses[0];
  b.lastPattern = 2;
  expect(availableQueen(w, b)).toEqual([1, 3, 4]);
  b.lastPattern = 0; b.hp = b.maxHp * 0.2;
  expect(availableQueen(w, b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  w.adds.push({ id: 99, x: 0, y: 0, r: 75, hp: 1, speed: 0, dmg: 0, decoy: true });
  expect(availableQueen(w, b)).not.toContain(5);
});

test('1 모래 늪: 내 자리에 원, 안에 있으면 가운데로 끌리고 느려짐', () => {
  const w = world(), p = w.players[0];
  runQueen(w, w.bosses[0], 1);
  const h = w.hazards[0];
  expect([h.pull, h.slow, h.tick]).toEqual([Q.p1.pull, Q.p1.slow, Q.p1.tick]);
  (h.shape as { x: number }).x = p.x + 60;
  const x0 = p.x;
  run(w, Q.p1.warn + 0.5);
  expect(p.x).toBeGreaterThan(x0);
});

test('2 모래 기둥 세 번: 묶음마다 원 6개, 하나씩 늦게, 묶음은 again 초 뒤, 사람을 따라오다 굳음', () => {
  const w = world();
  runQueen(w, w.bosses[0], 2);
  expect(w.hazards.length).toBe(Q.p2.count * 3);
  expect(w.hazards[5].warnUntil - w.hazards[0].warnUntil).toBeCloseTo(Q.p2.delay * 5);
  expect(w.hazards[12].warnUntil - w.hazards[6].warnUntil).toBeCloseTo(Q.p2.again);
  for (const h of w.hazards) expect(h.stalk?.until).toBeCloseTo(h.warnUntil - Q.p2.lock);
});

test('3 땅속 잠행: 숨었다가 대상 자리로 나오며 피해', () => {
  const w = world(), b = w.bosses[0], p = w.players[0];
  runQueen(w, b, 3);
  run(w, 0.5);
  expect(b.hiddenUntil).toBeGreaterThan(w.t);
  run(w, Q.p3.hide);
  expect(Math.hypot(b.x - p.x, b.y - p.y)).toBeLessThan(1);
  expect(p.hp).toBe(PLAYER.hp - Q.p3.dmg);
});

test('3 땅속 잠행: 대상이 투기장 끝이면 보스는 투기장 안에 나옴', () => {
  const w = world(), b = w.bosses[0], p = w.players[0];
  p.x = ARENA_R - PLAYER.r; p.y = 0;
  runQueen(w, b, 3);
  run(w, Q.p3.hide + 0.1);
  expect(Math.hypot(b.x, b.y)).toBeLessThanOrEqual(ARENA_R - b.r + 1e-6);
});

test('4 풍뎅이 떼: 두 줄, 줄마다 틈 2칸, 둘째 줄은 늦게', () => {
  const w = world();
  runQueen(w, w.bosses[0], 4);
  const n = Q.p4.count - Q.p4.gapCount;
  expect(w.bullets.length).toBe(n * 2);
  expect(w.bullets[n].from! - w.bullets[0].from!).toBeCloseTo(Q.p4.second);
});

test('5 신기루: 가짜 3, 진짜는 둘레 위, 보스만 죽으면 승리', () => {
  const w = world(), b = w.bosses[0];
  runQueen(w, b, 5);
  run(w, DT);
  expect(w.adds.filter(a => a.decoy).length).toBe(3);
  expect(Math.hypot(b.x, b.y)).toBeCloseTo(Q.p5.ring, 0);
  b.hp = 0;
  run(w, DT);
  expect(w.result).toBe('win');
});

test('6 모래 폭풍: 6초', () => {
  const w = world();
  runQueen(w, w.bosses[0], 6);
  expect(w.fogUntil).toBeCloseTo(w.t + Q.p6.time);
});

test('7 회오리: 둘이 사람 쪽으로 다가옴', () => {
  const w = world(), p = w.players[0];
  runQueen(w, w.bosses[0], 7);
  const d0 = w.hazards.map(h => Math.hypot((h.shape as { x: number }).x - p.x, (h.shape as { y: number }).y - p.y));
  run(w, 2);
  w.hazards.forEach((h, i) => expect(Math.hypot((h.shape as { x: number }).x - p.x, (h.shape as { y: number }).y - p.y)).toBeLessThan(d0[i]));
  expect(w.hazards.every(h => h.chase === Q.p7.speed)).toBe(true);
});

test('8 매장 두 번: 솟음 여섯, 3번째는 절반, 6번째만 lastR 즉사·carry, 둘째 묶음이 더 빠름, 모래 폭풍이 끝까지', () => {
  const w = world(), b = w.bosses[0];
  runQueen(w, b, 8);
  const hs = w.hazards.filter(h => h.fx === 'rise').sort((x, y) => x.warnUntil - y.warnUntil);
  expect(hs).toHaveLength(6);
  hs.forEach((h, i) => {
    const last = i === 5, s = h.shape as { r: number };
    expect([s.r, h.dmg]).toEqual(last ? [Q.p8.lastR, HIT.lethal] : [Q.p8.r, Q.p8.dmg]);
    expect(h.stalk?.v).toBe(i < 3 ? Q.p8.stalk : Q.p8.second.stalk);
    expect(h.stalk?.until).toBeCloseTo(h.warnUntil - (last ? Q.p8.lastLock : Q.p8.lock));
    expect(h.carry).toBe(last ? b.id : undefined);
  });
  expect(hs[1].warnUntil - hs[0].warnUntil).toBeCloseTo(Q.p8.every);
  expect(hs[4].warnUntil - hs[3].warnUntil).toBeCloseTo(Q.p8.second.every);
  expect(hs[3].warnFrom).toBeCloseTo(hs[2].activeUntil); // 둘째 묶음은 첫 묶음이 끝나면
  expect(b.hiddenUntil).toBeCloseTo(hs[5].warnUntil);
  expect(w.fogUntil).toBeCloseTo(hs[5].activeUntil);
});

/** 투기장 가운데를 도는 방향 입력 (계속 움직이기) */
const circling = (w: World, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 60); i++)
    step(w, DT, w.players.map(p => { const d = Math.hypot(p.x, p.y) || 1; return { id: p.id, mx: -p.y / d, my: p.x / d }; }), noThink);
};
const buryEnd = (w: World) => Math.max(...w.hazards.filter(h => h.fx === 'rise').map(h => h.warnUntil)) - w.t;

test('8 매장: 가만히 서 있으면 죽는다', () => {
  const w = world();
  runQueen(w, w.bosses[0], 8);
  run(w, buryEnd(w) + 0.5);
  expect(w.players[0].alive).toBe(false);
});

test('8 매장: 계속 움직이면 산다 (expert 도)', () => {
  for (const mods of [DIFFICULTY.hard, DIFFICULTY.expert]) {
    const w = createWorld(3, 1, createQueen, { mods });
    runQueen(w, w.bosses[0], 8);
    circling(w, buryEnd(w) + 0.5);
    expect(w.players[0].alive).toBe(true);
    expect(w.players[0].hp).toBe(w.players[0].maxHp);
  }
});

test('8 매장: 끝나면 보스는 마지막 솟음 자리에서 보인다', () => {
  const w = world(), b = w.bosses[0];
  runQueen(w, b, 8);
  const last = w.hazards.filter(h => h.fx === 'rise').sort((x, y) => x.warnUntil - y.warnUntil).pop()!, s = last.shape as { x: number; y: number };
  circling(w, buryEnd(w) + 0.1);
  expect(hidden(w, b)).toBe(false);
  expect([b.x, b.y]).toEqual([s.x, s.y]);
});

test('8 매장: 쫓던 사람이 쓰러지면 남은 사람을 쫓고, 보스는 마지막 솟음 자리로', () => {
  const w = world(2), b = w.bosses[0], [p0, p1] = w.players;
  p0.x = -300; p0.y = 0; p1.x = 300; p1.y = 0;
  runQueen(w, b, 8);
  p0.alive = false; p1.shieldUntil = Infinity; // 모두 쓰러지면 판이 끝나므로 한 명만, 남은 사람은 안 쓰러지게
  const rises = w.hazards.filter(h => h.fx === 'rise').sort((x, y) => x.warnUntil - y.warnUntil), last = rises[rises.length - 1].shape as { x: number; y: number };
  run(w, Q.p8.warn + Q.p8.every * 2 + 0.1);
  const s = rises[2].shape as { x: number; y: number };
  expect(Math.hypot(s.x - p1.x, s.y - p1.y)).toBeLessThan(1);
  run(w, buryEnd(w) + 0.1);
  expect([b.x, b.y]).toEqual([last.x, last.y]);
});

/** 고리 k 의 기둥들 (가운데에서 같은 거리) */
const ringOf = (w: World, R: number) => w.hazards.filter(h => h.shape.k === 'circle' && h.shape.r === Q.p9.pillarR && Math.abs(Math.hypot(h.shape.x, h.shape.y) - R) < 1);
/** 기둥 각도 사이 가장 큰 빈틈의 가운데 */
const gapAngle = (w: World, R: number) => {
  const as = ringOf(w, R).map(h => { const s = h.shape as { x: number; y: number }; return Math.atan2(s.y, s.x); }).sort((a, b) => a - b);
  let best = 0, at = 0;
  as.forEach((a, i) => { const n = i === as.length - 1 ? as[0] + Math.PI * 2 : as[i + 1]; if (n - a > best) { best = n - a; at = (a + n) / 2; } });
  return at;
};

test('9 모래 나선: 고리 5개(바깥부터 터짐, 고리마다 틈 하나, 틈이 같은 쪽으로 돎), 가운데 솟음 절반 + carry, 투기장 전체 끌림', () => {
  const w = world(), b = w.bosses[0];
  runQueen(w, b, 9);
  const rings = Q.p9.rings.map(R => ringOf(w, R));
  rings.forEach((hs, k) => {
    expect(hs.length).toBe(Math.ceil((2 * Math.PI * Q.p9.rings[k]) / (2 * Q.p9.pillarR)) - Q.p9.gapN);
    expect(hs.every(h => h.dmg === HIT.half)).toBe(true);
    if (k) expect(hs[0].warnUntil - rings[k - 1][0].warnUntil).toBeCloseTo(Q.p9.every);
  });
  const turns = Q.p9.rings.map(R => gapAngle(w, R));
  for (let k = 1; k < turns.length; k++) expect(Math.cos(turns[k] - turns[k - 1] - Q.p9.turn)).toBeCloseTo(1, 3);
  const core = w.hazards.find(h => h.carry === b.id)!;
  expect(core.shape).toMatchObject({ k: 'circle', x: 0, y: 0, r: Q.p9.core });
  expect(core.dmg).toBe(HIT.half);
  expect(b.hiddenUntil).toBeCloseTo(core.warnUntil);
  expect(w.hazards.find(h => h.pull)).toMatchObject({ pull: Q.p9.pull, dmg: 0, shape: { k: 'circle', x: 0, y: 0, r: ARENA_R } });
});

test('9 모래 나선: 고리가 터질 때마다 그 고리 틈에 서면 안 맞음', () => {
  const w = world(), b = w.bosses[0], p = w.players[0];
  runQueen(w, b, 9);
  Q.p9.rings.forEach(R => {
    const a = gapAngle(w, R), t = ringOf(w, R)[0].warnUntil;
    run(w, t - 0.03 - w.t);
    p.x = Math.cos(a) * R; p.y = Math.sin(a) * R;
    run(w, 0.1);
  });
  p.x = 0; p.y = 400;
  run(w, b.hiddenUntil! + 0.4 - w.t);
  expect(p.hp).toBe(p.maxHp);
});

test('같은 시드면 같은 패턴 순서 (3구간)', () => {
  const seq = () => {
    const w = world(); w.bosses[0].hp = w.bosses[0].hp * 0.2;
    w.players[0].shieldUntil = Infinity; // 즉사(매장)에 쓰러지면 패턴이 멈춤
    const out: number[] = [];
    for (let i = 0; i < 60 * 60; i++) { // 공략 패턴이 길어 60초
      const ev = step(w, DT, w.players.map(p => ({ id: p.id, mx: 0, my: 0 })), thinkQueen);
      for (const e of ev) if (e.type === 'pattern') out.push(e.pattern);
      w.players[0].hp = PLAYER.hp;
    }
    return out;
  };
  const a = seq();
  expect(a.length).toBeGreaterThan(5);
  expect(seq()).toEqual(a);
});

test('4 풍뎅이 떼: 투기장 밖 멀리서 나와 다가오는 게 보임 (easy 는 더 멀리)', () => {
  for (const mods of [DIFFICULTY.hard, DIFFICULTY.easy]) {
    const w = createWorld(3, 1, createQueen, { mods });
    runQueen(w, w.bosses[0], 4);
    const lead = Q.p4.speed * Q.p4.lead * mods.warn;
    for (const b of w.bullets) expect(Math.hypot(b.x, b.y)).toBeGreaterThanOrEqual(ARENA_R + lead - 1e-6);
  }
});

const SOLO = [3, 5, 8, 9];
const firstThink = (seed: number, mods: typeof DIFFICULTY.expert, ratio: number) => {
  const w = createWorld(seed, 1, createQueen, { mods }), b = w.bosses[0];
  b.hp = b.maxHp * ratio; b.nextPatternAt = 0; b.finaleDone = true; b.mech1Done = true; // 3구간 첫 즉사는 따로 시험(boss.test)
  thinkQueen(w, b);
  return [...w.pendingEvents.map(e => (e as { pattern: number }).pattern), ...(b.counter ? [b.counter.n] : [])]; // 카운터 패턴은 준비부터
};

test('expert 3구간: 패턴 둘을 같이 쓰고, solo(3·5·8·9)는 섞이지 않음', () => {
  let twos = 0;
  for (let seed = 0; seed < 40; seed++) {
    const ns = firstThink(seed, DIFFICULTY.expert, 0.2);
    if (ns.length === 2) { twos++; expect(ns.some(n => SOLO.includes(n))).toBe(false); expect(ns[0]).not.toBe(ns[1]); }
    else expect([...SOLO, 1, 4]).toContain(ns[0]); // 혼자 쓰는 것: solo 또는 카운터 차례(1·4)
  }
  expect(twos).toBeGreaterThan(0);
});

test('hard 2구간·expert 1구간은 패턴 하나', () => {
  for (let seed = 0; seed < 20; seed++) {
    expect(firstThink(seed, DIFFICULTY.hard, 0.5).length).toBe(1);
    expect(firstThink(seed, DIFFICULTY.expert, 0.9).length).toBe(1);
  }
});
